//! The macOS side of the tracker: as thin as possible. It reads the name of the app in
//! front (NSWorkspace), the idle seconds (CGEventSource), the screen lock (distributed
//! notifications) and sleep and wake (NSWorkspace), and hands them to `Tracker`.
//! It never reads the window list, so no title or URL is ever seen, and macOS asks for
//! no permission.

use std::ptr::NonNull;
use std::time::Duration;

use block2::RcBlock;
use objc2_app_kit::{
    NSAnimatablePropertyContainer, NSApplication, NSApplicationActivationOptions, NSRunningApplication, NSWindowCollectionBehavior, NSAnimationContext, NSWindow, NSWindowAnimationBehavior, NSWindowButton, NSHapticFeedbackManager, NSHapticFeedbackPattern, NSHapticFeedbackPerformanceTime, NSHapticFeedbackPerformer, NSWorkspace,
    NSWorkspaceDidActivateApplicationNotification, NSWorkspaceDidWakeNotification, NSWorkspaceWillSleepNotification,
};
use objc2::runtime::{AnyClass, AnyObject, MessageReceiver, NSObject, NSObjectProtocol};
use objc2::{define_class, sel, ClassType, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSPanel, NSResponder, NSWindowStyleMask};
use objc2_foundation::{NSDistributedNotificationCenter, NSNotification, NSNotificationCenter, NSPoint, NSRect, NSString};
use tauri::AppHandle;

use crate::tracker::Native;
use crate::{send, Shared};

/// How often idle seconds are sent (the contract says every 5 to 10 s).
const IDLE_EVERY: Duration = Duration::from_secs(5);

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGEventSourceSecondsSinceLastEventType(state: i32, event_type: u32) -> f64;
}
/// kCGEventSourceStateCombinedSessionState and kCGAnyInputEventType.
const COMBINED_SESSION: i32 = 0;
const ANY_INPUT: u32 = u32::MAX;

fn idle_seconds() -> f64 {
    unsafe { CGEventSourceSecondsSinceLastEventType(COMBINED_SESSION, ANY_INPUT) }
}

/// The localized name of the app in front. Nothing else about it is read.
fn front() -> Option<String> {
    NSWorkspace::sharedWorkspace()
        .frontmostApplication()
        .and_then(|a| a.localizedName())
        .map(|n| n.to_string())
}

/// One light tick on a Force Touch trackpad: a card crossed the swipe line. Silent elsewhere.
pub fn haptic() {
    NSHapticFeedbackManager::defaultPerformer()
        .performFeedbackPattern_performanceTime(NSHapticFeedbackPattern::Alignment, NSHapticFeedbackPerformanceTime::Now);
}

/// `ns_window` is Tauri's NSWindow pointer, from a window Tauri owns and keeps alive.
fn window<'a>(ns_window: *mut std::ffi::c_void) -> Option<&'a NSWindow> {
    // Safety: Tauri hands out the live NSWindow of a window it owns; every caller runs on the main thread.
    (!ns_window.is_null()).then(|| unsafe { &*(ns_window as *const NSWindow) })
}

/// The menu bar panel has no close, minimize or zoom buttons (it hides when you click
/// elsewhere), and no animation of macOS's own: Hasu fades it in and out. Main thread.
pub fn prepare_panel(ns_window: *mut std::ffi::c_void) {
    let Some(window) = window(ns_window) else { return };
    for b in [NSWindowButton::CloseButton, NSWindowButton::MiniaturizeButton, NSWindowButton::ZoomButton] {
        if let Some(button) = window.standardWindowButton(b) {
            button.setHidden(true);
        }
    }
    window.setAnimationBehavior(NSWindowAnimationBehavior::None);
}

/// Makes the panel invisible at once, and deaf to the mouse while it is. Main thread.
pub fn conceal(ns_window: *mut std::ffi::c_void) {
    let Some(window) = window(ns_window) else { return };
    window.setAlphaValue(0.0);
    window.setIgnoresMouseEvents(true);
}

