# "Too much" flows in real apps: research

Date: 2026-11-29. Scope: how shipped products design the "I'm not OK right now" moment (SOS, panic, overwhelm, check-in into countermeasure into follow-up into learning). This is research only. Nothing in Hasu was changed.

Conventions:
- Every claim carries a source URL. "unverified" means I could not confirm the detail in a primary or near-primary source.
- "Taps to first help" counts from the app's home screen to the first screen that actually helps (an exercise or a person), based on the source's description.
- Secondary sources (reviews, Reddit) are labelled as such.

---

## 1. Summary table

| Product | Entry point | Taps to first help | How it asks what is wrong | Countermeasure selection | Checks back afterwards? | Learns from outcomes? |
|---|---|---|---|---|---|---|
| **Brain in Hand** (autism, attention difficulties, anxiety) | Check-in at top of home; traffic lights; "life ring" | 1 tap to log; help follows | 5 labelled states, then optional mood tags, context tags, note | **User-built** problems and solutions, plus solution packs suggested by the check-in; human responder escalation | Human responder calls or texts within 30 min | Patterns reviewed with a human coach |
| **Rootd** (panic) | Big red "Rootr" button | 2 (button, then path) | One question, two answers: "Help me feel okay" / "Let's do this" | Fixed CBT script, branch chosen by user | unverified | Journal and stats, separate from Rootr |
| **Wysa** | SOS button at top of screen; also triggered by mood check-ins or by risky words in chat | 1 | Chat; mood check-ins | Crisis lines, grounding, personal safety plan | Follow-up in later chat ("Last time... how are you feeling now?") | Tools added to the feed based on conversations |
| **Calm Harm** (self-harm urges, DBT) | Open app (no passcode); "Ride the Wave" | About 3–4 | Pick a category: Comfort, Distract, Express Yourself, Release, Random, Breathe | User picks; **suggestions ranked by past use and helpfulness ratings**; favourites; hide triggering items | Yes: urge or helpfulness rating; if the urge is still high, it points to the Safety Net | **Yes, explicitly** |
| **DBT Coach** (Rizvi, Rutgers research app) | Open coach | Few | 0–10 distress slider and urge slider **at start** | Menu, then iterative branching to the "most relevant" skill; if refused or it did not help, more coaching | **Yes**: same 0–10 sliders at end, plus "How helpful was this coaching session?" 0–5 | Data used in research |
| **Pocket Skills** (Microsoft Research, DBT) | Conversational modules | n/a | Likert pre-rating on some skills | User walks modules in order | Pre and post ratings | Research model predicted skill improvement at 73.1% accuracy |
| **Low Tide Calm** (attention difficulties, ND) | Two home buttons: "I'm in Crisis" and "I'm Blank" | 1 | "Nervous system check": pick your state | **App recommends one tool for your state**; random picker in the dopamine menu | unverified | Check-in history; most-used activities |
| **Autonaut** (autism overload, meltdown, shutdown) | Open app; every activity starts with one choice | 1 | **Does not ask you to name a feeling** (designed around alexithymia) | User picks by what draws them | No (by design it asks little) | Nothing tracked |
| **Molehill Mountain** (autistic adults, anxiety) | Daily check-in | n/a (not an SOS tool) | Anxiety level, top 3 worries, cause type: **sensory / general / social / specific fear** | CBT course tools (Worry Mountain, Fear Ladder, etc.) | Daily | Worry diary and dashboard; share with a supporter |
| **How We Feel** (Yale) | "+" check-in | 3+ | Energy x pleasantness grid, then emotion word, then context tags, then optional body-sensation map | Short video strategies in 4 themes; newer "recommend tools" experience | unverified | Patterns plus HealthKit (sleep, exercise) |
| **Apple Health State of Mind** | Health app or Watch Mindfulness app | n/a (log only) | Momentary emotion vs daily mood, valence slider (−1..+1), labels (e.g. "Overwhelmed"), associations (e.g. Work, Family) | None | No | Correlations with sleep, exercise, daylight, mindful minutes |
| **Headspace** | SOS category (Explore > Meditate > SOS); Ebb AI chat | About 4+ | Ebb: free-text chat | Fixed 1–5 min SOS meditations; Ebb recommends content | unverified | Ebb "remembers what matters" |
| **Calm** | Content search ("Panic SOS") | Several | Daily mood check-in (separate) | Fixed meditation | unverified | Mood history |
| **Finch** | First Aid Kit; Pause Mode | unverified | Mood check-ins | Breathing, grounding, soundscapes; can turn an exercise into a goal | unverified | Insights combining mood, tags, goals, quizzes |
| **MindShift CBT** | Quick Relief tools; Coping Cards | unverified | Check-in: mood, anxiety, symptoms, free text | Fixed tool set plus **user-written Coping Cards** | Via daily check-in | Trends and triggers; clinician export |
| **Sanvello** | Mood prompt on launch and by notification | n/a | Slider, then emotions, then free-text circumstances | Journeys, tools | unverified | Graph of past entries |
| **Youper** (closed 2026-09-30) | Chat | n/a | Emotion word from a menu, then intensity "slightly" to "extremely", then cause | Chat-matched technique | Asked "feeling better?" the next day (secondary source) | "Personalization" matching techniques to users |
| **Woebot** (closed 2025-06-30) | Chat | n/a | n/a | n/a | n/a | n/a |
| **Structured** | Energy Monitor (opt-in) | n/a | Energy level per task | Warns when the day is over its energy budget | n/a | n/a |
| **Tiimo** (planner for attention difficulties and autism) | Mood tracker in "Me" tab | n/a | 7-point pleasantness scale | AI Co-planner reflects on which activities drain or give energy | n/a | Syncs to Apple Health |
| **Goblin Tools** (ND) | Web/app tools | 1 (type the task) | n/a | Magic ToDo breaks a task into steps; Compiler turns a brain dump into actions | n/a | n/a |
| **Bearable / Daylio** | Daily log | n/a | Mood 1–10 (Bearable); 5-point mood plus activities (Daylio) | None | n/a | Factor correlations (Bearable needs ≥3 days with and ≥3 without a factor) |

