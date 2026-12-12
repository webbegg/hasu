//! Hasu's local store: one SQLite file with the same `hasu.*` keys the web version keeps in
//! localStorage. The webview loads every key once at start and writes each change through.

use std::path::Path;

use rusqlite::{Connection, params};

/// Only Hasu's own keys, so the webview cannot use the store for anything else.
pub const PREFIX: &str = "hasu.";
/// Hasu's keys are short names like `hasu.soundlab.v2`.
pub const MAX_KEY: usize = 64;
/// A generous cap: the largest key today (the journal) is a few hundred KB after a year.
pub const MAX_VALUE: usize = 8 * 1024 * 1024;

#[derive(Debug, PartialEq, Eq)]
pub enum StoreError {
    Key,
    TooBig,
    Sql(String),
}

impl From<rusqlite::Error> for StoreError {
    fn from(e: rusqlite::Error) -> Self {
        StoreError::Sql(e.to_string())
    }
}

fn check(key: &str) -> Result<(), StoreError> {
    if key.len() > PREFIX.len() && key.len() <= MAX_KEY && key.starts_with(PREFIX) { Ok(()) } else { Err(StoreError::Key) }
}

pub struct Store {
    conn: Connection,
}

impl Store {
    /// Opens or creates the file. WAL keeps a write that a crash interrupts from corrupting it.
    pub fn open(path: &Path) -> Result<Self, StoreError> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| StoreError::Sql(e.to_string()))?;
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        Self::with(conn)
    }

    pub fn in_memory() -> Result<Self, StoreError> {
        Self::with(Connection::open_in_memory()?)
    }

    fn with(conn: Connection) -> Result<Self, StoreError> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS kv (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated INTEGER NOT NULL
            )",
        )?;
        Ok(Store { conn })
    }

    /// Every key and value.
    pub fn all(&self) -> Result<Vec<(String, String)>, StoreError> {
        let mut q = self.conn.prepare("SELECT key, value FROM kv ORDER BY key")?;
        let rows = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn set(&self, key: &str, value: &str, now: u64) -> Result<(), StoreError> {
        check(key)?;
        if value.len() > MAX_VALUE {
            return Err(StoreError::TooBig);
        }
        self.conn.execute(
            "INSERT INTO kv (key, value, updated) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated = excluded.updated",
            params![key, value, now as i64],
        )?;
        Ok(())
    }

    pub fn remove(&self, key: &str) -> Result<(), StoreError> {
        check(key)?;
        self.conn.execute("DELETE FROM kv WHERE key = ?1", params![key])?;
        Ok(())
    }

    /// Gives every key that starts with `from` the prefix `to` instead (see `legacy.rs`).
    pub fn rename_prefix(&self, from: &str, to: &str) -> Result<(), StoreError> {
        self.conn.execute(
            "UPDATE kv SET key = ?2 || substr(key, ?3) WHERE substr(key, 1, ?3 - 1) = ?1",
            params![from, to, from.chars().count() as i64 + 1],
        )?;
        Ok(())
    }

    /// The first start with an empty store: take the webview's localStorage values, in one
    /// transaction. Returns false, and changes nothing, if the store already has data.
    /// Keys that are not Hasu's, or values over the cap, are skipped.
    pub fn import(&mut self, entries: &[(String, String)], now: u64) -> Result<bool, StoreError> {
        let tx = self.conn.transaction()?;
        let count: i64 = tx.query_row("SELECT COUNT(*) FROM kv", [], |r| r.get(0))?;
        if count > 0 {
            return Ok(false);
        }
        for (k, v) in entries {
            if check(k).is_ok() && v.len() <= MAX_VALUE {
                tx.execute("INSERT INTO kv (key, value, updated) VALUES (?1, ?2, ?3)", params![k, v, now as i64])?;
            }
        }
        tx.commit()?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kv(k: &str, v: &str) -> (String, String) {
        (k.to_string(), v.to_string())
    }

    #[test]
    fn set_then_all_returns_the_latest_value() {
        let s = Store::in_memory().unwrap();
        s.set("hasu.day", "a", 1).unwrap();
        s.set("hasu.day", "b", 2).unwrap();
        s.set("hasu.mode", "real", 2).unwrap();
        let mut all = s.all().unwrap();
        all.sort();
        assert_eq!(all, vec![kv("hasu.day", "b"), kv("hasu.mode", "real")]);
    }

    #[test]
    fn remove_deletes_the_key() {
        let s = Store::in_memory().unwrap();
        s.set("hasu.day", "a", 1).unwrap();
        s.remove("hasu.day").unwrap();
        assert!(s.all().unwrap().is_empty());
    }

    #[test]
    fn only_hasu_keys_are_accepted() {
        let s = Store::in_memory().unwrap();
        assert_eq!(s.set("other", "x", 1), Err(StoreError::Key));
        assert_eq!(s.set("hasu.", "x", 1), Err(StoreError::Key));
        assert_eq!(s.remove("other"), Err(StoreError::Key));
    }

    #[test]
    fn keys_over_the_cap_are_refused() {
        let mut s = Store::in_memory().unwrap();
        let long = format!("hasu.{}", "k".repeat(MAX_KEY));
        assert_eq!(s.set(&long, "x", 1), Err(StoreError::Key));
        assert_eq!(s.import(&[kv(&long, "x"), kv("hasu.day", "a")], 1), Ok(true));
        assert_eq!(s.all().unwrap(), vec![kv("hasu.day", "a")]);
    }

    #[test]
    fn values_over_the_cap_are_refused() {
        let s = Store::in_memory().unwrap();
        assert_eq!(s.set("hasu.day", &"x".repeat(MAX_VALUE + 1), 1), Err(StoreError::TooBig));
    }

    #[test]
    fn import_fills_an_empty_store_once() {
        let mut s = Store::in_memory().unwrap();
        let first = vec![kv("hasu.day", "a"), kv("hasu.journal", "[]"), kv("other", "skip")];
        assert_eq!(s.import(&first, 1), Ok(true));
        assert_eq!(s.import(&[kv("hasu.day", "LATER")], 2), Ok(false));
        let mut all = s.all().unwrap();
        all.sort();
        assert_eq!(all, vec![kv("hasu.day", "a"), kv("hasu.journal", "[]")]);
    }

    #[test]
    fn rename_prefix_changes_only_keys_that_start_with_it() {
        let s = Store::in_memory().unwrap();
        s.conn.execute_batch("INSERT INTO kv VALUES ('old.day', 'a', 1), ('old.mode', 'b', 1), ('x.old.day', 'c', 1)").unwrap();
        s.rename_prefix("old.", "hasu.").unwrap();
        assert_eq!(s.all().unwrap(), vec![kv("hasu.day", "a"), kv("hasu.mode", "b"), kv("x.old.day", "c")]);
    }

    #[test]
    fn data_survives_closing_and_reopening() {
        let dir = std::env::temp_dir().join(format!("hasu-store-test-{}", std::process::id()));
        let path = dir.join("nested").join("hasu.db");
        {
            let s = Store::open(&path).unwrap();
            s.set("hasu.day", "kept", 1).unwrap();
        }
        let s = Store::open(&path).unwrap();
        assert_eq!(s.all().unwrap(), vec![kv("hasu.day", "kept")]);
        drop(s);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
