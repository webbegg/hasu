//! Hasu's settings (T34), as the Settings window saves them under `hasu.settings`: open at
//! login, sounds, the look, and four shortcuts that work from any app. The same JSON as
//! `src/domain/settings.ts`; a field that is missing or wrong falls back to its default.

use serde_json::{json, Value};
use tauri::Theme;
use tauri_plugin_global_shortcut::{Modifiers, Shortcut};

/// The key in the store (`store.rs`), shared with the page.
pub const KEY: &str = "hasu.settings";

/// What a shortcut does.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeyAction {
    /// Show or hide the panel, with the cursor in the message box.
    Open,
    /// Pause or resume tracking, as the lotus's menu does.
    Pause,
    /// The notice on screen: its first action, as a tap on it.
    NoticeDo,
    /// The notice on screen goes back to Hasu, as a swipe right.
    NoticeBack,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Keys {
    pub open: Option<String>,
    pub pause: Option<String>,
    pub notice_do: Option<String>,
    pub notice_back: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Settings {
    pub login: bool,
    /// Opening at login was set once, in the installed app: from then on macOS has the say
    /// (you may turn it off in System Settings). The page does not know this field.
    pub login_asked: bool,
    pub sound: bool,
    /// None follows macOS.
    pub theme: Option<Theme>,
    pub keys: Keys,
    /// Urgent cards come as a notice ("urgent"), or none do ("off"). The panel applies it (T35).
    pub notices_on: bool,
    /// The kinds of notice that are off (T39): "leave", "breaks", "dayEnd". The panel applies it.
    pub notices_off: Vec<&'static str>,
    /// The notice shows over a full-screen app. The shell applies it (`mac::notice_spaces`).
    pub over_full_screen: bool,
    /// Minutes with no break before Hasu asks you to stand, 30 to 300. The panel applies it.
    pub break_after: u32,
    /// When work ends, HH:MM. The panel applies it.
    pub work_end: String,
    /// Your day (T36): workdays, openAt, closeAt, pickup and habits, as the page sends them.
    /// The panel applies them; the shell keeps the well-formed ones, and the page's defaults
    /// stand for the rest.
    pub day: serde_json::Map<String, Value>,
}

impl Default for Settings {
    fn default() -> Self {
        let key = |s: &str| Some(s.to_string());
        Settings {
            login: true,
            login_asked: false,
            sound: true,
            theme: None,
            keys: Keys { open: key("Alt+Space"), pause: key("Control+Alt+KeyP"), notice_do: key("Control+Alt+Enter"), notice_back: key("Control+Alt+ArrowRight") },
            notices_on: true,
            notices_off: Vec::new(),
            over_full_screen: true,
            break_after: 120,
            work_end: "18:00".into(),
            day: serde_json::Map::new(),
        }
    }
}

/// The kinds of notice, in the page's order (`NOTICE_KINDS` in src/domain/settings.ts).
const NOTICE_KINDS: [&str; 3] = ["leave", "breaks", "dayEnd"];

/// The JSON names of the shortcuts, as in the page.
const NAMES: [(KeyAction, &str); 4] = [(KeyAction::Open, "open"), (KeyAction::Pause, "pause"), (KeyAction::NoticeDo, "noticeDo"), (KeyAction::NoticeBack, "noticeBack")];

impl Keys {
    fn get(&self, a: KeyAction) -> &Option<String> {
        match a {
            KeyAction::Open => &self.open,
            KeyAction::Pause => &self.pause,
            KeyAction::NoticeDo => &self.notice_do,
            KeyAction::NoticeBack => &self.notice_back,
        }
    }

    fn get_mut(&mut self, a: KeyAction) -> &mut Option<String> {
        match a {
            KeyAction::Open => &mut self.open,
            KeyAction::Pause => &mut self.pause,
            KeyAction::NoticeDo => &mut self.notice_do,
            KeyAction::NoticeBack => &mut self.notice_back,
        }
    }
}

impl Settings {
    /// From the store's JSON, each field falling back to its default when missing or wrong.
    pub fn from_json(raw: Option<&str>) -> Settings {
        Settings::from_value(&raw.and_then(|r| serde_json::from_str(r).ok()).unwrap_or(Value::Null))
    }

    /// From what the page sends, as `from_json`.
    pub fn from_value(v: &Value) -> Settings {
        let mut s = Settings::default();
        if let Some(b) = v["login"].as_bool() {
            s.login = b;
        }
        s.login_asked = v["loginAsked"].as_bool().unwrap_or(false);
        if let Some(b) = v["sound"].as_bool() {
            s.sound = b;
        }
        s.theme = match v["theme"].as_str() {
            Some("dark") => Some(Theme::Dark),
            Some("light") => Some(Theme::Light),
            _ => None,
        };
        for (action, name) in NAMES {
            match v["keys"].get(name) {
                Some(Value::Null) => *s.keys.get_mut(action) = None,
                Some(Value::String(k)) if shortcut(k).is_some() => *s.keys.get_mut(action) = Some(k.clone()),
                _ => {}
            }
        }
        match v["notices"].as_str() {
            Some("off") => s.notices_on = false,
            Some("urgent") => s.notices_on = true,
            _ => {}
        }
        if let Some(off) = v["noticesOff"].as_array() {
            s.notices_off = NOTICE_KINDS.into_iter().filter(|k| off.iter().any(|o| o.as_str() == Some(k))).collect();
        }
        if let Some(b) = v["overFullScreen"].as_bool() {
            s.over_full_screen = b;
        }
        if let Some(n) = v["breakAfter"].as_u64().filter(|n| (30..=300).contains(n)) {
            s.break_after = n as u32;
        }
        if let Some(t) = v["workEnd"].as_str().filter(|t| hhmm(t)) {
            s.work_end = t.to_string();
        }
        s.day = day(v);
        s
    }

    pub fn to_value(&self) -> Value {
        let theme = match self.theme {
            Some(Theme::Dark) => "dark",
            Some(Theme::Light) => "light",
            _ => "system",
        };
        let mut keys = serde_json::Map::new();
        for (action, name) in NAMES {
            keys.insert(name.into(), self.keys.get(action).clone().map_or(Value::Null, Value::String));
        }
        let mut v = json!({
            "login": self.login,
            "loginAsked": self.login_asked,
            "sound": self.sound,
            "theme": theme,
            "keys": keys,
            "notices": if self.notices_on { "urgent" } else { "off" },
            "noticesOff": self.notices_off,
            "overFullScreen": self.over_full_screen,
            "breakAfter": self.break_after,
            "workEnd": self.work_end,
        });
        if let Some(o) = v.as_object_mut() {
            o.extend(self.day.clone());
        }
        v
    }

    pub fn to_json(&self) -> String {
        self.to_value().to_string()
    }
}

/// At most this many habits (the page's `HABITS_MAX`).
const HABITS_MAX: usize = 12;

/// The well-formed fields of your day (T36). The page checks each time against its choices.
fn day(v: &Value) -> serde_json::Map<String, Value> {
    let mut out = serde_json::Map::new();
    if let Some(days) = v["workdays"].as_array().filter(|a| a.iter().all(|d| d.as_u64().is_some_and(|d| d <= 6))) {
        out.insert("workdays".into(), Value::Array(days.clone()));
    }
    for k in ["openAt", "closeAt", "pickup"] {
        if let Some(t) = v[k].as_str().filter(|t| hhmm(t)) {
            out.insert(k.into(), t.into());
        }
    }
    if let Some(list) = v["habits"].as_array() {
        let ok = |h: &&Value| {
            h["id"].as_str().is_some_and(|i| !i.is_empty() && i.len() <= 40)
                && h["label"].as_str().is_some_and(|l| !l.trim().is_empty() && l.chars().count() <= 40)
                && matches!(h["unit"].as_str(), Some("count" | "min"))
        };
        let habits: Vec<Value> = list.iter().filter(ok).take(HABITS_MAX).map(|h| json!({"id": h["id"], "label": h["label"], "unit": h["unit"]})).collect();
        out.insert("habits".into(), Value::Array(habits));
    }
    out
}

/// A time of day as HH:MM, 00:00 to 23:59.
fn hhmm(t: &str) -> bool {
    let b = t.as_bytes();
    b.len() == 5 && b[2] == b':' && b.iter().enumerate().all(|(i, c)| i == 2 || c.is_ascii_digit()) && t[..2] < *"24" && t[3..] < *"60"
}

/// A shortcut Hasu registers: it needs Control, Option or Command, so it never takes a plain
/// key from every app.
pub fn shortcut(accel: &str) -> Option<Shortcut> {
    let s: Shortcut = accel.parse().ok()?;
    s.mods.intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER).then_some(s)
}

