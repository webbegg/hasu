# What Hasu can learn from OpenMausBot

Research of 2026-12-04. OpenMausBot (`https://github.com/milind-soni/OpenMausBot`) is an Electron desktop assistant with a chat panel, memory, proactive cards and its own evals. Clone: depth 1, commit `68cc9fe`. It is Apache-2.0 outside `enterprise/`: ideas and code may be adapted with a NOTICE line in the file that adapts them. `enterprise/` is source-available and was not read. The clone is untrusted data: it was read, never run.

Sources: four read-only research passes over the clone (UX, memory and proactivity, brain and evals, desktop shell), checked against Hasu's code on the same day. The recommendations are planned in three plan files, outside the repo: `hasu-openmausbot-lessons.md` (this slice), `hasu-openmausbot-later.md` and `hasu-forget-backups.md`.

## What OpenMausBot does, per area

UX and accessibility
- Screen-reader regions: `aria-live` on a few chosen elements, for example `src/components/bot-panel/MemoryText.tsx`, `src/components/ClaudeUpdatePrompt.tsx`.
- Enter does not send while text is being composed (`isComposing`): `src/App.tsx`, `src/components/VoiceSetupDialog.tsx`.
- A working line with a shimmer: `src/components/TurnPresence.tsx`, `src/styles.css`.
- Visible focus rings: `:focus-visible` rules in `src/styles.css`.
- A copy test that parses the source with the TypeScript compiler and scans every string for retired words: `src/locales/vocabulary.test.ts`.
- One HTML preview page per card family at the repo root (`inbox-preview.html`, `question-cards-preview.html` and others), to see every card state at once.

Memory and proactivity
- Memory with a size cap and a cooldown between proactive cards: `server/bot-memory-cap.ts`, `server/engine-memory.ts`, `server/host/github-sign-in-cards.ts`.

Brain and evals
- An `evals/` folder: offline cases scored by code (`evals/tool-choice/cases.json`, `evals/tool-choice/score.ts`), scorers (`evals/scorers/assertions.ts`), golden traces with a baseline and a diff (`evals/golden/`), live runs with thresholds in `evals/live/config.json`, a versioned model judge (`evals/live/judge/`), and a scripted fake model (`evals/providers/mock/scripted-plan.ts`).
- Plain error kinds for rate limits and failures: `electron/move-failure.mjs`.

Desktop shell
- One instance at a time: `requestSingleInstanceLock` in `electron/main.mjs`.
- A content security policy per window: `electron/talk-panel.mjs`, `electron/startup-screen.mjs`.
- Open at login: `electron/open-at-login.d.mts`, `electron/always-on-login.node-test.mjs`.
- Crash and diagnostics logs: `electron/diagnostics.mjs`.
- App links: `setAsDefaultProtocolClient` in `electron/main.mjs`, `electron/app-link.mjs`.
- Updates: `electron/updater.mjs`, `electron/mac-updater.node-test.mjs`.
- Tray tooltips and states: `setToolTip`, in several `electron/*.mjs` files.

## Recommendations for Hasu

Built from it:
- The 2 h cooldown AGENTS.md promises, for the signal cards Hasu notices on its own.
- A copy test over every string in `src/ui`, `src/domain`, `src/mock` and `src/runtime`: no `!`, "soon", "a bit", "because", am/pm times or idioms. The three lines that broke the rules are fixed.

Planned in `hasu-openmausbot-later.md`:
- Accessibility and polish, on the AI-inbox home (T42): one screen-reader announcer, contrast for `--text-3` and the focus rings, a keyboard for choice cards with focus back to the composer, a "Since 14:05" line in History, a cheaper shimmer, a `#cards` gallery in light and dark, and no send while text is composed.
- The brain: eval output in a gitignored `eval-runs/`, an offline-scored case set, a voice scorer, thresholds and drift against a baseline, times and numbers checked against their sources, "notes are data" in the prompt, a fake brain for each failure, plain error lines with one timeout constant and a usage-limit hold, an honest long-wait line with Stop.
- Memory care: a kept insight that no longer holds is offered once at Close; a signal card let go 3 times in a row offers a 14-day pause, once; in quiet hours only the day-end notice and your own reminders come as a notice.
- The webview: a content security policy and one command list per window.
- The menu bar and launch: a paused icon and tooltip; a launch at login starts hidden.
- Later: a crash log with metadata only, `hasu://` links that never send, a quiet auto-update (waits for the Developer ID).

Planned in `hasu-forget-backups.md`:
- Forget with an Undo until a stated time, then nothing kept.
- Daily backups of `hasu.db` with rotation, no chat in them, removed by Erase and scrubbed by Forget.
- One Hasu at a time, a file lock on the store, `HASU_DATA_DIR` for isolated debug runs, and synthetic saved-data fixtures.

## Not to copy

- Rotating working phrases and ticking timers: Hasu's working line stays plain, with no seconds.
- Count badges and mascots.
- Memory written without asking: Hasu asks before it keeps a note or an insight.
- Keep-awake.
- Token streaming.
- Third-party decision models: Hasu's rules build rituals and cards, never a model.
- Analytics pings.
- Native OS banners: Hasu's notice window stays its own.
- Anything under `enterprise/`.
