pub mod panel;
pub mod settings;
pub mod store;
pub mod tracker;
mod legacy;

#[cfg(target_os = "macos")]
mod mac;
mod prefs;
mod data;

use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, RunEvent, WebviewWindow, WindowEvent};
use panel::{Again, Area, Reveal, Toggle};
use store::{Store, StoreError};

/// Hasu's database file, in the app-data folder.
pub(crate) const DB_FILE: &str = "hasu.db";
use tracker::{Native, Tracker, TrackerEvent};

/// The event Hasu listens to (`src/activity/tauri.ts`).
const ACTIVITY_EVENT: &str = "hasu://activity";
/// Pause or Resume from the lotus's menu (`src/activity/tauri.ts`, T29).
const TRAY_EVENT: &str = "hasu://tray";
/// The panel's width in points. It is as tall as the screen allows (`panel::side`).
const PANEL_WIDTH: f64 = 440.0;
/// The panel slides in from beyond the right edge of the screen over 260 ms, easing out, and
/// back out over 180 ms, easing in (the motion rule: 120, 180 or 260 ms).
const SLIDE_IN: f64 = 0.26;
const SLIDE_OUT: f64 = 0.18;
/// How long a placed, invisible panel waits for Hasu's painted frame before it fades in anyway.
/// Short, so a slow frame never makes a click feel late. At launch the page is still loading.
const PAINT_WAIT_MS: u64 = 100;
const LAUNCH_WAIT_MS: u64 = 3000;
/// The notice (T31): one urgent card or line, in its own window, while the panel is closed.
/// `src/runtime/notice.ts` sends what it shows; `src/ui/Notice.tsx` draws it.
const NOTICE_EVENT: &str = "hasu://notice";
const NOTICE_WIDTH: f64 = 360.0;
/// The notice slides in when Hasu has painted it, or after this long at most.
const NOTICE_WAIT_MS: u64 = 150;
/// A height change of the notice while on screen glides over 180 ms.
const NOTICE_FIT: f64 = 0.18;

pub(crate) type Shared = Arc<Mutex<Tracker>>;

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// The tracker, even if a thread panicked while holding it: its state is only the last app,
/// so carrying on is safe, and silently dropping every later event would empty the day.
fn tracker(shared: &Shared) -> std::sync::MutexGuard<'_, Tracker> {
    shared.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn track(shared: &Shared, n: Native, time: u64) -> Option<TrackerEvent> {
    tracker(shared).on(n, time)
}

fn now(shared: &Shared, time: u64) -> Option<TrackerEvent> {
    tracker(shared).current(time)
}

pub(crate) fn send(app: &AppHandle, shared: &Shared, n: Native) {
    if let Some(e) = track(shared, n, now_ms()) {
        // Dev builds only, to the terminal only: `HASU_TRACE=1 pnpm desktop`.
        let trace = cfg!(debug_assertions) && std::env::var_os("HASU_TRACE").is_some();
        if trace {
            eprintln!("hasu://activity {}", serde_json::to_string(&e).unwrap_or_default());
        }
        if let Err(err) = app.emit(ACTIVITY_EVENT, e)
            && trace
        {
            eprintln!("hasu://activity not sent: {err}");
        }
    }
}

/// The app in front when Hasu subscribes, so the first stretch is not lost.
#[tauri::command]
fn activity_now(shared: tauri::State<Shared>) -> Option<TrackerEvent> {
    now(&shared, now_ms())
}

/// Hasu's data (`src/runtime/store.ts`), opened on first use at
/// `~/Library/Application Support/<identifier>/hasu.db`, shared by the dev and the built app.
#[derive(Default)]
pub(crate) struct Db(Mutex<Option<Store>>);

pub(crate) fn with_store<T>(app: &AppHandle, db: &Db, f: impl FnOnce(&mut Store) -> Result<T, StoreError>) -> Result<T, String> {
    let mut guard = db.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let store = match &mut *guard {
        Some(s) => s,
        None => {
            let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            if let Some(old) = legacy::legacy_dir(&dir) {
                // A failed copy leaves the former data where it is; the app starts with an empty store.
                if let Err(e) = legacy::migrate(&dir, &old, DB_FILE) {
                    eprintln!("hasu could not copy the data of a former version: {e:?}");
                }
            }
            guard.insert(Store::open(&dir.join(DB_FILE)).map_err(|e| format!("{e:?}"))?)
        }
    };
    f(store).map_err(|e| format!("{e:?}"))
}

