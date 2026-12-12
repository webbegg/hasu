# Hasu: design

Hasu is a personal assistant for one person: a lead frontend engineer who is also a parent of a young child. Its job is to keep the day steady. It does not add more things to look at.

This document records the design decisions behind the prototype. Each one comes from three reference apps: nod, gentle-dot and opencode-rune.

## Principles

1. **Show one thing now.** The screen answers "what do I do right now?" Everything else is a dot, a count, or hidden.
2. **Conventions, not settings.** The day already has a shape: school run, work, pickup, home, bedtime, shutdown. Hasu knows that shape and acts on it. To change something, you say it ("move pickup to 17:00"). On the Mac there is also a Settings window (T34), a second way in for the things a Mac app is expected to have: opening at login, shortcuts, the look, and when notices come (T35). Most of it can also be said in chat; the notice settings are only in the window.
3. **Cards are the surface. The chat is how you tell Hasu something.** The home is the top waiting card, whole (T42). Every card has one intent, set by Hasu's rules, never by the model: **Do** (waits for a decision), **Know** (informs, never waits) or **Routine** (comes at its own time). Each card shows one header, "Do · Slack · 10:40", the time it leaves ("until 16:00") and one quiet line on why now. Under the top card: "2 more waiting · next at 16:15", then the line slot (Hasu's newest line or know card, one at a time), then "Earlier today: 5 handled" and History. Cadence: during a focus block, what is not urgent waits until the block ends; a reply to you never waits. Caps: one open signal card, 3 a day, 2 h apart; a do card whose time went by settles as "Passed at 16:15", with no blame. The composer keeps every command; Reply on a card sends a message about that card and settles nothing. The full conversation is History, one tap away, with no threads and no "new chat" (gentle-dot S22, nod).
4. **Decide, don't type.** Questions come as lettered choices. Approvals have a verb button: Send, not OK. Once answered, a card collapses to its result (nod `action-card-settled`, rune "N answered").
5. **Time is visible and exact.** Time is hard to feel for a person with attention difficulties, so every transition is announced at T-20, T-10 and T-0. Time left is a thin bar plus "18 min left". No seconds tick, and Hasu never guesses ("soon", "a bit").
6. **Context switches leave a breadcrumb.** Before every switch, Hasu saves where you were and offers it back when you return.
7. **Words mean exactly what they say.** No idioms, no hype, no exclamation marks, no rotating playful words (the nod live line was rejected for this persona). One message is one idea.
8. **Calm motion.** Animations run 120, 180 or 260 ms with zero bounce. A loop runs only while Hasu works or needs you. Motion runs even when the system's Reduce Motion is on. That is a deliberate choice: many Macs have it on, and Hasu's motion is part of its calm.
9. **Shield focus.** During a focus block, incoming messages wait. You see one quiet count and read them when the block ends.
10. **"Too much" is always one click away.** It hides everything except the smallest next step.

## Surfaces (the whole app)

