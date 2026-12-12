//! The Settings window (T34) and what it changes in the shell: opening at login, the look
//! (light, dark or as macOS), and the shortcuts that work from any app. The page is
//! `src/ui/Settings.tsx`; the settings themselves are `settings.rs`.

use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, MutexGuard};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, TitleBarStyle, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutEvent, ShortcutState};

use crate::settings::{self, KeyAction, LoginItem, Settings, Showing};
use crate::{after, hide_panel, notice, reveal, show_panel, with_store, Db, PauseItem, PAINT_WAIT_MS, TRAY_EVENT};

/// To every window: the settings changed (the panel takes the sound, the page redraws).
const SETTINGS_EVENT: &str = "hasu://settings";
/// To the Settings window: the login switch as it shows now ("on", "off", "approval",
/// "unavailable"), once macOS has answered.
const LOGIN_EVENT: &str = "hasu://settings-login";
/// To the panel: put the cursor in the message box (the Open Hasu shortcut).
const FOCUS_EVENT: &str = "hasu://focus";
/// To the notice: "do" or "back", as a tap or a swipe right.
const NOTICE_KEY_EVENT: &str = "hasu://notice-key";
/// Where the close button sits, level with the title of the page's 44 pt bar (`.settings-bar`).
/// tao places the buttons from this inset, not from their top: 20 was measured on screen.
const LIGHTS_X: f64 = 18.0;
const LIGHTS_Y: f64 = 20.0;
const WIDTH: f64 = 780.0;
const HEIGHT: f64 = 580.0;
/// Settings asked for before its page is ready waits this long at most (the panel's motion
/// rule: no delay over 120 ms).
const WINDOW_WAIT_MS: u64 = 120;
/// After launch, Settings is made hidden, so its page is ready before you ask. Late enough to
/// leave the launch to the panel.
pub(crate) const PRELOAD_MS: u64 = 1500;
/// Behind the page before it draws: `--bg` in tokens.css, dark and light.
const BG_DARK: (u8, u8, u8) = (0x12, 0x11, 0x10);
const BG_LIGHT: (u8, u8, u8) = (0xf7, 0xf5, 0xf1);

#[derive(Default)]
pub(crate) struct Prefs {
    now: Mutex<Settings>,
    /// The shortcuts registered, with what each does.
    keys: Mutex<Vec<(KeyAction, Shortcut)>>,
    /// Shortcuts macOS would not give Hasu (another app has them).
    failed: Mutex<Vec<KeyAction>>,
    /// When the Settings window shows: at once if its page is ready.
    showing: Mutex<Showing>,
    /// The login item as shown; macOS's answers come from `asks`' thread.
    login: Mutex<LoginItem>,
    /// To the one thread that asks macOS about the login item, which can take a second: on the
    /// main thread that would freeze every window.
    asks: Mutex<Option<Sender<Ask>>>,
    /// A notice is on screen: its two shortcuts are held too.
    notice_on: Mutex<bool>,
    /// A shortcut is being recorded: none are held.
    held: Mutex<bool>,
    /// The panel's tracking as it last sent it (`tracking_state`), for the Settings window.
    tracking: Mutex<Value>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn prefs(app: &AppHandle) -> &Prefs {
    app.state::<Prefs>().inner()
}

fn save(app: &AppHandle, s: &Settings) {
    let db = app.state::<Db>();
    if let Err(e) = with_store(app, &db, |st| st.set(settings::KEY, &s.to_json(), crate::now_ms())) {
        eprintln!("Hasu: could not save the settings: {e}");
    }
}

/// Off the main thread only: macOS's answer about the login item, after turning it on or off
/// when `ask` says so.
fn ask_macos(ask: Ask) -> &'static str {
    #[cfg(target_os = "macos")]
    return match ask {
        Ask::Set(on) => crate::mac::set_login(on),
        Ask::Check => crate::mac::login(),
        Ask::Keep => match crate::mac::login() {
            real if settings::register_again(true, true, real.name()) => crate::mac::set_login(true),
            real => real,
        },
    }
    .name();
    #[allow(unreachable_code)]
    {
        let _ = ask;
        "unavailable"
    }
}

/// What the login thread asks macOS.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Ask {
    /// What it has now.
    Check,
    /// At launch: what it has, registered again if it forgot (`settings::register_again`).
    Keep,
    /// Turn it on or off.
    Set(bool),
}

