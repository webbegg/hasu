//! The menu bar panel: where it opens, whether a click on the lotus opens or closes it, and
//! how it appears and goes.
//! Pure, so it is tested without a screen. `lib.rs` feeds it Tauri's physical pixels.

/// A rectangle in physical pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Points kept free around the panel: it never touches the menu bar, the Dock or the edge.
pub const MARGIN: f64 = 12.0;

/// The panel's frame: along the right edge of the work area (the screen without the menu bar
/// and the Dock), its full height, with room to breathe on every side.
pub fn side(width: f64, work: Area, scale: f64) -> Area {
    let m = MARGIN * scale;
    Area { x: work.x + work.w - width - m, y: work.y + m, w: width, h: work.h - 2.0 * m }
}

/// A notice's frame (T31): the top right corner of the work area, with the same room as the
/// panel, as tall as its card, never past the bottom.
pub fn corner(width: f64, height: f64, work: Area, scale: f64) -> Area {
    let p = side(width, work, scale);
    Area { h: height.min(p.h), ..p }
}

/// A click on the lotus while the panel is open first takes focus from the panel, which hides
/// it, and only then arrives. A click this soon after that hide means "close", not "open again".
pub const REOPEN_GUARD_MS: u64 = 300;

#[derive(Default)]
pub struct Toggle {
    hidden_by_blur: Option<u64>,
}

impl Toggle {
    /// The panel lost focus and hid itself.
    pub fn blurred(&mut self, now: u64) {
        self.hidden_by_blur = Some(now);
    }

    /// A left click on the lotus: true shows the panel, false hides it.
    pub fn click(&mut self, visible: bool, now: u64) -> bool {
        let just_hidden = self.hidden_by_blur.take().is_some_and(|t| now.saturating_sub(t) < REOPEN_GUARD_MS);
        !visible && !just_hidden
    }
}

/// How the panel appears and goes. It is placed while still invisible, so WebKit can paint
/// it; it fades in once the webview reports a painted frame, or when the wait runs out.
/// Hiding fades it out first; opening it again during that fade cancels the hide.
#[derive(Default)]
pub struct Reveal {
    ticket: u64,
    staged: Option<u64>,
    /// It came in since it was last placed, so it has a place to turn back to.
    entered: bool,
    /// On its way out.
    leaving: bool,
}

/// Opened again while the window is still on screen.
#[derive(Debug, PartialEq)]
pub enum Again {
    /// On its way out: it turns back to where it was.
    TurnBack,
    /// Placed, still waiting for its painted frame: it keeps waiting.
    Wait,
    /// Hidden before it ever came in: it is placed and shown afresh.
    Fresh,
}

impl Reveal {
    /// The panel is placed, invisible. Returns the ticket for the wait's end.
    pub fn stage(&mut self) -> u64 {
        self.ticket += 1;
        self.staged = Some(self.ticket);
        self.entered = false;
        self.leaving = false;
        self.ticket
    }

    /// The webview painted a frame: true fades the staged panel in.
    pub fn painted(&mut self) -> bool {
        let due = self.staged.take().is_some();
        self.entered |= due;
        due
    }

    /// The wait for a painted frame ran out: true fades the panel in anyway.
    pub fn waited(&mut self, ticket: u64) -> bool {
        let due = self.staged == Some(ticket);
        if due {
            self.staged = None;
            self.entered = true;
        }
        due
    }

    /// Opened again while the window is still on screen.
    pub fn again(&mut self) -> Again {
        if self.staged.is_some() {
            return Again::Wait;
        }
        if !self.entered {
            return Again::Fresh;
        }
        self.ticket += 1;
        self.leaving = false;
        Again::TurnBack
    }

    /// The panel starts to fade out. Returns the ticket for the fade's end.
    pub fn hide(&mut self) -> u64 {
        self.ticket += 1;
        self.staged = None;
        self.leaving = true;
        self.ticket
    }

    /// In, and not on its way out: a change of size may glide on screen.
    pub fn steady(&self) -> bool {
        self.entered && self.staged.is_none() && !self.leaving
    }