thread_local! {
    /// Where each window (the panel, the notice) was placed, so opening it again mid-exit slides
    /// it back there. Main thread only.
    static PLACED: std::cell::RefCell<Vec<(usize, NSRect)>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// The last app other than Hasu that came to the front (its pid, 0 for none): the one you were
/// in when you clicked a notice, to give the keyboard back to (T31).
static BEFORE: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);

pub(crate) fn remember_front() {
    let me = NSRunningApplication::currentApplication().processIdentifier();
    if let Some(pid) = NSWorkspace::sharedWorkspace().frontmostApplication().map(|a| a.processIdentifier()).filter(|p| *p != me) {
        BEFORE.store(pid, std::sync::atomic::Ordering::Relaxed);
    }
}

fn placed(window: &NSWindow) -> Option<NSRect> {
    let key = window as *const NSWindow as usize;
    PLACED.with_borrow(|p| p.iter().find(|(k, _)| *k == key).map(|(_, r)| *r))
}

fn set_placed(window: &NSWindow, frame: NSRect) {
    let key = window as *const NSWindow as usize;
    PLACED.with_borrow_mut(|p| {
        p.retain(|(k, _)| *k != key);
        p.push((key, frame));
    });
}

/// The notice (T31): like the panel, and it floats over every app and full-screen space. It
/// never becomes the key window (Tauri's `focusable: false`), so it never takes the keyboard.
/// Main thread.
pub fn prepare_notice(ns_window: *mut std::ffi::c_void) {
    prepare_panel(ns_window);
    let Some(window) = window(ns_window) else { return };
    // An NSPanel that does not activate Hasu: the only kind of window macOS lets float over
    // another app's full-screen space, and a click on it leaves that app in front. NSPanel adds
    // no instance variables to NSWindow, so the window Tauri made only changes its class.
    if panel_fits() {
        // Safety: a live NSWindow on the main thread, and a class with NSWindow's layout (checked).
        unsafe { objc2::ffi::object_setClass(ns_window as *mut AnyObject, notice_class()) };
        window.setStyleMask(notice_style(window.styleMask()));
        // AppKit tells the window server a panel does not activate only when the panel is made;
        // this window was made by Tauri, so it is told here.
        let prevents = sel!(_setPreventsActivation:);
        if window.respondsToSelector(prevents) {
            // Safety: an NSWindow method taking one BOOL, checked just above.
            let _: () = unsafe { objc2::msg_send![window, _setPreventsActivation: objc2::runtime::Bool::YES] };
        } else {
            eprintln!("Hasu: AppKit has no _setPreventsActivation:, so a click on a notice activates Hasu");
        }
    } else {
        eprintln!("Hasu: NSPanel no longer has NSWindow's layout, so the notice stays a window");
    }
    window.setLevel(NOTICE_LEVEL);
    window.setHidesOnDeactivate(false);
    window.setCollectionBehavior(notice_spaces(window.collectionBehavior(), true));
}

/// Main thread. Notices over a full-screen app, or not (Settings, T35). Off, a notice that
/// comes while one is in front shows on the desktop, so you see it when you leave the app.
pub fn notice_over_full_screen(ns_window: *mut std::ffi::c_void, on: bool) {
    let Some(window) = window(ns_window) else { return };
    window.setCollectionBehavior(notice_spaces(window.collectionBehavior(), on));
}

/// The notice's spaces: every desktop, still, never in the window cycle; and full-screen
/// spaces too when `over_full_screen`.
fn notice_spaces(base: NSWindowCollectionBehavior, over_full_screen: bool) -> NSWindowCollectionBehavior {
    let b = base | NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::Stationary | NSWindowCollectionBehavior::IgnoresCycle;
    if over_full_screen {
        b | NSWindowCollectionBehavior::FullScreenAuxiliary
    } else {
        b & !NSWindowCollectionBehavior::FullScreenAuxiliary
    }
}

/// The notice's window level: NSScreenSaverWindowLevel, over every app, the menu bar and its
/// menus, and full-screen spaces.
pub const NOTICE_LEVEL: isize = 1000;

