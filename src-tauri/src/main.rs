#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::{Manager, State};
mod db;
use base64::{engine::general_purpose::STANDARD, Engine};
use db::Connection;
use serde_json::{json, Value};
use std::sync::Mutex;
type Db = Mutex<Connection>;
type ResultS<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn init(c: &Connection) -> ResultS<()> {
    for stmt in "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY, rev INTEGER, body TEXT);
 INSERT OR IGNORE INTO workspace VALUES(1,0,'null');
 CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY, kind TEXT, data TEXT);"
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

#[tauri::command]
async fn provider(
    service: String,
    base: String,
    key: String,
    model: String,
    prompt: String,
) -> ResultS<Value> {
    let claude = service == "Anthropic";
    let root = match service.as_str() {
        "OpenAI" => "https://api.openai.com/v1",
        "Anthropic" => "https://api.anthropic.com/v1",
        "Ollama" => "http://127.0.0.1:11434/v1",
        "Custom" => base.trim_end_matches('/'),
        _ => return Err("Provider".into()),
    };
    let root = root.to_owned();
    let url = tauri::Url::parse(&root).map_err(err)?;
    if url.scheme() != "https"
        && !(url.scheme() == "http" && matches!(url.host_str(), Some("localhost" | "127.0.0.1")))
    {
        return Err("HTTPS required".into());
    }
    if key.chars().any(|c| c.is_control() || c == '"' || c == '\\') {
        return Err("Invalid key".into());
    }
    let list = prompt.is_empty();
    let path = if list {
        "models"
    } else if claude {
        "messages"
    } else {
        "chat/completions"
    };
    let mut body = json!({"model":model,"messages":[{"role":"user","content":prompt}]});
    if claude {
        body["max_tokens"] = json!(2048)
    }
    let v: Value = tauri::async_runtime::spawn_blocking(move || -> ResultS<Value> {
        use std::{
            io::Write,
            process::{Command, Stdio},
        };
        #[cfg(windows)]
        let mut cmd = Command::new(
            std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows")?)
                .join("System32/curl.exe"),
        );
        #[cfg(not(windows))]
        let mut cmd = Command::new("curl");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let mut config = String::new();
        if claude {
            config.push_str(&format!(
                "header = \"x-api-key: {key}\"\nheader = \"anthropic-version: 2023-06-01\"\n"
            ))
        } else if !key.is_empty() && service != "Ollama" {
            config.push_str(&format!("header = \"Authorization: Bearer {key}\"\n"))
        }
        if !list {
            config.push_str(&format!(
                "header = \"Content-Type: application/json\"\ndata = {}\n",
                json!(body.to_string())
            ))
        }
        let mut child = cmd
            .args([
                "-q",
                "-g",
                "-fsS",
                "--max-time",
                "90",
                "--config",
                "-",
                "--url",
                &format!("{root}/{path}"),
            ])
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
        let out = child.wait_with_output().map_err(err)?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).into_owned());
        }
        serde_json::from_slice(&out.stdout).map_err(err)
    })
    .await
    .map_err(err)??;
    if list {
        return Ok(json!(v["data"]
            .as_array()
            .ok_or("Invalid models")?
            .iter()
            .filter_map(|x| x["id"].as_str())
            .collect::<Vec<_>>()));
    }
    let answer = if claude {
        &v["content"][0]["text"]
    } else {
        &v["choices"][0]["message"]["content"]
    };
    Ok(json!(answer.as_str().ok_or("No text")?))
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_focus();
            }
        }))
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
            app.manage(Mutex::new(c));
            let config = &app.config().app.windows[0];
            tauri::WebviewWindowBuilder::from_config(app, config)?
                .data_directory(p.join("webview"))
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            restore, save, attach, media, provider
        ])
        .run(tauri::generate_context!())
        .expect("Yad startup");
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
