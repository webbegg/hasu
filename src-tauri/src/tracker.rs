//! Native macOS signals to Hasu's `TrackerEvent` (see `src/activity/feed.ts`).
//! Pure and platform-free, so it is tested with `cargo test`. Only the app name is ever
//! handled here: there is no field for a window title or a URL.

use serde::Serialize;

/// What the macOS side observes. `Activated` carries the app's name only.
#[derive(Debug, Clone, PartialEq)]
pub enum Native {
    Activated(Option<String>),
    IdleSeconds(f64),
    ScreenLocked,
    ScreenUnlocked,
    WillSleep,
    DidWake,
}

/// The contract with Hasu. `time` is epoch ms.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum TrackerEvent {
    App { time: u64, app: String },
    Idle { time: u64, seconds: u64 },
    Lock { time: u64 },
    Unlock { time: u64 },
    Sleep { time: u64 },
    Wake { time: u64 },
}

#[derive(Debug, Default)]
pub struct Tracker {
    app: Option<String>,
}

/// Longest app name sent, as Hasu cuts it too.
const MAX_NAME: usize = 60;

impl Tracker {
    /// One native signal to at most one event. The app is sent only when it changes.
    pub fn on(&mut self, n: Native, now: u64) -> Option<TrackerEvent> {
        match n {
            Native::Activated(name) => {
                let name: String = name?.trim().chars().take(MAX_NAME).collect();
                if name.is_empty() || self.app.as_deref() == Some(name.as_str()) {
                    return None;
                }
                self.app = Some(name.clone());
                Some(TrackerEvent::App { time: now, app: name })
            }
            Native::IdleSeconds(s) if s.is_finite() && s >= 0.0 => {
                Some(TrackerEvent::Idle { time: now, seconds: s.floor() as u64 })
            }
            Native::IdleSeconds(_) => None,
            Native::ScreenLocked => Some(TrackerEvent::Lock { time: now }),
            Native::ScreenUnlocked => Some(TrackerEvent::Unlock { time: now }),
            Native::WillSleep => Some(TrackerEvent::Sleep { time: now }),
            Native::DidWake => Some(TrackerEvent::Wake { time: now }),
        }
    }

    /// The last app in front, as an event at `now`.
    pub fn current(&self, now: u64) -> Option<TrackerEvent> {
        self.app.clone().map(|app| TrackerEvent::App { time: now, app })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(name: &str) -> Native {
        Native::Activated(Some(name.to_string()))
    }

    #[test]
    fn app_in_front_becomes_an_app_event() {
        let mut t = Tracker::default();
        assert_eq!(
            t.on(app("Code"), 1_000),
            Some(TrackerEvent::App { time: 1_000, app: "Code".into() })
        );
    }

    #[test]
    fn only_a_change_of_app_is_sent() {
        let mut t = Tracker::default();
        t.on(app("Code"), 1);
        assert_eq!(t.on(app("Code"), 2), None);
        assert!(t.on(app("Slack"), 3).is_some());
    }

    #[test]
    fn names_are_trimmed_and_empty_names_dropped() {
        let mut t = Tracker::default();
        assert_eq!(t.on(Native::Activated(None), 1), None);
        assert_eq!(t.on(app("   "), 1), None);
        assert_eq!(
            t.on(app("  Figma \n"), 2),
            Some(TrackerEvent::App { time: 2, app: "Figma".into() })
        );
    }

    #[test]
    fn long_names_are_cut_to_60_characters() {
        let mut t = Tracker::default();
        let long = "é".repeat(80);
        match t.on(app(&long), 1) {
            Some(TrackerEvent::App { app, .. }) => assert_eq!(app.chars().count(), 60),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn idle_is_whole_seconds_and_bad_values_dropped() {
        let mut t = Tracker::default();
        assert_eq!(
            t.on(Native::IdleSeconds(7.9), 5),
            Some(TrackerEvent::Idle { time: 5, seconds: 7 })
        );
        assert_eq!(t.on(Native::IdleSeconds(-1.0), 5), None);
        assert_eq!(t.on(Native::IdleSeconds(f64::NAN), 5), None);
        assert_eq!(t.on(Native::IdleSeconds(f64::INFINITY), 5), None);
    }

    #[test]
    fn lock_unlock_sleep_wake() {
        let mut t = Tracker::default();
        assert_eq!(t.on(Native::ScreenLocked, 1), Some(TrackerEvent::Lock { time: 1 }));
        assert_eq!(t.on(Native::ScreenUnlocked, 2), Some(TrackerEvent::Unlock { time: 2 }));
        assert_eq!(t.on(Native::WillSleep, 3), Some(TrackerEvent::Sleep { time: 3 }));
        assert_eq!(t.on(Native::DidWake, 4), Some(TrackerEvent::Wake { time: 4 }));
    }

    #[test]
    fn current_is_the_last_app_in_front() {
        let mut t = Tracker::default();
        assert_eq!(t.current(9), None);
        t.on(app("Code"), 1);
        assert_eq!(t.current(9), Some(TrackerEvent::App { time: 9, app: "Code".into() }));
    }

    #[test]
    fn serializes_exactly_as_the_contract() {
        let json = |e: TrackerEvent| serde_json::to_string(&e).unwrap();
        assert_eq!(
            json(TrackerEvent::App { time: 1, app: "Code".into() }),
            r#"{"t":"app","time":1,"app":"Code"}"#
        );
        assert_eq!(
            json(TrackerEvent::Idle { time: 1, seconds: 7 }),
            r#"{"t":"idle","time":1,"seconds":7}"#
        );
        assert_eq!(json(TrackerEvent::Lock { time: 1 }), r#"{"t":"lock","time":1}"#);
        assert_eq!(json(TrackerEvent::Wake { time: 1 }), r#"{"t":"wake","time":1}"#);
    }
}