// Async, so SQLite runs off the main thread and a large write cannot freeze the window.
// The webview sends them one at a time (`src/runtime/store.ts`), so their order holds.

#[tauri::command]
async fn store_load(app: AppHandle, db: tauri::State<'_, Db>) -> Result<Vec<(String, String)>, String> {
    with_store(&app, &db, |s| s.all())
}

#[tauri::command]
async fn store_set(app: AppHandle, db: tauri::State<'_, Db>, key: String, value: String) -> Result<(), String> {
    with_store(&app, &db, |s| s.set(&key, &value, now_ms()))
}

#[tauri::command]
async fn store_remove(app: AppHandle, db: tauri::State<'_, Db>, key: String) -> Result<(), String> {
    with_store(&app, &db, |s| s.remove(&key))
}

#[tauri::command]
async fn store_import(app: AppHandle, db: tauri::State<'_, Db>, entries: Vec<(String, String)>) -> Result<bool, String> {
    with_store(&app, &db, |s| s.import(&entries, now_ms()))
}

/// Whether the lotus opens or closes the panel (T29).
#[derive(Default)]
struct PanelToggle(Mutex<Toggle>);

fn toggle(app: &AppHandle) -> std::sync::MutexGuard<'_, Toggle> {
    app.state::<PanelToggle>().inner().0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// How the panel is appearing or going (T29 polish).
#[derive(Default)]
struct PanelReveal(Mutex<Reveal>);

fn reveal(app: &AppHandle) -> std::sync::MutexGuard<'_, Reveal> {
    app.state::<PanelReveal>().inner().0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn ns(w: &WebviewWindow) -> *mut std::ffi::c_void {
    w.ns_window().unwrap_or(std::ptr::null_mut())
}

/// Runs `f` on the main thread after `ms`.
fn after(app: &AppHandle, ms: u64, f: impl FnOnce(&AppHandle) + Send + 'static) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(ms));
        let h = app.clone();
        let _ = app.run_on_main_thread(move || f(&h));
    });
}

/// Dev builds only, to the terminal only (`HASU_TRACE=1 pnpm desktop`): when the panel is
/// placed, painted, faded in or out, to measure how fast it appears.
fn trace_panel(what: &str) {
    if cfg!(debug_assertions) && std::env::var_os("HASU_TRACE").is_some() {
        eprintln!("hasu panel {} {what}", now_ms() % 100_000);
    }
}

/// Brings the panel in: `placed` when it was just put, invisible, where it ends; otherwise it
/// turns back on its way out.
fn fade_in(app: &AppHandle, placed: bool) {
    let Some(w) = app.get_webview_window("main") else { return };
    #[cfg(target_os = "macos")]
    mac::enter(ns(&w), SLIDE_IN, placed);
    #[cfg(not(target_os = "macos"))]
    let _ = (w, placed);
}

/// Hasu painted a finished frame of the placed, invisible panel: fade it in.
#[tauri::command]
fn panel_painted(app: AppHandle) {
    // Decided on the main thread, in order with hiding, so a hide that came first always wins.
    let h = app.clone();
    let _ = app.run_on_main_thread(move || {
        if reveal(&h).painted() {
            trace_panel("painted: slide in");
            fade_in(&h, true);
        }
    });
}

/// The notice: how it appears and goes, what it shows, and its height in points (T31).
struct NoticeState {
    reveal: Reveal,
    message: Option<serde_json::Value>,
    height: f64,
    /// The tallest it may be on the screen it is on, in points.
    max: f64,
}

impl Default for NoticeState {
    fn default() -> Self {
        Self { reveal: Reveal::default(), message: None, height: 120.0, max: 600.0 }
    }
}

#[derive(Default)]
struct Notice(Mutex<NoticeState>);

fn notice(app: &AppHandle) -> std::sync::MutexGuard<'_, NoticeState> {
    app.state::<Notice>().inner().0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn panel_open(app: &AppHandle) -> bool {
    app.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(false))
}

/// Hasu sends the urgent message to show (T31). The notice draws it; if it is not on screen
/// yet, it goes there invisible and slides in once painted. Never over the open panel.
#[tauri::command]
fn notice_show(app: AppHandle, message: serde_json::Value) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || show_notice(&h, message));
}