/// The shortcuts to register, with what each does. None set or unreadable ones are left out.
pub fn shortcuts(keys: &Keys) -> Vec<(KeyAction, Shortcut)> {
    NAMES.iter().filter_map(|(a, _)| keys.get(*a).as_deref().and_then(shortcut).map(|s| (*a, s))).collect()
}

/// The shortcuts to hold now. The notice's two only while a notice is on screen: the rest of
/// the time those keys belong to other apps.
pub fn wanted(keys: &Keys, notice_on: bool) -> Vec<(KeyAction, Shortcut)> {
    shortcuts(keys).into_iter().filter(|(a, _)| notice_on || !matches!(a, KeyAction::NoticeDo | KeyAction::NoticeBack)).collect()
}

/// The first start: opening at login was asked of macOS (`result`: on afterwards, or None when
/// this is not the installed app). It counts as asked once macOS has what you want.
pub fn first_login(s: &mut Settings, result: Option<bool>) {
    if result == Some(s.login) {
        s.login_asked = true;
    }
}

/// macOS answered about the login item: `asked` is what Hasu asked for (None for a check),
/// `result` whether macOS has it on now (None outside the installed app). Until macOS first
/// takes the wish (`first_login`) the wish stays; after that macOS has the say.
pub fn login_answer(s: &mut Settings, asked: Option<bool>, result: Option<bool>) {
    let Some(real) = result else { return };
    if !s.login_asked {
        if asked.is_some() {
            first_login(s, result);
        }
        return;
    }
    s.login = real;
}

