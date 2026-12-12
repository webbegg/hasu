# Hasu as an AI inbox (T41, T42)

Question from the user (2026-12-02): "We need to convert the hasu app into a inbox by AI. the chat is OK, but I dont think the interaction with the user feels correct, in the other side, the cards are the point! direct, request an action or inform the user about something important. I want to move on this direction ... make a deep research and tell me your opinion and your recommendations".

Sources: known products and published work, from memory, up to about mid-2026. No web search was run for this survey. Claims about products describe their public behavior as remembered; check a claim before you quote it outside this repo.

## What is wrong with the chat as the home

- **The user has to start.** A chat waits for a message. For a user with attention difficulties, starting is the hard part, so an empty message box asks for the one thing that costs most.
- **Order by time, not by need.** A transcript puts the newest line at the bottom. What needs a decision can be three screens up, under lines that only informed.
- **It shows history, not what waits.** Every line stays. Nothing ends, so there is no moment of "done".
- **Hasu's best parts are already cards.** The stack (T24), Go through (T25), notices (T31), the Now card and "Nothing needs you" (T37) all show one thing that waits, with one action.

## Products

- **ChatGPT Pulse** (OpenAI, 2025). Each morning a short set of cards, researched overnight from your chats, memory and connected calendar and mail. The set is finite and ends ("That's it for today"). You steer it with feedback per card. Lesson: a proactive feed works when it ends.
- **LangChain Agent Inbox** (2025). An inbox for "ambient" agents: each item is an interrupt of one type, *notify* (for your information), *question* (the agent needs an answer) or *review* (accept, edit, respond or ignore an action the agent drafted). Lesson: type every item by what it asks of you.
- **Linear Triage Intelligence** (2025). Suggests an assignee, labels and duplicates for new issues, shows why, and you accept or change it. Lesson: the AI proposes, the human decides, the reason is visible.
- **HEY** (Basecamp, 2020). The Screener asks yes or no once per new sender; mail is split into Imbox (important), The Feed (to read) and Paper Trail (receipts). Lesson: split by intent, not by sender or time.
- **Inbox by Gmail** (Google, 2014 to 2019). Bundles by type, snooze to real slots, sweep a bundle away, pins, highlights that pull the fact out of the mail (a flight time, a parcel). Closed in 2019, still cited as the best triage design. Lesson: bundles plus sweep make a large inbox small.
- **Superhuman.** Keyboard triage, split inbox, reminders when nobody answered, AI labels. Lesson: one key per decision, speed as a reward.
- **Apple notification summaries** (Apple Intelligence, iOS 18). Summaries of notification stacks. In December 2024 the BBC complained that a summary put a false headline under its name; Apple paused summaries for news apps in early 2025 and marked summaries in italics. Lesson: never reword a fact from a source.
- **Google Now** (2012) cards with the right fact at the right time (leave now for your flight). It became the Google Feed and then Discover (2017 to 2018), a content feed. Lesson: a useful card stream drifts into an endless feed when engagement becomes the goal.
- **Samsung Now Brief** (Galaxy S25, 2025). A briefing at set times of day (morning, before bed). Lesson: fixed times are predictable.

## Evidence

- **Batching.** Fitz et al. 2019 (Computers in Human Behavior): notifications batched three times a day gave more attention, productivity, mood and sense of control than every notification at once; no notifications at all raised anxiety and fear of missing out. *For Hasu:* deliver at breakpoints, not at once, and never hide everything.
- **Breakpoints.** Iqbal and Bailey 2008 (CHI): notifications deferred to a breakpoint between tasks cost less frustration and less time to resume than ones at random moments. *For Hasu:* the end of a focus block is the breakpoint; the focus shield already holds and releases there.
- **The cost of an alert.** Iqbal and Horvitz 2007 (CHI): after an email or chat alert, people often took many minutes to come back to the task and visited other windows on the way. *For Hasu:* an alert during focus must be worth that cost; most are not.
- **Checking email.** Mark et al. 2016 (CHI): more time on email went with more stress and less productivity; batching alone did not lower stress for everyone. *For Hasu:* fewer items matter more than when they come.
- **Notifications and attention.** Kushlev, Proulx and Dunn 2016 (CHI): a week with phone notifications on gave more inattention and hyperactivity symptoms than a week with them off, in a general population. *For Hasu:* each card spends attention the user does not have to spare.

## Failure modes

- **Reworded facts.** A model summary that changes a time, a sender or a claim (Apple, 2024). The user trusts the card less, then all cards.
- **The endless feed.** Cards that never end turn a tool into a slot machine (Google Now to Discover).
- **The guilt pile.** Unread counts that keep growing, red badges, "you missed 12". For a user with attention difficulties this feeds shame and avoidance.
- **The model deciding what matters.** Priority, timing and frequency left to a model are unpredictable; for an autistic brain unpredictability is a cost of its own.
- **No source.** A card with no "from where" and no "why now" cannot be trusted or dismissed with confidence.

## Patterns worth copying

- One item at a time, with one action (Tinder, HEY Screener, Go through).
- Every item typed by what it asks: do something, know something, or a routine that comes at its own time (Agent Inbox's notify, question, review).
- A finite set that ends, with a visible finish ("That's it for today", "Nothing needs you").
- Delivery at breakpoints, a few times a day (Fitz et al., Iqbal and Bailey).
- The fact quoted as it came, with its source and its time; the AI writes around it, never over it.
- Items that expire when their moment passes, settled without blame.
- Bundles and sweep when many items come from one source (Inbox by Gmail); for later, when Hasu has real sources.
- The AI drafts, the human sends (Linear, approval cards).

## Patterns to avoid

- Counters on the lotus, unread totals, streaks, random rewards.
- A model that chooses card kind, order, timing or caps.
- Summaries that replace the original words of a source.
- A feed that refills as you scroll.
- Threads under cards: a reply is one line, not a conversation to follow.

## What Hasu does with this

- **The home is the top waiting card**, not the chat (the user's choice, D1). Under it: "2 more waiting · next at 16:15", one line slot for Hasu's newest line, "Earlier today: 5 handled", and the message box. With nothing waiting: "Nothing needs you. Next: Pickup at 16:15."
- **Three intents, by rule:** Do (waits for a decision), Know (informs, never waits, never counted), Routine (Open, Close, checklists, at their own time).
- **One anatomy:** a header "Do · Slack · 10:40", the fact as it came, a quiet line on why now, and an expiry when it has one. Hasu's rules set intent, source, why, expiry and order; the model writes only the text inside a card.
- **Breakpoints:** the focus shield stays; urgent lines and notices come at once, as now; a reply to what you typed is never held.
- **Expiry:** know items leave the home at the end of their block and stay in History; a do card whose time passed settles as "Passed at 16:15", with no blame.
- **The chat becomes the input and History.** "Reply" on a card sends your message about that card.
- **Next:** a real source. Hasu's real day has only rule cards today; Slack, GitHub and mail are mock-only. Calendar (macOS EventKit, local) is the recommended first source, then GitHub. Bundles and "Carry to tomorrow" wait for it, since nothing can produce them before.