define_class!(
    /// The notice's class: an NSPanel that never becomes the key or main window.
    #[unsafe(super(NSPanel, NSWindow, NSResponder, NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "HasuNoticePanel"]
    struct NoticePanel;

    impl NoticePanel {
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key_window(&self) -> bool {
            false
        }

        #[unsafe(method(canBecomeMainWindow))]
        fn can_become_main_window(&self) -> bool {
            false
        }
    }
);

/// NSPanel adds no instance variables to NSWindow, so a window can become a panel in place.
fn panel_fits() -> bool {
    NSPanel::class().instance_size() == NSWindow::class().instance_size() && NSPanel::class().instance_variables().is_empty()
}

fn notice_class() -> &'static AnyClass {
    NoticePanel::class()
}

/// The window's style, made a panel that does not activate Hasu when clicked.
fn notice_style(style: NSWindowStyleMask) -> NSWindowStyleMask {
    style | NSWindowStyleMask::NonactivatingPanel
}

/// Puts the notice on screen, invisible and deaf to the mouse, without activating Hasu or
/// taking the keyboard from the app in front, which it remembers. Main thread.
pub fn float_quietly(ns_window: *mut std::ffi::c_void) {
    let Some(window) = window(ns_window) else { return };
    conceal(ns_window);
    remember_front();
    window.orderFrontRegardless();
}

/// A click on the notice made Hasu the active app: once the notice is gone (and the panel is
/// not open), the app you were in gets the keyboard back. Main thread.
pub fn give_back_focus() {
    let Some(mtm) = MainThreadMarker::new() else { return };
    if !NSApplication::sharedApplication(mtm).isActive() {
        return;
    }
    // Used once: a later give-back never reaches for an app from long ago.
    let pid = BEFORE.swap(0, std::sync::atomic::Ordering::Relaxed);
    if pid == 0 {
        return;
    }
    if let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(pid).filter(|a| !a.isTerminated()) {
        app.activateWithOptions(NSApplicationActivationOptions::empty());
    }
}

/// The window's height becomes `height` points, its top edge staying where it is: at once while
/// it is invisible, else gliding over `seconds` with a gentle start. Main thread.
pub fn fit(ns_window: *mut std::ffi::c_void, height: f64, seconds: f64) {
    let Some(window) = window(ns_window) else { return };
    // Invisible, it was just placed: where it is now. On screen: where it rests (not mid-slide).
    let from = if window.alphaValue() == 0.0 { window.frame() } else { placed(window).unwrap_or_else(|| window.frame()) };
    let top = from.origin.y + from.size.height;
    let end = NSRect::new(NSPoint::new(from.origin.x, top - height), objc2_foundation::NSSize::new(from.size.width, height));
    if (end.size.height - from.size.height).abs() < 0.5 {
        return;
    }
    set_placed(window, end);
    if window.alphaValue() == 0.0 || seconds == 0.0 {
        window.setFrame_display(end, true);
        return;
    }
    NSAnimationContext::beginGrouping();
    let ctx = NSAnimationContext::currentContext();
    ctx.setDuration(seconds);
    curve(&ctx, [0.4, 0.0, 0.2, 1.0]);
    window.animator().setFrame_display(end, true);
    NSAnimationContext::endGrouping();
}

/// The animation's curve, through the Objective-C runtime (QuartzCore is loaded with AppKit),
/// so no crate is added for it. Without it, AppKit's default curve is used.
fn curve(ctx: &NSAnimationContext, c: [f32; 4]) {
    let Some(class) = AnyClass::get(c"CAMediaTimingFunction") else { return };
    // Safety: `functionWithControlPoints::::` takes four floats and returns an autoreleased
    // CAMediaTimingFunction; `setTimingFunction:` takes it.
    unsafe {
        let f: *mut AnyObject = class.send_message(sel!(functionWithControlPoints::::), (c[0], c[1], c[2], c[3]));
        if !f.is_null() {
            let _: () = ctx.send_message(sel!(setTimingFunction:), (f,));
        }
    }
}

