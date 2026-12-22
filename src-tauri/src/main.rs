#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::{Emitter, Manager, State};
mod db;
mod files;
mod voice;
use base64::{engine::general_purpose::STANDARD, Engine};
use db::Connection;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    process::{Child, Command, Stdio},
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

const KEYRING: &str = "app.maks.notes";
type Chats = Arc<Mutex<HashMap<u64, Arc<Mutex<Child>>>>>;

#[derive(Deserialize)]
struct Turn {
    role: String,
    content: String,
}

fn entry(service: &str) -> ResultS<keyring::Entry> {
    keyring::Entry::new(KEYRING, &format!("api-key:{service}")).map_err(err)
}

fn stored_key(service: &str) -> String {
    entry(service)
        .and_then(|e| e.get_password().map_err(err))
        .unwrap_or_default()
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
    entry(&service)?.set_password(key.trim()).map_err(err)
}

#[tauri::command]
fn key_has(service: String) -> bool {
    !stored_key(&service).is_empty()
}

#[tauri::command]
fn key_clear(service: String) -> ResultS<()> {
    match entry(&service)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(err(e)),
    }
}

/// Opens the page where a free service hands out keys. Only these three addresses.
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
    Command::new(program).arg(url).spawn().map_err(err)?;
    Ok(())
}

/// The system's curl, without a console window.
fn curl_program() -> ResultS<Command> {
    #[cfg(windows)]
    let mut cmd = Command::new(
        std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows")?)
            .join("System32/curl.exe"),
    );
    #[cfg(not(windows))]
    let cmd = Command::new("curl");

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }

    Ok(cmd)
}

/// Starts curl with the secrets on stdin, so they never show up in the process list.
fn curl(service: &str, url: &str, body: Option<String>, stream: bool) -> ResultS<Child> {
    let key = stored_key(service);
    clean_key(&key)?;
    let mut cmd = curl_program()?;
    let mut config = String::new();
    if service == "Anthropic" {
        config.push_str(&format!(
            "header = \"x-api-key: {key}\"\nheader = \"anthropic-version: 2023-06-01\"\n"
        ))
    } else if !key.is_empty() && service != "Ollama" {
        config.push_str(&format!("header = \"Authorization: Bearer {key}\"\n"))
    }
    if let Some(body) = body {
        config.push_str(&format!(
            "header = \"Content-Type: application/json\"\ndata = {}\n",
            json!(body)
        ))
    }
    let mut args = vec!["-q", "-g", "-sS", "--max-time", "300", "--config", "-"];
    if stream {
        args.push("-N");
    }
    let mut child = cmd
        .args(args)
        .args(["--url", url])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(err)?;
    child
        .stdin
        .take()
        .ok_or("stdin")?
        .write_all(config.as_bytes())
        .map_err(err)?;
    Ok(child)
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
        let out = curl(&service, &url, None, false)?
            .wait_with_output()
            .map_err(err)?;
        if !out.status.success() {
            return Err(failure(&String::from_utf8_lossy(&out.stderr)));
        }
        let v: Value = serde_json::from_slice(&out.stdout)
            .map_err(|_| failure(&String::from_utf8_lossy(&out.stdout)))?;
        let list = v["data"]
            .as_array()
            .ok_or_else(|| failure(&String::from_utf8_lossy(&out.stdout)))?;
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
        let mut child = curl(&service, &url, Some(body.to_string()), true)?;
        let stdout = child.stdout.take().ok_or("stdout")?;
        let child = Arc::new(Mutex::new(child));
        map.lock().map_err(err)?.insert(id, child.clone());
        let (mut sent, mut other) = (false, String::new());
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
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
        let mut c = child.lock().map_err(err)?;
        if !stopped && sent {
            let _ = c.kill();
        }
        let status = c.wait().map_err(err)?;
        if stopped || sent {
            return Ok(());
        }
        if !other.is_empty() {
            return Err(failure(&other));
        }
        let mut text = String::new();
        if let Some(mut e) = c.stderr.take() {
            let _ = e.read_to_string(&mut text);
        }
        if !status.success() {
            return Err(failure(&text));
        }
        Err("No text".into())
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn chat_stop(chats: State<Chats>, id: u64) {
    if let Some(child) = chats.lock().ok().and_then(|mut m| m.remove(&id)) {
        if let Ok(mut c) = child.lock() {
            let _ = c.kill();
        }
    }
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            // A second launch hands its files to the window that is already open.
            if let (Some(db), Some(pending)) =
                (app.try_state::<Db>(), app.try_state::<files::Pending>())
            {
                let args = args.into_iter().skip(1);
                files::queue(&db, &pending, args, std::path::Path::new(&cwd));
                let _ = app.emit("open-files", ());
            }

            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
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
            let c = Connection::open(p.join("maks.sqlite3"))?;
            init(&c)?;
            let db: Db = Mutex::new(c);
            let pending = files::Pending::default();
            let args = std::env::args_os()
                .skip(1)
                .map(|a| a.to_string_lossy().into_owned());
            files::queue(&db, &pending, args, &std::env::current_dir()?);
            app.manage(db);
            app.manage(pending);
            app.manage(Chats::default());
            app.manage(Arc::new(voice::Voice::new(p.join("models"))));
            let config = &app.config().app.windows[0];
            tauri::WebviewWindowBuilder::from_config(app, config)?
                .data_directory(p.join("webview"))
                // The right-click menu's Paste reads the clipboard without a browser prompt.
                .enable_clipboard_access()
                .build()?;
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
            files::open_default_apps,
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
    std::fs::remove_file(path).unwrap();
    std::fs::remove_dir(dir).unwrap();
}
