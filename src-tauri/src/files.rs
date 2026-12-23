//! Plain files opened from disk: reading, writing and remembering which paths the person chose.
use crate::{err, Db, ResultS};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::UNIX_EPOCH,
};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

/// The whole workspace is saved on each keystroke, so large files would stall typing.
const MAX_BYTES: u64 = 2 * 1024 * 1024;

/// Paths handed over by the system, waiting for the window to open them.
#[derive(Default)]
pub struct Pending(pub Mutex<Vec<String>>);

#[derive(Serialize, Debug, PartialEq)]
pub struct FileData {
    path: String,
    text: String,
    encoding: &'static str,
    eol: &'static str,
    stamp: String,
}

fn utf16(bytes: &[u8], unit: fn([u8; 2]) -> u16) -> ResultS<String> {
    if bytes.len() % 2 != 0 {
        return Err("encoding".into());
    }

    let units: Vec<u16> = bytes.chunks_exact(2).map(|b| unit([b[0], b[1]])).collect();

    String::from_utf16(&units).map_err(|_| "encoding".into())
}

fn decode(bytes: &[u8]) -> ResultS<(String, &'static str)> {
    let (text, encoding) = match bytes {
        [0xEF, 0xBB, 0xBF, rest @ ..] => (
            String::from_utf8(rest.to_vec()).map_err(|_| "encoding")?,
            "utf-8-bom",
        ),
        [0xFF, 0xFE, rest @ ..] => (utf16(rest, u16::from_le_bytes)?, "utf-16le"),
        [0xFE, 0xFF, rest @ ..] => (utf16(rest, u16::from_be_bytes)?, "utf-16be"),
        _ => (
            String::from_utf8(bytes.to_vec()).map_err(|_| "encoding")?,
            "utf-8",
        ),
    };

    if text.contains('\0') {
        return Err("binary".into());
    }

    Ok((text, encoding))
}

fn encode(text: &str, encoding: &str, eol: &str) -> Vec<u8> {
    let text = match eol {
        "crlf" => text.replace('\n', "\r\n"),
        "cr" => text.replace('\n', "\r"),
        _ => text.to_owned(),
    };

    match encoding {
        "utf-8-bom" => [&[0xEF, 0xBB, 0xBF], text.as_bytes()].concat(),
        "utf-16le" => [0xFEFF]
            .into_iter()
            .chain(text.encode_utf16())
            .flat_map(u16::to_le_bytes)
            .collect(),
        "utf-16be" => [0xFEFF]
            .into_iter()
            .chain(text.encode_utf16())
            .flat_map(u16::to_be_bytes)
            .collect(),
        _ => text.into_bytes(),
    }
}

fn eol_of(text: &str) -> &'static str {
    if text.contains("\r\n") {
        "crlf"
    } else if text.contains('\r') {
        "cr"
    } else {
        "lf"
    }
}