fn show_notice(app: &AppHandle, message: serde_json::Value) {
    let Some(w) = app.get_webview_window("notice") else { return };
    let _ = app.emit_to("notice", NOTICE_EVENT, &message);
    notice(app).message = Some(message);
    if panel_open(app) {
        return;
    }
    // On screen from here: its two shortcuts work now (T34).
    prefs::notice_shown(app, true);
    if w.is_visible().unwrap_or(false) {
        // Resting on screen: the page draws the change (a new message, the minute); nothing moves.
        if notice(app).reveal.steady() {
            return;
        }
        let again = notice(app).reveal.again();
        if again == Again::TurnBack {
            #[cfg(target_os = "macos")]
            mac::enter(ns(&w), SLIDE_IN, false);
        }
        if again != Again::Fresh {
            return;
        }
    }
    let height = notice(app).height;
    let _ = place_notice(app, &w, height);
    #[cfg(target_os = "macos")]
    mac::float_quietly(ns(&w));
    let ticket = notice(app).reveal.stage();
    trace_panel("notice placed, invisible");
    after(app, NOTICE_WAIT_MS, move |app| {
        if notice(app).reveal.waited(ticket) {
            trace_panel("notice not painted in time: slide in");
            if let Some(w) = app.get_webview_window("notice") {
                #[cfg(target_os = "macos")]
                mac::enter(ns(&w), SLIDE_IN, true);
                let _ = w;
            }
        }
    });
}

/// The notice's card is `height` points tall: a placed, invisible notice takes that height and
/// slides in; one on screen glides to it.
#[tauri::command]
fn notice_size(app: AppHandle, height: f64) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Some(w) = h.get_webview_window("notice") else { return };
        let (height, painted, steady) = {
            let mut n = notice(&h);
            n.height = height.clamp(40.0, n.max);
            let painted = n.reveal.painted();
            (n.height, painted, n.reveal.steady())
        };
        #[cfg(target_os = "macos")]
        if painted {
            trace_panel("notice painted: slide in");
            mac::fit(ns(&w), height, 0.0);
            mac::enter(ns(&w), SLIDE_IN, true);
        } else if steady && w.is_visible().unwrap_or(false) {
            // Only while it rests on screen: a late report never pulls a leaving notice back.
            mac::fit(ns(&w), height, NOTICE_FIT);
        }
        let _ = (w, height, painted, steady);
    });
}

/// The notice was answered, sent back, or is no longer wanted: it slides out.
#[tauri::command]
fn notice_hide(app: AppHandle) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || hide_notice(&h));
}

fn hide_notice(app: &AppHandle) {
    let Some(w) = app.get_webview_window("notice") else { return };
    if !w.is_visible().unwrap_or(false) {
        return;
    }
    prefs::notice_shown(app, false);
    let ticket = notice(app).reveal.hide();
    trace_panel("notice slide out");
    #[cfg(target_os = "macos")]
    mac::leave(ns(&w), SLIDE_OUT);
    after(app, (SLIDE_OUT * 1000.0) as u64 + 20, move |app| {
        if notice(app).reveal.hidden(ticket) {
            let _ = w.hide();
            // A click on the notice made Hasu the app in front: give the keyboard back.
            #[cfg(target_os = "macos")]
            if !panel_open(app) {
                mac::give_back_focus();
            }
        }
    });
}

/// Dev builds, `HASU_NOTICE_DEMO=1` only: the notice window on its own, with made-up messages
/// and no day behind them, so its motion can be checked without touching Hasu's data. Close the
/// panel within 8 s.
#[cfg(debug_assertions)]
fn notice_demo(app: &AppHandle) {
    let card = serde_json::json!({ "id": "demo-1", "at": 942, "now": 942, "sound": false, "card": {
        "kind": "nudge", "id": "demo-n", "signal": "hyperfocus", "action": "stand",
        "why": "2 h 10 min at the computer with no break.", "evidence": "Helped 4 of 5 times.", "status": "open" } });
    let line = serde_json::json!({ "id": "demo-2", "at": 975, "now": 975, "sound": false, "text": "Leave now. School at 16:30." });
    let skipped = { let mut c = card.clone(); c["card"]["status"] = "skipped".into(); c };
    after(app, 8000, move |app| show_notice(app, card));
    after(app, 12000, move |app| show_notice(app, line));
    after(app, 16000, hide_notice);
    after(app, 16100, |app| show_notice(app, serde_json::json!({ "id": "demo-3", "at": 990, "now": 990, "sound": false, "text": "Pickup in 10 min." })));
    after(app, 20000, move |app| show_notice(app, skipped));
    after(app, 23000, hide_notice);
}

