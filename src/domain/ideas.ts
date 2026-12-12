import { keptOf } from './insights'
import type { Idea, IdeaItem, IdeaKind, MemoryItem, Notes, State, Step, Topic } from './types'

/**
 * The idea catcher. Anything you paste or think is filed under a topic in one message,
 * with no form, and comes back when you ask, or when you catch something related.
 * In the prototype, topics match by words. A real brain would match by meaning.
 */

const URL_RE = /https?:\/\/[^\s]+/i
const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|twitch\.tv|loom\.com)$/i

/** Small words, and the parts of a link that say nothing about what it is. */
const STOP = new Set(
  `the and for with that this from into about have has had are was were will would could should what when where which who why how not but you your our their them they its it's
  just very really some more most much many also than then there here want need needs new now get got make made like one two all any can cool nice good great idea ideas thing things maybe
  watch www com org net dev app html htm php index blog post posts youtube youtu vimeo tiktok twitch loom http https example amp utm`
    .split(/\s+/)
    .filter(Boolean),
)

const urlOf = (text: string) => text.match(URL_RE)?.[0]

export const kindOf = (text: string): IdeaKind => {
  const url = urlOf(text)
  if (!url) return 'thought'
  try {
    return VIDEO_HOSTS.test(new URL(url).hostname) ? 'video' : 'link'
  } catch {
    return 'link'
  }
}

const words = (t: string) =>
  t
    .toLowerCase()
    .split(/[^a-z0-9áéíóúñü]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w))

/** What an idea is about: its words, then the words in its link (host and path, never the query). */
export const keywords = (text: string): string[] => {
  const url = urlOf(text)
  let fromUrl: string[] = []
  if (url) {
    try {
      const u = new URL(url)
      fromUrl = [...words(u.hostname), ...words(u.pathname)]
    } catch {
      fromUrl = []
    }
  }
  return [...new Set([...words(text.replace(URL_RE, ' ')), ...fromUrl])]
}

/** The text to show: what you wrote with the link, or the link without its noise. */
export const textOf = (raw: string) => {
  const url = urlOf(raw)
  const rest = raw.replace(URL_RE, ' ').replace(/^\s*idea:\s*/i, '').replace(/\s+/g, ' ').trim()
  if (rest || !url) return rest
  try {
    const u = new URL(url)
    return `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`
  } catch {
    return url
  }
}

const shares = (a: string[], b: string[]) => a.some((w) => b.includes(w))

/** The topic whose words and past ideas match best. Undefined when nothing matches. */
export const topicFor = (s: Pick<State, 'topics' | 'ideas'>, kws: string[]): string | undefined => {
  let best: { id: string; score: number } | undefined
  for (const t of s.topics) {
    if (t.id === UNSORTED.id) continue
    const direct = kws.filter((w) => t.words.includes(w)).length
    const past = s.ideas.filter((i) => i.topic === t.id && shares(keywords(`${i.text} ${i.url ?? ''}`), kws)).length
    const score = direct + Math.min(past, 2) * 0.5
    if (score >= 1 && (!best || score > best.score)) best = { id: t.id, score }
  }
  return best?.id
}

export const UNSORTED: Topic = { id: 'unsorted', name: 'Unsorted', words: [] }

const topicName = (s: Pick<State, 'topics'>, id: string) => s.topics.find((t) => t.id === id)?.name ?? 'Unsorted'

/** A new idea from what you sent. `topic` is undefined when nothing matched. */
export const ideaOf = (s: State, raw: string, id: string): { idea: Idea; matched: boolean } => {
  const topic = topicFor(s, keywords(raw))
  const url = urlOf(raw)
  return {
    idea: { id, date: s.date, text: textOf(raw), ...(url ? { url } : {}), kind: kindOf(raw), topic: topic ?? UNSORTED.id },
    matched: !!topic,
  }
}

/** Days between two YYYY-MM-DD dates. */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

export const whenOf = (date: string, today: string) => {
  const d = daysBetween(date, today)
  if (d <= 0) return 'Today'
  if (d === 1) return 'Yesterday'
  return `${d} days ago`
}