| Surface | What it shows | How to get there |
|---|---|---|
| Today (the home) | The mark, the clock and the mode. A **Now** card for the current block, its time-left bar and the next block. The top waiting card with Dismiss, Reply and Later; the line slot; "Earlier today: N handled". The composer. | Always |
| History | The day's conversation, in order. A card that still waits is one line there. | **History ›** on the home; **Back to now** or `Esc` returns |
| Focus | Full screen: the block title, a draining ring, "Park a thought", and End. | **Start focus** on the Now card, or `F` |
| Too much | One sentence and a slow breathing circle. | The "Too much" pill, or `Esc` twice |
| Dev bar | Time travel to a scene, clock speed, restart the day. For testing only. | `` ` `` |

**The menu bar (T29).** On the Mac, Hasu lives in the menu bar, not the Dock. A faint lotus (the mark, monochrome) sits there:

- Click it: Hasu slides in from beyond the right edge of that screen as a 440-point-wide panel, the full height of the screen, with 12 points of room on every side (T30). Click it again, click anywhere else, or press Cmd+W: it slides back out. Tracking keeps running.
- Right-click it: Open Hasu, Pause tracking (Resume tracking while paused), Settings…, Quit Hasu. Pause and Resume do exactly what typing them does, and Hasu says the same line in the chat.
- Starting Hasu, or opening Hasu.app again, opens the panel.
- The panel has no title bar buttons, and the lotus has no badge, count or color: it never asks for attention.

**No pops (T30).** Nothing on screen changes in one jump.

- **The panel shows only finished content.** It is placed invisibly, and appears only once Hasu reports a painted frame: rendered, in Inter, at the time now. It waits 100 ms at most, so a click never feels late.
- **The panel's motion.** It slides in over 260 ms with a gentle start and slides out over 180 ms, easing in.
- **While the panel is hidden, nothing animates.** A card that arrives then is already in place when the panel opens. Timers keep running, so the clock is never stale.
- **Size changes glide.** Anything that changes height glides there in 180 ms: a card that settles, a step of Open, the Now card, the loops row, a line being typed (`Grow`). A face that changes crossfades in place. A row that comes or goes folds by its height.
- **History scrolls smoothly.** It follows new content down in 180 ms, and you scrolling stops it at once.
- **No scrollbars until you scroll.** Anything that scrolls is a scroll area: no system bar, and a thin thumb that fades in while you scroll and fades out a moment after you stop. You can drag it. When Hasu follows new content down, the thumb stays hidden.
- **A button that comes and goes keeps its place.** Send fades in and out, so nothing re-wraps or shifts.
- **Durations are checked.** `src/styles/motion.test.ts` enforces 120, 180 or 260 ms and no delay longer than 120 ms. A bar or ring that glides between clock ticks is marked `/* progress */`.
- **A render error never leaves a blank panel.** The page reloads into the saved day. A second error within 10 s shows one line and Reload instead.

**Settings (T34).** A normal Mac window, 780 by 580 points, in Hasu's look: a sidebar of sections, and rows of one setting each (a title, one plain line, a control on the right). It opens from the lotus's menu, `⌘,` in the panel, or "settings" in chat, at once: it is made hidden a moment after launch, so its rows are ready before you ask (in the first moments after launch it waits 120 ms at most). A value not loaded yet shows as a quiet placeholder the size of its control, with no motion. Closing it (its button or `⌘W`) gives the keyboard back to the app you were in.

- **General.** Open at login (on by default; the first start of the installed app turns it on, and from then on macOS has the say). Sounds. Appearance: follow macOS, dark or light. The version.
- **Shortcuts, from any app.** Open Hasu `⌥Space` (show or hide the panel, the cursor in the message box). Pause or resume tracking `⌃⌥P`. Do it, from a notice `⌃⌥↩` (its main button, as a tap; not in the first 0.7 s of a new message). Send the notice back `⌃⌥→`. These two are Hasu's only while a notice is on screen; the rest of the time the keys stay with other apps. Click one and press new keys: it needs `⌃`, `⌥` or `⌘` with a key; Delete clears it; Esc keeps it; a shortcut already used for another action, or taken by another app, is named in amber. No shortcut needs a macOS permission.
- **In the panel,** for reference: `⌘,`, `←` `→` on the top card, `↩` and `⇧↩`, `F`, `Esc` twice.
- Notices, Your day, Tracking, Replies and Data come next (T35, T36).

**Notices (T31).** While the panel is closed, an urgent card or line comes to you as a notice: its own small window in the top right corner, the card only, in Hasu's look.

- **Urgent only.** A long stretch with no break (2 h by default), focus still on after work ends (18:00 by default), focus drifting, pickup and leave times. Everything else waits quietly in the panel. In Settings, notices can be turned off (everything waits), kept off full-screen apps, and both times changed (T35).
- **One at a time, the newest.** An older one is not shown after it; it waits in Hasu.
- **It slides in like the panel**, from beyond the right edge, once its card is painted, and never takes the keyboard from the app you are in. It is above everything on the Mac: every app, the menu bar, and full-screen apps on any space. A click on it leaves the app you are in active. A new message crossfades in place and the notice glides to its height.
- **It stays until you deal with it.** Tap the card as in the chat. "Got it" for a line. Swipe it right (two fingers or a drag) and it goes, still waiting in Hasu. "Hasu · 16:15" at the top opens the panel. After a click, the app you were in gets the keyboard back.
- **Seen in the panel, it never comes.** Opening the panel hides the notice, and a message seen there is handled.
- Silent, like everything Hasu does on its own. Your tap plays its usual sound.
- **Quiet hours (T46).** In quiet hours only the end of the day and reminders you set come as a notice. A leave or breaks line that arrived in quiet hours never comes as a notice later; it waits in the panel. "Which notices" says so.

## Cards

Hasu can post seven kinds of card. It never chooses colors; it uses tone words (borrowed from rune-parts): `done`, `next`, `risk`, `calm`.

- `checklist`: a routine such as Morning or Bedtime. Tapping an item crosses it off and collapses it. The card shows a deadline.
- `plan`: "Today's 3". Accept or swap. Never more than 3 items.
- `approval`: a draft message. You can see who it goes to and the body. The buttons are Cancel and the verb.
- `choice`: A, B or C, plus "Type your own".
- `transition`: "Pickup at 16:30. Leave at 16:15." It offers to save a breadcrumb.
- `brief`: meeting prep in at most 3 points.
- `wins`: the shutdown recap. What got done, and the first thing for tomorrow.

**The home (T42; was the stack, T24, and Go through, T25).**
- The top waiting card is whole and ready to answer. One card edge shows behind it when more wait.
- Order, by rule: cards with a time first (the soonest first), then the newest.
- Under it: "2 more waiting · next at 16:15" (the cards after the top one). In History, a card that still waits is one line, "Waiting".
- Nothing waiting: "Nothing needs you." and "Next: Pickup at 16:15."
- Research: `docs/research/card-stack.md`, `docs/research/ai-inbox.md`.
- Tap to act. A swipe never performs the card's action.
- Left (drag, two-finger swipe, or the left arrow) dismisses. "Dismissed · Reply to Sam" shows Undo for 5 s. In the chat, the card settles as "Dismissed at 10:42".
- Right is Later, with one time and no menu: the end of this block, else the next one, else in 1 h. A card with its own time comes back 5 min before it, and Later is not offered when that is too close.
- At most 2 Laters per card, then: "Later twice already. Do it or dismiss it."
- Open and Close the day cannot be dismissed: "Open and Close the day stay until they are done."
- A drag never presses a button on the card, even if it started on one. Held arrow keys and arrows with a modifier do nothing.
- Motion (T26): the card follows the drag and tilts up to 6°. Letting go past 120 px, or a quick fling, throws it in 180 ms with no bounce; otherwise it returns in 180 ms. The next card rises in 260 ms. An answered card leaves upward.
- In the Mac app, crossing the 120 px line gives one light haptic tick on a Force Touch trackpad.
- Reply (approval, choice, brief and answer cards) puts "About: Reply to Sam" above the composer. The message you send is about that card; it settles nothing.

## Habit chips at Close

- Counted habits (Coffee, Water, Overthinking, and a new habit logged without minutes) are counters. Tap the label to add one. A minus on the left removes one, and the count sits in a sea glass bubble on the right. At 0 the chip is off: no minus, no number.
- The minus slides in over 180 ms. The number pops once over 120 ms, with no bounce.
- Minutes habits (Walk or exercise, Reading) stay on/off, with their minutes shown ("Reading 20 min"). You say the minutes in chat.
- A count, not a score: no goal, and no colour change at any number. Chat and the chip move the same number.

## Agent state

There are three states, shown by the mark, the live line and the dots:

- **idle**: slow breathing (6 s).
- **working**: an orbit (1.4 s) and one honest live line ("Reading PR #482 · 3 files").
- **needs you**: an amber rim and a gentle pulse (2.4 s). The number of cards waiting for you appears on the dot.

Messages you send while Hasu works are queued and shown dashed. The composer is never locked.

When Claude takes 10 s or more, the live line adds "· waiting for Claude since 10:42" and a Stop button, on the home and in History. Stop says "Stopped at 10:43. Nothing changed." and nothing else. The mock brain never shows this. When Claude does not answer, Hasu's rules reply, and the quiet line under that reply says why, then "This reply is from Hasu's rules.": "Claude took more than 25 s.", "Claude is signed out.", "Claude's answer did not fit.", "Claude's limit resets at 14:00." (or "on Mon at 09:00"), "The Mac is offline.", or "Claude did not answer.". While a usage limit holds, Hasu does not ask Claude until the reset (S18, S19).

## Tokens

- Neutrals: warm dark by default (`#141312` up to `#f4f1ec`). A light theme follows the system setting.
- Accent: sea glass, `#8fd3c4`. Needs-you: amber, `#e8b96a`. Risk: `#f08a7e`. Color always comes with text or an icon.
- Type: Inter Variable. Body 15/24, UI 13/18, Now title 22/28 at weight 560. Numbers use tabular figures.
- Radii: 8 for controls, 14 for cards, 22 for overlays, 999 for pills.
- Easing: enter `cubic-bezier(.2,.8,.2,1)`, exit `cubic-bezier(.4,0,1,1)`, travel `cubic-bezier(.65,0,.35,1)`.
- Reading column: 640 px.
- Contrast: quiet text (`--text-3`) is 4.5:1 or more on every background, focus rings (`--focus-ring`, `--focus-ring-quiet`) 3:1 or more, in both themes (T44, `contrast.test.ts`).