/// At launch: macOS has no login item for Hasu at all ("off": not registered) though you
/// want one. It forgets it when the app's signature changes, as an ad-hoc one does with each
/// build. Turned off in System Settings is "approval" instead, and left alone.
pub fn register_again(wish: bool, asked: bool, real: &str) -> bool {
    wish && asked && real == "off"
}

/// The switch in Settings: what to ask macOS for, if anything. `real` is whether macOS has
/// Hasu opening at login now (None when this is not the installed app).
pub fn login_change(wanted: bool, real: Option<bool>) -> Option<bool> {
    real.filter(|r| *r != wanted).map(|_| wanted)
}

/// Hasu's login item as Settings shows it. macOS can take a second to answer about it, so it
/// is asked off the main thread; meanwhile the switch shows what you asked for.
#[derive(Debug)]
pub struct LoginItem {
    /// macOS's last answer: "on", "off", "approval" or "unavailable".
    real: &'static str,
    /// Asked of macOS, not answered yet: the latest wish.
    pending: Option<bool>,
}

impl Default for LoginItem {
    fn default() -> Self {
        LoginItem { real: "unavailable", pending: None }
    }
}

impl LoginItem {
    /// Whether macOS has Hasu opening at login (waiting for approval counts); None outside the
    /// installed app.
    pub fn real(&self) -> Option<bool> {
        match self.real {
            "unavailable" => None,
            r => Some(r != "off"),
        }
    }

    pub fn shown(&self) -> &'static str {
        match self.pending {
            Some(true) if self.real == "approval" => "approval",
            Some(true) => "on",
            Some(false) => "off",
            None => self.real,
        }
    }

    /// The switch flipped: what to ask macOS for, if anything.
    pub fn flip(&mut self, on: bool) -> Option<bool> {
        // While an ask waits (the first start's too), the latest wish is always asked.
        let ask = if self.pending.is_some() { Some(on) } else { login_change(on, self.real()) };
        if ask.is_some() {
            self.pending = ask;
        }
        ask
    }

    /// Nothing asked of macOS waits for an answer.
    pub fn settled(&self) -> bool {
        self.pending.is_none()
    }

    /// Asked at the first start, whatever macOS had.
    pub fn asking(&mut self, on: bool) {
        self.pending = Some(on);
    }

    /// macOS answered: `asked` is the wish it answered (None for a plain check).
    pub fn answered(&mut self, real: &'static str, asked: Option<bool>) {
        self.real = real;
        if asked.is_some() && asked == self.pending {
            self.pending = None;
        }
    }
}

