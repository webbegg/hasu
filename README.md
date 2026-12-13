# Hasu

A calm, chat-first personal day assistant that shows one thing at a time.

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)

![Hasu chat view](docs/screenshots/chat.png)

Hasu (蓮, lotus) is a clickable prototype of a personal assistant. It shows one thing at a time, and the day's conventions do the work so you don't have to configure anything. The backend is mocked, so you can try the whole flow before anything real exists.

Cards are the surface. The chat is how you tell Hasu something. The home is the top waiting card; the conversation is History, one tap away.

Design principles:

- **One thing at a time.** The home is the top waiting card, whole. No lists, forms or library screens.
- **Conventions instead of configuration.** The day already has a shape (school run, work, pickup, home, bedtime, shutdown). To change something, you say it: `move pickup to 17:00`.
- **A mocked backend, so the whole flow is clickable.** The UI only understands steps. A scripted mock day plays every scene, and an optional Claude brain answers free text in dev.

The design decisions are in [docs/DESIGN.md](docs/DESIGN.md).

## Features

- **Real day or Mock Monday.** Hasu follows the real clock and saves the day in the browser, or plays a scripted Monday you can jump around in.
- **Open the day and Close the day.** Two short rituals: sleep, energy and the one thing that matters; then wins, habits and a look back.
- **Habits by saying them.** `coffee`, `2 coffees`, `walked 30 min`, `slept badly`. Logging never calls the model.
- **Signals.** One small action for your body at a natural pause, such as a break after a focus block. Do it or Skip, then one tap on whether it helped.
- **Insights.** Patterns counted from your own days and kept only if you keep them, always in day counts, never as a cause.
- **Ideas.** Paste a link or write `idea: …` and Hasu files it under a topic. Ask a question your notes can answer and it answers from them.
- **Too much.** A short flow for overwhelmed moments: what is happening, one thing to do, did it help, what came before.
- **Activity (Mac).** In the desktop app, Hasu sees which app is in front and when you are away. Never window titles.
- **Mac menu bar app.** A lotus in the menu bar slides Hasu in as a panel, with notices, a Settings window, global shortcuts and a local SQLite store.
- **Answer cards and a Claude brain.** In dev, free text can go to Claude through your own Claude Code login. Rituals are always built by Hasu's rules, never by the model.
- **Calm by rule.** Literal English, exact 24-hour times, no `!`, motion of 120, 180 or 260 ms with no bounce, and a screen reader announcer.

## Screenshots

![Open the day: one question at a time](docs/screenshots/open-day.png)

Open the day asks one question at a time, each with Skip.

![A drafted Slack reply waiting above a focus block](docs/screenshots/one-thing.png)

The home is the top waiting card. A reply to Sam is drafted and nothing is sent until you tap Send.

## Run it

Web (Node 26, pnpm 10 or later):

```sh
pnpm install
pnpm dev     # http://127.0.0.1:5199
```

Desktop (macOS, with a Rust toolchain, stable):

```sh
pnpm install
pnpm desktop         # Tauri dev: the menu bar app, with hot reload
pnpm desktop:build   # a release build: Hasu.app and a dmg under src-tauri/target/release/bundle
```

Signing and notarizing the build are in [docs/desktop.md](docs/desktop.md). `pnpm build` makes the web build into `dist/`.

## Scripts