/// Dev builds, `HASU_NOTICE_E2E=1` only, on the mock Monday: the whole path with Hasu's day. A
/// test card comes as a notice and is sent back (as the notice page does); then a test line comes
/// and the panel opens over it, so it is seen there. Close the panel within 6 s.
#[cfg(debug_assertions)]
fn notice_e2e(app: &AppHandle) {
    after(app, 6000, |app| {
        let _ = app.emit_to("main", "hasu://notice-demo", "card");
    });
    after(app, 15000, |app| {
        let id = notice(app).message.as_ref().and_then(|m| m["id"].as_str().map(String::from));
        trace_panel(&format!("e2e: send back {id:?}"));
        let _ = app.emit_to("main", "hasu://notice-away", serde_json::json!({ "id": id }));
    });
    after(app, 17000, |app| {
        let _ = app.emit_to("main", "hasu://notice-demo", "line");
    });
    after(app, 26000, |app| show_panel(app, None, PAINT_WAIT_MS));
}

/// Dev builds, `HASU_PANEL_STRESS=1` only: from 6 s after launch, lotus clicks faster than the
/// panel's motion (40 to 250 ms apart) for about 10 s, as a hand can do, then it is left open.
#[cfg(debug_assertions)]
fn panel_stress(app: &AppHandle) {
    let gaps = [80u64, 150, 60, 250, 120, 40, 200, 90, 30, 170];
    let mut t = 6000;
    for i in 0..100 {
        t += gaps[i % gaps.len()];
        after(app, t, |app| {
            let Some(w) = app.get_webview_window("main") else { return };
            let visible = w.is_visible().unwrap_or(false);
            if toggle(app).click(visible, now_ms()) {
                show_panel(app, None, PAINT_WAIT_MS);
            } else {
                hide_panel(app);
            }
        });
    }
    after(app, t + 1000, |app| show_panel(app, None, PAINT_WAIT_MS));
}

/// "Hasu" on the notice: the panel opens (the notice goes, the card is in the chat).
#[tauri::command]
fn notice_open(app: AppHandle) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || show_panel(&h, None, PAINT_WAIT_MS));
}

/// What the notice shows now, for a notice page that loaded after it was sent.
#[tauri::command]
fn notice_current(app: AppHandle) -> Option<serde_json::Value> {
    notice(&app).message.clone()
}

/// Fades the panel out, then takes it off screen, unless it is opened again meanwhile.
fn hide_panel(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let ticket = reveal(app).hide();
    trace_panel("slide out");
    #[cfg(target_os = "macos")]
    mac::leave(ns(&w), SLIDE_OUT);
    after(app, (SLIDE_OUT * 1000.0) as u64 + 20, move |app| {
        if reveal(app).hidden(ticket) {
            let _ = w.hide();
        }
    });
}

/// The lotus menu's Pause or Resume item, and which one it offers.
struct PauseItem {
    item: MenuItem<tauri::Wry>,
    paused: Mutex<bool>,
}

impl PauseItem {
    fn set(&self, paused: bool) {
        *self.paused.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = paused;
        let _ = self.item.set_text(if paused { "Resume tracking" } else { "Pause tracking" });
    }

    /// A click on the item: it offers the other one at once, so a second click is never the
    /// same as the first. Returns what to ask Hasu for.
    fn flip(&self) -> &'static str {
        let mut paused = self.paused.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        *paused = !*paused;
        let _ = self.item.set_text(if *paused { "Resume tracking" } else { "Pause tracking" });
        if *paused { "pause" } else { "resume" }
    }
}

/// Hasu tells the lotus's menu whether tracking is paused, so it offers the other one.
#[tauri::command]
fn tray_paused(pause: tauri::State<PauseItem>, paused: bool) {
    pause.set(paused);
}