/// One animation of the panel's frame and alpha, on the compositor.
fn animate(window: &NSWindow, frame: NSRect, alpha: f64, seconds: f64, c: [f32; 4]) {
    NSAnimationContext::beginGrouping();
    let ctx = NSAnimationContext::currentContext();
    ctx.setDuration(seconds);
    curve(&ctx, c);
    window.animator().setFrame_display(frame, true);
    window.animator().setAlphaValue(alpha);
    NSAnimationContext::endGrouping();
}

/// The panel's frame moved past the right edge of its screen: fully outside it.
fn beyond_right(window: &NSWindow, frame: NSRect) -> NSRect {
    let edge = window.screen().map_or(frame.origin.x + frame.size.width, |s| {
        let f = s.frame();
        f.origin.x + f.size.width
    });
    NSRect::new(NSPoint::new(edge, frame.origin.y), frame.size)
}

/// Slides the panel in from beyond the right edge of the screen while it fades in, over
/// `seconds`. `placed`: it was just placed where it ends (invisible); otherwise it
/// is on its way out and turns back. It takes clicks at once. Main thread.
pub fn enter(ns_window: *mut std::ffi::c_void, seconds: f64, placed: bool) {
    let Some(window) = window(ns_window) else { return };
    let end = if placed {
        let end = window.frame();
        set_placed(window, end);
        window.setFrame_display(beyond_right(window, end), false);
        end
    } else {
        self::placed(window).unwrap_or_else(|| window.frame())
    };
    window.setIgnoresMouseEvents(false);
    // A gentle start: AppKit moves windows from the main thread, which is busy for a few frames
    // as the panel appears; a curve that starts fast would catch up in one visible leap.
    animate(window, end, 1.0, seconds, [0.4, 0.0, 0.2, 1.0]);
}

/// Slides the panel out past the right edge of the screen while it fades out, over `seconds`,
/// easing in. It stops taking clicks at once, so a click meant for what is under it gets there.
/// Main thread.
pub fn leave(ns_window: *mut std::ffi::c_void, seconds: f64) {
    let Some(window) = window(ns_window) else { return };
    window.setIgnoresMouseEvents(true);
    let from = placed(window).unwrap_or_else(|| window.frame());
    animate(window, beyond_right(window, from), 0.0, seconds, [0.4, 0.0, 1.0, 1.0]);
}

// SMAppService (macOS 13): Hasu itself as a login item, the way System Settings lists it.
#[link(name = "ServiceManagement", kind = "framework")]
unsafe extern "C" {}

/// Whether Hasu opens at login, as macOS has it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Login {
    On,
    Off,
    /// Turned on, waiting for you in System Settings > General > Login Items.
    Approval,
    /// Not the installed app (a dev run), or macOS could not tell.
    Unavailable,
}

impl Login {
    /// From `SMAppService.status`.
    fn of(status: isize) -> Login {
        match status {
            0 => Login::Off,
            1 => Login::On,
            2 => Login::Approval,
            _ => Login::Unavailable,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Login::On => "on",
            Login::Off => "off",
            Login::Approval => "approval",
            Login::Unavailable => "unavailable",
        }
    }
}

/// Hasu's login item, only when it runs as an app bundle: a dev run is a bare binary.
fn login_item() -> Option<objc2::rc::Retained<AnyObject>> {
    let exe = std::env::current_exe().ok()?;
    if !exe.to_string_lossy().contains(".app/Contents/MacOS/") {
        return None;
    }
    let class = AnyClass::get(c"SMAppService")?;
    // Safety: a class method with no arguments that returns an object.
    unsafe { objc2::msg_send![class, mainAppService] }
}

/// Any thread; it can take a while, so never the main one. Its own autorelease pool, since
/// the threads it runs on have none.
pub fn login() -> Login {
    objc2::rc::autoreleasepool(|_| {
        let Some(item) = login_item() else { return Login::Unavailable };
        // Safety: `status` returns an NSInteger.
        Login::of(unsafe { objc2::msg_send![&*item, status] })
    })
}