---

## 2. Per-product notes

### Brain in Hand (UK; for autistic people, people with attention difficulties, people with anxiety). The closest analogue to Hasu's goal.
- **Who it is for:** "anyone whose day can be disrupted by anxiety, unexpected events, or the need to make decisions under pressure"; the company says it often works with autistic people. https://www.braininhand.co.uk/media/hqypczja/refreshed_user_guidev3_nonprint.pdf
- **Entry and capture:** a check-in sits "at the top of your homepage". It has five labelled options: "Things are great / It's going well / It's manageable / Something's off / Things are hard". The user can then optionally add mood tags (e.g. "anxious"), tags "about what's happening around you", and a journal note. In their words: "You can check in quickly or, when you have time, add more detail." https://braininhandsupportfreshdesk.freshdesk.com/support/solutions/articles/103000309994-how-can-i-use-the-check-in-
- **Older traffic-light model:** "Track your mood using a simple traffic light tool... Add comments to your traffic light presses... understand triggers so you can manage overwhelm." Notifications can prompt check-ins. https://www.braininhand.co.uk/media/hqypczja/refreshed_user_guidev3_nonprint.pdf
- **Countermeasures:** the user writes their own "problems and solutions" ("self-defined 'recipes'"), with a specialist coach, and can attach solutions to calendar events. A library of "solution packs" is built from "hundreds of thousands of solutions other users have developed". The check-in "will also suggest some relevant solution packs". Sources: the user guide PDF above; https://braininhandsupportfreshdesk.freshdesk.com/support/solutions/articles/103000257967-how-do-i-add-my-other-calendars-to-brain-in-hand- ; data-export file names `custom_solutions.csv` and `eaps.csv` ("Activities, Problems and event-related content") at https://braininhandsupportfreshdesk.freshdesk.com/support/solutions/articles/103000408378-understanding-your-brain-in-hand-export
- **Escalation rules (a concrete threshold design):** when the user opts in, "Things are hard" once, or "Something's off"/"It's manageable" **three times in a row**, requests human contact. The help center check-in article above covers the new model. In the legacy model, "pressing a red light (or amber three times) sends a request for support". https://braininhandsupportfreshdesk.freshdesk.com/support/solutions/articles/103000259569-what-are-the-fair-use-guidelines-for-using-on-demand-support-
- **Human follow-up:** responders "get back to the user within 30 minutes via call or text". They can see the user's timeline and existing strategies, so they "draw on strategies already utilised by the user". https://www.braininhand.co.uk/media/1oth0wuj/needs-and-barriers-on-demand-support-june-2025.pdf
- **ND-specific findings from their own research (June 2025):** compared with other participants, 31% more autistic participants and participants with attention difficulties named "I don't want to feel like I am wasting the services time" as a barrier, and 20% more named "someone else may need it more". 89% of autistic participants expected **problem solving** from on-demand support. 53% named "not knowing what to expect" as a barrier. Same PDF.
- **Learning loop:** mostly human (coach reviews patterns). An automatic "what helped last time" is unverified.