/// Puts the panel along the right edge of the screen the lotus is on (the main screen when
/// the lotus's place is not known), full height, with room to breathe.
fn place_panel(w: &WebviewWindow, icon: Option<Rect>) -> tauri::Result<()> {
    let Some((work, scale)) = work_area(w, icon)? else { return Ok(()) };
    let p = panel::side(PANEL_WIDTH * scale, work, scale);
    w.set_size(PhysicalSize::new(p.w, p.h))?;
    w.set_position(PhysicalPosition::new(p.x, p.y))
}

/// The work area (physical pixels) and scale of the screen the lotus is on, else the main one.
fn work_area(w: &WebviewWindow, icon: Option<Rect>) -> tauri::Result<Option<(Area, f64)>> {
    let guess = icon.map_or(PhysicalPosition::new(-1.0, -1.0), |i| i.position.to_physical::<f64>(1.0));
    let on = |m: &tauri::Monitor| {
        let (p, s) = (m.position(), m.size());
        (p.x as f64..p.x as f64 + s.width as f64).contains(&guess.x) && (p.y as f64..p.y as f64 + s.height as f64).contains(&guess.y)
    };
    let monitors = w.available_monitors()?;
    let Some(m) = monitors.iter().find(|m| on(m)).cloned().or(w.primary_monitor()?) else { return Ok(None) };
    let work = m.work_area();
    Ok(Some((Area { x: work.position.x as f64, y: work.position.y as f64, w: work.size.width as f64, h: work.size.height as f64 }, m.scale_factor())))
}

/// Puts the notice in the top right corner of the lotus's screen, `height` points tall (T31).
fn place_notice(app: &AppHandle, w: &WebviewWindow, height: f64) -> tauri::Result<()> {
    let icon = app.tray_by_id("main").and_then(|t| t.rect().ok().flatten());
    let Some((work, scale)) = work_area(w, icon)? else { return Ok(()) };
    let p = panel::corner(NOTICE_WIDTH * scale, height * scale, work, scale);
    notice(app).max = panel::side(NOTICE_WIDTH * scale, work, scale).h / scale;
    w.set_size(PhysicalSize::new(p.w, p.h))?;
    w.set_position(PhysicalPosition::new(p.x, p.y))
}

