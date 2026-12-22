#[cfg(desktop)]
use tauri::Emitter;
use tauri::{Manager, State};
mod db;
mod files;
mod keys;
mod net;
mod remind;
mod voice;
use base64::{engine::general_purpose::STANDARD, Engine};
use db::Connection;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader},
    sync::{Arc, Mutex},
};
use tauri::ipc::Channel;
type Db = Mutex<Connection>;
type ResultS<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn init(c: &Connection) -> ResultS<()> {
    for stmt in "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY, rev INTEGER, body TEXT);
 INSERT OR IGNORE INTO workspace VALUES(1,0,'null');
 CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY, kind TEXT, data TEXT);
 CREATE TABLE IF NOT EXISTS files(path TEXT PRIMARY KEY);"
        .split_terminator(';')
    {
        c.run(stmt, &[])?;
    }
    Ok(())
}
#[tauri::command]
fn restore(db: State<Db>) -> ResultS<(i64, String)> {
    let row = db
        .lock()
        .map_err(err)?
        .run("SELECT rev,body FROM workspace WHERE id=1", &[])?;
    if row.len() != 2 {
        return Err("Missing workspace".into());
    }
    Ok((row[0].parse().map_err(err)?, row[1].clone()))
}
fn commit(c: &Connection, rev: i64, body: &str) -> ResultS<i64> {
    let value: Value = serde_json::from_str(body).map_err(err)?;
    if !value["notes"].is_object() {
        return Err("Invalid workspace".into());
    }
    c.run(
        "UPDATE workspace SET body=?,rev=rev+1 WHERE id=1 AND rev=?",
        &[body, &rev.to_string()],
    )?;
    if c.run("SELECT changes()", &[])?.first().map(String::as_str) == Some("1") {
        Ok(rev + 1)
    } else {
        Err("Revision conflict".into())
    }
}
#[tauri::command]
fn save(db: State<Db>, rev: i64, body: String) -> ResultS<i64> {
    let c = db.lock().map_err(err)?;
    commit(&c, rev, &body)
}
#[tauri::command]
fn attach(db: State<Db>, kind: String, data: String) -> ResultS<i64> {
    if !matches!(
        kind.as_str(),
        "image/png"
            | "image/jpeg"
            | "image/webp"
            | "image/gif"
            | "audio/mpeg"
            | "audio/wav"
            | "video/mp4"
            | "video/webm"
    ) || data.len() > 28_000_000
    {
        return Err("Unsupported media".into());
    }
    STANDARD.decode(&data).map_err(err)?;
    let c = db.lock().map_err(err)?;
    c.run("INSERT INTO media(kind,data) VALUES(?,?)", &[&kind, &data])?;
    c.run("SELECT last_insert_rowid()", &[])?[0]
        .parse()
        .map_err(err)
}
#[tauri::command]
fn media(db: State<Db>, id: i64) -> ResultS<(String, String)> {
    let row = db
        .lock()
        .map_err(err)?
        .run("SELECT kind,data FROM media WHERE id=?", &[&id.to_string()])?;
    if row.len() != 2 {
        return Err("Missing attachment".into());
    }
    Ok((row[0].clone(), row[1].clone()))
}

type Chats = Arc<Mutex<HashMap<u64, net::Stop>>>;

#[derive(Deserialize)]
struct Turn {
    role: String,
    content: String,
}

fn root(service: &str, base: &str) -> ResultS<String> {
    let root = match service {
        "OpenAI" => "https://api.openai.com/v1",
        "Anthropic" => "https://api.anthropic.com/v1",
        "OpenRouter" => "https://openrouter.ai/api/v1",
        "Groq" => "https://api.groq.com/openai/v1",
        "Gemini" => "https://generativelanguage.googleapis.com/v1beta/openai",
        "Ollama" => "http://127.0.0.1:11434/v1",
        "Custom" => base.trim_end_matches('/'),
        _ => return Err("Provider".into()),
    };
    let url = tauri::Url::parse(root).map_err(err)?;
    if url.scheme() != "https"
        && !(url.scheme() == "http" && matches!(url.host_str(), Some("localhost" | "127.0.0.1")))
    {
        return Err("HTTPS required".into());
    }
    Ok(root.to_owned())
}

fn clean_key(key: &str) -> ResultS<()> {
    if key.chars().any(|c| c.is_control() || c == '"' || c == '\\') {
        return Err("Invalid key".into());
    }
    Ok(())
}

#[tauri::command]
fn key_set(service: String, key: String) -> ResultS<()> {
    clean_key(&key)?;
    root(&service, "https://x")?;
    keys::set(&service, key.trim())
}

#[tauri::command]
fn key_has(service: String) -> bool {
    !keys::get(&service).is_empty()
}