### Rootd (panic attacks)
- **Entry:** "the big red button". It opens a calm screen with one question, "How are you feeling?", and two buttons: "Help me feel okay" (comfort path) and "Let's do this" (face-it path). Then step-by-step CBT prompts. An emergency contact is "one tap away". https://www.rootd.io/what-happens-when-you-tap-rootr/
- **Design rationale:** "In that moment, searching through menus is the last thing anyone wants to do. That is the idea behind a panic relief app with one obvious button." The company advises opening Rootr "once on a calm day... so the screen feels familiar later" (rehearsal, which aids predictability). Same URL.
- **Recording:** a separate journal for "moods, habits and possible triggers" plus "personal stats". Whether Rootr asks "did it help?" is unverified. Same URL; https://apps.apple.com/us/app/rootd-panic-attacks-anxiety/id1289018369

### Wysa
- **SOS:** "Tap once to access crisis resources, grounding techniques, and emergency contacts." https://www.wysa.com/for-individuals
- The SOS also "offers the ability to create a personal safety plan and practice grounding exercises". It "can also be triggered through daily mood check-ins or through the conversational AI picking up on words". https://blogs.wysa.io/blog/depression/mental-health-at-work-how-to-spot-and-handle-a-crisis
- **Check-back:** the chatbot asks questions like "Last time we talked, you were feeling anxious. How are you feeling now?" (as described in a peer-reviewed paper citing Inkster et al.). https://pmc.ncbi.nlm.nih.gov/articles/PMC9933887/
- **Progressive disclosure:** tools are added to the user's feed based on conversations. Typing "help" shows categories. A third-party summary calls this "less overwhelming than... lots of tools straight away" (secondary source). https://bestforyou.org.uk/apps/wysa/

### Calm Harm (stem4; DBT; self-harm urges). The best documented "learns what helps" loop.
- **Entry:** the passcode at app start was **removed** "since Calm Harm helps users to deal with strong emotional urges in the moment". New users "are able to go straight to a breathing activity during onboarding". Only the private Self Monitoring section is locked. https://calmharm.stem4.org.uk/faqs/
- **Capture and choice:** "Ride the Wave", then a category (Distract, Comfort, Express Yourself, Release, Random, Breathe), then an activity, then Start. Activities last 5 or 15 minutes ("Five Minute Rule", "Fifteen Minute Rule"). https://calmharm.stem4.org.uk/faqs/ ; flow from https://www.commonsensemedia.org/app-reviews/calm-harm-manages-self-harm (secondary)
- **Learning:** "Activity suggestions are automatically provided to users based on their previous activity use and how helpful they rated these activities." Users can favourite, hide (for example, triggering items), or randomise. https://calmharm.stem4.org.uk/faqs/
- **Check-back and escalation:** "When the urge to self-harm remains high, an automatic message is generated that suggests the user contacts a medical professional or emergency support and also directs the user to their Safety Net." Same URL.
- **Aggregate outcome data they publish:** 92% reported that an activity helped reduce the urge (data to Dec 2024). Mean use was 5 min 46 s. The most popular category was "comfort". Same URL.

### DBT Coach (Rizvi et al., Rutgers; research app). The canonical before/after design.
- At start, 0–10 horizontal sliders: "How distressed are you at this moment?" and "How strong are your urges to harm yourself?". At the end, the same two sliders plus "How helpful was this coaching session?" (0–5). https://www.apa.org/pubs/journals/features/ser-ser0000100.pdf
- **Selection:** the user picks from a menu, or the Coach "used iterative branching to guide clients to the skill most likely to be relevant to their particular situation at that moment". "If a client was unwilling to try the suggested skill, or tried and reported that the skill did not help, he or she was provided further coaching." Same PDF.
- **Results and caveats:** distress and urges went down after use, but median use was "only 11.5 times" over the whole treatment plus follow-up. Sessions with missing post-ratings were discarded, so post-rating dropout is a real data-loss mode. Same PDF.
- Not the same product as the commercial "DBT Coach" by Resiliens. That app has a "Crisis Survival Toolkit — Quick access to distress tolerance skills" and analytics linking "skills practice and emotional well-being". https://apps.apple.com/us/app/dbt-coach/id1452264969

