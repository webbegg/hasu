import { INTENT } from '../domain/inbox'
import { canDismiss } from '../domain/selectors'
import { at } from '../domain/time'
import type { Card, Message } from '../domain/types'
import { CardView } from '../ui/Cards'
import { CardHead } from '../ui/CardHead'
import { ScrollArea } from '../ui/ScrollArea'
import { SetAsideLine } from '../ui/Stream'
import './lab.css'
import './gallery.css'

/**
 * The `#cards` gallery (S10, dev only): every card kind in each status the home or History shows,
 * once in light and once in dark. Open and settled render as the home does; dismissed, later and
 * passed as History's one line.
 */

export type Status = 'open' | 'settled' | 'dismissed' | 'later' | 'passed'

const NOW = at('10:40')
const none = () => {}

/** One open sample per kind, and its settled face where the kind has one. */
export const SAMPLES: Record<Card['kind'], { open: Card; settled?: Card }> = {
  approval: {
    open: { kind: 'approval', id: 'approval', service: 'slack', verb: 'Send', title: 'Reply to Sam', to: 'Sam', body: 'Sure, 15:00 works.', status: 'open' },
    settled: { kind: 'approval', id: 'approval', service: 'slack', verb: 'Send', title: 'Reply to Sam', to: 'Sam', body: 'Sure, 15:00 works.', status: 'sent' },
  },
  choice: {
    open: { kind: 'choice', id: 'choice', question: 'Which first?', options: [{ id: 'a', label: 'The RFC' }, { id: 'b', label: 'The review' }] },
    settled: { kind: 'choice', id: 'choice', question: 'Which first?', options: [{ id: 'a', label: 'The RFC' }, { id: 'b', label: 'The review' }], chosen: 'a' },
  },
  plan: {
    open: { kind: 'plan', id: 'plan', title: 'Afternoon', items: [], status: 'open' },
    settled: { kind: 'plan', id: 'plan', title: 'Afternoon', items: [], status: 'accepted' },
  },
  transition: {
    open: { kind: 'transition', id: 'transition', title: 'Product sync', at: at('11:00'), breadcrumb: 'Tokens RFC, section 3', status: 'open' },
    settled: { kind: 'transition', id: 'transition', title: 'Product sync', at: at('11:00'), breadcrumb: 'Tokens RFC, section 3', status: 'saved' },
  },
  nudge: {
    open: { kind: 'nudge', id: 'nudge', signal: 'coffee', action: 'water', why: 'That is your 3rd coffee today.', status: 'open' },
    settled: { kind: 'nudge', id: 'nudge', signal: 'coffee', action: 'water', why: 'That is your 3rd coffee today.', status: 'done' },
  },
  insight: {
    open: { kind: 'insight', id: 'insight', patternId: 'p', text: 'On 4 of 6 days, a walk came before a calm afternoon.', short: 'Walks, calm afternoons', status: 'open' },
    settled: { kind: 'insight', id: 'insight', patternId: 'p', text: 'On 4 of 6 days, a walk came before a calm afternoon.', short: 'Walks, calm afternoons', status: 'kept' },
  },
  check: {
    open: { kind: 'check', id: 'check', reliefId: 'r', what: 'the 10-minute walk', step: 'result', options: ['many', 'start'], picked: [], status: 'open' },
    settled: { kind: 'check', id: 'check', reliefId: 'r', what: 'the 10-minute walk', step: 'why', result: 'better', options: ['many', 'start'], picked: ['many'], status: 'done' },
  },
  brief: {
    open: { kind: 'brief', id: 'brief', title: 'Product sync', at: at('11:00'), points: [{ tone: 'next', text: 'Tokens RFC is first.' }], status: 'open' },
    settled: { kind: 'brief', id: 'brief', title: 'Product sync', at: at('11:00'), points: [{ tone: 'next', text: 'Tokens RFC is first.' }], status: 'read' },
  },
  ideas: { open: { kind: 'ideas', id: 'ideas', title: 'Design tokens', items: [], more: 0 } },
  memory: { open: { kind: 'memory', id: 'memory', title: 'Nico', items: [{ id: 'i', source: 'idea', text: 'Swimming on Saturday', when: 'Mon' }], more: 0 } },
  answer: {
    open: { kind: 'answer', id: 'answer', title: 'The RFC', rows: [{ text: 'In Notion, "Design tokens v2"' }], chips: ['Open it'], status: 'open' },
    settled: { kind: 'answer', id: 'answer', title: 'The RFC', rows: [{ text: 'In Notion, "Design tokens v2"' }], chips: ['Open it'], status: 'done', picked: 'Open it' },
  },
  open: {
    open: { kind: 'open', id: 'open', step: 'sleep', ones: ['The tokens RFC'], status: 'open' },
    settled: { kind: 'open', id: 'open', step: 'one', ones: ['The tokens RFC'], one: 'The tokens RFC', status: 'done' },
  },
  wins: {
    open: { kind: 'wins', id: 'wins', wins: ['Tokens RFC · 90 min'], parked: [], tomorrow: '', habits: [], status: 'open' },
    settled: { kind: 'wins', id: 'wins', wins: ['Tokens RFC · 90 min'], parked: [], tomorrow: 'The review', habits: [], status: 'closed' },
  },
  checklist: {
    open: { kind: 'checklist', id: 'checklist', title: 'Open the day', due: at('09:30'), items: [{ id: 'w', label: 'Water', done: false }], status: 'open' },
    settled: { kind: 'checklist', id: 'checklist', title: 'Open the day', due: at('09:30'), items: [{ id: 'w', label: 'Water', done: true }], status: 'done' },
  },
}