impl Ask {
    /// Two queued asks as one: the latest wish wins, then keeping, then a check.
    fn and(self, next: Ask) -> Ask {
        match (self, next) {
            (_, Ask::Set(_)) => next,
            (Ask::Set(_), _) => self,
            (Ask::Keep, _) | (_, Ask::Keep) => Ask::Keep,
            _ => Ask::Check,
        }
    }

    fn wish(self) -> Option<bool> {
        match self {
            Ask::Set(on) => Some(on),
            _ => None,
        }
    }
}

/// A thread that asks macOS (`ask_macos`) and hands each answer, with the wish it carried, to
/// `done`. Asks that queued up while it waited become one (`Ask::and`).
fn asker(ask_macos: impl Fn(Ask) -> &'static str + Send + 'static, done: impl Fn(&'static str, Option<bool>) + Send + 'static) -> Sender<Ask> {
    let (tx, rx) = channel::<Ask>();
    std::thread::spawn(move || {
        while let Ok(first) = rx.recv() {
            let ask = rx.try_iter().fold(first, Ask::and);
            done(ask_macos(ask), ask.wish());
        }
    });
    tx
}

/// The login thread: answers go back to the main thread.
fn login_thread(app: AppHandle) -> Sender<Ask> {
    asker(ask_macos, move |real, wish| {
        let h = app.clone();
        let _ = app.run_on_main_thread(move || answered(&h, real, wish));
    })
}

/// Asks macOS about the login item. Returns at once.
/// A thread that ended (it never should) is started again.
fn ask(app: &AppHandle, ask: Ask) {
    let mut asks = lock(&prefs(app).asks);
    let Some(tx) = asks.as_ref() else { return };
    if tx.send(ask).is_err() {
        eprintln!("Hasu: the login item's thread ended; starting it again");
        let tx = login_thread(app.clone());
        let _ = tx.send(ask);
        *asks = Some(tx);
    }
}

/// Main thread: macOS answered. The stored switch follows once nothing else is asked.
fn answered(app: &AppHandle, real: &'static str, asked: Option<bool>) {
    let (shown, result) = {
        let mut item = lock(&prefs(app).login);
        item.answered(real, asked);
        (item.shown(), item.settled().then(|| item.real()).flatten())
    };
    if result.is_some() {
        let before = lock(&prefs(app).now).clone();
        let mut s = before.clone();
        settings::login_answer(&mut s, asked, result);
        if s != before {
            *lock(&prefs(app).now) = s.clone();
            save(app, &s);
            let _ = app.emit(SETTINGS_EVENT, s.to_value());
        }
    }
    let _ = app.emit_to("settings", LOGIN_EVENT, shown);
}

/// At launch, from `setup`: the saved settings, the look and the shortcuts. The first start of
/// the installed app turns opening at login on (the default); after that macOS has the say.
pub(crate) fn start(app: &AppHandle) {
    let db = app.state::<Db>();
    let raw = with_store(app, &db, |st| st.all()).ok().and_then(|all| all.into_iter().find(|(k, _)| k == settings::KEY).map(|(_, v)| v));
    let s = Settings::from_json(raw.as_deref());
    if raw.is_none() {
        save(app, &s);
    }
    app.set_theme(s.theme);
    full_screen(app, s.over_full_screen);
    *lock(&prefs(app).now) = s.clone();
    register(app, &s);
    *lock(&prefs(app).asks) = Some(login_thread(app.clone()));
    if !s.login_asked {
        lock(&prefs(app).login).asking(s.login);
        ask(app, Ask::Set(s.login));
    } else if s.login {
        ask(app, Ask::Keep);
    } else {
        ask(app, Ask::Check);
    }
}

/// Main thread: notices over a full-screen app, or not (T35).
fn full_screen(app: &AppHandle, on: bool) {
    #[cfg(target_os = "macos")]
    if let Some(w) = app.get_webview_window("notice") {
        crate::mac::notice_over_full_screen(crate::ns(&w), on);
    }
    let _ = (app, on);
}

/// Registers the shortcuts afresh. Returns the ones macOS would not give Hasu.
fn register(app: &AppHandle, s: &Settings) -> Vec<KeyAction> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut ok = Vec::new();
    let mut failed = Vec::new();
    if *lock(&prefs(app).held) {
        lock(&prefs(app).keys).clear();
        return Vec::new();
    }
    let notice_on = *lock(&prefs(app).notice_on);
    for (action, shortcut) in settings::wanted(&s.keys, notice_on) {
        match gs.register(shortcut) {
            Ok(()) => ok.push((action, shortcut)),
            Err(e) => {
                eprintln!("Hasu: the shortcut for {} is taken: {e}", settings::name_of(action));
                failed.push(action);
            }
        }
    }
    *lock(&prefs(app).keys) = ok;
    *lock(&prefs(app).failed) = failed.clone();
    failed
}