/// Turns opening at login on or off. Returns what macOS has afterwards.
/// Any thread but the main one, as `login`.
pub fn set_login(on: bool) -> Login {
    objc2::rc::autoreleasepool(|_| {
        let Some(item) = login_item() else { return };
        // Safety: both take an NSError out-pointer and return a BOOL.
        let done: Result<(), objc2::rc::Retained<objc2_foundation::NSError>> =
            unsafe { if on { objc2::msg_send![&*item, registerAndReturnError: _] } else { objc2::msg_send![&*item, unregisterAndReturnError: _] } };
        if let Err(e) = done {
            eprintln!("Hasu: could not turn opening at login {}: {e:?}", if on { "on" } else { "off" });
        }
    });
    login()
}

/// Starts the tracker. Call on the main thread, from Tauri's `setup`.
pub fn start(app: AppHandle, shared: Shared) {
    send(&app, &shared, Native::Activated(front()));

    let observe = |center: &NSNotificationCenter, name: &NSString, make: fn() -> Native| {
        let (app, shared) = (app.clone(), shared.clone());
        let block = RcBlock::new(move |_: NonNull<NSNotification>| send(&app, &shared, make()));
        let token = unsafe { center.addObserverForName_object_queue_usingBlock(Some(name), None, None, &block) };
        // Observers live as long as Hasu does.
        std::mem::forget(token);
    };

    let workspace = NSWorkspace::sharedWorkspace().notificationCenter();
    unsafe {
        observe(&workspace, NSWorkspaceDidActivateApplicationNotification, || {
            remember_front();
            Native::Activated(front())
        });
        observe(&workspace, NSWorkspaceWillSleepNotification, || Native::WillSleep);
        observe(&workspace, NSWorkspaceDidWakeNotification, || Native::DidWake);
    }
    let distributed = NSDistributedNotificationCenter::defaultCenter();
    observe(&distributed, &NSString::from_str("com.apple.screenIsLocked"), || Native::ScreenLocked);
    observe(&distributed, &NSString::from_str("com.apple.screenIsUnlocked"), || Native::ScreenUnlocked);

    std::thread::spawn(move || loop {
        send(&app, &shared, Native::IdleSeconds(idle_seconds()));
        std::thread::sleep(IDLE_EVERY);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn login_status_as_macos_reports_it() {
        assert_eq!(Login::of(0), Login::Off);
        assert_eq!(Login::of(1), Login::On);
        assert_eq!(Login::of(2), Login::Approval);
        assert_eq!(Login::of(3), Login::Unavailable);
        // The test binary is not an app bundle.
        assert_eq!(login(), Login::Unavailable);
    }

    #[test]
    fn the_notice_is_a_panel_over_everything_that_never_takes_the_keyboard() {
        let class = notice_class();
        assert_eq!(class.superclass().map(|c| c.name().to_str().unwrap_or("")), Some("NSPanel"));
        // It never becomes key, so the keyboard stays with the app you are in.
        assert!(class.instance_method(sel!(canBecomeKeyWindow)) != NSPanel::class().instance_method(sel!(canBecomeKeyWindow)));
        // The class swap needs NSPanel to keep NSWindow's layout; checked on every launch too.
        assert!(panel_fits());
        let style = notice_style(NSWindowStyleMask::Titled | NSWindowStyleMask::FullSizeContentView);
        assert!(style.contains(NSWindowStyleMask::NonactivatingPanel));
        assert!(style.contains(NSWindowStyleMask::FullSizeContentView));
        assert_eq!(NOTICE_LEVEL, 1000);
    }

    #[test]
    fn over_full_screen_apps_only_when_you_want_it() {
        let on = notice_spaces(NSWindowCollectionBehavior::Managed, true);
        let off = notice_spaces(on, false);
        for b in [on, off] {
            // On every desktop, still, and never in the window cycle, either way.
            assert!(b.contains(NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::Stationary | NSWindowCollectionBehavior::IgnoresCycle));
            assert!(b.contains(NSWindowCollectionBehavior::Managed));
        }
        assert!(on.contains(NSWindowCollectionBehavior::FullScreenAuxiliary));
        assert!(!off.contains(NSWindowCollectionBehavior::FullScreenAuxiliary));
        assert_eq!(notice_spaces(off, true), on);
    }
}