## Screen reader and keyboard (T44)

- One voice: the Announcer says Hasu's finished line, "Hasu asks: Reply to Sam" for a new top card, and "Now: Focus block 2" at a block change. Nothing that changes with the clock is read: History, the Now card and the mode line stay silent. Only the Announcer and the two toasts (park, Dismiss/Undo) are live.
- A choice card is a group: the arrows move (and wrap), Home and End go to the ends, a, b, c pick while focus is inside it. Inside a card, ← and → never dismiss or send Later.
- After the top card leaves by your action, focus goes to the next card, else to the composer.
- Enter never sends while an input method is composing a character.
- History shows "Since 14:05" above the first Hasu message you have not seen: after the panel was hidden or History was closed. Kept in memory only.
- `#cards` (dev only) shows every card kind in each status, in light and dark.

## Sound

A sound plays only because you just did something that moves forward. Hasu itself is silent: no sound for incoming messages, reminders or anything it does on its own.

| Your tap | Sound (Tactile, picked in the sound lab) |
|---|---|
| Check an item | tick |
| Add one to a habit at Close | tick |
| Check the last item of a routine | finish (two clicks, rising) |
| Send, Save, Got it, lock the plan, pick a choice | send (press and release) |
| Park a thought | park (low thock) |
| Close the day, end focus yourself | close (three clicks, rising) |
| Later on a card in the go-through view | park (low thock) |
| The last waiting card handled in the go-through view | finish (two clicks, rising) |
| Skip, Cancel, Dismiss, unchecking, a habit's minus, typing, Esc, overlays | silence |

