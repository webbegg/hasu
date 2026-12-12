# Hasu on the Mac (Tauri)

Hasu runs as a small macOS menu bar app (Tauri 2, the system WebKit): a lotus in the menu bar slides it in as a full-height panel on the right, and there is no Dock icon (T29, `docs/DESIGN.md`, "The menu bar"). The app adds the activity tracker behind `window.hasuDesktop` (contract: `docs/research/activity-tracking.md`, "Contract for the Mac tracker").

## What the tracker reads

| Signal | macOS API | Permission |
|---|---|---|
| Name of the app in front | `NSWorkspace.frontmostApplication.localizedName`, on `NSWorkspaceDidActivateApplicationNotification` | None |
| Idle seconds, every 5 s | `CGEventSourceSecondsSinceLastEventType` | None |
| Lock, unlock | distributed notifications `com.apple.screenIsLocked` / `com.apple.screenIsUnlocked` | None |
| Sleep, wake | `NSWorkspaceWillSleepNotification` / `NSWorkspaceDidWakeNotification` | None |

It never calls the window list (`CGWindowListCopyWindowInfo`) or the Accessibility API, so it never sees a window title or a URL, and macOS asks for nothing.

## Files

- `src-tauri/src/tracker.rs`: native signal to `TrackerEvent`. Pure, tested with `cargo test`.
- `src-tauri/src/mac.rs`: the macOS calls above. No logic.
- `src-tauri/src/lib.rs`: emits `hasu://activity`, the `activity_now` command, the menu bar lotus and its menu (`hasu://tray`, `tray_paused`), and the panel: hidden on blur and on close.
- `src-tauri/src/panel.rs`: where the panel opens, whether a click opens or closes it, and how it appears (`Reveal`: placed invisibly, painted, then slid in; slid out, then hidden). Pure, tested with `cargo test`.
- `src-tauri/src/mac.rs`: the slide and fade, as AppKit window animations (`enter`, `leave`).
- `src/runtime/panel.ts`: tells the shell when a finished frame is painted (`panel_painted`), and pauses Motion while the panel is hidden.
- The notice (T31): the `notice` window in `tauri.conf.json`; `notice_show`, `notice_size`, `notice_hide`, `notice_open` and `notice_current` in `lib.rs`; `panel::corner`; `prepare_notice`, `float_quietly`, `fit` and `give_back_focus` in `mac.rs`. `prepare_notice` turns the window Tauri made into a non-activating `NSPanel` (`HasuNoticePanel`, never key or main) at the screen saver level (1000), on all spaces and over full-screen apps (T33). `src/runtime/notice.ts` decides and sends from the panel; `src/ui/Notice.tsx` draws it and sends taps back (`hasu://notice-act`, `hasu://notice-away`).

`HASU_TRACE=1 pnpm desktop` also logs each step of the panel with a timestamp in ms, for example `placed, invisible` and then `painted: slide in`. Reopening normally takes 30 to 60 ms.

Dev builds only: `HASU_NOTICE_DEMO=1` shows made-up notices from 8 s (no day behind them), `HASU_NOTICE_E2E=1` runs a test card and line through the mock Monday from 6 s, and `HASU_PANEL_STRESS=1` clicks the lotus 100 times, 30 to 250 ms apart, from 6 s. Close the panel first (click elsewhere).
- `src-tauri/icons/tray.svg`: the lotus, black on transparent, rendered to `tray.png` (44 px) and shown as a template image so macOS tints it.
- `src/activity/tauri.ts`: `window.hasuDesktop` from `window.__TAURI__`. It passes on only the contract's fields.

## Develop

```sh
pnpm install
pnpm desktop        # tauri dev: starts `pnpm dev` (port 5199), puts the lotus in the menu bar and opens the panel
pnpm -s test        # web tests, including src/activity/tauri.test.ts
pnpm desktop:test   # Rust tests (src-tauri/src/tracker.rs, store.rs)
```

The first Rust build takes a few minutes. Later builds take seconds. In dev, the Claude brain (the Vite plugin) works as it does in the browser.