| Script | Does |
| --- | --- |
| `pnpm dev` | Vite dev server on port 5199, with the dev-only Claude brain endpoint |
| `pnpm build` | Typecheck, then a production web build into `dist/` |
| `pnpm preview` | Serves the production build locally |
| `pnpm test` | Runs the Vitest suite once |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm desktop` | `tauri dev`: the desktop app in development |
| `pnpm desktop:build` | `tauri build`: the release app and dmg |
| `pnpm desktop:test` | `cargo test` for the Rust shell in `src-tauri/` |

## Configuration

Hasu works with no configuration. These variables are optional and read only by the dev server (`server/`) and the tests:

| Variable | Does |
| --- | --- |
| `HASU_MODEL` | The model the dev-only Claude brain uses. Default: `haiku`. |
| `HASU_BRAIN_FAKE=1` | Lets the TEST bar's fake brain answer with canned replies and errors, so no SDK call is made. Without it the `x-hasu-fake` header is ignored. |
| `HASU_EVAL=1` | Runs the live evals in `src/brain/eval.live.test.ts` against the real model. Off by default. |

The Claude brain makes one Claude Agent SDK call per message, signed in with your own Claude Code login, so it needs no API key. It exists only under `pnpm dev` on localhost; builds and tests never load the SDK.

The desktop shell has a few dev-only switches (`HASU_TRACE`, `HASU_NOTICE_DEMO`, `HASU_NOTICE_E2E`, `HASU_PANEL_STRESS`) described in [docs/desktop.md](docs/desktop.md).

## Architecture

```
src/domain/    types, reducer (machine.ts), selectors, the day's conventions
src/mock/      script.ts (timed scenes), assistant.ts (text → steps)
src/brain/     wire.ts (model output → checked steps), client.ts, evals
src/runtime/   useHasu: simulated clock + step runner (think, type, post cards), the store
src/activity/  the activity feed and the bridge to the desktop shell
src/ui/        Mark, Now, Home (the top card), Stream (History), Cards, Dock, Focus, TooMuch, DevBar
server/        Vite plugin + Agent SDK call (dev only)
src-tauri/     the Tauri 2 shell: menu bar panel, activity tracker, notices, Settings, SQLite store
```

The UI only understands **steps** (`think`, `say`, `card`, `do`). A real backend only has to produce the same steps.

## Testing

```sh
pnpm test            # Vitest: domain, runtime, UI markup, brain wiring
pnpm typecheck
pnpm desktop:test    # cargo test for src-tauri/
```

Tests are written first, and see the test fail before the code. The live Claude evals are skipped unless `HASU_EVAL=1` is set.

## How it works

### Your real day

Hasu opens on **your real day** by default:

- **Clock:** it follows the real time.
- **Shape:** weekdays are school days. Saturday and Sunday are free days, with bedtime.
- **Saving:** the day is saved in this browser by date. A reload picks up where it was, and a message left unanswered gets its answer.
- **A new day:** it starts empty. It carries over parked thoughts you haven't seen yet, the note on where you stopped, and the sound setting.
- **No made-up work:** the PR, Slack, CI and Today's 3 scenes are mock content, and they never play on a real day.
- **Notifications:** urgent lines (leave now, reminders) appear as silent notifications while the tab is in the background. Hasu asks for permission on your first click.
- **Where you stopped:** type `stopped: <one line>`. Hasu shows that line when you are back and on the shutdown card.

The names (your child, the school) are in `src/domain/persona.ts`, and the day shapes are in `src/domain/day.ts`. They are made up: edit them, the blocks and the scenes in `src/mock/script.ts` to make the mock feel like your day.

### Open the day, Close the day, habits

- **Open the day** comes once a day after wake-up, however late you open Hasu. It asks how you slept, your energy, and the one thing that matters, one tap each. If yesterday was not closed, it first offers to close it with one question. Every question has Skip. Typing a short line answers the one-thing question.
- **Close the day** comes at 21:30, or earlier if you type `close the day`. It shows your wins, asks whether the one thing happened, and shows today's habits already filled in, one tap to fix each.
- **Too much** during either ritual (the button, Esc twice, or typing it) shrinks it to one question: "Energy today?" or "How was today?".
- **Habits** are logged by saying them: `coffee`, `2 coffees`, `water`, `walked 30 min`, `read 15 min`, `overthinking`, `slept badly`. Add a new one with `log meditation 10 min`. Logging never calls the model.
- **Memory:** each real day becomes one record in the browser (`hasu.journal`). The first run adds 21 made-up past days, so the learning screens have data to show.

### Activity

On the Mac, Hasu is a menu bar app: click the lotus and it slides in from the right edge of the screen. While it is closed, an urgent card comes to you as a small notice in the top right corner, in Hasu's look. `⌥Space` opens it from any app; Settings (`⌘,`, or the lotus's menu) has opening at login, the shortcuts and the look. There, Hasu sees which app is in front and when you are away. Never window titles. With that:

- **Open** says how much real focus your focus blocks gave you lately, and what to expect from today's.
- **Close** shows the totals: time at the computer, by kind, and the longest run without a break.
- **Signals:** 2 hours with no break, a focus block drifting into messages, back after 20 minutes away.

Say "pause tracking" to stop it, "where did my time go" for today's totals, "count Figma as code" or "WhatsApp is private" to change how an app counts. In the browser, the TEST bar plays three made-up scenes. Research and the Mac contract: [docs/research/activity-tracking.md](docs/research/activity-tracking.md).

### Answer cards

When an answer is 3 or more things (a plan for Saturday, what is left today, options to pick from), Claude may add one small card: rows with times, one fact from your days, and chips. A chip is sent as your next message. Hasu checks every card and drops one that breaks its limits. Rituals are never built by the model. Try it with the mock: `plan saturday with Nico`. Background: [docs/research/a2ui.md](docs/research/a2ui.md).

### Signals

Hasu notices some things on its own and answers with one small action for your body. One card, one action: **Do it** or **Skip**. After Do it, one tap: did it help?

| Signal | When | Tried first |
| --- | --- | --- |
| Break | A focus block ends | Stand up, 2 min |
| Skipped breaks | You skipped 2 breaks today | 10 push-ups |
| Late | Focus is still on at 18:00 | Stop for today |
| Slipped block | A focus block ended with no focus in it, while Hasu was open | 10-minute walk |
| Coffee | Your 3rd coffee today | A glass of water |
| Overthinking | You log it | 10-minute walk |

- **Never piled up:** one open at a time, at most 3 a day (the break after focus not counted), nothing while Hasu is quiet for you or the Too much screen is open. A walk is not offered in a meeting or on the road.
- **Learning:** once an action has 3 rated tries for a signal, Hasu ranks by how often it helped you and shows it: "Helped you 4 of 5 times." At Close, it can propose the comparison as an insight: "When overthinking came up, the 10-minute walk helped 4 of 5 times. Breathing, 60 s, 1 of 3."
- **Memory:** each outcome goes into the day record (`signals`). The mock history has some, so the mock Monday shows evidence from the start.

### Insights

Hasu learns from your days and says it in day counts, never as a cause.

- **After you close the day**, Hasu proposes at most one pattern it sees in the journal: "The day after a walk, your energy was good on 11 of 11 days. After a day without one, on 3 of 9." Tap **Keep** or **Drop**. Ignoring it is fine: it comes back at a later Close. The one-question Close never proposes anything.
- **Patterns** come from counting your days, not from a script: walking and overthinking, walking and the next day's energy, 3 or more coffees and that night's sleep, bad sleep and the one thing. They need 7 days in memory, 3 days on each side, and a gap of 30% or more.
- **Kept insights steer the day:**
  - Open the day ends with the one that applies today: "From what you kept: after bad sleep, the one thing got done less often. Keep it small."
  - The 3rd coffee of the day reminds you of the coffee one.
  - The Claude brain gets them in its context.
  - `what have you learned` lists them.
- **Memory:** your choices last across days, in `hasu.insights`. On the mock Monday they reset with the day.

### Ideas

Catch anything in one message. Hasu files it under a topic, with no form and no library screen.

- **Catch:** paste a link (`https://…`, YouTube or Vimeo counts as a video), or write `idea: …`. Hasu answers "Filed under Design tokens. 3 related." and shows those 3 past items.
- **Plain thoughts** are parked as before. If one fits a topic ("Nico needs new football boots"), it is also filed there.
- **Wrong topic:** `file it under Baking`, `move it to Nico` or `that goes in Home`. A new name creates the topic, and Hasu learns that idea's words for it, so the next sourdough link goes to Baking.
- **Recall:** `what do I have on tokens` shows the topic as one card, newest first. A word that is not a topic searches every idea. `my topics` lists them with counts.
- **Close the day** shows "Caught today: 4 ideas: Design tokens, Baking, Nico."
- **Memory as context:** a question your notes can answer is answered from them, not parked: "How should I start the tokens RFC?" gets the closest note. Under the answer, one quiet line says what Hasu drew on, "From your notes: 4 items in Design tokens". Tap it to open them. A thought filed under a topic shows the same line. With the Claude brain on, the same notes go into its context, and the line is worked out by Hasu, not by the model, so it never shows notes the model was not given.
- **Memory:** ideas last across days, in `hasu.ideas`. The first run seeds 14 made-up ideas in 5 topics. On the mock Monday nothing is saved.