- The rules are tested: short (0.2 to 1 s), at or under 4 kHz, never louder than full scale, completions rise, and the same sound every time.
- The sounds are generated live with Web Audio, with no audio files. The recipes are in `src/sound/recipes.ts` and the chosen set is in `src/sound/hasu.ts`.
- To switch them off or on, type `mute` or `sounds on` in chat, or use Settings > General on the Mac. Restart day keeps your choice.
- The tester page `#lab` compares the families.

## The mock day

The prototype runs a scripted Monday on a simulated clock (see `src/mock/script.ts`):

| Time | Scene |
|---|---|
| 07:15 | Morning routine checklist. It's PE today, so the sports bag goes on the list. Leave by 08:15. |
| 08:05 | T-10 before leaving. |
| 09:00 | Work starts. Hasu proposes Today's 3 from the PRs, the flaky test and Slack. |
| 09:10 | Focus block until 10:40. Slack messages from Sam wait. |
| 10:40 | The block ends. One message waited, and its reply is drafted for approval. |
| 11:20 | A 3-point brief before the 11:30 product sync. |
| 13:00 | Lunch: step away. |
| 16:10 | Pickup T-20. Breadcrumb offer. |
| 16:15 | Leave now. |
| 19:30 | Bedtime routine. Lights out at 20:30. |
| 21:30 | Shutdown: wins, and the first thing for tomorrow. |

Free text goes through `src/mock/assistant.ts`:

- "too much" opens the Too much overlay.
- "remind me … at HH:MM" sets a reminder.
- "move pickup to HH:MM" changes the day.
- Anything else is parked and brought back at the next break.
