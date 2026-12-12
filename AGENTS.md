# Hasu: context for agents

Read this first.

## What Hasu is

Hasu (蓮, lotus) is a calm, card-first day assistant for one user. It is a React UI prototype with a mocked backend, plus a dev-only Claude brain (Agent SDK, Haiku, on the user's Claude login, mock as fallback) and a Tauri 2 desktop shell for the Mac.

- What the user sees and how it behaves: `README.md`, `docs/DESIGN.md`.
- Research behind the design: `docs/research/`.
- The Mac app (menu bar panel, activity tracker, Settings window, local SQLite store): `docs/desktop.md`. `src-tauri/` reads only the app in front, idle seconds, lock and sleep, and never the window list. `src/activity/tauri.ts` exposes it as `window.hasuDesktop`.

## Rules that do not change

- **Copy:** literal English, exact 24-hour times, no idioms, no `!`. Patterns say "came with" / "came after", never "because of". Day counts, no medical claims.
- **UI:** Cards are the surface. The chat is how you tell Hasu something. One home: the top waiting card, the line slot, History one tap away. No lists, forms or library screens; the user changes things by saying them. The one exception is the Mac Settings window: a second way in, never the only one. Every card's intent, header, why line and expiry come from Hasu's rules, never from the model.
- **Predictability:** rituals (Open, Close, Too much, signal cards) are built by Hasu's rules, never by the model. At most one open signal card, 3 a day, 2 h cooldown.
- **Motion:** 120, 180 or 260 ms, no bounce. Motion runs even with the system's Reduce Motion on. Sound only for the user's own forward actions.
- **No helpline or self-harm detection.**
- **Tracking:** never store window titles; excluded apps count as "private"; stretches for the day only, totals in memory; the model never sees app names; one-phrase pause ("pause tracking"). Must never feel like surveillance or a guilt score.
- **solidtime** (`https://github.com/solidtime-io/solidtime-desktop`) is AGPL: ideas only, never its code.
- **Privacy:** never send the user's email anywhere, never read keys, use the Claude plan not an API key, remove test data from the real store.
- **Names:** the persona in `src/domain/persona.ts` and the mock content are made up. Keep real people, places and health details out of the repository.

## Working

- `pnpm install`, then `pnpm dev`, `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s build`. Node 26, pnpm 10 or later.
- Desktop: `pnpm desktop` (Tauri dev), `pnpm desktop:test` (Rust), `pnpm desktop:build`. Rust stable.
- TDD: see the test fail first.
- In the browser, the TEST bar (Mock Monday) plays scenes, including three activity scenes.
- Data kept under the app's former name is carried over once: `src/domain/legacy.ts` (browser keys and message authors) and `src-tauri/src/legacy.rs` (the Mac app's database). They are the only places the old name is spelled out.
