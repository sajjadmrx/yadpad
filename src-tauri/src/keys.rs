//! API keys: the system keychain on a computer, the app's private storage on Android.
use crate::{err, ResultS};

#[cfg(not(target_os = "android"))]
mod store {
    use super::*;

    const KEYRING: &str = "app.maks.notes";

    fn entry(service: &str) -> ResultS<keyring::Entry> {
        keyring::Entry::new(KEYRING, &format!("api-key:{service}")).map_err(err)
    }

    pub fn init(_dir: &std::path::Path) {}

    pub fn get(service: &str) -> String {
        entry(service)
            .and_then(|e| e.get_password().map_err(err))
            .unwrap_or_default()
    }

    pub fn set(service: &str, key: &str) -> ResultS<()> {
        entry(service)?.set_password(key).map_err(err)
    }

    pub fn clear(service: &str) -> ResultS<()> {
        match entry(service)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(err(e)),
        }
    }
}

/// One small file only this app can read. The manifest keeps it out of Android's backup.
#[cfg(target_os = "android")]
mod store {
    use super::*;
    use std::{collections::HashMap, fs, path::PathBuf, sync::OnceLock};

    static FILE: OnceLock<PathBuf> = OnceLock::new();

    pub fn init(dir: &std::path::Path) {
        let _ = FILE.set(dir.join("keys.json"));
    }

    fn read() -> HashMap<String, String> {
        FILE.get()
            .and_then(|file| fs::read(file).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    fn write(keys: &HashMap<String, String>) -> ResultS<()> {
        let file = FILE.get().ok_or("No key storage")?;
        fs::write(file, serde_json::to_vec(keys).map_err(err)?).map_err(err)
    }

    pub fn get(service: &str) -> String {
        read().remove(service).unwrap_or_default()
    }

    pub fn set(service: &str, key: &str) -> ResultS<()> {
        let mut keys = read();
        keys.insert(service.to_owned(), key.to_owned());
        write(&keys)
    }

    pub fn clear(service: &str) -> ResultS<()> {
        let mut keys = read();
        keys.remove(service);
        write(&keys)
    }
}

pub use store::{clear, get, init, set};