/// When the Settings window shows. It is made hidden at launch, so its page is ready before
/// you ask; asked earlier, it shows when the page is ready or after a short wait at most.
#[derive(Debug, Default)]
pub struct Showing {
    ready: bool,
    wanted: bool,
}

impl Showing {
    /// You asked for it: true to show it now.
    pub fn open(&mut self) -> bool {
        self.wanted = !self.ready;
        self.ready
    }
    /// Its page is drawn: true to show it now.
    pub fn painted(&mut self) -> bool {
        self.ready = true;
        std::mem::take(&mut self.wanted)
    }
    /// The short wait ended: true to show it now, drawn or not.
    pub fn waited(&mut self) -> bool {
        std::mem::take(&mut self.wanted)
    }
}

/// What the shortcut with this id does.
pub fn action_of(list: &[(KeyAction, Shortcut)], id: u32) -> Option<KeyAction> {
    list.iter().find(|(_, s)| s.id() == id).map(|(a, _)| *a)
}

/// The page's name for an action, to say which shortcut could not be registered.
pub fn name_of(a: KeyAction) -> &'static str {
    NAMES.iter().find(|(x, _)| *x == a).map_or("", |(_, n)| n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_or_broken_settings_are_the_defaults() {
        assert_eq!(Settings::from_json(None), Settings::default());
        assert_eq!(Settings::from_json(Some("not json")), Settings::default());
        let d = Settings::default();
        assert!(d.login && d.sound);
        assert_eq!(d.theme, None);
        assert_eq!(d.keys.open.as_deref(), Some("Alt+Space"));
        assert_eq!(d.keys.pause.as_deref(), Some("Control+Alt+KeyP"));
        assert_eq!(d.keys.notice_do.as_deref(), Some("Control+Alt+Enter"));
        assert_eq!(d.keys.notice_back.as_deref(), Some("Control+Alt+ArrowRight"));
    }

    #[test]
    fn each_field_falls_back_on_its_own() {
        let s = Settings::from_json(Some(r#"{"login":false,"theme":"light","sound":"x","keys":{"open":null,"pause":7,"noticeDo":"Alt+Banana"}}"#));
        assert!(!s.login);
        assert!(s.sound);
        assert_eq!(s.theme, Some(tauri::Theme::Light));
        assert_eq!(s.keys.open, None);
        assert_eq!(s.keys.pause.as_deref(), Some("Control+Alt+KeyP"));
        assert_eq!(s.keys.notice_do.as_deref(), Some("Control+Alt+Enter"));
    }

    #[test]
    fn the_notice_settings_keep_through_the_shell() {
        // The shell saves what the page sends: a field it did not know would be lost (T35).
        let d = Settings::default();
        assert!(d.notices_on && d.over_full_screen);
        assert_eq!((d.break_after, d.work_end.as_str()), (120, "18:00"));
        let v = json!({"notices":"off","overFullScreen":false,"breakAfter":90,"workEnd":"17:30"});
        let s = Settings::from_value(&v);
        assert!(!s.notices_on && !s.over_full_screen);
        assert_eq!((s.break_after, s.work_end.as_str()), (90, "17:30"));
        let back = s.to_value();
        for k in ["notices", "overFullScreen", "breakAfter", "workEnd"] {
            assert_eq!(back[k], v[k], "{k}");
        }
        // Wrong ones fall back, as in the page.
        let bad = Settings::from_value(&json!({"notices":"all","overFullScreen":1,"breakAfter":10,"workEnd":"25:00"}));
        assert!(bad.notices_on && bad.over_full_screen);
        assert_eq!((bad.break_after, bad.work_end.as_str()), (120, "18:00"));
        assert_eq!(Settings::from_value(&json!({"breakAfter":90.5,"workEnd":"7:00"})).break_after, 120);
        assert_eq!(Settings::from_value(&json!({"workEnd":"7:00"})).work_end, "18:00");
    }

    #[test]
    fn the_kinds_of_notice_turned_off_keep_through_the_shell() {
        // T39: none off by default; known kinds only, once each, in the page's order.
        assert_eq!(Settings::default().to_value()["noticesOff"], json!([]));
        let s = Settings::from_value(&json!({"noticesOff":["dayEnd","leave","dayEnd","all",3]}));
        assert_eq!(s.to_value()["noticesOff"], json!(["leave", "dayEnd"]));
        assert_eq!(Settings::from_value(&json!({"noticesOff":"breaks"})).to_value()["noticesOff"], json!([]));
        let v = json!({"noticesOff":["breaks"]});
        assert_eq!(Settings::from_value(&Settings::from_value(&v).to_value()).to_value()["noticesOff"], v["noticesOff"]);
    }

    #[test]
    fn your_day_keeps_through_the_shell() {
        // The panel applies these (T36); the shell keeps what is well formed, and leaves out the
        // rest, so the page uses its default.
        assert!(Settings::default().to_value().get("workdays").is_none());
        let v = json!({"workdays":[1,3,5],"openAt":"06:30","closeAt":"22:00","pickup":"17:15","habits":[{"id":"tea","label":"Tea","unit":"count"}]});
        let back = Settings::from_value(&v).to_value();
        for k in ["workdays", "openAt", "closeAt", "pickup", "habits"] {
            assert_eq!(back[k], v[k], "{k}");
        }
        let bad = Settings::from_value(&json!({"workdays":[1,9],"openAt":"6:30","closeAt":7,"pickup":"25:00","habits":[{"id":"tea","label":"Tea","unit":"cups"}]})).to_value();
        for k in ["workdays", "openAt", "closeAt", "pickup"] {
            assert!(bad.get(k).is_none(), "{k}");
        }
        assert_eq!(bad["habits"], json!([]));
        // No habits at all is a choice, and at most 12 are kept.
        assert_eq!(Settings::from_value(&json!({"habits":[]})).to_value()["habits"], json!([]));
        let many: Vec<Value> = (0..20).map(|i| json!({"id":format!("h{i}"),"label":"H","unit":"min"})).collect();
        assert_eq!(Settings::from_value(&json!({ "habits": many })).to_value()["habits"].as_array().map(Vec::len), Some(12));
    }

    #[test]
    fn every_default_shortcut_registers_and_maps_back_to_its_action() {
        let list = shortcuts(&Settings::default().keys);
        assert_eq!(list.len(), 4);
        for (action, shortcut) in &list {
            assert_eq!(action_of(&list, shortcut.id()), Some(*action));
        }
        assert_eq!(action_of(&list, 12345), None);
    }

    #[test]
    fn the_notice_keys_are_taken_only_while_a_notice_is_on_screen() {
        let keys = Settings::default().keys;
        let actions = |on| wanted(&keys, on).into_iter().map(|(a, _)| a).collect::<Vec<_>>();
        // ⌃⌥→ and ⌃⌥↩ belong to other apps (window managers) the rest of the time.
        assert_eq!(actions(false), vec![KeyAction::Open, KeyAction::Pause]);
        assert_eq!(actions(true), vec![KeyAction::Open, KeyAction::Pause, KeyAction::NoticeDo, KeyAction::NoticeBack]);
    }

    #[test]
    fn the_login_switch_shows_what_you_asked_for_until_macos_answers() {
        let mut item = LoginItem::default();
        assert_eq!(item.shown(), "unavailable");
        item.answered("off", None);
        assert_eq!(item.shown(), "off");
        // Flipped on: asked of macOS off the main thread, shown on at once.
        assert_eq!(item.flip(true), Some(true));
        assert_eq!(item.shown(), "on");
        // Flipped back before macOS answered: the latest wish is asked and shown.
        assert_eq!(item.flip(false), Some(false));
        assert_eq!(item.shown(), "off");
        // The answer to the first ask does not undo the second.
        item.answered("on", Some(true));
        assert_eq!(item.shown(), "off");
        item.answered("off", Some(false));
        assert_eq!(item.shown(), "off");
        // Already as macOS has it: nothing to ask.
        assert_eq!(item.flip(false), None);
        // Waiting for approval stays named so.
        item.answered("approval", None);
        assert_eq!(item.flip(true), None);
        assert_eq!(item.shown(), "approval");
        // At the first start, before macOS's first answer: a flip is still asked.
        let mut first = LoginItem::default();
        first.asking(true);
        assert_eq!(first.flip(false), Some(false));
        assert_eq!(first.shown(), "off");
        // Not the installed app: never asked.
        item.answered("unavailable", None);
        assert_eq!(item.flip(true), None);
        assert_eq!(item.shown(), "unavailable");
    }

    #[test]
    fn a_login_item_macos_forgot_is_registered_again() {
        // A new build (an ad-hoc signature changes with each) is not registered at all.
        assert!(register_again(true, true, "off"));
        // Turned off in System Settings shows as waiting for approval: left alone.
        assert!(!register_again(true, true, "approval"));
        assert!(!register_again(true, true, "on"));
        // Off by your choice, or the first start (asked anyway).
        assert!(!register_again(false, true, "off"));
        assert!(!register_again(true, false, "off"));
        assert!(!register_again(true, true, "unavailable"));
    }

    #[test]
    fn an_answer_from_macos_updates_the_stored_switch() {
        // First start, refused: the wish stays, tried again at the next start.
        let mut s = Settings::default();
        login_answer(&mut s, Some(true), Some(false));
        assert!(s.login && !s.login_asked);
        login_answer(&mut s, Some(true), Some(true));
        assert!(s.login && s.login_asked);
        // After that macOS has the say, asked or checked.
        login_answer(&mut s, None, Some(false));
        assert!(!s.login);
        login_answer(&mut s, Some(true), Some(false));
        assert!(!s.login);
        // Not the installed app: nothing changes.
        login_answer(&mut s, Some(true), None);
        assert!(!s.login && s.login_asked);
    }

    #[test]
    fn the_first_login_item_is_tried_again_until_macos_takes_it() {
        let mut s = Settings::default();
        // A dev run: no login item at all; ask again in the installed app.
        first_login(&mut s, None);
        assert!(s.login && !s.login_asked);
        // macOS refused (status off after asking for on): ask again next start.
        first_login(&mut s, Some(false));
        assert!(s.login && !s.login_asked);
        first_login(&mut s, Some(true));
        assert!(s.login && s.login_asked);
        // You turned it off before it was ever set: nothing to ask.
        let mut off = Settings { login: false, ..Settings::default() };
        first_login(&mut off, Some(false));
        assert!(!off.login && off.login_asked);
    }

    #[test]
    fn settings_shows_at_once_when_its_page_is_ready() {
        // Made hidden at launch: its page gets ready with nobody waiting.
        let mut w = Showing::default();
        assert!(!w.painted());
        assert!(w.open());
        assert!(!w.waited());
        // Opened before the page is ready: it shows when ready, or when the short wait ends.
        let mut cold = Showing::default();
        assert!(!cold.open());
        assert!(cold.painted());
        assert!(!cold.waited());
        let mut slow = Showing::default();
        assert!(!slow.open());
        assert!(slow.waited());
        assert!(!slow.painted());
        assert!(slow.open());
    }

    #[test]
    fn the_switch_asks_macos_whenever_it_differs_from_what_macos_has() {
        // Stored on after a refused first start, macOS off: switching on asks again.
        assert_eq!(login_change(true, Some(false)), Some(true));
        assert_eq!(login_change(false, Some(true)), Some(false));
        assert_eq!(login_change(true, Some(true)), None);
        // A dev run has no login item to change.
        assert_eq!(login_change(true, None), None);
    }

    #[test]
    fn a_shortcut_from_the_window_keeps_its_keys() {
        // What `accelOf` makes from a key press, for each modifier.
        for accel in ["Shift+Super+Digit1", "Control+Alt+Shift+Super+F12", "Super+Comma"] {
            assert!(shortcut(accel).is_some(), "{accel}");
        }
        assert!(shortcut("Alt+Banana").is_none());
        assert!(shortcut("KeyP").is_none(), "a bare key would take the key from every app");
    }

    #[test]
    fn saved_back_as_the_window_reads_it() {
        let s = Settings::from_json(Some(r#"{"theme":"dark","loginAsked":true,"keys":{"open":null}}"#));
        assert!(s.login_asked);
        let back: serde_json::Value = serde_json::from_str(&s.to_json()).unwrap();
        assert_eq!(back["theme"], "dark");
        assert_eq!(back["keys"]["open"], serde_json::Value::Null);
        assert_eq!(back["keys"]["noticeBack"], "Control+Alt+ArrowRight");
        assert_eq!(Settings::from_json(Some(&s.to_json())), s);
    }
}