/// Shows the panel under the lotus (`icon`, or wherever the lotus is now) and gives it focus.
/// It goes on screen invisible, so WebKit paints it, and fades in once Hasu reports a painted
/// frame (`panel_painted`), or after `wait` ms at most. Still on screen (fading out): it fades
/// back in from where it is.
fn show_panel(app: &AppHandle, icon: Option<Rect>, wait: u64) {
    let Some(w) = app.get_webview_window("main") else { return };
    // The panel has the card in its chat: the notice goes.
    hide_notice(app);
    if w.is_visible().unwrap_or(false) {
        let again = reveal(app).again();
        if again != Again::Fresh {
            if again == Again::TurnBack {
                trace_panel("again: slide back in");
                fade_in(app, false);
            }
            let _ = w.set_focus();
            return;
        }
    }
    let icon = icon.or_else(|| app.tray_by_id("main").and_then(|t| t.rect().ok().flatten()));
    let _ = place_panel(&w, icon);
    #[cfg(target_os = "macos")]
    mac::conceal(ns(&w));
    let ticket = reveal(app).stage();
    trace_panel("placed, invisible");
    let _ = w.show();
    let _ = w.set_focus();
    after(app, wait, move |app| {
        if reveal(app).waited(ticket) {
            trace_panel("not painted in time: slide in");
            fade_in(app, true);
        }
    });
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Hasu", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Pause tracking", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings…", true, Some("CmdOrCtrl+,"))?;
    let quit = MenuItem::with_id(app, "quit", "Quit Hasu", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &pause, &settings, &PredefinedMenuItem::separator(app)?, &quit])?;
    app.manage(PauseItem { item: pause, paused: Mutex::new(false) });
    TrayIconBuilder::with_id("main")
        .icon(tauri::include_image!("icons/tray.png"))
        .icon_as_template(true)
        .tooltip("Hasu")
        .menu(&menu)
        // Left click opens or closes the panel; right click shows the menu.
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            // On press, not release: a press that takes focus from the open panel hides it at
            // the same moment, however long the button is held (`panel::Toggle`).
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Down, rect, .. } = event {
                let app = tray.app_handle();
                let Some(w) = app.get_webview_window("main") else { return };
                let visible = w.is_visible().unwrap_or(false);
                if toggle(app).click(visible, now_ms()) {
                    show_panel(app, Some(rect), PAINT_WAIT_MS);
                } else {
                    hide_panel(app);
                }
            }
        })
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => show_panel(app, None, PAINT_WAIT_MS),
            "pause" => {
                let _ = app.emit(TRAY_EVENT, app.state::<PauseItem>().flip());
            }
            "settings" => prefs::open(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

/// A tick on the trackpad when a card crosses the swipe line (T26). Sync: AppKit, main thread.
#[tauri::command]
fn haptic() {
    #[cfg(target_os = "macos")]
    mac::haptic();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared: Shared = Arc::default();
    tauri::Builder::default()
        .manage(shared.clone())
        .manage(Db::default())
        .manage(PanelToggle::default())
        .manage(PanelReveal::default())
        .manage(Notice::default())
        .manage(prefs::Prefs::default())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(prefs::on_shortcut).build())
        .invoke_handler(tauri::generate_handler![
            prefs::settings_get,
            prefs::settings_set,
            prefs::settings_sound,
            prefs::settings_open,
            prefs::settings_painted,
            prefs::shortcuts_hold,
            prefs::tracking_state,
            prefs::tracking_get,
            prefs::tracking_do,
            data::data_reveal,
            data::data_export,
            data::data_erase,
            data::data_erased,
            activity_now,
            store_load,
            store_set,
            store_remove,
            store_import,
            haptic,
            tray_paused,
            panel_painted,
            notice_show,
            notice_size,
            notice_hide,
            notice_open,
            notice_current
        ])
        .setup(move |app| {
            // Hasu lives in the menu bar (T29): no Dock icon, no Cmd+Tab entry.
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                if let Some(w) = app.get_webview_window("main") {
                    mac::prepare_panel(ns(&w));
                }
                if let Some(w) = app.get_webview_window("notice") {
                    mac::prepare_notice(ns(&w));
                }
                mac::start(app.handle().clone(), shared);
            }
            build_tray(app)?;
            prefs::start(app.handle());
            // Open once at launch, so starting Hasu shows it. The lotus needs a moment to get its
            // place; the page loads meanwhile, and the panel fades in once it has painted.
            after(app.handle(), 300, |app| show_panel(app, None, LAUNCH_WAIT_MS));
            after(app.handle(), prefs::PRELOAD_MS, prefs::preload);
            #[cfg(debug_assertions)]
            if std::env::var_os("HASU_NOTICE_DEMO").is_some() {
                notice_demo(app.handle());
            }
            #[cfg(debug_assertions)]
            if std::env::var_os("HASU_NOTICE_E2E").is_some() {
                notice_e2e(app.handle());
            }
            #[cfg(debug_assertions)]
            if std::env::var_os("HASU_PANEL_STRESS").is_some() {
                panel_stress(app.handle());
            }
            Ok(())
        })
        // The panel hides when you click elsewhere or press Cmd+W, so the day keeps being counted.
        // Quit from the lotus's menu.
        .on_window_event(|window, event| match event {
            // Settings closes to hidden, so it opens again at once.
            WindowEvent::CloseRequested { api, .. } if window.label() == "settings" => {
                api.prevent_close();
                prefs::close(window.app_handle());
            }
            // The notice never takes focus and has no close button: only the panel's events count.
            _ if window.label() != "main" => {}
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                hide_panel(window.app_handle());
            }
            WindowEvent::Focused(false) if window.is_visible().unwrap_or(false) => {
                toggle(window.app_handle()).blurred(now_ms());
                hide_panel(window.app_handle());
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while building Hasu")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            // Opening Hasu.app again (Finder, Spotlight) while it runs opens the panel.
            if let RunEvent::Reopen { .. } = &event {
                show_panel(app, None, PAINT_WAIT_MS);
            }
            let _ = (app, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_poisoned_lock_does_not_stop_tracking() {
        let shared: Shared = Arc::default();
        let s = shared.clone();
        let _ = std::thread::spawn(move || {
            let _held = s.lock().unwrap();
            panic!("poison the lock");
        })
        .join();
        assert!(shared.is_poisoned());
        assert!(track(&shared, Native::Activated(Some("Code".into())), 5).is_some());
        assert!(now(&shared, 6).is_some());
    }
}