#[tauri::command]
fn key_clear(service: String) -> ResultS<()> {
    keys::clear(&service)
}

/// Opens the page where a free service hands out keys. Only these three addresses.
/// Android opens them from its own side, see `ui/android.js`.
#[tauri::command]
fn key_page(service: String) -> ResultS<()> {
    let url = match service.as_str() {
        "OpenRouter" => "https://openrouter.ai/keys",
        "Groq" => "https://console.groq.com/keys",
        "Gemini" => "https://aistudio.google.com/apikey",
        _ => return Err("Provider".into()),
    };
    let program = if cfg!(windows) {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(program)
        .arg(url)
        .spawn()
        .map_err(err)?;
    Ok(())
}

/// The headers a service wants, the key among them.
fn headers(service: &str) -> ResultS<Vec<(&'static str, String)>> {
    let key = keys::get(service);
    clean_key(&key)?;

    Ok(if service == "Anthropic" {
        vec![
            ("x-api-key", key),
            ("anthropic-version", "2023-06-01".to_owned()),
        ]
    } else if !key.is_empty() && service != "Ollama" {
        vec![("Authorization", format!("Bearer {key}"))]
    } else {
        Vec::new()
    })
}

fn failure(text: &str) -> String {
    let message = serde_json::from_str::<Value>(text).ok().and_then(|v| {
        // Gemini wraps its error in a list.
        let v = if v.is_array() { v[0].clone() } else { v };
        v["error"]["message"]
            .as_str()
            .or(v["error"].as_str())
            .or(v["message"].as_str())
            .map(str::to_owned)
    });
    message.unwrap_or_else(|| text.trim().chars().take(300).collect())
}

#[tauri::command]
async fn models(service: String, base: String) -> ResultS<Vec<String>> {
    let url = format!("{}/models", root(&service, &base)?);
    tauri::async_runtime::spawn_blocking(move || {
        let text = net::get(&url, &headers(&service)?)?;
        let v: Value = serde_json::from_str(&text).map_err(|_| failure(&text))?;
        let list = v["data"].as_array().ok_or_else(|| failure(&text))?;
        let mut ids: Vec<String> = list
            .iter()
            .filter_map(|x| x["id"].as_str().map(str::to_owned))
            .collect();
        ids.sort();
        Ok(ids)
    })
    .await
    .map_err(err)?
}

#[tauri::command]
async fn chat(
    chats: State<'_, Chats>,
    id: u64,
    service: String,
    base: String,
    model: String,
    system: String,
    turns: Vec<Turn>,
    on_event: Channel<String>,
) -> ResultS<()> {
    let claude = service == "Anthropic";
    let url = format!(
        "{}/{}",
        root(&service, &base)?,
        if claude {
            "messages"
        } else {
            "chat/completions"
        }
    );
    let mut messages: Vec<Value> = Vec::new();
    if !claude && !system.trim().is_empty() {
        messages.push(json!({"role":"system","content":system}));
    }
    for t in &turns {
        messages.push(json!({"role":t.role,"content":t.content}));
    }
    let mut body = json!({"model":model,"messages":messages,"stream":true});
    if claude {
        body["max_tokens"] = json!(4096);
        if !system.trim().is_empty() {
            body["system"] = json!(system);
        }
    }
    let map = chats.inner().clone();
    tauri::async_runtime::spawn_blocking(move || -> ResultS<()> {
        let (stream, stop) = net::post(&url, &headers(&service)?, body.to_string())?;
        map.lock().map_err(err)?.insert(id, stop.clone());
        let (mut sent, mut other) = (false, String::new());
        let mut lines = BufReader::new(stream.body).lines();

        for line in lines.by_ref() {
            let Ok(line) = line else { break };

            if stop.stopped() {
                break;
            }

            if let Some(data) = line.strip_prefix("data:") {
                let data = data.trim();
                if data == "[DONE]" {
                    break;
                }
                let Ok(v) = serde_json::from_str::<Value>(data) else {
                    continue;
                };
                if claude && v["type"] == "error" {
                    other = v["error"]["message"].as_str().unwrap_or("Error").to_owned();
                    continue;
                }
                let text = if claude {
                    v["delta"]["text"].as_str()
                } else {
                    v["choices"][0]["delta"]["content"].as_str()
                };
                if let Some(text) = text.filter(|t| !t.is_empty()) {
                    sent = true;
                    if on_event.send(text.to_owned()).is_err() {
                        break;
                    }
                }
            } else if !line.trim().is_empty()
                && !line.starts_with("event:")
                && !line.starts_with(':')
            {
                other.push_str(&line);
            }
        }
        let stopped = map.lock().map_err(err)?.remove(&id).is_none();

        if !stopped && sent {
            stop.stop();
        }

        let failed = (stream.finish)();

        if stopped || sent {
            return Ok(());
        }
        if !other.is_empty() {
            return Err(failure(&other));
        }
        if let Some(text) = failed {
            return Err(failure(&text));
        }
        Err("No text".into())
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn chat_stop(chats: State<Chats>, id: u64) {
    if let Some(stop) = chats.lock().ok().and_then(|mut m| m.remove(&id)) {
        stop.stop();
    }
}

/// A second launch hands its files to the window that is already open.
#[cfg(desktop)]
fn single_instance(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        if let (Some(db), Some(pending)) =
            (app.try_state::<Db>(), app.try_state::<files::Pending>())
        {
            let args: Vec<String> = args.into_iter().skip(1).collect();

            if let Some(tapped) = app.try_state::<remind::Tapped>() {
                remind::queue(&tapped, args.iter());
            }

            files::queue(&db, &pending, args.into_iter(), std::path::Path::new(&cwd));
            let _ = app.emit("open-files", ());
            let _ = app.emit("remind-tapped", ());
        }

        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    }))
}

#[cfg(not(desktop))]
fn single_instance(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = single_instance(tauri::Builder::default()).plugin(tauri_plugin_dialog::init());

    #[cfg(any(target_os = "macos", target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_notification::init());

    builder
        .setup(|app| {
            let portable = std::env::current_exe()?.with_file_name("maks.data");
            let p = if portable.is_dir() {
                portable
            } else {
                app.path().app_local_data_dir()?
            };
            #[cfg(debug_assertions)]
            let p = std::env::var_os("MAKS_TEST_PROFILE")
                .map(std::path::PathBuf::from)
                .unwrap_or(p);
            std::fs::create_dir_all(&p)?;
            keys::init(&p);
            let c = Connection::open(p.join("maks.sqlite3"))?;
            init(&c)?;
            let db: Db = Mutex::new(c);
            let pending = files::Pending::default();
            let args: Vec<String> = std::env::args_os()
                .skip(1)
                .map(|a| a.to_string_lossy().into_owned())
                .collect();
            let tapped = remind::Tapped::default();
            remind::queue(&tapped, args.iter());
            files::queue(&db, &pending, args.into_iter(), &std::env::current_dir()?);
            app.manage(tapped);
            app.manage(db);
            app.manage(pending);
            app.manage(Chats::default());
            app.manage(Arc::new(voice::Voice::new(p.join("models"))));
            let config = &app.config().app.windows[0];
            let window = tauri::WebviewWindowBuilder::from_config(app, config)?;

            #[cfg(desktop)]
            let window = window
                .data_directory(p.join("webview"))
                // The right-click menu's Paste reads the clipboard without a browser prompt.
                .enable_clipboard_access();

            window.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            restore,
            save,
            attach,
            media,
            key_set,
            key_page,
            key_has,
            key_clear,
            models,
            chat,
            chat_stop,
            files::launch_files,
            files::pick_open,
            files::pick_save,
            files::read_file,
            files::write_file,
            files::decode_file,
            files::encode_file,
            files::open_default_apps,
            remind::remind_sync,
            remind::remind_show,
            remind::remind_tapped,
            voice::voice_models,
            voice::voice_download,
            voice::voice_cancel,
            voice::voice_delete,
            voice::voice_transcribe
        ])
        .build(tauri::generate_context!())
        .expect("Yadpad startup")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(voice) = app.try_state::<Arc<voice::Voice>>() {
                    voice.stop_all();
                }
            }
        });
}
#[test]
fn stale_snapshot_cannot_overwrite() {
    let c = Connection::open(":memory:").unwrap();
    init(&c).unwrap();
    assert_eq!(commit(&c, 0, r#"{"notes":{"1":"سلام"}}"#).unwrap(), 1);
    assert!(commit(&c, 0, r#"{"notes":{}}"#).is_err());
    assert!(commit(&c, 1, "null").is_err());
}

#[test]
fn reopen_after_wal_commit() {
    let dir = std::env::temp_dir().join(format!(
        "maks-test-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir(&dir).unwrap();
    let path = dir.join("test.sqlite");
    let body = r#"{"notes":{"a":"سلام Rust"},"tabs":["a"]}"#;
    {
        let c = Connection::open(&path).unwrap();
        init(&c).unwrap();
        assert_eq!(commit(&c, 0, body).unwrap(), 1);
    }
    {
        let c = Connection::open(&path).unwrap();
        init(&c).unwrap();
        assert_eq!(
            c.run("SELECT rev,body FROM workspace WHERE id=1", &[])
                .unwrap(),
            vec!["1", body]
        );
    }
    // Apple's SQLite leaves its -wal and -shm files next to the database on purpose.
    std::fs::remove_dir_all(dir).unwrap();
}
