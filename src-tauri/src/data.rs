//! Data in Settings (T36): where Hasu's data lives, a JSON copy of it, and erasing it.
//! Everything stays on this Mac. Erasing is the panel's work (`src/runtime/store.ts`), since it
//! also keeps a backup copy that would otherwise come back; the shell only passes it on.

use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, Manager};

/// The Settings window → the panel: erase every day, idea and insight, then start fresh.
const ERASE_EVENT: &str = "hasu://erase";
/// The panel → the Settings window: erased (true), or it could not (false).
const ERASED_EVENT: &str = "hasu://erased";

/// A local date as the page sends it, YYYY-MM-DD.
fn date_ok(d: &str) -> bool {
    let b = d.as_bytes();
    b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

/// "Hasu export 2026-12-01.json", or with " 2", " 3"… when that name is taken.
pub fn export_name(date: &str, taken: impl Fn(&str) -> bool) -> String {
    let base = format!("Hasu export {date}");
    let mut name = format!("{base}.json");
    let mut n = 2;
    while taken(&name) {
        name = format!("{base} {n}.json");
        n += 1;
    }
    name
}

/// The copy: each value as the JSON it is (a value that is not JSON stays a string).
pub fn export_json(rows: &[(String, String)], version: &str, date: &str) -> Value {
    let data: Map<String, Value> = rows.iter().map(|(k, v)| (k.clone(), serde_json::from_str(v).unwrap_or_else(|_| Value::String(v.clone())))).collect();
    json!({ "app": "Hasu", "version": version, "date": date, "data": data })
}

fn db_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(crate::DB_FILE))
}

/// Shows a file selected in a Finder window. `open` is waited for on its own thread, so the
/// click never waits and no finished process is left behind.
fn reveal(path: &std::path::Path) {
    if let Ok(mut child) = std::process::Command::new("/usr/bin/open").arg("-R").arg(path).spawn() {
        std::thread::spawn(move || {
            let _ = child.wait();
        });
    }
}

/// "Show in Finder": the data file, selected.
#[tauri::command]
pub(crate) fn data_reveal(app: AppHandle) {
    if let Ok(p) = db_path(&app) {
        reveal(&p);
    }
}

/// "Export": the copy goes to Downloads and is shown in Finder. Its file name, or why not.
/// Async, so reading and writing run off the main thread.
#[tauri::command]
pub(crate) async fn data_export(app: AppHandle, db: tauri::State<'_, crate::Db>, date: String) -> Result<String, String> {
    if !date_ok(&date) {
        return Err("bad date".into());
    }
    let rows = crate::with_store(&app, &db, |s| s.all())?;
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let name = export_name(&date, |n| dir.join(n).exists());
    let path = dir.join(&name);
    let body = serde_json::to_string_pretty(&export_json(&rows, &app.package_info().version.to_string(), &date)).map_err(|e| e.to_string())?;
    std::fs::write(&path, body).map_err(|e| e.to_string())?;
    reveal(&path);
    Ok(name)
}

/// "Erase": asked twice in the window; the panel does it.
#[tauri::command]
pub(crate) fn data_erase(app: AppHandle) {
    let _ = app.emit_to("main", ERASE_EVENT, ());
}

/// The panel erased (or could not), just before it starts fresh.
#[tauri::command]
pub(crate) fn data_erased(app: AppHandle, ok: bool) {
    let _ = app.emit_to("settings", ERASED_EVENT, ok);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_export_never_writes_over_an_earlier_one() {
        assert_eq!(export_name("2026-12-01", |_| false), "Hasu export 2026-12-01.json");
        let taken = ["Hasu export 2026-12-01.json", "Hasu export 2026-12-01 2.json"];
        assert_eq!(export_name("2026-12-01", |n| taken.contains(&n)), "Hasu export 2026-12-01 3.json");
    }

    #[test]
    fn the_copy_has_every_value_as_json() {
        let rows = vec![("hasu.day".to_string(), r#"{"v":1}"#.to_string()), ("hasu.mode".to_string(), "real".to_string())];
        let v = export_json(&rows, "0.1.0", "2026-12-01");
        assert_eq!(v["app"], "Hasu");
        assert_eq!(v["date"], "2026-12-01");
        assert_eq!(v["data"]["hasu.day"]["v"], 1);
        assert_eq!(v["data"]["hasu.mode"], "real");
    }

    #[test]
    fn only_a_plain_date_names_a_file() {
        assert!(date_ok("2026-12-01"));
        // The right length and dashes in place, but not digits: still not a date.
        for bad in ["2026-12-1", "../../x/abcd", "2026/12/01", "2026-12-01.json", "../.-./-..", "2026-1a-01"] {
            assert!(!date_ok(bad), "{bad}");
        }
    }
}