### Pocket Skills (Microsoft Research; DBT). Evidence on before/after data quality.
- Many skills had "Likert-scale ratings of how a participant felt before and/or after completing the skill". 11 skills had pre and post ratings; 26 had only post ratings. https://www.microsoft.com/en-us/research/wp-content/uploads/2020/03/PH2020_cameraReady.pdf
- **Findings relevant to Hasu:**
  - Emotion-regulation skills (which work through the problem) beat distress-tolerance self-soothe skills. The likely reason: the latter often "cannot be immediately performed (e.g., when the person using the app is not at home)", so a post-rating taken right away may not reflect real use.
  - Effectiveness differed across subgroups.
  - A model predicted whether a skill would help with 73.1% accuracy (base rate 57.4%).
  - Without recommendations, people work through skills "in the order the app presents".
  - The cold-start problem should be solved with expert defaults.
  - Same PDF.

### Low Tide Calm (attention difficulties and neurodivergent users; small indie app, maker-published description)
- The home screen has two emergency buttons: "I'm in Crisis (for meltdown, shutdown, or panic)" and "I'm Blank (for when your brain has completely emptied and you cannot make a single decision)". Below them sits a "quick nervous system check". https://www.lowtidecalm.ie/
- "The app recommends a specific tool based on your current state, so you do not have to make decisions when you are least capable of making them." A "Crisis Protocol... step by step". A "Sensory Menu". A "Transition Timer". The "Dopamine Menu" is tagged by energy level and has a random picker because "decision fatigue is real". Check-in takes "thirty seconds". Same URL.

### Autonaut (autism; overload, meltdown, shutdown; maker is a therapist)
- Explicit ND design principles: "**Alexithymia**... you choose by what draws you, with no need to name a feeling." "**Autistic inertia**... every activity starts with a single choice." "**A strong need for autonomy**... offers each idea once." "**Monotropism**... shows one thing at a time." "**Masking**... In Explode, anger has somewhere to go." "**Ground truths**: small, plain sentences that stay true whatever state you are in." https://autonaut.space/
- "Help from People: Store messages for the people you trust, written when you feel calm, and send one whenever speaking is hard." A "Calm" stimulation setting makes everything "move less and look quieter". "Throw It Out" hides anything on screen. No account, no tracking. Same URL.

### Molehill Mountain (Autistica / King's College London; autistic adults 16+)
- Check-in: the user logs how anxious they have been and enters three main worries. They can "identify whether you're anxious because of a sensory issue, general anxiety, social anxiety, or a specific fear" (third-party description). https://bestforyou.org.uk/apps/molehill-mountain/
- Daily check-in: "three simple questions about their day", an optional diary, and a dashboard of stats; can be shared "with a trusted supporter". https://maudsleycharity.org/case-studies/molehill-mountain/
- "Worry Mountain... lock away your worries for a time, picking when you want to take them out", aimed at rumination, "very common behaviour for autistic people". "Many autistic people struggle to speak about their emotions." Co-designed "with autistic people at every stage". https://www.autistica.org.uk/molehill-mountain/how-does-the-app-work

