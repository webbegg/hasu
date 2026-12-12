//! Data kept under the app's former name: its app-data folder, database file and key prefix.
//! The first start under the new identifier copies it over, once; nothing here is ever deleted.

use std::path::{Path, PathBuf};

use crate::store::{self, Store, StoreError};

/// The former bundle identifier, which names the former app-data folder.
pub const LEGACY_ID: &str = "com.webbegg.keel";
const LEGACY_DB: &str = "keel.db";
const LEGACY_PREFIX: &str = "keel.";

/// The former app-data folder, next to the current one.
pub fn legacy_dir(dir: &Path) -> Option<PathBuf> {
    dir.parent().map(|p| p.join(LEGACY_ID))
}

/// If `dir` has no database yet and `legacy` has the former one, copy it over (with its
/// write-ahead log, if any) and rename its keys. True if it did. The former files stay as they were.
pub fn migrate(dir: &Path, legacy: &Path, db: &str) -> Result<bool, StoreError> {
    let target = dir.join(db);
    let source = legacy.join(LEGACY_DB);
    if target.exists() || !source.is_file() {
        return Ok(false);
    }
    std::fs::create_dir_all(dir).map_err(io)?;
    // Work on a side copy, so a start that stops half way is tried again, not mistaken for done.
    let side = dir.join(format!("{db}.migrating"));
    let side_wal = dir.join(format!("{db}.migrating-wal"));
    for stale in [&side, &side_wal] {
        let _ = std::fs::remove_file(stale);
    }
    std::fs::copy(&source, &side).map_err(io)?;
    let wal = legacy.join(format!("{LEGACY_DB}-wal"));
    if wal.is_file() {
        std::fs::copy(&wal, &side_wal).map_err(io)?;
    }
    {
        let store = Store::open(&side)?;
        store.rename_prefix(LEGACY_PREFIX, store::PREFIX)?;
    }
    std::fs::rename(&side, &target).map_err(io)?;
    Ok(true)
}

fn io(e: std::io::Error) -> StoreError {
    StoreError::Sql(e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("hasu-legacy-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// A database as the former version left it: `keel.*` keys.
    fn write_legacy(dir: &Path, rows: &[(&str, &str)]) {
        let conn = Connection::open(dir.join(LEGACY_DB)).unwrap();
        conn.execute_batch("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL)").unwrap();
        for (k, v) in rows {
            conn.execute("INSERT INTO kv (key, value, updated) VALUES (?1, ?2, 1)", [k, v]).unwrap();
        }
    }

    fn rows(dir: &Path, db: &str) -> Vec<(String, String)> {
        Store::open(&dir.join(db)).unwrap().all().unwrap()
    }

    fn kv(k: &str, v: &str) -> (String, String) {
        (k.to_string(), v.to_string())
    }

    #[test]
    fn the_former_folder_sits_next_to_the_current_one() {
        let dir = Path::new("/a/Application Support/com.webbegg.hasu");
        assert_eq!(legacy_dir(dir), Some(PathBuf::from("/a/Application Support/com.webbegg.keel")));
    }

    #[test]
    fn copies_the_former_database_under_the_new_name_with_new_keys() {
        let root = temp("copy");
        let (old, new) = (root.join("old"), root.join("new"));
        std::fs::create_dir_all(&old).unwrap();
        write_legacy(&old, &[("keel.day", "{\"v\":1}"), ("keel.settings", "{}"), ("keel.soundlab.v2", "s")]);
        assert_eq!(migrate(&new, &old, "hasu.db"), Ok(true));
        assert_eq!(rows(&new, "hasu.db"), vec![kv("hasu.day", "{\"v\":1}"), kv("hasu.settings", "{}"), kv("hasu.soundlab.v2", "s")]);
        // The former file is as it was.
        let left: Vec<String> = Connection::open(old.join(LEGACY_DB)).unwrap().prepare("SELECT key FROM kv ORDER BY key").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
        assert_eq!(left, vec!["keel.day", "keel.settings", "keel.soundlab.v2"]);
        assert!(!new.join("hasu.db.migrating").exists());
    }

    #[test]
    fn takes_what_the_former_version_had_not_yet_folded_into_its_file() {
        let root = temp("wal");
        let (old, new) = (root.join("old"), root.join("new"));
        std::fs::create_dir_all(&old).unwrap();
        let conn = Connection::open(old.join(LEGACY_DB)).unwrap();
        conn.pragma_update(None, "journal_mode", "WAL").unwrap();
        conn.execute_batch("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL); INSERT INTO kv VALUES ('keel.day', 'in the log', 1)").unwrap();
        assert!(old.join("keel.db-wal").exists());
        assert_eq!(migrate(&new, &old, "hasu.db"), Ok(true));
        drop(conn);
        assert_eq!(rows(&new, "hasu.db"), vec![kv("hasu.day", "in the log")]);
    }

    #[test]
    fn does_nothing_when_the_new_database_exists() {
        let root = temp("exists");
        let (old, new) = (root.join("old"), root.join("new"));
        std::fs::create_dir_all(&old).unwrap();
        write_legacy(&old, &[("keel.day", "old")]);
        Store::open(&new.join("hasu.db")).unwrap().set("hasu.day", "new", 1).unwrap();
        assert_eq!(migrate(&new, &old, "hasu.db"), Ok(false));
        assert_eq!(rows(&new, "hasu.db"), vec![kv("hasu.day", "new")]);
    }

    #[test]
    fn does_nothing_without_a_former_database() {
        let root = temp("none");
        let (old, new) = (root.join("old"), root.join("new"));
        std::fs::create_dir_all(&old).unwrap();
        assert_eq!(migrate(&new, &old, "hasu.db"), Ok(false));
        assert!(!new.join("hasu.db").exists());
    }
}