    /// The fade-out ended: true takes the panel off screen, unless it was opened since.
    pub fn hidden(&self, ticket: u64) -> bool {
        self.ticket == ticket
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_panel_fades_in_once_it_has_painted_and_only_once() {
        let mut r = Reveal::default();
        let t = r.stage();
        assert!(r.painted());
        assert!(!r.painted());
        assert!(!r.waited(t));
    }

    #[test]
    fn a_panel_that_does_not_paint_in_time_fades_in_anyway() {
        let mut r = Reveal::default();
        let t = r.stage();
        assert!(r.waited(t));
        assert!(!r.painted());
    }

    #[test]
    fn a_painted_frame_with_no_panel_waiting_does_nothing() {
        let mut r = Reveal::default();
        assert!(!r.painted());
    }

    #[test]
    fn a_panel_hidden_before_it_painted_never_fades_in() {
        let mut r = Reveal::default();
        let t = r.stage();
        r.hide();
        assert!(!r.painted());
        assert!(!r.waited(t));
    }

    #[test]
    fn the_end_of_an_old_wait_does_not_hurry_a_newer_one() {
        let mut r = Reveal::default();
        let old = r.stage();
        r.hide();
        r.stage();
        assert!(!r.waited(old));
        assert!(r.painted());
    }

    #[test]
    fn opening_it_again_while_it_waits_to_paint_keeps_waiting() {
        let mut r = Reveal::default();
        let t = r.stage();
        assert_eq!(r.again(), Again::Wait);
        assert!(r.waited(t));
    }

    #[test]
    fn on_its_way_out_it_turns_back() {
        let mut r = Reveal::default();
        r.stage();
        assert!(r.painted());
        let t = r.hide();
        assert_eq!(r.again(), Again::TurnBack);
        assert!(!r.hidden(t));
    }

    #[test]
    fn it_follows_a_new_height_only_while_it_rests_on_screen() {
        let mut r = Reveal::default();
        assert!(!r.steady());
        let t = r.stage();
        assert!(!r.steady());
        assert!(r.waited(t));
        assert!(r.steady());
        r.hide();
        // A late size report never pulls a leaving notice back.
        assert!(!r.steady());
        assert_eq!(r.again(), Again::TurnBack);
        assert!(r.steady());
    }

    #[test]
    fn a_paint_that_arrives_after_a_hide_does_nothing() {
        let mut r = Reveal::default();
        let t = r.stage();
        let h = r.hide();
        assert!(!r.painted());
        assert!(!r.waited(t));
        assert!(r.hidden(h));
    }

    #[test]
    fn shown_after_the_wait_ran_out_it_turns_back_on_its_way_out() {
        let mut r = Reveal::default();
        let t = r.stage();
        assert!(r.waited(t));
        r.hide();
        assert_eq!(r.again(), Again::TurnBack);
    }

    #[test]
    fn hidden_before_it_ever_came_in_it_starts_over() {
        let mut r = Reveal::default();
        r.stage();
        r.hide();
        assert_eq!(r.again(), Again::Fresh);
    }

    #[test]
    fn the_fade_out_ends_off_screen_unless_the_panel_was_opened_again() {
        let mut r = Reveal::default();
        let t = r.hide();
        assert!(r.hidden(t));
        let t = r.hide();
        r.stage();
        assert!(!r.hidden(t));
    }

    #[test]
    fn sits_along_the_right_edge_full_height_with_room_to_breathe() {
        // A Retina screen: 2880 × 1800 pixels, menu bar 50 px, no Dock at the bottom.
        let work = Area { x: 0.0, y: 50.0, w: 2880.0, h: 1750.0 };
        assert_eq!(side(880.0, work, 2.0), Area { x: 2880.0 - 880.0 - 24.0, y: 50.0 + 24.0, w: 880.0, h: 1750.0 - 48.0 });
    }

    #[test]
    fn a_notice_sits_in_the_top_right_corner_as_tall_as_its_card() {
        let work = Area { x: 0.0, y: 50.0, w: 2880.0, h: 1750.0 };
        assert_eq!(corner(720.0, 300.0, work, 2.0), Area { x: 2880.0 - 720.0 - 24.0, y: 74.0, w: 720.0, h: 300.0 });
    }

    #[test]
    fn a_notice_taller_than_the_screen_stops_short_of_the_bottom() {
        let work = Area { x: 0.0, y: 25.0, w: 1440.0, h: 875.0 };
        assert_eq!(corner(360.0, 2000.0, work, 1.0).h, 875.0 - 24.0);
    }

    #[test]
    fn on_a_second_screen_it_sits_along_that_screen_s_right_edge() {
        let right = Area { x: 2880.0, y: 25.0, w: 1920.0, h: 1000.0 };
        assert_eq!(side(440.0, right, 1.0), Area { x: 2880.0 + 1920.0 - 440.0 - 12.0, y: 37.0, w: 440.0, h: 976.0 });
    }

    #[test]
    fn a_click_opens_a_closed_panel_and_closes_an_open_one() {
        let mut t = Toggle::default();
        assert!(t.click(false, 1_000));
        assert!(!t.click(true, 2_000));
    }

    #[test]
    fn the_click_that_took_focus_from_the_panel_does_not_open_it_again() {
        let mut t = Toggle::default();
        t.blurred(1_000);
        assert!(!t.click(false, 1_120));
        // Only that one click: the next one opens it.
        assert!(t.click(false, 1_200));
    }

    #[test]
    fn a_click_long_after_the_panel_hid_opens_it() {
        let mut t = Toggle::default();
        t.blurred(1_000);
        assert!(t.click(false, 5_000));
    }
}
