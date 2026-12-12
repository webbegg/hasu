# A2UI as Hasu's UI engine: research and trial

Question from the user (2026-11-29): can Google's [A2UI](https://a2ui.org/) be Hasu's UI engine, so the UI adapts to the context instead of being fixed?

Status: **trial done, A2UI not adopted** (the user's choice, 2026-11-29). The spike was not merged. The idea is built in Hasu's own format: see [Outcome](#outcome).

## What A2UI is

Sources: a2ui.org, the `google/A2UI` repo (commit of 2026-11-26), the React renderer README, the agent SDK README and the v1.0 protocol spec.

- An agent sends UI as **JSON data, never code**. A renderer draws it with components the app registered in a **catalog**. Anything outside the catalog is rejected.
- **Protocol v1.0** is current. The UI is a flat list of components linked by id (`createSurface`, `updateComponents`, `updateDataModel`). Components bind to a data model with `{"@path": ...}`, so data can change without a new layout.
- A tap sends an **action** (`event` with a name, an optional `userMessage` and a context) back to the agent.
- **Renderers:** React, Lit, Angular, Flutter, SwiftUI, Compose. **Agent SDKs:** Python, TypeScript, Dart. Not tied to Gemini.
- **Inference formats:** the model can write the JSON directly, or **A2UI Express**, a compact syntax (`root = Card(children=[Item("Park", meta="10:00")])`) that the agent SDK compiles and checks.
- **Versions (2026-11-29):** `@a2ui/react` and `@a2ui/web_core` 0.16.1, `@a2ui/agent` 0.2.1. Apache 2.0.

## Fit with Hasu

| | For Hasu | Against Hasu |
|---|---|---|
| Model | Hasu already works the same way: the UI reads `Step[]`, cards come from a fixed set of kinds. A2UI is a standard for it. | |
| Catalog | Locked: the model can only place what Hasu designed. Keeps the minimal surface. | |
| Flexibility | Open questions ("plan Saturday with Nico") can get a small card with no new card kind in code. | |
| Predictability | | For a user who finds change hard to absorb, a screen that changes shape is a cost. Rituals must look and act the same every time. |
| Maturity | | 0.x packages, v1.0 protocol just current. Expect breaking changes. |
| Cost | | The prompt grows by the catalog and grammar. The model writes more. See the numbers below. |
| Polish | | Motion, settled states and sounds are ours to build inside each component. The basic catalog is not used. |
| Future | The same messages could drive a native app (Flutter, SwiftUI). | |

## The approach tried: one format, two levels

1. **Ritual widgets, sent by Hasu's rules.** The nudge card is now an A2UI surface with one `Nudge` widget bound to the card as its data model. The model never sends widgets: they are not in the catalog the model sees. Nothing visible changes.
2. **Small blocks, composed by the model.** For open answers only: `Card`, `Line`, `Item`, `Evidence`, `Chips`/`Chip`, `Actions`/`Button`. Hasu's limits on top of the catalog (`src/a2ui/limits.ts`):
   - One surface per answer. The root is one `Card`.
   - At most 6 items, 6 chips, 2 buttons, 3 lines. At most 18 components.
   - Plain text only, at most 160 characters, no exclamation marks. No data model.
   - The only event is `say`: a tap sends the chip's words as your next message. A button can never do more than that.
   - A refused card is dropped and the sentence stays.

### Code

| File | What |
|---|---|
| `src/a2ui/catalog.ts` | The component APIs (Zod), shared by the brain and the renderer. |
| `src/a2ui/limits.ts` | Hasu's house rules on a model-built surface. |
| `src/a2ui/widgets.ts` | `nudgeSurface(card)`, `nudgeEvent`, `cardSurface` (Hasu-built blocks), `tapOf`. |
| `src/a2ui/react.tsx` | The React catalog, drawn with Hasu's markup and CSS. |
| `src/ui/Surface.tsx` | One A2UI surface in the stream; data changes are sent as `updateDataModel`. |
| `server/a2ui.ts` | The Express prompt snippet and the compiler (`@a2ui/agent`). |
| `server/brain.ts` | The model may fill an optional `ui` field. Hasu compiles and checks it before the browser sees it. `HASU_A2UI=0` turns it off. |
| `src/a2ui/eval.live.test.ts` | The live numbers. Off unless `HASU_EVAL=1`. |

## Trial results

### Works

- **Nudge through A2UI** on the Mock Monday: "overthinking" showed the same walk card ("Helped you 4 of 5 times."). Do it showed "Did it help?" through a data model update, and Yes settled it as "10-minute walk · helped". The sound and the reducer are unchanged.
- **A model-shaped card** (the mock answers "plan saturday with Nico" with the same messages a model would produce): four rows with times, one evidence line and three chips, in Hasu's style. Tapping "Swap the park" settled the card and sent "Swap the park" as your message.
- **Express compiles** with the TypeScript agent SDK against Hasu's own catalog. Unknown components and a root that is not a `Card` are refused.
- Tests: 15 new in `src/a2ui/a2ui.test.ts`.

### Costs measured

- **Bundle:** 489 kB → 896 kB (gzip 156 kB → 266 kB, **+110 kB**). It pulls in Lit, Zod 3, markdown-it and the core, even though Hasu uses no basic-catalog component.
- **Zod:** A2UI needs Zod 3. The Claude Agent SDK declares Zod 4 as a peer. It still works for Hasu's brain (no tools), but pnpm warns.
- **Lit dev mode** warns in the console in dev.
- **Model (live, Haiku on your Claude login):** see the table below.

Run 1: 8 prompts, each without and with A2UI. Run 2: A2UI only, with a firmer card rule in the prompt.

| | Without A2UI | With A2UI |
|---|---|---|
| Average time (run 1) | 3.06 s | 2.95 s |
| Input tokens per answer | about 2,370 | about 4,870 (**2×**) |
| Output tokens | about the same | about the same |
| Cards, run 1 (4 prompts should get one) | | 0 of 4 |
| Cards, run 2 | | 1 of 4 valid (the talk ideas, with chips). 1 hit the 1,024 output token cap and failed. 2 were parked as notes. |
| Cards where none was wanted | | 0 of 8 |
| Invalid cards refused | | 0 |

What this says: when Claude writes a card, it is valid. But it rarely chooses to, it parks open questions instead (the wire prompt pushes it there), and a card makes the answer long enough to hit the output cap.

### Not tried

- Streaming (the brain returns one structured answer, so cards arrive whole).
- Open, Close, Too much, insights through A2UI. Only the nudge was moved.
- A native renderer.

## Recommendation

**No-go for now. Do not merge the spike.** The decision rule was: keep our own step format if Claude's cards are rare or unreliable, or the cost is high. Here the cards are rare (1 of 8 tries), input tokens double, the bundle grows by 110 kB gzip, and the packages are 0.x with a Zod conflict.

Keep the ideas, in our own format:
- A small **block card** step (`list` with rows, evidence and chips) that the model fills in the wire JSON, with the same limits as `limits.ts`.
- The rule that a chip tap is your next message.

Revisit A2UI when a native app is planned, or when its packages reach 1.x.

## Outcome

Built: the **answer card**. The model may fill an optional `card` field in the wire: a title, up to 6 rows (text and a time), one `note` (a fact from your days or notes) and up to 4 chips. Hasu checks it (`src/brain/answer.ts`) and draws it. A chip tap settles the card and is sent as your next message. A bad card is dropped and the sentence stays.

Live check with Haiku (`src/brain/eval.live.test.ts`, `HASU_EVAL=1`):

| | Result |
|---|---|
| Cards where one was wanted | 3 of 4 (Saturday plan, what is left, the talk ideas). After pickup got one sentence. |
| Cards where none was wanted | 0 of 4 |
| Time, answers with a card | 4.8 to 8.4 s (without: 1.5 to 4 s) |
| Bundle | +2 kB, no new packages |

The output cap was raised from 1,024 to 2,048 tokens: at 1,024, 2 of 4 card answers were cut off.