/// The notice came on screen or left it (`lib.rs`): its shortcuts are held only meanwhile.
pub(crate) fn notice_shown(app: &AppHandle, on: bool) {
    let changed = std::mem::replace(&mut *lock(&prefs(app).notice_on), on) != on;
    if changed {
        let s = lock(&prefs(app).now).clone();
        register(app, &s);
    }
}

/// The global-shortcut plugin's handler: what a shortcut of Hasu's does, on key down.
pub(crate) fn on_shortcut(app: &AppHandle, shortcut: &Shortcut, event: ShortcutEvent) {
    if event.state() != ShortcutState::Pressed {
        return;
    }
    let Some(action) = settings::action_of(&lock(&prefs(app).keys), shortcut.id()) else { return };
    let h = app.clone();
    let _ = app.run_on_main_thread(move || act(&h, action));
}

fn act(app: &AppHandle, action: KeyAction) {
    match action {
        KeyAction::Open => {
            let open = app.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(false));
            if open && reveal(app).steady() {
                hide_panel(app);
            } else {
                show_panel(app, None, PAINT_WAIT_MS);
                let _ = app.emit_to("main", FOCUS_EVENT, ());
            }
        }
        KeyAction::Pause => {
            let _ = app.emit(TRAY_EVENT, app.state::<PauseItem>().flip());
        }
        KeyAction::NoticeDo | KeyAction::NoticeBack => {
            let on_screen = notice(app).message.is_some() && app.get_webview_window("notice").is_some_and(|w| w.is_visible().unwrap_or(false));
            if on_screen {
                let _ = app.emit_to("notice", NOTICE_KEY_EVENT, if action == KeyAction::NoticeDo { "do" } else { "back" });
            }
        }
    }
}

fn reply(app: &AppHandle, s: &Settings) -> Value {
    let failed: Vec<&str> = lock(&prefs(app).failed).iter().map(|a| settings::name_of(*a)).collect();
    json!({ "settings": s.to_value(), "version": app.package_info().version.to_string(), "login": lock(&prefs(app).login).shown(), "failed": failed })
}

/// What the Settings window shows, at once. The login item is checked again meanwhile (it may
/// have been approved in System Settings); its answer comes as `LOGIN_EVENT`.
#[tauri::command]
pub(crate) fn settings_get(app: AppHandle) -> Value {
    ask(&app, Ask::Check);
    let s = lock(&prefs(&app).now).clone();
    reply(&app, &s)
}

/// A change from the Settings window: saved, applied, and told to every window, at once. The
/// login switch comes apart (`login`, only when you flipped it), so a page a moment behind
/// macOS never sends it back; it is asked of macOS on its own thread, and the answer comes as
/// `LOGIN_EVENT`.
#[tauri::command]
pub(crate) fn settings_set(app: AppHandle, settings: Value, login: Option<bool>) -> Value {
    let before = lock(&prefs(&app).now).clone();
    let mut s = Settings::from_value(&settings);
    s.login = before.login;
    s.login_asked = before.login_asked;
    if let Some(on) = login {
        s.login = on;
        // Asked of macOS whenever the switch differs from what macOS has, not from what was stored.
        let flip = lock(&prefs(&app).login).flip(on);
        if let Some(on) = flip {
            ask(&app, Ask::Set(on));
        }
    }
    // A save ends a recording: the new keys are registered now, so a taken one is named.
    *lock(&prefs(&app).held) = false;
    if s.theme != before.theme {
        app.set_theme(s.theme);
    }
    if s.keys != before.keys {
        register(&app, &s);
    }
    if s.over_full_screen != before.over_full_screen {
        full_screen(&app, s.over_full_screen);
    }
    *lock(&prefs(&app).now) = s.clone();
    save(&app, &s);
    let _ = app.emit(SETTINGS_EVENT, s.to_value());
    reply(&app, &s)
}

