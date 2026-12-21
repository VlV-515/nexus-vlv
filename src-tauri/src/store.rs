//! Versioned JSON state (projects, tabs, settings) written atomically.

use crate::error::{AppError, Result};
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub const VERSION: u64 = 1;

pub struct Store {
    dir: PathBuf,
    lock: Mutex<()>,
}

impl Store {
    pub fn new(dir: &Path) -> Self {
        Self { dir: dir.to_path_buf(), lock: Mutex::new(()) }
    }

    fn file(&self) -> PathBuf {
        self.dir.join("state.json")
    }

    /// Returns `None` on first run. An unreadable file is set aside, never overwritten.
    pub fn load(&self) -> Result<Option<Value>> {
        let _guard = self.lock.lock().unwrap();
        let bytes = match fs::read(self.file()) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        match serde_json::from_slice::<Value>(&bytes) {
            Ok(value) if value["version"].as_u64() == Some(VERSION) => Ok(Some(value)),
            _ => {
                let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
                fs::rename(self.file(), self.dir.join(format!("state.unreadable-{stamp}.json")))?;
                Ok(None)
            }
        }
    }

    pub fn save(&self, value: &Value) -> Result<()> {
        if value["version"].as_u64() != Some(VERSION) {
            return Err(AppError::new("invalid", "state version"));
        }
        let _guard = self.lock.lock().unwrap();
        fs::create_dir_all(&self.dir)?;
        let temp = self.dir.join("state.json.tmp");
        let mut file = fs::File::create(&temp)?;
        file.write_all(&serde_json::to_vec_pretty(value).map_err(|e| AppError::new("invalid", e.to_string()))?)?;
        file.sync_all()?;
        fs::rename(temp, self.file())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn round_trip_and_unreadable_file_is_kept() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(&dir.path().join("nested"));
        assert!(store.load().unwrap().is_none());
        let state = json!({"version": 1, "tabs": ["á"]});
        store.save(&state).unwrap();
        assert_eq!(store.load().unwrap(), Some(state));
        fs::write(store.file(), "{broken").unwrap();
        assert!(store.load().unwrap().is_none());
        assert_eq!(fs::read_dir(dir.path().join("nested")).unwrap().count(), 1);
    }
}