Clicking elsewhere, or Cmd+W, hides the panel, so the day keeps being counted. Click the lotus to bring it back. Quit Hasu in the lotus's right-click menu stops tracking. In dev, the menu bar and Activity Monitor call it `hasu` (the binary); the built app is `Hasu.app`. Opening the Web Inspector takes focus from the panel, which hides it: open the panel again with the lotus.

## Settings (T34)

- `src-tauri/src/settings.rs`: the settings as stored under `hasu.settings` (the same JSON as `src/domain/settings.ts`), each field falling back to its default; shortcut parsing. Pure, tested.
- `src-tauri/src/prefs.rs`: the Settings window (made hidden 1.5 s after launch, shown at once when asked, hidden on close), opening at login (`SMAppService.mainApp`, macOS 13; only in the installed app, `mac::login`), the look (`AppHandle::set_theme`), notices over full-screen apps (`mac::notice_over_full_screen`: the notice's `FullScreenAuxiliary`), and the global shortcuts (`tauri-plugin-global-shortcut`, Carbon hot keys: no permission). Commands: `settings_get`, `settings_set`, `settings_sound`, `settings_open`, `settings_painted`, `shortcuts_hold` (off while a shortcut is recorded). Tracking (T35) stays the panel's: it sends a snapshot (`tracking_state`: paused, since, private apps, your rules, apps seen today), which the shell keeps for the window (`tracking_get`) and passes on as `hasu://tracking`; the window's changes go through `tracking_do` (pause and resume as the lotus's `hasu://tray`, app rules as `hasu://tracking-do` to the panel). App names never leave the Mac.
- Your day (T36): workdays, open and close times, pickup and habits are kept by the shell as the page sends them (`Settings.day`, well-formed fields only) and applied by the panel: `planHeard` takes them from `hasu://settings`; a new day is planned from them (`dayFor`), and Close counts the habits at once.
- `src-tauri/src/data.rs` (T36): `data_reveal` (the file in Finder), `data_export` (a JSON copy of every `hasu.*` key to `~/Downloads/Hasu export YYYY-MM-DD.json`, never over an earlier one, then shown in Finder), `data_erase` (passed on as `hasu://erase` to the panel) and `data_erased` (`hasu://erased` to the window). The panel erases (`eraseStore` in `src/runtime/store.ts`): every key but your choices (`hasu.settings`, `hasu.mode`, `hasu.brain`, `hasu.soundlab.v2`), from SQLite, memory and the localStorage backup, saves nothing more, then reloads into a fresh day. That day keeps your app rules, private apps, your day, notices and sound; memory and ideas start empty, not with the made-up first-run history (`keptAfterErase` in `src/runtime/data.ts`).
- `src/ui/Settings.tsx` draws it; `src/runtime/settings.ts` keeps the panel's sound and the settings in step, and puts the cursor in the message box for the Open Hasu shortcut. The notice answers `hasu://notice-key`.
- The dev app and the installed app share `hasu.db`, so they share settings. A dev run never turns on opening at login.

## Where the data lives

In the Mac app, Hasu's data is one SQLite file: `~/Library/Application Support/com.webbegg.hasu/hasu.db` (`src-tauri/src/store.rs`). The dev app and the built app share it.

A first start with no `hasu.db` copies the database of an earlier version, kept under the app's former identifier, into the new folder and gives its keys the `hasu.` prefix (`src-tauri/src/legacy.rs`). The earlier folder is left as it was. In the browser, `src/domain/legacy.ts` does the same for localStorage keys and for the author of saved messages.

- Table `kv`: the same `hasu.*` keys the web version keeps in localStorage (`hasu.day`, `hasu.journal`, `hasu.ideas`, `hasu.insights`, `hasu.mode`, `hasu.brain`, `hasu.soundlab.v2`). Only `hasu.*` keys of up to 64 characters are accepted, each value up to 8 MB.
- At start, `src/runtime/store.ts` loads every key into memory before the first render, so reads stay synchronous. Each change is written through, in order, and tried once more if it fails.
- Each change also goes to the webview's localStorage, as a backup.
- A change that has not reached SQLite yet is listed in localStorage under `hasu-pending`. That covers a write still queued at Cmd+Q, one that failed twice, or one made while the file could not open. The next start saves the newer localStorage copy of those keys first.
- Run one Hasu at a time. The dev app and the built app share `hasu.db`, and each would overwrite whole keys with its own copy.
- First start with an empty file: the `hasu.*` keys in the webview's localStorage are copied in once, in one transaction. The localStorage copy is not removed.
- If the file cannot be opened, Hasu runs on localStorage and logs `Hasu could not open its store`.
- Back up: quit Hasu, then copy `hasu.db` and, if present, `hasu.db-wal`. Read it: `sqlite3 -readonly ~/Library/Application\ Support/com.webbegg.hasu/hasu.db 'select key, length(value) from kv'`.