### Too much

The button, Esc twice, or typing it. It never asks for an emotion word, only what is happening. Research behind it: [docs/research/too-much-flow.md](docs/research/too-much-flow.md).

1. **What is happening?** One tap, or press a key from 1 to 6: Too many things, Can't start, Thoughts looping, Angry or wound up, Too loud or too bright, Empty or shut down. 0 is Not sure. Typing it also works and skips this step: `stuck`, `thoughts looping`, `so angry`, `too loud`, `shut down`.
2. **One thing to do,** with its duration and why Hasu picked it ("Helped you 4 of 5 times"). Above it, Hasu shows what it already saw today ("Hasu saw: bad sleep, 3 coffees") and the pattern from memory ("Thoughts looping came after bad sleep 4 of 6 times"), without asking. Then Start, Something else (shown once), or Nothing, just log it. Hasu offers nothing you cannot do where you are, such as a walk during the school run or with Nico.
3. **Did it help?** One tap, when it should be over: right after a guided one, or at the time Hasu told you. Same or Worse offers one more try without that option. Worse means Hasu does not offer it again today for this.
4. **What came before?** On the same card, one more tap. It asks about things in the day, not feelings: bad sleep, coffee, meetings, an unclear task, a deadline, something someone said. What Hasu saw is already picked (dot), so Save is enough, and Don't know is fine. After "Nothing, just log it", this is the only question.
5. **Learn.** Every moment goes into the day record. The ranking uses your record once a countermeasure has 3 tries, and the evidence order before that. Patterns show from 3 moments, when one cause is in at least 2 of them. Close the day shows one line, for example "2 times. Helped: 10-minute walk. Before it: bad sleep."