### How We Feel (Yale Center for Emotional Intelligence, Marc Brackett)
- Mood Meter: "Tap the color that best describes how you feel right now". Four quadrants: high/low energy x pleasant/unpleasant. https://howwefeel.org/mood-meter
- Check-in: tap "+", choose a quadrant, then "select the emotion word", then save ("about a minute each"). https://howwefeel.org/resources/getting-started/three-check-ins
- Context tags: "What are you doing? Who are you with... where are you" (user comment on the maker's Substack). Optional body-sensation map: "Tap to plot a sensation on the body", then tag it. https://howwefeel.substack.com/p/when-sensations-speak
- Strategies: one-minute videos in "Change Your Thinking / Move Your Body / Be Mindful / Reach Out". A recent version adds "A new experience helping recommend tools to users". https://apps.apple.com/us/app/how-we-feel/id1562706384
- Data stays on device by default. https://play.google.com/store/apps/details?hl=en&id=org.howwefeel.moodmeter
- **Sensory complaint in reviews:** "It vibrates when making selections. This is unpleasant sensory wise and it would be nice if there were a clear way to turn this off." (user review on the Play page above)

### Apple Health "State of Mind"
- Four fields:
  - kind: "daily mood or momentary emotion"
  - valence: "continuous scale from negative to positive 1"
  - labels: "Passionate, Overwhelmed, and Relieved"
  - associations ("cause of a feeling": "Family, Identity, and Work")
- Labels and associations both allow multiple selections. Apple's rationale: "The more specific someone is while describing their feelings, the more clinical benefit they will get." https://developer.apple.com/videos/play/wwdc2024/10109/
- Insights correlate state of mind with "exercise, sleep, time in daylight, and mindful minutes". https://support.apple.com/guide/iphone/log-your-state-of-mind-iph6a6decb13/ios (seen via search snippet; the page itself returned HTTP 429)
- Logging only; no countermeasure. Relevant as a storage schema: Tiimo syncs to it (https://www.tiimoapp.com/resource-hub/apple-tiimo-wellbeing).

### Headspace
- SOS is a content category: "Explore" tab, then "Meditate", then scroll to SOS. https://help.headspace.com/hc/en-us/articles/360011671953-Where-are-SOS-sessions
- Sessions are 1–5 min (e.g. "Calming a Spiraling Mind", "Gently interrupt the cycle of anxious thoughts"). https://www.headspace.com/content/topics/sos/59
- Ebb, the AI companion, helps "process thoughts and emotions" and gives "recommendations for relevant content". https://help.headspace.com/hc/en-us/articles/29918704767131-What-is-Ebb
- The Watch app uses heart rate variability to find "the right moments for you to pause". https://help.headspace.com/hc/en-us/articles/49151084767003-New-Apple-Watch-Experience
- A before/after rating on SOS sessions is unverified.

### Calm
- "Panic SOS — A grounding meditation to ease panic and anxiety", 4 or 10 min. https://www.calm.com/app/program/SJLd6d3GyF
- A separate daily mood check-in exists. https://www.calm.com/blog/how-are-you-feeling-a-31-day-challenge
- I found no dedicated SOS button or "Calm in a moment" feature in Calm's own sources (unverified).

### Finch
- App Store: "quick mood checks", breathing "to calm nerves", Mood Tracker trends, and "Insights... from combined analytics on your mood tracker, bullet journal tags, goal tracker, and quizzes". https://apps.apple.com/us/app/finch-self-care-pet/id1528595748
- **Pause Mode:** the streak is preserved, "goals are hidden", and "You can still access the First Aid Kit". This is a low-demand mode for bad days. https://help.finchcare.com/hc/en-us/articles/37936144770701-Pause-Mode (seen via search snippet; the page returned 403)
- Users can mute tags and exercises (third-party summary of the help center). https://toolgpa.com/tools/finch/guide.pdf
- A user found that after panic breathing the app "prompted me that I can add it as a goal" (Reddit, secondary). https://www.reddit.com/r/finch/comments/1ipauuh/dumbfounded_by_this_app/
- The exact First Aid Kit contents and the taps needed to reach it are unverified.

### MindShift CBT (Anxiety Canada)
- "Quick Relief Tools — brief coping prompts for moments of acute anxiety or panic". "Coping Cards — user-created reminders and grounding strategies for stressful moments". Mood and anxiety tracking; clinician export; regional crisis routing (9-8-8 etc.). https://247labs.com/case-studies/mindshift-cbt/
- Check-in: "rate your mood and anxiety, track any symptoms of anxiety, and describe what's going on". https://bestforyou.org.uk/apps/mindshift-cbt/

### Sanvello
- On launch the app asks users to "rate how they're feeling on a visual sliding scale". They then pick emotions "driving that rating" and type in circumstances. A graph shows trends. (Third-party design analysis, 2019.) https://designli.co/blog/under-the-hood-how-sanvello-uses-behavioral-design-to-boost-mental-health
- An SOS flow and a before/after rating are unverified.

### Youper (discontinued 2026-09-30) and Woebot (app retired 2025-06-30)
- Youper: pick a feeling "from a menu of descriptive words", then "a scale lets them rate the strength... from 'slightly' to 'extremely'", then questions "to narrow down what is causing those feelings". https://techcrunch.com/2019/06/18/youper-a-chatbot-that-helps-users-navigate-their-emotions-raises-3-million-in-seed-funding/
- Youper's founders say an early non-conversational, Calm/Headspace-style version had "very low user engagement". Same URL.
- Youper shutdown: https://www.youper.ai/data-erasure
- Woebot shutdown: https://woebothealth.com/faq/
- Both are cautionary for vendor dependence, not design models.

### Structured (Energy Monitor)
- Opt-in. Each task gets an energy level, which becomes Energy Points. A daily limit drives green/orange/red warnings "when scheduling too many tasks". Built with the Dutch brain-injury institute Breinstraat. https://help.structured.app/en/articles/998530 ; https://help.structured.app/en/articles/1747650
- Relevant to Hasu's "re-steer the day" step: shrink the plan to the energy that is actually available.

### Tiimo (built "with and for neurodivergent people")
- Mood tracker in the "Me" tab: 7 options from "Very Unpleasant" to "Very Pleasant". Afterwards, an AI Co-planner reflects on which activities give or drain energy. https://www.tiimoapp.com/resource-hub/its-time-to-plug-in-your-brain-battery
- Syncs to Apple Health. Copy stresses "not about perfect tracking". https://www.tiimoapp.com/resource-hub/apple-tiimo-wellbeing
- No SOS flow found (unverified).

### Goblin Tools (ND, single-purpose tools)
- "A collection of small, simple tools, for when things feel too big or complicated": Magic ToDo (break down a task), Compiler ("Turn a braindump into actions"), Judge (read a text for emotion), Estimator, Consultant ("Help me decide"), Taskmaster ("Focus on one task at a time"). https://goblin.tools/
- This maps directly to the "stuck / procrastination / overthinking" countermeasures.

### Bearable, Daylio (trackers; the "learn over time" half)
- Bearable: correlations appear after "at least 3 days with a factor" and "3 at least days without". It "will take timing into account". Its advice is to track few factors, because "If you try to track too many things at once it can become too much". https://bearable.app/support/howto/how-to-find-correlations/
- Daylio: "a daily entry in two taps – pick mood and activities", "correlation stats", data kept on device. https://daylio.net/

### Not researched in depth
- Inflow: only a crisis "Get help" page was found. https://www.getinflow.io/get-help
- Stoic: secondary sources only (morning/evening check-ins, factors).
- Breathwrk: goal-first picker (calm/energy/sleep/focus). https://www.breathwrk.com/
- Llama Life: one task at a time with timers. https://llamalife.co/
- Focusmate, Moodfit, Clue: no SOS-relevant primary material found.

---

## 3. Patterns across apps

### What repeats
1. **One big, always-visible entry, then at most one question.** Rootd (one button, one question, two answers), Wysa (one tap), Low Tide Calm (two home buttons), Brain in Hand (check-in at top of home). Calm Harm removed its passcode so help is immediate.
2. **A coarse first answer, with detail optional and later.** Brain in Hand's five labelled states, then optional tags and notes ("check in quickly or, when you have time, add more detail"). Rootd's two branches. How We Feel's quadrant before the word. Apple's valence before labels.
3. **The cause is captured separately from the feeling.** Apple "associations", How We Feel "doing / with / where", Brain in Hand "what's happening around you", Molehill Mountain "sensory / general / social / specific fear". This is the data Hasu needs for "which countermeasure works for which state".
4. **Countermeasures sit in a small category menu, not a long list.** Calm Harm has 5 categories plus Random. How We Feel has 4 themes. DBT has distress tolerance vs regulation.
5. **A human escalation path exists, kept behind thresholds.** Brain in Hand ("three times in a row"), Calm Harm ("urge remains high"), Wysa (keywords, check-ins).
6. **The before/after rating uses the same scale.** DBT Coach (0–10 at start and end, plus helpfulness 0–5) and Pocket Skills (pre and post Likert). This is the only design that yields a *delta* per countermeasure.

### What is unique (worth stealing)
- **Calm Harm:** suggestions ranked by "previous activity use and how helpful they rated these activities", plus hide, favourite and Random. This is the simplest shipped version of Hasu's learning loop.
- **Brain in Hand:** countermeasures are **user-authored when calm** ("problems and solutions"), and a human sees those same strategies during an escalation. Also autistic users' fear of "wasting the service's time".
- **Autonaut:** no feeling-naming at all (alexithymia), one idea offered once (demand avoidance), "ground truths" written in advance, messages to trusted people pre-written while calm.
- **Low Tide Calm:** "I'm Blank" as a distinct state (decision paralysis) and "app recommends a specific tool... so you do not have to make decisions".
- **Molehill Mountain:** a "sensory" cause option, and Worry Mountain (schedule the rumination for later).
- **Structured:** an energy budget for the day, which is the "re-steer" counterpart to the SOS.
- **Finch:** Pause Mode hides goals but keeps first aid. A crash day should not break streaks or pile on guilt.
- **Pocket Skills finding:** problem-solving and regulation skills beat "do X sensory thing" skills, partly because the latter often cannot be done where the user is. Context (home, office, car, with the child) matters for the recommendation.

### What to avoid for an overwhelmed user with attention difficulties or autism
- **Naming emotions as a required first step.** Grids with 100+ words (How We Feel) are good for calm reflection but a demand during overload. Autonaut and Molehill's own rationales flag alexithymia and difficulty speaking about emotions. Keep any emotion word optional; offer causes or states in plain words ("too many things", "cannot start", "too loud", "angry", "blank").
- **Deep menus to reach help.** Headspace's SOS sits four or more taps deep (Explore, Meditate, scroll, SOS).
- **Haptics and animation by default.** How We Feel's review: "vibrates... unpleasant sensory wise". Autonaut offers a "Calm" low-stimulation setting.
- **Streaks and guilt.** Finch had to add Pause Mode. Autonaut advertises no streaks.
- **Repeated or pushy suggestions.** Autonaut "offers each idea once". DBT Coach re-coaches if refused; for a demand-avoidant user, offer at most one alternative.
- **A post-rating asked too early or too often.** Pocket Skills notes that post-ratings may be taken before the activity was possible. DBT Coach lost sessions without post-ratings. Make "did it help?" one tap, delayed to when the activity should be over, and skippable without penalty.
- **Escalation that feels like a burden.** Brain in Hand's data shows ND users avoid help for fear of wasting time.
- **Vague comfort copy instead of a plan.** 89% of autistic Brain in Hand respondents expected problem solving. "Breathe out slowly, twice" alone does not meet that; it should be one step before re-planning.

### Implied shape for Hasu (inference, not sourced)
`Too much` → one screen of ≤6 plain-word states (incl. "blank / can't decide", "too loud / sensory", "can't start", "too many things", "angry", "panic"), skippable → one recommended countermeasure (Calm Harm-style ranking by past helpfulness for that state, expert defaults for cold start), plus "something else" once → optional re-steer of today (Structured-style shrink: keep one thing, move the rest with exact times) → delayed one-tap check-back ("Did that help? Yes / A bit / No / Skip") at the countermeasure's expected end time → record {time, state, optional cause/context, countermeasure, accepted?, completed?, helped?, optional before/after 0–10}.

---

## 4. Open questions

1. **Before/after scale vs single "did it help?"** A before/after scale gives a real delta (DBT Coach) but adds a demand at the worst moment. Is a single post-question enough signal for ranking? Calm Harm appears to use helpfulness ratings alone, but its exact post-question wording is unverified.
2. **When to ask the check-back.** Right after the exercise, at its expected end time, or at the next natural chat turn? No source gives evidence on timing for ND users.
3. **Which state taxonomy?** Feelings (anxious, angry), causes (sensory, too many tasks), or functional states ("can't start", "blank", "shut down")? Molehill Mountain and Low Tide Calm suggest functional and cause-based states work for autistic users, but neither publishes outcome data.
4. **User-authored plans vs app-suggested countermeasures.** Brain in Hand relies on plans written while calm with a coach. Should Hasu ask the user to write their own "when X, do Y" cards in a calm moment and rank those first?
5. **Escalation without a human service.** Hasu has no responder. Should it offer a pre-written message to a trusted person (Autonaut's "Help from People")? What threshold would trigger it (Brain in Hand uses "three in a row")?
6. **Context features.** Pocket Skills found environment matters. Can Hasu infer location or type of day (work hours, school pick-up, alone with the child) from the calendar without asking?
7. **Overlap with existing triggers.** How does "Too much" interact with typed phrases ("stuck", "overwhelmed")? Should each phrase pre-select a state and skip the question?
8. **Low-stimulation default.** Should the "Too much" view always render in a reduced-motion, no-haptics, minimal mode regardless of settings?
9. **Unverified gaps worth a hands-on check:**
   - Finch First Aid Kit flow and tap count
   - Whether Rootd and Headspace ask a post-session rating
   - Sanvello's SOS
   - Calm Harm's exact post-activity question
   - How We Feel's new "recommend tools" logic