/// The panel's sound changed (said in chat, or at its start): the Settings window follows.
#[tauri::command]
pub(crate) fn settings_sound(app: AppHandle, on: bool) {
    let s = {
        let mut now = lock(&prefs(&app).now);
        if now.sound == on {
            return;
        }
        now.sound = on;
        now.clone()
    };
    save(&app, &s);
    let _ = app.emit_to("settings", SETTINGS_EVENT, s.to_value());
}

/// The panel → the Settings window: tracking (paused, since, private apps, your rules, apps
/// seen today). The panel owns it, so chat and the window agree (T35).
const TRACKING_EVENT: &str = "hasu://tracking";
/// The Settings window → the panel: a rule for an app, or forget it.
const TRACKING_DO_EVENT: &str = "hasu://tracking-do";

/// Where a tracking change from the window goes.
#[derive(Debug, PartialEq)]
enum Route {
    /// Pause or resume: as the lotus's menu does.
    Tray(&'static str),
    /// An app's rule: the panel, as saying it in chat does.
    Panel,
}

fn route(act: &Value) -> Option<Route> {
    match act["t"].as_str()? {
        "pause" => Some(Route::Tray("pause")),
        "resume" => Some(Route::Tray("resume")),
        "kind" | "forget" => Some(Route::Panel),
        _ => None,
    }
}

/// The panel's tracking changed: kept for the window, and told to it.
#[tauri::command]
pub(crate) fn tracking_state(app: AppHandle, state: Value) {
    *lock(&prefs(&app).tracking) = state.clone();
    let _ = app.emit_to("settings", TRACKING_EVENT, state);
}

/// The panel's tracking as last sent; null before it has.
#[tauri::command]
pub(crate) fn tracking_get(app: AppHandle) -> Value {
    lock(&prefs(&app).tracking).clone()
}

/// A change from the Settings window, sent where the lotus or chat would send it.
#[tauri::command]
pub(crate) fn tracking_do(app: AppHandle, act: Value) {
    match route(&act) {
        Some(Route::Tray(t)) => {
            app.state::<PauseItem>().set(t == "pause");
            let _ = app.emit_to("main", TRAY_EVENT, t);
        }
        Some(Route::Panel) => {
            let _ = app.emit_to("main", TRACKING_DO_EVENT, act);
        }
        None => {}
    }
}

/// While a shortcut is being recorded, none of Hasu's work, so pressing one records it.
#[tauri::command]
pub(crate) fn shortcuts_hold(app: AppHandle, hold: bool) {
    *lock(&prefs(&app).held) = hold;
    if hold {
        let _ = app.global_shortcut().unregister_all();
        lock(&prefs(&app).keys).clear();
    } else {
        let s = lock(&prefs(&app).now).clone();
        register(&app, &s);
    }
}

#[tauri::command]
pub(crate) fn settings_open(app: AppHandle) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || open(&h));
}

/// The Settings page has drawn its rows (values or placeholders): from now on it shows at once.
#[tauri::command]
pub(crate) fn settings_painted(app: AppHandle) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || {
        if lock(&prefs(&h).showing).painted() {
            show(&h);
        }
    });
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// From `setup`, a moment after launch: the Settings window, hidden, so it opens at once.
pub(crate) fn preload(app: &AppHandle) {
    make(app);
}

/// Lotus menu, ⌘, in the panel, or "settings" in chat. It shows at once once its page is
/// ready (made hidden at launch); only in the first moments after launch does it wait, 120 ms
/// at most. Main thread.
pub(crate) fn open(app: &AppHandle) {
    // The app you are in, to give the keyboard back to when Settings closes.
    #[cfg(target_os = "macos")]
    crate::mac::remember_front();
    if !make(app) {
        return;
    }
    if lock(&prefs(app).showing).open() {
        show(app);
    } else {
        after(app, WINDOW_WAIT_MS, |app| {
            if lock(&prefs(app).showing).waited() {
                show(app);
            }
        });
    }
}