- **Empty, shut down** asks nothing. Hasu holds its messages until you write.
- During **Open or Close**, the first press shrinks the ritual. The second press opens this.

### Test the flow

Press `` ` `` or click the dashed **TEST** pill. To practise, switch **Real day** to **Mock Monday**. It is a separate day that is never saved. Its scene bar jumps to any moment, and you can set the clock speed (pause, 1×, 10× or 60×). **Restart day** clears whichever day is showing.

| Key | Does |
|---|---|
| `F` | Start or reopen focus in a focus block |
| `Esc` | Close the top layer. Pressed twice on the plain screen, it opens "Too much" |
| Any letter | Starts typing in the composer |

Things to type: `stopped: cart.spec.ts, line 40`, `mute`, `sounds on`, `too much`, `remind me to call the dentist at 10:15`, `move pickup to 17:00`, `what's next`, `done`. Anything else gets parked and comes back at shutdown.

### Claude brain (spike)

In the TEST bar, switch **Mock brain** to **Claude Haiku**. Free text then goes to `POST /api/brain` on the Vite dev server.

- **Model's limits:** it gets the day as plain text and answers with `{say, ops}` (park, remind, move, focus, done). It has no tools.
- **Checks:** `src/brain/wire.ts` validates every op against the plan before it becomes a step.
- **Stays local:** `mute`, `sounds on` and `too much` never wait on the model.
- **Fallback:** when Claude fails or times out after 25 s, the mock answers. The TEST bar shows why.

The **Sound lab** (link in the TEST bar, or `/#lab`) compares the action-sound families with their animations.

## License

[MIT](LICENSE), © 2026 Marcos Juan.