const item = (s: State, i: Idea): IdeaItem => ({ id: i.id, text: i.text, ...(i.url ? { url: i.url } : {}), kind: i.kind, date: i.date, when: whenOf(i.date, s.date) })

const newestFirst = (ideas: Idea[]) => [...ideas].reverse().sort((a, b) => b.date.localeCompare(a.date))

/** Past ideas in the same topic that share a word with this one. Newest first. */
export const relatedTo = (s: State, idea: Idea, max = 3): Idea[] => {
  const kws = keywords(`${idea.text} ${idea.url ?? ''}`)
  return newestFirst(s.ideas.filter((i) => i.id !== idea.id && i.topic === idea.topic && shares(keywords(`${i.text} ${i.url ?? ''}`), kws))).slice(0, max)
}

const card = (s: State, id: string, title: string, ideas: Idea[], max = 8): Step => ({
  type: 'card',
  card: { kind: 'ideas', id, title, items: ideas.slice(0, max).map((i) => item(s, i)), more: Math.max(0, ideas.length - max) },
})

/** Catch: one line, and the related past items when there are any. `s` is the state before the catch. */
export const caughtSteps = (s: State, raw: string, id: string): Step[] => {
  const { idea, matched } = ideaOf(s, raw, id)
  const after: State = { ...s, ideas: [...s.ideas, idea], topics: matched || s.topics.some((t) => t.id === UNSORTED.id) ? s.topics : [...s.topics, UNSORTED] }
  const steps: Step[] = [{ type: 'do', action: { type: 'idea', idea } }]
  if (!matched) return [...steps, { type: 'say', text: 'Filed under Unsorted. Say "file it under …" to give it a topic.' }]
  const name = topicName(after, idea.topic)
  const related = relatedTo(after, idea)
  if (related.length) return [...steps, { type: 'say', text: `Filed under ${name}. ${related.length} related.` }, card(after, `ideas-${id}`, `Related in ${name}`, related)]
  const others = after.ideas.filter((i) => i.topic === idea.topic).length - 1
  return [...steps, { type: 'say', text: others ? `Filed under ${name}, with ${others} other ${others === 1 ? 'item' : 'items'}.` : `Filed under ${name}.` }]
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const findTopic = (s: Pick<State, 'topics'>, name: string) => {
  const n = name.trim().toLowerCase()
  return s.topics.find((t) => t.name.toLowerCase() === n) ?? s.topics.find((t) => t.name.toLowerCase().startsWith(n) || t.id === slug(n))
}

/** Move an idea, creating the topic if it is new, and learn the idea's words for it. Used by the reducer and for the reply. */
export const refile = (s: State, ideaId: string, name: string) => {
  const idea = s.ideas.find((i) => i.id === ideaId)
  const existing = findTopic(s, name)
  const topic: Topic = existing ?? { id: slug(name) || `t-${s.topics.length}`, name: capital(name.trim()), words: [] }
  const learned = idea ? keywords(`${idea.text} ${idea.url ?? ''}`).filter((w) => !topic.words.includes(w)).slice(0, 4) : []
  const updated = { ...topic, words: [...topic.words, ...learned] }
  return {
    created: !existing,
    learned,
    topic: updated,
    topics: existing ? s.topics.map((t) => (t.id === topic.id ? updated : t)) : [...s.topics, updated],
    ideas: s.ideas.map((i) => (i.id === ideaId ? { ...i, topic: updated.id } : i)),
  }
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

export const refiledLine = (r: ReturnType<typeof refile>) =>
  [`Moved to ${r.topic.name}.`, r.created && 'New topic.', r.learned.length && `Next time, ${list(r.learned)} ${r.learned.length === 1 ? 'goes' : 'go'} there.`].filter(Boolean).join(' ')

/**
 * "what do you remember about X" (T38): the exact notes and kept patterns about X, best match
 * first, each with Forget. The card says what Forget does and what stays.
 */
export const rememberSteps = (s: State, query: string, id: string, max = 8): Step[] => {
  const q = query.trim().replace(/[?.!]+$/, '').trim()
  if (!q) return [{ type: 'say', text: 'Ask about one thing, like "what do you remember about tokens".' }]
  const kws = keywords(q)
  const topic = findTopic(s, q.replace(/^(the|my) /i, ''))
  const score = (t: string) => keywords(t).filter((w) => kws.includes(w)).length
  const ideas = newestFirst(s.ideas)
    .map((i) => ({ i, n: score(`${i.text} ${i.url ?? ''}`) + (topic && i.topic === topic.id ? 1 : 0) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.i)
  const kept = keptOf(s).filter((p) => score(`${p.id.replace(/-/g, ' ')} ${p.text} ${p.short}`) > 0)
  const items: MemoryItem[] = [
    ...kept.map((p) => ({ id: p.id, source: 'insight' as const, text: p.short })),
    ...ideas.slice(0, max).map((i) => ({ id: i.id, source: 'idea' as const, text: i.text, when: whenOf(i.date, s.date) })),
  ]
  if (!items.length) return [{ type: 'say', text: `Nothing about ${q} in your notes or kept patterns.` }]
  const parts = [ideas.length && `${ideas.length} ${ideas.length === 1 ? 'note' : 'notes'}`, kept.length && `${kept.length} kept ${kept.length === 1 ? 'pattern' : 'patterns'}`].filter(Boolean)
  return [
    { type: 'say', text: `About ${q}: ${list(parts as string[])}.` },
    { type: 'card', card: { kind: 'memory', id, title: `About "${q}"`, items, more: Math.max(0, ideas.length - max) } },
  ]
}

/** "what do I have on X": the topic as one card, or every idea that mentions X. */
export const recallSteps = (s: State, query: string, id: string): Step[] => {
  const q = query.trim().replace(/[?.!]+$/, '')
  const topic = findTopic(s, q) ?? s.topics.find((t) => t.name.toLowerCase().split(/\W+/).includes(q.toLowerCase()))
  if (topic) {
    const ideas = newestFirst(s.ideas.filter((i) => i.topic === topic.id))
    if (ideas.length) return [{ type: 'say', text: `${topic.name}: ${ideas.length} ${ideas.length === 1 ? 'item' : 'items'}.` }, card(s, id, topic.name, ideas)]
  }
  const kws = keywords(q)
  const found = kws.length ? newestFirst(s.ideas.filter((i) => shares(keywords(`${i.text} ${i.url ?? ''}`), kws))) : []
  if (!found.length) return [{ type: 'say', text: `Nothing on ${q} yet.` }]
  return [{ type: 'say', text: `${found.length} ${found.length === 1 ? 'match' : 'matches'}.` }, card(s, id, `Matches for "${q}"`, found)]
}

/**
 * Memory as context: the ideas that share words with a message, best match first.
 * Hasu works this out itself, for the mock and for a real model, so the line under an answer is never invented.
 */
export const notesFor = (s: State, text: string, exclude?: string, max = 5): Notes | undefined => {
  const kws = keywords(text)
  if (!kws.length) return undefined
  const scored = newestFirst(s.ideas)
    .filter((i) => i.id !== exclude)
    .map((i) => ({ i, score: keywords(`${i.text} ${i.url ?? ''}`).filter((w) => kws.includes(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
  if (!scored.length) return undefined
  const count = new Map<string, number>()
  for (const { i } of scored) count.set(i.topic, (count.get(i.topic) ?? 0) + 1)
  const topics = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => topicName(s, id))
  const n = scored.length
  return {
    label: `From your notes: ${n} ${n === 1 ? 'item' : 'items'} in ${list(topics)}`,
    topics,
    items: scored.slice(0, max).map(({ i }) => item(s, i)),
  }
}

export const topicsLine = (s: State): string => {
  const counted = s.topics
    .map((t) => ({ t, n: s.ideas.filter((i) => i.topic === t.id).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
  if (!counted.length) return 'No topics yet. Paste a link or write "idea: …" to start one.'
  return `${counted.length} topics: ${counted.map((x) => `${x.t.name} ${x.n}`).join(', ')}.`
}

/** For Close the day. */
export const ideasLine = (s: State): string | undefined => {
  const today = s.ideas.filter((i) => i.date === s.date && !i.mock)
  if (!today.length) return undefined
  const names = [...new Set(today.map((i) => topicName(s, i.topic)))]
  return `${today.length} ${today.length === 1 ? 'idea' : 'ideas'}: ${names.join(', ')}.`
}

const SEED_TOPICS: Topic[] = [
  { id: 'tokens', name: 'Design tokens', words: ['token', 'tokens', 'design', 'figma', 'theme', 'theming', 'variables', 'dictionary', 'color', 'colours', 'rfc'] },
  {
    id: 'react',
    name: 'React and frontend',
    words: ['react', 'vite', 'typescript', 'css', 'performance', 'hooks', 'bundle', 'frontend', 'testing', 'playwright', 'vitest', 'component', 'components', 'compiler'],
  },
  { id: 'nico', name: 'Nico', words: ['nico', 'school', 'son', 'lego', 'football', 'birthday', 'homework', 'kids', 'kid', 'swimming', 'bike'] },
  { id: 'hasu', name: 'Hasu', words: ['hasu', 'assistant', 'focus', 'habits', 'agent', 'claude', 'prompt'] },
  { id: 'home', name: 'Home', words: ['house', 'kitchen', 'bathroom', 'garden', 'repair', 'ikea', 'shelf', 'tap', 'groceries'] },
]

/** Made-up ideas, by days ago. */
const SEED: [number, Omit<Idea, 'id' | 'date' | 'mock'>][] = [
  [26, { kind: 'link', topic: 'tokens', text: 'Style Dictionary: tokens to CSS variables', url: 'https://styledictionary.com/' }],
  [24, { kind: 'thought', topic: 'nico', text: 'Nico wants a Lego Technic crane for his birthday' }],
  [21, { kind: 'video', topic: 'react', text: 'React Compiler, what it changes for hooks', url: 'https://www.youtube.com/watch?v=react-compiler' }],
  [19, { kind: 'thought', topic: 'hasu', text: 'Hasu could catch ideas from the phone share menu' }],
  [17, { kind: 'video', topic: 'tokens', text: 'Design tokens at scale, Config talk', url: 'https://www.youtube.com/watch?v=tokens-scale' }],
  [15, { kind: 'link', topic: 'nico', text: 'Kids football summer camp, July', url: 'https://campus.example.org/football-kids' }],
  [12, { kind: 'thought', topic: 'react', text: 'Try Playwright component tests for the cart' }],
  [11, { kind: 'link', topic: 'home', text: 'IKEA shelf for the hallway', url: 'https://www.ikea.com/es/en/p/shelf' }],
  [9, { kind: 'thought', topic: 'tokens', text: 'Tokens RFC: semantic layer first, then components' }],
  [7, { kind: 'link', topic: 'react', text: 'Vite bundle analysis plugin', url: 'https://github.com/btd/rollup-plugin-visualizer' }],
  [6, { kind: 'thought', topic: 'nico', text: 'Teach Nico to ride the bike without stabilisers on Sunday' }],
  [4, { kind: 'link', topic: 'hasu', text: 'Claude Agent SDK, structured output', url: 'https://docs.claude.com/en/docs/agent-sdk' }],
  [3, { kind: 'thought', topic: 'home', text: 'Fix the bathroom tap before it gets worse' }],
  [2, { kind: 'thought', topic: 'tokens', text: 'Figma variables map 1:1 to the theme tokens' }],
]

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Seeded topics and ideas, dated before `today`, so recall and related items show from day one. */
/** Saved topics and ideas. Only a first run gets made-up ones; empty ones (after Erase) stay empty. */
export const ideasOf = (raw: string | null, d: Date): Pick<State, 'topics' | 'ideas'> => {
  try {
    const saved = JSON.parse(raw ?? 'null')
    if (saved && Array.isArray(saved.topics) && Array.isArray(saved.ideas)) return { topics: saved.topics, ideas: saved.ideas }
  } catch {
    // Unreadable ideas start over from the seed.
  }
  return seedIdeas(d)
}

export const seedIdeas = (today: Date): Pick<State, 'topics' | 'ideas'> => ({
  topics: SEED_TOPICS,
  ideas: SEED.map(([ago, i], n) => ({
    ...i,
    id: `seed-${n}`,
    date: keyOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago)),
    mock: true as const,
  })),
})