fn unix_lines(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

/// Android hands out documents, not paths, so there the contents are the stamp.
fn digest(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn parse(bytes: &[u8]) -> ResultS<FileData> {
    if bytes.len() as u64 > MAX_BYTES {
        return Err("big".into());
    }

    let (text, encoding) = decode(bytes)?;

    Ok(FileData {
        path: String::new(),
        eol: eol_of(&text),
        text: unix_lines(&text),
        encoding,
        stamp: digest(bytes),
    })
}

/// Turns the bytes of an Android document into what a file tab holds.
#[tauri::command]
pub fn decode_file(data: String) -> ResultS<FileData> {
    parse(&STANDARD.decode(data).map_err(err)?)
}

#[derive(Serialize)]
pub struct Encoded {
    data: String,
    stamp: String,
}

/// The bytes to write to an Android document. `current` is what it holds now and `expected` the
/// stamp last seen, so a file changed by another app is left alone.
#[tauri::command]
pub fn encode_file(
    text: String,
    encoding: String,
    eol: String,
    current: String,
    expected: Option<String>,
) -> ResultS<Encoded> {
    if let Some(expected) = expected {
        if digest(&STANDARD.decode(current).map_err(err)?) != expected {
            return Err("changed".into());
        }
    }

    let bytes = encode(&text, &encoding, &eol);

    Ok(Encoded {
        stamp: digest(&bytes),
        data: STANDARD.encode(bytes),
    })
}

/// Changes whenever another program writes the file.
fn stamp(path: &Path) -> ResultS<String> {
    let meta = fs::metadata(path).map_err(err)?;
    let modified = meta.modified().map_err(err)?;
    let since = modified.duration_since(UNIX_EPOCH).map_err(err)?;

    Ok(format!("{}-{}", since.as_nanos(), meta.len()))
}

fn load(path: &Path) -> ResultS<FileData> {
    if fs::metadata(path).map_err(|_| "missing")?.len() > MAX_BYTES {
        return Err("big".into());
    }

    let (text, encoding) = decode(&fs::read(path).map_err(err)?)?;

    Ok(FileData {
        path: path.to_string_lossy().into_owned(),
        eol: eol_of(&text),
        text: unix_lines(&text),
        encoding,
        stamp: stamp(path)?,
    })
}

/// Writes through a neighbouring temporary file, so a failure never leaves half a file.
/// `expected` is the stamp last seen; a file changed since then is left alone.
fn store(
    path: &Path,
    text: &str,
    encoding: &str,
    eol: &str,
    expected: Option<&str>,
) -> ResultS<String> {
    if let Some(expected) = expected {
        if path.exists() && stamp(path)? != expected {
            return Err("changed".into());
        }
    }

    if fs::metadata(path).is_ok_and(|m| m.permissions().readonly()) {
        return Err("readonly".into());
    }

    let mut name = path.file_name().ok_or("No file name")?.to_owned();
    name.push(".yad-tmp");
    let temp = path.with_file_name(name);

    fs::write(&temp, encode(text, encoding, eol)).map_err(err)?;

    if let Err(e) = fs::rename(&temp, path) {
        let _ = fs::remove_file(&temp);
        return Err(err(e));
    }

    stamp(path)
}

/// Only paths the person picked, or the system handed over, can be read or written.
fn grant(db: &Db, path: &str) -> ResultS<()> {
    db.lock()
        .map_err(err)?
        .run("INSERT OR IGNORE INTO files VALUES(?)", &[path])?;

    Ok(())
}

fn allowed(db: &Db, path: &str) -> ResultS<PathBuf> {
    let found = db
        .lock()
        .map_err(err)?
        .run("SELECT path FROM files WHERE path=?", &[path])?;

    if found.is_empty() {
        return Err("Path not opened by the user".into());
    }

    Ok(PathBuf::from(path))
}

fn absolute(path: &Path) -> String {
    std::path::absolute(path)
        .unwrap_or_else(|_| path.to_owned())
        .to_string_lossy()
        .into_owned()
}

/// Grants the existing files among the launch arguments and queues them for the window.
pub fn queue(db: &Db, pending: &Pending, args: impl Iterator<Item = String>, cwd: &Path) {
    for arg in args {
        let path = cwd.join(&arg);

        if arg.starts_with('-') || !path.is_file() {
            continue;
        }

        let path = absolute(&path);

        if grant(db, &path).is_ok() {
            if let Ok(mut list) = pending.0.lock() {
                list.push(path);
            }
        }
    }
}

#[tauri::command]
pub fn launch_files(pending: State<Pending>) -> ResultS<Vec<String>> {
    Ok(std::mem::take(&mut *pending.0.lock().map_err(err)?))
}

#[tauri::command]
pub async fn pick_open(app: AppHandle, db: State<'_, Db>) -> ResultS<Vec<String>> {
    let picked = app
        .dialog()
        .file()
        .blocking_pick_files()
        .unwrap_or_default();
    let mut paths = vec![];

    for file in picked {
        let path = absolute(&file.into_path().map_err(err)?);
        grant(&db, &path)?;
        paths.push(path);
    }

    Ok(paths)
}

const SAVE_TYPES: [(&str, &[&str]); 4] = [
    ("Text", &["txt", "md", "markdown", "log", "srt", "vtt"]),
    (
        "Data",
        &[
            "json", "geojson", "jsonl", "ndjson", "jsonc", "json5", "yaml", "yml", "toml", "xml",
            "csv", "tsv",
        ],
    ),
    ("Settings", &["ini", "cfg", "conf", "properties", "env"]),
    ("Code", &["html", "css", "js", "ts", "py", "sql"]),
];

/// The kinds offered when saving. Windows adds the first extension of the first kind to a name whose own
/// extension it does not know, so the file's own extension has to lead.
fn save_filters(name: &str) -> Vec<(String, Vec<String>)> {
    let own = Path::new(name)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase());

    let mut filters: Vec<(String, Vec<String>)> = SAVE_TYPES
        .iter()
        .map(|(title, list)| {
            (
                title.to_string(),
                list.iter().map(|e| e.to_string()).collect(),
            )
        })
        .collect();

    let Some(own) = own else {
        return filters;
    };

    match filters.iter().position(|(_, list)| list.contains(&own)) {
        Some(at) => {
            let (title, mut list) = filters.remove(at);
            list.retain(|e| *e != own);
            list.insert(0, own);
            filters.insert(0, (title, list));
        }
        None => filters.insert(0, (own.to_uppercase(), vec![own])),
    }

    filters
}

#[tauri::command]
pub async fn pick_save(app: AppHandle, db: State<'_, Db>, name: String) -> ResultS<Option<String>> {
    let mut dialog = app.dialog().file();

    for (title, extensions) in save_filters(&name) {
        let extensions: Vec<&str> = extensions.iter().map(String::as_str).collect();
        dialog = dialog.add_filter(title, &extensions);
    }

    let picked = dialog
        .set_file_name(name)
        .add_filter("*", &["*"])
        .blocking_save_file();

    let Some(file) = picked else {
        return Ok(None);
    };

    let path = absolute(&file.into_path().map_err(err)?);
    grant(&db, &path)?;

    Ok(Some(path))
}

#[tauri::command]
pub fn read_file(db: State<Db>, path: String) -> ResultS<FileData> {
    load(&allowed(&db, &path)?)
}

#[tauri::command]
pub fn write_file(
    db: State<Db>,
    path: String,
    text: String,
    encoding: String,
    eol: String,
    stamp: Option<String>,
) -> ResultS<String> {
    store(
        &allowed(&db, &path)?,
        &text,
        &encoding,
        &eol,
        stamp.as_deref(),
    )
}

/// Windows lets only the person choose a default app, so this opens the page where they can.
#[tauri::command]
pub fn open_default_apps() -> ResultS<()> {
    #[cfg(windows)]
    std::process::Command::new("explorer.exe")
        .arg("ms-settings:defaultapps")
        .spawn()
        .map_err(err)?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str, bytes: &[u8]) -> PathBuf {
        let path = std::env::temp_dir().join(format!("yad-files-{}-{name}", std::process::id()));
        fs::write(&path, bytes).unwrap();

        path
    }

    #[test]
    fn saving_keeps_the_files_own_extension_first() {
        let first = |name: &str| {
            let (title, list) = save_filters(name).remove(0);

            (title, list[0].clone())
        };

        assert_eq!(first("note.txt"), ("Text".into(), "txt".into()));
        assert_eq!(first("Cargo.TOML"), ("Data".into(), "toml".into()));
        assert_eq!(first("shader.glsl"), ("GLSL".into(), "glsl".into()));
        assert_eq!(first("README"), ("Text".into(), "txt".into()));
        assert_eq!(save_filters("a.yml")[0].1.len(), SAVE_TYPES[1].1.len());
    }

    #[test]
    fn encodings_and_line_endings_survive_a_round_trip() {
        let samples: [&[u8]; 5] = [
            "سلام\r\nx\r\n".as_bytes(),
            b"a\nb",
            b"\xEF\xBB\xBFa\r\n",
            b"\xFF\xFEa\0\r\0\n\0",
            b"\xFE\xFF\0a\0\n",
        ];

        for (i, bytes) in samples.iter().enumerate() {
            let path = temp(&format!("round-{i}"), bytes);
            let file = load(&path).unwrap();

            assert!(!file.text.contains('\r'));
            store(
                &path,
                &file.text,
                file.encoding,
                file.eol,
                Some(&file.stamp),
            )
            .unwrap();
            assert_eq!(fs::read(&path).unwrap(), *bytes);
            fs::remove_file(path).unwrap();
        }
    }

    #[test]
    fn files_that_cannot_be_read_safely_are_refused() {
        for (name, bytes, reason) in [
            ("legacy", &b"\xD3\xE1\xC7\xE3"[..], "encoding"),
            ("binary", &b"a\0b"[..], "binary"),
            ("big", &vec![b'a'; MAX_BYTES as usize + 1][..], "big"),
        ] {
            let path = temp(name, bytes);

            assert_eq!(load(&path).unwrap_err(), reason);
            fs::remove_file(path).unwrap();
        }
    }

    #[test]
    fn a_file_changed_elsewhere_is_not_overwritten_unless_forced() {
        let path = temp("conflict", b"one");
        let seen = load(&path).unwrap().stamp;
        fs::write(&path, b"changed outside").unwrap();

        assert_eq!(
            store(&path, "mine", "utf-8", "lf", Some(&seen)).unwrap_err(),
            "changed"
        );
        assert_eq!(fs::read(&path).unwrap(), b"changed outside");

        store(&path, "mine", "utf-8", "lf", None).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"mine");
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn an_android_document_round_trips_and_a_changed_one_is_left_alone() {
        let data = STANDARD.encode(b"\xEF\xBB\xBFa\r\nb");
        let file = decode_file(data.clone()).unwrap();

        assert_eq!(
            (file.text.as_str(), file.encoding, file.eol),
            ("a\nb", "utf-8-bom", "crlf")
        );

        let write = |current: &str| {
            encode_file(
                file.text.clone(),
                file.encoding.into(),
                file.eol.into(),
                current.into(),
                Some(file.stamp.clone()),
            )
        };

        assert_eq!(write(&data).unwrap().data, data);
        assert_eq!(write("eA==").err().unwrap(), "changed");
    }
}