/// The Settings window, hidden, made once. False if it could not be made.
fn make(app: &AppHandle) -> bool {
    if app.get_webview_window("settings").is_some() {
        return true;
    }
    let dark = match lock(&prefs(app).now).theme {
        Some(t) => t == tauri::Theme::Dark,
        None => app.get_webview_window("main").and_then(|w| w.theme().ok()).is_none_or(|t| t == tauri::Theme::Dark),
    };
    let (r, g, b) = if dark { BG_DARK } else { BG_LIGHT };
    let made = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("index.html".into()))
        .background_color(tauri::window::Color(r, g, b, 255))
        // Hidden, its page must still load and report (as the panel and the notice do).
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .title("Settings")
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .visible(false)
        .center()
        .title_bar_style(TitleBarStyle::Overlay)
        .hidden_title(true)
        // Close, minimize and zoom centred in the page's 44 pt bar, level with its title.
        .traffic_light_position(tauri::LogicalPosition::new(LIGHTS_X, LIGHTS_Y))
        .build();
    if let Err(e) = made {
        eprintln!("Hasu: could not open Settings: {e}");
        return false;
    }
    true
}

/// Closing Settings (its button or ⌘W) hides it, and the app you were in gets the keyboard back.
pub(crate) fn close(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.hide();
    }
    // Closed while recording a shortcut: they all work again.
    if *lock(&prefs(app).held) {
        shortcuts_hold(app.clone(), false);
    }
    #[cfg(target_os = "macos")]
    if !crate::panel_open(app) {
        crate::mac::give_back_focus();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_login_thread_asks_macos_off_the_caller_and_folds_what_queued_meanwhile() {
        use std::time::Duration;
        let wait = Duration::from_secs(2);
        // macOS answers only when the gate opens, as `SMAppService` can take a second.
        let (gate, opens) = channel::<()>();
        let (asked_tx, asked) = channel::<Ask>();
        let (done_tx, done) = channel::<(&'static str, Option<bool>)>();
        let tx = asker(
            move |a| {
                asked_tx.send(a).unwrap();
                opens.recv().unwrap();
                "on"
            },
            move |real, wish| done_tx.send((real, wish)).unwrap(),
        );
        tx.send(Ask::Keep).unwrap();
        assert_eq!(asked.recv_timeout(wait).unwrap(), Ask::Keep);
        // macOS is still busy, and the caller is not held: three more asks queue.
        for a in [Ask::Set(true), Ask::Check, Ask::Set(false)] {
            tx.send(a).unwrap();
        }
        gate.send(()).unwrap();
        assert_eq!(done.recv_timeout(wait).unwrap(), ("on", None));
        // The three are asked as one: the latest wish.
        assert_eq!(asked.recv_timeout(wait).unwrap(), Ask::Set(false));
        gate.send(()).unwrap();
        assert_eq!(done.recv_timeout(wait).unwrap(), ("on", Some(false)));
        assert!(asked.recv_timeout(Duration::from_millis(100)).is_err(), "nothing else is asked");
    }

    #[test]
    fn a_tracking_change_goes_where_the_lotus_or_chat_would_send_it() {
        use serde_json::json;
        assert_eq!(route(&json!({"t":"pause"})), Some(Route::Tray("pause")));
        assert_eq!(route(&json!({"t":"resume"})), Some(Route::Tray("resume")));
        assert_eq!(route(&json!({"t":"kind","app":"Figma","kind":"design"})), Some(Route::Panel));
        assert_eq!(route(&json!({"t":"forget","app":"Figma"})), Some(Route::Panel));
        assert_eq!(route(&json!({"t":"erase"})), None);
        assert_eq!(route(&json!("pause")), None);
    }

    #[test]
    fn queued_asks_become_one() {
        let fold = |asks: &[Ask]| asks.iter().copied().reduce(Ask::and).unwrap();
        assert_eq!(fold(&[Ask::Set(true), Ask::Check, Ask::Set(false)]), Ask::Set(false));
        assert_eq!(fold(&[Ask::Set(true), Ask::Check, Ask::Keep]), Ask::Set(true));
        assert_eq!(fold(&[Ask::Check, Ask::Keep, Ask::Check]), Ask::Keep);
        assert_eq!(fold(&[Ask::Check, Ask::Check]), Ask::Check);
    }

    #[test]
    fn the_window_background_is_hasus_background() {
        let tokens = include_str!("../../src/styles/tokens.css");
        let hex = |(r, g, b): (u8, u8, u8)| format!("--bg: #{r:02x}{g:02x}{b:02x};");
        assert!(tokens.contains(&hex(BG_DARK)), "dark --bg changed in tokens.css");
        assert!(tokens.contains(&hex(BG_LIGHT)), "light --bg changed in tokens.css");
    }
}