/**
 * The statuses a kind can show (F111): know cards are only shown (and settled, when they can be);
 * a do or routine card can be set to Later, let go unless it is Open or Close, and only a do card passes.
 */
export const statusesOf = (kind: Card['kind']): Status[] => {
  const s = SAMPLES[kind]
  const out: Status[] = ['open']
  if (s.settled) out.push('settled')
  if (INTENT[kind] === 'know') return out
  if (canDismiss(s.open)) out.push('dismissed')
  out.push('later')
  if (INTENT[kind] === 'do') out.push('passed')
  return out
}

const messageOf = (card: Card, status: Status): Message => ({
  id: `m-${card.id}`,
  at: at('10:30'),
  from: 'hasu',
  card,
  ...(status === 'dismissed' && { dismissed: at('10:35') }),
  ...(status === 'passed' && { passed: at('10:38'), expires: at('10:38') }),
  ...(status === 'later' && { later: { until: at('11:30'), times: 1 } }),
})

function Item({ kind, status }: { kind: Card['kind']; status: Status }) {
  const s = SAMPLES[kind]
  const m = messageOf(status === 'settled' ? s.settled! : s.open, status)
  return (
    <div className="gallery-item" data-kind={kind} data-status={status}>
      <p className="gallery-label num">
        {kind} · {status}
      </p>
      {status === 'open' || status === 'settled' ? (
        <>
          <CardHead message={m} />
          <CardView card={m.card!} act={none} now={NOW} />
        </>
      ) : (
        <SetAsideLine m={m} now={NOW} />
      )}
    </div>
  )
}

export function CardsLab() {
  const kinds = Object.keys(SAMPLES) as Card['kind'][]
  return (
    // Hasu locks body scrolling, so the gallery scrolls itself (T32).
    <ScrollArea className="lab-page">
      <div className="gallery" data-gallery="cards">
        {(['light', 'dark'] as const).map((theme) => (
          <section key={theme} className="gallery-theme" data-theme={theme}>
            <h2 className="gallery-title">{theme === 'light' ? 'Light' : 'Dark'}</h2>
            {kinds.flatMap((k) => statusesOf(k).map((st) => <Item key={`${k}-${st}`} kind={k} status={st} />))}
          </section>
        ))}
      </div>
    </ScrollArea>
  )
}
