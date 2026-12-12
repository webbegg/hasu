# "Too much": proposed flow

Synthesis of [too-much-apps.md](too-much-apps.md) (about 22 products) and the studies and clinical guidance read for it. Status: **approved and built on 2026-11-29**. Code: `src/domain/relief.ts` and `src/ui/TooMuch.tsx`.

**Changed on 2026-11-29, by the user's request:**
- **No helpline.** No link, no help screen and no word detection.
- **A new step, What came before.** Hasu records the causes it already knows: bad sleep, 3 or more coffees, a meeting just now, rushing between things, and Nico. After the check, it asks once, with those causes already picked. From memory it learns patterns such as "Thoughts looping came after bad sleep 4 of 6 times".
  - It asks about things in the day, not about feelings, because of alexithymia.
  - It asks after the countermeasure, because that is when you can think, not in the moment.
  - The question is never asked after "Empty, shut down". What Hasu saw is still kept.

## What changes

Today "Too much" shows one fixed line: breathe out twice, pick one small thing. It treats every bad moment the same, and Hasu learns nothing from it.

The new flow treats "Too much" as the moment to re-steer the day. It has four steps:

1. **Name** what is happening, in one tap.
2. **Do** one countermeasure that fits that state.
3. **Check:** "Better, same or worse?", one tap and skippable.
4. **Learn:** Hasu saves the event, so the next time it offers first what helped you before.

## Rules taken from the research

| Rule | Why | Source |
|---|---|---|
| Help comes within 2 taps. The screen has no menus. | Stress narrows working memory. Deep SOS menus, like Headspace's 4+ taps, fail in the moment. | Shields 2016; Rootd; Low Tide Calm |
| Ask **what is happening**, not "how do you feel". Emotion words are never required. | About 50% of autistic adults have alexithymia (difficulty naming feelings). Autistic-designed apps avoid feeling words. | Kinnaird 2019; Autonaut; Molehill Mountain |
| At most 6 states, plus "Not sure". | No proven magic number exists. 6 large tiles is the cap the research points to. | Hick; Eisele 2022 |
| Offer one countermeasure, with "Something else" once and "Nothing, just log it". | Offer, never command (demand avoidance). Show each idea once. | Autonaut; White 2023 |
| Each countermeasure shows its duration and has a Stop. | Predictability. Breathing makes some people more anxious, so there must be a way out. | NICE CG142; Heide & Borkovec 1983 |
| Shut down means zero questions. | During a meltdown or shutdown, there should be no reading, no choices and less input. | National Autistic Society |
| Re-steer the day: keep the one thing, move the rest to exact times. | 89% of autistic users expected problem solving, not comfort. | Brain in Hand 2025; Structured |
| "Did it help?" is one tap, right when the countermeasure ends. | Longer check-ins cost more and get answered worse. Skipped "after" ratings were lost data in DBT Coach. | Eisele 2022; DBT Coach |
| Rank by "helped you N of M times" for that state. Start from evidence defaults. | Calm Harm ranks by past use and helpfulness ratings. Expert defaults solve the first uses. | Calm Harm; Pocket Skills |
| Ask what came before after the countermeasure, with the causes Hasu already knows picked. Count patterns in moments, and show them only from 3 moments up. | Trigger logs show patterns, as in Brain in Hand and Molehill Mountain. In the moment, a question costs more. | Brain in Hand; Molehill Mountain; Eisele 2022 |
| No streaks, no guilt, no sound, reduced motion on this screen. | Sensory complaints about haptics. Finch had to add a Pause Mode. | How We Feel reviews; Finch |

## The flow

### 0. Entry
- The "Too much" button, Esc twice, or typing it.
- A typed phrase that names the state skips step 1. For example, "stuck" or "can't start" means **Can't start**, "overthinking" means **Thoughts looping**, and "angry" means **Angry or wound up**.
- During Open or Close the day, "Too much" still shrinks the ritual to one question (phase 1). Then it offers this flow: "Want help with the rest of today?"

### 1. Name: "What is happening?"
One calm screen. It shows 6 tiles and "Not sure".