Hasu in a plain browser (`localhost:5199`) keeps using its own localStorage.

## Build

```sh
pnpm desktop:build  # src-tauri/target/release/bundle/macos/Hasu.app and bundle/dmg/Hasu_0.1.0_x64.dmg
```

- On 2026-11-29, `Hasu.app` was 10 MB, unsigned. Since T34 it is signed ad hoc (13 MB).
- The DMG step uses AppleScript to have Finder lay out the disk image window. The first time, macOS asks whether your terminal may control Finder. If you miss that prompt, the step fails with `AppleEvent timed out (-1712)`. Allow it in System Settings > Privacy & Security > Automation, or build only the app with `pnpm desktop:build --bundles app`.
- This Mac is Intel, so the build is x64 only. To build for Apple silicon too, run `rustup target add aarch64-apple-darwin`, then `pnpm desktop:build --target universal-apple-darwin`.
- The built app has no Claude brain. The brain is a dev-server plugin, so the built app uses the mock. Packaging the brain needs a sidecar, and that is a later step.

## Sign and notarize (what you need to do)

Tauri signs, notarizes and staples during `tauri build` when these environment variables are set. Nothing in the repo holds a secret.

1. **Join the Apple Developer Program** (99 USD a year) with your Apple Account. Only you can do this.
2. **Create a "Developer ID Application" certificate**: Xcode > Settings > Accounts > your team > Manage Certificates > + > Developer ID Application. It goes into your login keychain.
3. **Find the identity name**:
   ```sh
   security find-identity -v -p codesigning
   # "Developer ID Application: Your Name (TEAMID)"
   ```
4. **Create notarization credentials.** Use one of these:
   - An app-specific password from account.apple.com > Sign-In and Security > App-Specific Passwords, or
   - An App Store Connect API key (Users and Access > Integrations > Team Keys). Download the `.p8` once and keep it outside the repo.
5. **Build with the variables set** in your shell only. Do not commit them:
   ```sh
   export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
   # with an app-specific password:
   export APPLE_ID="you@example.com" APPLE_PASSWORD="xxxx-xxxx-xxxx-xxxx" APPLE_TEAM_ID="TEAMID"
   # or with an API key:
   # export APPLE_API_ISSUER="…" APPLE_API_KEY="KEYID" APPLE_API_KEY_PATH="$HOME/keys/AuthKey_KEYID.p8"
   pnpm desktop:build
   ```
6. **Check**:
   ```sh
   codesign --verify --deep --strict --verbose=2 src-tauri/target/release/bundle/macos/Hasu.app
   spctl --assess --type execute --verbose src-tauri/target/release/bundle/macos/Hasu.app   # "source=Notarized Developer ID"
   xcrun stapler validate src-tauri/target/release/bundle/dmg/Hasu_0.1.0_x64.dmg
   ```

The hardened runtime is on (`bundle.macOS.hardenedRuntime`). Hasu needs no extra entitlements: no camera, no microphone, no Apple Events, no sandbox exceptions.

Without a Developer ID, the build is signed ad hoc (`bundle.macOS.signingIdentity: "-"`; `APPLE_SIGNING_IDENTITY` takes its place when set). It runs on this Mac. macOS does not let an unsigned app open at login (`SMAppService` answers "Operation not permitted"); an ad-hoc signature is enough for that (T34). An ad-hoc signature changes with every build, so after installing a new build macOS may ask again for what it had allowed (a login item waiting for approval, Gatekeeper); a Developer ID ends that. Gatekeeper may block it the first time: open it with right-click > Open, or allow it in System Settings > Privacy & Security.
