# Activity tracking as an insights source

Question from the user (2026-11-29): can a desktop Hasu track when I am idle and what I am working in, as a source of insights, so Hasu can plan better, advise better, and act to move the day forward? Target: **macOS first**. Work on Linux now as far as it goes.

Status: **step 1 built** (the pure logic, the TEST feed, and plan, advise and act). **Step 2, the Mac tracker, built** (Tauri 2). See [Built](#built) and `docs/desktop.md`. Sources: solidtime-desktop (AGPL-3.0, commit `e34a4ff` 2026-09-30), x-win (MIT), ActivityWatch, Apple and Electron docs, and the papers linked below. Claims marked *unverified* were not confirmed in a primary source.

## Short answer

Yes, and it is the richest source Hasu can get: today Hasu only knows what you tell it. Real activity turns guesses into facts. "Focus block 1" becomes "38 min in VS Code, 9 switches, away 12 min".

Three conditions:
1. **The first version needs no permission at all.** On macOS, the frontmost *app* and the idle time are free. Window titles and URLs need extra permissions, so they come later and only if you want them.
2. **Hasu stores categories and durations, not titles.** Titles hold document, chat and site names.
3. **Few nudges, at natural pauses, with "do nothing" always fine.** The evidence on in-the-moment help says the same thing Hasu's signal rules already say.

## What it gives Hasu

| Level | What | Example |
|---|---|---|
| **Plan** (Open the day) | Real durations per kind of block, against the plan. People underestimate future time because they underestimate past time; showing the true past numbers is the fix the research points to. | "Your focus blocks gave you 38 of 60 min on average this week. Plan 2 today, not 3?" |
| **Advise** (Close, insights) | Close fills itself in. New patterns in the same "came with" form. | "Mornings with 3 or more switches an hour came with Too much on 4 of 6 days." |
| **Act** (signals) | Today's guessed signals, made real. | Hyperfocus: 2 h with no 5-min break → stand up. Drift: chat for 15 min inside a focus block → one next step. Back from 25 min away → "Continue the review?" Late: real use after 18:00. |

## macOS: how the data is read

| Data | How | Permission |
|---|---|---|
| Frontmost app (name, bundle id) | `NSWorkspace.frontmostApplication` | **None** *(Apple lists none)* |
| Idle time | Electron `powerMonitor.getSystemIdleTime()`, or `CGEventSource.secondsSinceLastEventType` | **None** |
| Lock, sleep, user switch | `powerMonitor` events `lock-screen`, `suspend`, `user-did-resign-active` and their opposites | None |
| Window title | Route A: `CGWindowListCopyWindowInfo` (x-win, get-windows, solidtime). Route B: the Accessibility API (ActivityWatch's Swift watcher) | A: **Screen Recording**. B: **Accessibility** |
| Browser URL | AppleScript to each browser (Safari, Chromium browsers; not Firefox), or a browser extension | **Automation**, asked per browser *(per-browser prompt unverified)* |

- Screen Time, DeviceActivity and FamilyControls are **not usable**: iOS and Mac Catalyst only, a special entitlement, and the data stays in Apple's own view.
- Both title routes ask for a permission that sounds like spying ("record your screen", "control your computer"). This is why titles are a later, opt-in step.

### What solidtime does (and what to take)

- x-win checks the frontmost window every 100 ms natively, and solidtime re-reads it 1 s after a change, because browsers update the title late.
- Idle: polled every 1 s, threshold 5 min. The idle start is back-dated by the idle time. A gap shorter than the threshold counts as active. Lock, sleep and user switch go idle at once. On return from a long gap: Keep, Discard or Discard and start new.
- URLs lose their query and fragment before they are stored.
- Stats subtract idle time when they are queried, and group time in 10-minute buckets by the app that had most of it.
- Permissions: Screen Recording is checked with `systemPreferences.getMediaAccessStatus('screen')` and asked for by calling `desktopCapturer.getSources`. Without it, tracking runs with empty titles. Automation is not handled at all.
- Packaging: Electron, Developer ID signing, hardened runtime, notarization in CI, no sandbox.
- **Gaps:** no app exclude list, raw titles stored, no automatic deletion, no Automation explanation.

**License:** solidtime is AGPL-3.0. Hasu takes the ideas above and writes its own code. x-win is MIT and could be used directly.

## Linux

GNOME on Wayland gives no app the active window. It needs a GNOME Shell extension (Focused Window D-Bus) and the Mutter `IdleMonitor` D-Bus call, because Electron's idle time is unreliable on Wayland. Not worth it for a Mac-first app. **On Linux, Hasu uses a fake activity feed.**

## Evidence for acting in the moment

- **Just-in-time adaptive interventions** (Nahum-Shani et al.): decide at set *decision points*, from *tailoring variables*, with "provide nothing" as a real option. Too many prompts lead to habituation and overload. [PMC5364076](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC5364076/fullTextXML)
- **SitCoach**, the closest example: one message after 30 min of non-stop computer use, then none for 2 hours (same source).
- **Timing:** interrupting at a task boundary caused less time to resume and less annoyance than in the middle of a task (Iqbal and Bailey 2005). App switches and coming back from idle are likely boundaries *(our inference)*.
- **Blocking distractions** (Mark, Iqbal, Czerwinski 2017, n=32): more focus, but people with less self-control worked longer without breaks and felt more stress. So any focus help must come with break prompts. This is the hyperfocus risk.
- **Neurodivergent self-tracking:** "self-tracking is often framed as enabling self-insight, this is rarely our experience as neurodivergent individuals" (CHI 2026). Task tools for attention difficulties "assume consistent self-regulation and linear time". Insight has to come to you as a short fact at the right moment, not as a dashboard.
- **Planning:** people underestimate how long things take because they remember past durations as shorter (Roy et al. 2005). Seeing the real past durations brought predictions close to them in one study. Tasks under 5 minutes are *over*estimated.
- **Attention numbers, carefully:** Mark's "47 seconds per screen" and "25 minutes to come back" come from her book, not one paper. Mark 2008 (n=48): interrupted work finished faster but with more stress.

Full source list from the research: see the links above; the rest are in the session log of 2026-11-29.

## Proposed design

### Data and privacy rules

1. **Raw samples stay on the Mac and in memory.** Hasu stores *stretches*: start, end, app, category (Code, Talk, Read, Write, Design, Browse, Other), and whether you were away.
2. **Categories by rule, not by model.** An app list (VS Code → Code, Slack → Talk), first match wins, changed in chat ("Figma is design"). Same as Timing and ActivityWatch.
3. **Excluded apps** are counted as "Private", with no app name.
4. **Titles, if ever turned on:** used only to pick a category at capture, then dropped. URLs: domain only.
5. **Retention:** stretches are kept for the day only. Memory (`DayRecord.activity`) keeps totals: planned focus, deep minutes in it, time at the computer, switches, longest run. No app names.
6. **The model never sees raw activity.** The brief gets day totals and the current stretch, the same as notes.
7. **Pause in one tap.** Hasu says when it is not looking.

### Pure logic (built and tested on Linux)

- `activity/stretch.ts`: `(state, event, now) → {state, closed?}`. Events: `focus(app)`, `idle(seconds)`, `lock`, `unlock`, `sleep`, `wake`. Back-dated idle, short gaps count as active.
- `activity/stats.ts`: per block of the plan, minutes in each category, switches per hour, longest unbroken stretch, time away.
- `activity/signals.ts`: hyperfocus, drift, back-from-away, late, using the existing `nudge` card and its limits (one open, at most 3 a day, a cooldown of 2 h per signal, only at a boundary).
- `insights`: actual vs planned per block kind for Open the day; new `came with` patterns.
- A **fake feed** in the TEST bar: "2 h hyperfocus", "drifting morning", "away 25 min".

### On the Mac

- A small tracker that sends the same events. **Choice:** Electron with x-win or a Swift helper, or Tauri with Rust. Tauri apps are much smaller (7 MB vs 269 MB in one 2026 benchmark) and call AppKit directly, but Hasu is React today, which works in both. Decide on the Mac.
- Developer ID signing and notarization ($99/year Apple account), no sandbox, no App Store.
- Permission copy that says what is read and what is not.

## Built

Step 1, on Linux:

| File | What |
|---|---|
| `src/domain/activity.ts` | Events to stretches (`track`), `statsOf`, `runOf`, `summaryOf`, `activityLine` (Close), `briefLine` (the model), `focusRate` and `planLine` (Open). Category rules, your own rules, private apps. |
| `src/domain/signals.ts` | `activityRules`: hyperfocus (2 h, said at the next switch or at 2 h 30), drift (15 of the last 20 min of a focus block in messages and the browser), back (away 20 min or more, said in the first 2 min). Same limits as every signal. |
| `src/domain/insights.ts` | Pattern `switches-overthink`. |
| `src/activity/feed.ts` | The tracker contract (`window.hasuDesktop.onActivity`, `toEvent`) and the TEST scenes. |
| Chat | "pause tracking", "resume tracking", "where did my time go", "count Figma as code", "WhatsApp is private". |

Step 2, on the Mac. The shell is Tauri 2, chosen over Electron and x-win because the Rust side never reads the window list, so a title never enters memory. The app is about 30 times smaller. How to build, sign and notarize: `docs/desktop.md`.

| File | What |
|---|---|
| `src-tauri/src/tracker.rs` | Native signal to `TrackerEvent`. The app is sent only when it changes. Names are trimmed and cut to 60 characters. Idle is whole seconds, and bad values are dropped. `current()` gives the app in front. Covered by 8 `cargo test` tests. |
| `src-tauri/src/mac.rs` | `NSWorkspace.frontmostApplication.localizedName` on app activation, `CGEventSourceSecondsSinceLastEventType` every 5 s, the `com.apple.screenIsLocked/Unlocked` distributed notifications, and `NSWorkspaceWillSleep/DidWake`. No permission is needed. |
| `src-tauri/src/lib.rs` | Emits `hasu://activity`. The `activity_now` command gives the app in front at subscribe time. Closing the window hides Hasu, so counting goes on. `HASU_TRACE=1` prints events to the terminal, in dev builds only. |
| `src/activity/tauri.ts` | `window.hasuDesktop` from `window.__TAURI__`. It passes on only the contract's fields, so a stray title or URL is dropped. Installed in `main.tsx` before render. |

Live on the Mac (2026-11-29, Intel, macOS 15):
- Switches between Calculator, TextEdit and Helium became stretches.
- 2 h 21 min with no input became one away stretch from 13:57 to 16:19, back-dated.
- "where did my time go" answered "At the computer 4 min. Other apps 4 min. Longest without a break 3 min."
- "pause tracking" stopped recording at once, and an app switch while paused was not counted.
- Not checked live: lock, unlock, sleep and wake (tests only). The back line did not show, as designed: it speaks only in a focus or shallow block, and the day was a free Sunday.

### Contract for the Mac tracker

The desktop shell exposes `window.hasuDesktop = { onActivity(cb) => unsubscribe }`. It calls `cb` with:

- `{ t: 'app', time, app }` when the app in front changes. `app` is the app name. Never a window title.
- `{ t: 'idle', time, seconds }` every 5 to 10 s: seconds since the last input. This is also the beat that tells Hasu it is listening: more than 2 min without one (Hasu quit, restarted, or on the mock Monday) is not counted as work or as a break (T23).
- `{ t: 'lock' | 'unlock' | 'sleep' | 'wake', time }` from `powerMonitor`.

`time` is epoch ms. Hasu does the rest: away after 5 min, back-dating, stretches, signals. Neither macOS permission (Screen Recording, Accessibility) is needed for this.

## Risks

- **Feeling watched.** Mitigated by no titles, no dashboard, facts not scores, one-tap pause.
- **Shame from numbers.** Only "came with", never "productive" or a score.
- **Nudge fatigue.** The existing signal limits, plus a cooldown, plus "only at a boundary".
- **App ≠ work.** A browser can be work or not. Without titles, Browse stays one category. Accept this in v1.
- **Data in localStorage today.** A desktop shell needs a real local store (SQLite) before tracking is turned on.

## Recommendation

Go, in two steps:
1. **Now, on Linux:** the pure logic, the fake feed in the TEST bar, and the three Hasu uses (plan, advise, act) driven by it. No permissions, no native code.
2. **On the Mac:** the tracker for app and idle only, then real use for a week before considering titles.