| Tile | Plain meaning |
|---|---|
| Too many things | The list or the day is too big |
| Can't start | Task paralysis, procrastination |
| Thoughts looping | Overthinking, rumination |
| Angry or wound up | Anger, anxiety, high arousal |
| Too loud, too bright | Sensory overload |
| Empty, shut down | Nothing left. Leads to zero questions |

"Not sure" opens a light check for hunger, tiredness, how long since you stood up, and too much coffee today. That check uses the habit log from phase 1.

### 2. Do: one countermeasure
It is a card with a title, the duration, and why Hasu picked it ("Helped you 4 of 5 times"). The buttons are **Start**, **Something else** (shown once, with 2 alternatives), and **Nothing, just log it**.

| State | Default first | Alternatives | Evidence grade |
|---|---|---|---|
| Too many things | **Shrink today**: keep the one thing, move the rest to exact times (plan card) | Brain dump: type everything, Hasu sorts it · 1 min long exhale | problem solving: expert opinion; breathing: moderate |
| Can't start | **2-minute start**: one smallest step, with a 2-min timer | 10-min walk · work next to someone (body doubling) | activation: strong over weeks, unverified in the moment; walk: moderate |
| Thoughts looping | **Worry slot**: Hasu saves the thought and books 17:30 for it | 10-min walk · Name it: "I am having the thought that..." | worry postponement: weak to moderate (needs Hasu to hold it); walk: moderate; defusion: moderate |
| Angry or wound up | **Long exhale**, 1 min (double inhale, long exhale) | Step away for 5 min · Cold water on the face (opt-in) | breathing: moderate; cold: weak |
| Too loud, too bright | **Reduce input**: headphones, lights down, close the door. A checklist with 3 taps | Quiet room for 10 min | expert opinion (NAS) |
| Empty, shut down | **No card.** One line: "Nothing to do. Hasu will be quiet until you write." Notifications stop | none | expert opinion (NAS) |

Context filters what Hasu offers. During the school run or time with Nico, it never offers "quiet room" or "walk alone". This follows Pocket Skills: a countermeasure you cannot do where you are does not help.

### 3. Check: "Better, same or worse?"
- Hasu asks once, when the timer ends: **Better · Same · Worse · Skip**.
- **Better:** "Saved. Back to <the one thing>." The flow ends.
- **Same:** Hasu offers one other countermeasure, or "Shrink today".
- **Worse:** Hasu stops at once and does not suggest that countermeasure again for this state for some time. It then offers "Shrink today" or "Empty, shut down".
- Optional: "Check on me in 20 min" as one tap on the Better answer. There is never more than one follow-up.
- No check happens after "Empty, shut down".

### 4. Learn
Every event becomes one line in memory:

```
{ time, dayType, block (work, school run, Nico...), state, offered[], chosen, completed, result: better|same|worse|skipped, note? }
```

Where it shows up:
- **Ranking.** For each state, the countermeasure that helped most often is offered first. Evidence defaults are used until there are about 3 events for that state.
- **Close the day.** One line, for example: "Too much: 2 times. Walk helped once."
- **Insights (phase 4).** For example: "Thoughts looping happens most on days with 3 or more coffees (6 of 8 days)." Evidence is always counted in days. Hasu makes no medical claims.
- **Mock history.** The 21 seeded days gain about 10 "Too much" events, so the "helped 4 of 5" ranking is visible from the first day.

## Decisions for the user

1. **Measurement: decided 2026-11-29: Better · Same · Worse after only.** Proposed: **Better · Same · Worse** after the countermeasure, with no score before it. The research favours a 0–10 score before and after, because it measures the size of the change. That costs one extra tap at the worst moment.
2. **Helpline: removed by the user.** Spain was chosen first, then removed: "the help line is too much".
3. **Phase order: decided.** It is built now, before the idea catcher.

## Not in this proposal
- Pre-written messages to a trusted person (Autonaut, Brain in Hand). This is a good idea for later.
- Countermeasures you write yourself on a calm day (Brain in Hand). Later, typing "when looping, try X" could add one.
- Randomising offers to learn faster (MRT, micro-randomized trials). Rejected for now, because it is unpredictable for an autistic user.
