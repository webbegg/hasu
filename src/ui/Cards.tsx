import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useId, useRef, useState } from 'react'
import { causeOf } from '../domain/relief'
import { actionOf, MUTE_DAYS, muteLine } from '../domain/signals'
import { duration, hhmm } from '../domain/time'
import type { Card, CardAction, IdeaItem, MemoryItem, Minute } from '../domain/types'
import { Check, Hash, LinkIcon, Note, Pin, Play, Swap } from './icons'
import { Grow } from './Grow'
import { choiceKey } from './keys'
import { stagger } from './motion'
import { Rich } from './Rich'
import { ScrollArea } from './ScrollArea'

type Props<K extends Card['kind']> = { card: Extract<Card, { kind: K }>; act: (a: CardAction) => void; now: Minute }

const ease = [0.2, 0.8, 0.2, 1] as const
const fold = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: 'auto' }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.18, ease } }

/**
 * A counted habit: the label adds one, the minus on the left removes one, the count sits on the right.
 * At 0 it is an off chip: no minus, no number. No goal and no colour change at any number.
 */
function CountChip({ label, count, more, less }: { label: string; count: number; more: () => void; less: () => void }) {
  const name = label.toLowerCase()
  return (
    <span className="chip count" data-on={count > 0} role="group" aria-label={`${label}, ${count} today`}>
      <AnimatePresence initial={false}>
        {count > 0 && (
          <motion.button
            key="minus"
            className="count-minus"
            aria-label={`Remove one ${name}`}
            onClick={less}
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 26, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease }}
          >
            −
          </motion.button>
        )}
      </AnimatePresence>
      <button className="count-add" aria-label={`Add one ${name}`} onClick={more}>
        {label}
        {count > 0 && (
          <motion.span key={count} className="count-bubble num" initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={{ duration: 0.12, ease }}>
            {count}
          </motion.span>
        )}
      </button>
    </span>
  )
}

function Settled({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.div className="settled" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
      <span className="settled-icon">{icon ?? <Check />}</span>
      <span className="settled-text">{children}</span>
    </motion.div>
  )
}

/** `bare`: rendered inside the Now card, which already shows the title and the time. */
export function Checklist({ card, act, now, bare }: Props<'checklist'> & { bare?: boolean }) {
  const done = card.items.filter((i) => i.done).length
  if (card.status === 'done')
    return (
      <Settled>
        {card.title} · all {card.items.length} done
      </Settled>
    )
  if (card.status === 'lapsed')
    return (
      <Settled icon={<span className="dash" />}>
        {card.title} closed at {hhmm(card.due)} · {done} of {card.items.length} done
      </Settled>
    )
  // Open items first; crossed-off ones glide to the bottom and stay undoable.
  const ordered = [...card.items.filter((i) => !i.done), ...card.items.filter((i) => i.done)]
  const left = card.due - now
  const list = (
    <LayoutGroup>
      <ul className={bare ? 'checks bare' : 'checks'}>
        {ordered.map((i) => (
          <motion.li key={i.id} layout="position" transition={{ duration: 0.26, ease }}>
            <button className="check" aria-pressed={i.done} onClick={() => act({ type: 'toggle', itemId: i.id })}>
              <span className="check-box">
                <Check width={12} height={12} strokeWidth={2.4} />
              </span>
              <span className="check-label">{i.label}</span>
            </button>
          </motion.li>
        ))}
      </ul>
    </LayoutGroup>
  )
  if (bare) return list
  return (
    <div className="card">
      <header className="card-head">
        <span className="card-title">{card.title}</span>
        <span className="card-meta num">
          {done} of {card.items.length} · {left > 0 ? `${duration(left)} left` : `due ${hhmm(card.due)}`}
        </span>
      </header>
      {list}
      <div className="meter" aria-hidden>
        <motion.span initial={false} animate={{ scaleX: done / card.items.length }} transition={{ duration: 0.26, ease }} />
      </div>
    </div>
  )
}

function Plan({ card, act }: Props<'plan'>) {
  const locked = card.status === 'accepted'
  return (
    <div className="card" data-settled={locked || undefined}>
      <header className="card-head">
        <span className="card-title">{card.title}</span>
        <span className="card-meta">{locked ? 'Locked' : 'Proposal'}</span>
      </header>
      <ol className="plan">
        {card.items.map((i, n) => (
          <li key={i.id}>
            <span className="plan-n num">{n + 1}</span>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={i.label}
                className="plan-body"
                initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -6, filter: 'blur(3px)' }}
                transition={{ duration: 0.18, ease }}
              >
                <span className="plan-label">
                  <Rich text={i.label} />
                </span>
                {!locked && <span className="plan-detail">{i.detail}</span>}
              </motion.span>
            </AnimatePresence>
            {!locked && i.alternates?.length ? (
              <button className="icon-btn reveal" aria-label={`Swap for ${i.alternates[0].label}`} title={`Swap for: ${i.alternates[0].label}`} onClick={() => act({ type: 'swap', itemId: i.id })}>
                <Swap />
              </button>
            ) : null}
          </li>
        ))}
      </ol>
      <AnimatePresence initial={false}>
        {!locked && (
          <motion.footer className="card-foot" {...fold}>
            <span className="foot-note">Swap anything that feels wrong.</span>
            <button className="btn primary" onClick={() => act({ type: 'accept' })}>
              Accept
            </button>
          </motion.footer>
        )}
      </AnimatePresence>
    </div>
  )
}

function Approval({ card, act }: Props<'approval'>) {
  const [who, where] = card.to.split(' · ')
  if (card.status === 'sent') return <Settled>Sent to {who}{where ? ` in ${where}` : ''}</Settled>
  if (card.status === 'cancelled') return <Settled icon={<span className="dash" />}>Cancelled. Nothing was sent to {who}.</Settled>
  const sending = card.status === 'sending'
  return (
    <div className="card" data-tone="needs">
      <header className="card-head">
        <span className="service">
          <Hash width={14} height={14} />
        </span>
        <span className="card-title">{card.title}</span>
        <span className="card-meta">{card.to}</span>
      </header>
      <ScrollArea className="draft" viewClassName="draft-view" tabIndex={0}>
        <blockquote>
          <Rich text={card.body} />
        </blockquote>
      </ScrollArea>
      <footer className="card-foot">
        <span className="foot-note">Nothing is sent until you tap {card.verb}.</span>
        <button className="btn ghost" disabled={sending} onClick={() => act({ type: 'cancel' })}>
          Cancel
        </button>
        <button className="btn primary" disabled={sending} data-busy={sending || undefined} onClick={() => act({ type: 'approve' })}>
          {sending ? 'Sending…' : card.verb}
        </button>
      </footer>
    </div>
  )
}

function Choice({ card, act }: Props<'choice'>) {
  const label = useId()
  const [cur, setCur] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const chosen = card.options.find((o) => o.id === card.chosen)
  if (chosen) return <Settled>{chosen.label}</Settled>
  const pick = (i: number) => act({ type: 'choose', optionId: card.options[i].id })
  return (
    <div className="card" data-tone="needs">
      <header className="card-head">
        <span className="card-title" id={label}>
          {card.question}
        </span>
      </header>
      {/* A group, not radios: a choice acts at once. Arrows move, a, b, c pick (S7). */}
      <div
        className="choices"
        role="group"
        aria-labelledby={label}
        data-card-keys
        onKeyDown={(e) => {
          const k = choiceKey(e, cur, card.options.length, true)
          if (!k) return
          e.preventDefault()
          e.stopPropagation()
          if ('pick' in k) return pick(k.pick)
          setCur(k.move)
          buttons.current[k.move]?.focus()
        }}
      >
        {card.options.map((o, i) => (
          <button
            key={o.id}
            ref={(b) => {
              buttons.current[i] = b
            }}
            className="choice"
            tabIndex={i === cur ? 0 : -1}
            onFocus={() => setCur(i)}
            onClick={() => pick(i)}
          >
            <span className="choice-key">{String.fromCharCode(65 + i)}</span>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Transition({ card, act, now }: Props<'transition'>) {
  if (card.status === 'saved')
    return (
      <Settled icon={<Pin />}>
        Saved where you were. <span className="faint">{card.breadcrumb}</span>
      </Settled>
    )
  if (card.status === 'skipped') return <Settled icon={<span className="dash" />}>Not saved</Settled>
  const left = card.at - now
  return (
    <div className="card" data-tone="needs">
      <header className="card-head">
        <span className="card-title">{card.title}</span>
        <span className="card-meta">I save it myself at {hhmm(card.at)}</span>
      </header>
      <div className="transition">
        <span className="transition-time num">{hhmm(card.at)}</span>
        <span className="transition-left num">{left > 0 ? `in ${duration(left)}` : 'now'}</span>
      </div>
      <div className="crumb">
        <span className="crumb-label">
          <Pin width={13} height={13} /> Where you are
        </span>
        <Rich text={card.breadcrumb} />
      </div>
      <footer className="card-foot">
        <button className="btn ghost" onClick={() => act({ type: 'skip' })}>
          Skip
        </button>
        <button className="btn primary" onClick={() => act({ type: 'save' })}>
          Save
        </button>
      </footer>
    </div>
  )
}

function Brief({ card, act }: Props<'brief'>) {
  if (card.status === 'read') return <Settled>{card.title} · {card.points.length} points</Settled>
  return (
    <div className="card">
      <header className="card-head">
        <span className="card-title">{card.title}</span>
      </header>
      <ul className="points">
        {card.points.map((p, i) => (
          <motion.li key={i} data-tone={p.tone} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: stagger(i, 0.06), duration: 0.26, ease }}>
            <span className="tone" />
            <Rich text={p.text} />
          </motion.li>
        ))}
      </ul>
      <footer className="card-foot">
        <button className="btn ghost" onClick={() => act({ type: 'read' })}>
          Got it
        </button>
      </footer>
    </div>
  )
}

const KIND_ICON = { link: LinkIcon, video: Play, thought: Note } as const

/** Rows of ideas. Links open in a new tab. */
export function IdeaList({ items }: { items: IdeaItem[] }) {
  return (
    <ul className="idea-list">
        {items.map((i, n) => {
          const Icon = KIND_ICON[i.kind]
          const body = (
            <>
              <Icon width={14} height={14} className="idea-kind" />
              <span className="idea-text">{i.text}</span>
              <span className="idea-when">{i.when}</span>
            </>
          )
          return (
            <motion.li key={i.id} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: stagger(n), duration: 0.18, ease }}>
              {i.url ? (
                <a className="idea" href={i.url} target="_blank" rel="noreferrer">
                  {body}
                </a>
              ) : (
                <div className="idea">{body}</div>
              )}
            </motion.li>
          )
        })}
    </ul>
  )
}

/** Ideas shown back. Nothing to answer. */
function Ideas({ card }: Props<'ideas'>) {
  return (
    <div className="card ideas">
      <header className="card-head">
        <span className="card-title">{card.title}</span>
        <span className="card-meta num">{card.items.length + card.more}</span>
      </header>
      <IdeaList items={card.items} />
      {card.more > 0 && <p className="foot-note idea-more">{card.more} more. Ask with a word to narrow it.</p>}
    </div>
  )
}

/** What Hasu remembers about something (T38): each note or kept pattern, with its own Forget. */
export function MemoryRow({
  item: i,
  n,
  asking,
  onAsk,
  onForget,
  onKeep,
}: {
  item: MemoryItem
  n: number
  asking: boolean
  onAsk: () => void
  onForget: () => void
  onKeep: () => void
}) {
  return (
    <motion.li
      className="memory-row"
      data-forgotten={i.forgotten || undefined}
      initial={{ opacity: 0, x: -4 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: stagger(n), duration: 0.18, ease }}
    >
      {i.forgotten ? (
        <span className="memory-text faint">Forgotten</span>
      ) : asking ? (
        // Forget cannot be undone, so one tap asks first. Keep is where the eye lands.
        <>
          <span className="memory-text">Forget this for good?</span>
          <button className="btn ghost small" aria-label={`Forget for good: ${i.text}`} onClick={onForget}>
            Forget
          </button>
          <button className="btn small" autoFocus onClick={onKeep}>
            Keep
          </button>
        </>
      ) : (
        <>
          <span className="memory-text">{i.text}</span>
          <span className="idea-when">{i.source === 'insight' ? 'Kept pattern' : i.when}</span>
          <button className="btn ghost small" aria-label={`Forget: ${i.text}`} onClick={onAsk}>
            Forget
          </button>
        </>
      )}
    </motion.li>
  )
}

function MemoryCard({ card, act }: Props<'memory'>) {
  const [asking, setAsking] = useState<string | null>(null)
  const key = (i: MemoryItem) => `${i.source}:${i.id}`
  return (
    <div className="card memory">
      <header className="card-head">
        <span className="card-title">{card.title}</span>
        <span className="card-meta num">{card.items.filter((i) => !i.forgotten).length + card.more}</span>
      </header>
      <ul className="memory-list">
        {card.items.map((i, n) => (
          <MemoryRow
            key={key(i)}
            item={i}
            n={n}
            asking={asking === key(i)}
            onAsk={() => setAsking(key(i))}
            onKeep={() => setAsking(null)}
            onForget={() => {
              setAsking(null)
              act({ type: 'forget', itemId: i.id, source: i.source })
            }}
          />
        ))}
      </ul>
      {card.more > 0 && <p className="foot-note idea-more">{card.more} more. Ask with a word to narrow it.</p>}
      <p className="foot-note memory-note">Forget deletes a note, with its parked copy, or stops a kept pattern. Lines from earlier today still have it until the day ends.</p>
    </div>
  )
}

const SCALE: Record<'sleep' | 'energy' | 'mood', [string, string, string]> = {
  sleep: ['Badly', 'OK', 'Well'],
  energy: ['Low', 'OK', 'Good'],
  mood: ['Hard', 'OK', 'Good'],
}

/** One row of answers. Each chip is the whole answer: no confirm step. */
export function Chips({ options, act, pressed }: { options: [string, string][]; act: (value: string) => void; pressed?: string }) {
  return (
    <div className="chips">
      {options.map(([value, label], i) => (
        <motion.button
          key={value}
          className="chip"
          aria-pressed={pressed === undefined ? undefined : pressed === value}
          onClick={() => act(value)}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: stagger(i), duration: 0.18, ease }}
        >
          <Rich text={label} />
        </motion.button>
      ))}
    </div>
  )
}

const scale = (k: keyof typeof SCALE, prefix = ''): [string, string][] => SCALE[k].map((l, i) => [`${prefix}${i + 1}`, l])

function Open({ card, act }: Props<'open'>) {
  if (card.status === 'done') {
    const parts = [
      card.prevMood && `${card.prev?.weekday} closed`,
      card.sleep && `slept ${SCALE.sleep[card.sleep - 1].toLowerCase()}`,
      card.energy && `energy ${SCALE.energy[card.energy - 1].toLowerCase()}`,
      card.one && `one thing: ${card.one}`,
    ].filter(Boolean)
    return <Settled>Day open{parts.length ? ` · ${parts.join(' · ')}` : ''}</Settled>
  }
  const pick = (value: string) => act({ type: 'pick', value })
  const steps = card.easy ? ['energy'] : [...(card.prev ? ['yesterday'] : []), 'sleep', 'energy', 'one']
  const at = Math.max(0, steps.indexOf(card.step === 'yesterday-mood' ? 'yesterday' : card.step))
  const question = {
    yesterday: `${card.prev?.weekday} was not closed. Close it now? It takes 30 s.`,
    'yesterday-mood': `How was ${card.prev?.weekday}?`,
    sleep: 'How did you sleep?',
    energy: 'Energy today?',
    one: 'The one thing that matters today?',
  }[card.step]
  return (
    <div className="card ritual" data-tone="needs">
      <header className="card-head">
        <span className="card-title">Open the day</span>
        <span className="steps-dots" aria-label={`Question ${at + 1} of ${steps.length}`}>
          {steps.map((s, i) => (
            <span key={s} data-on={i <= at || undefined} />
          ))}
        </span>
      </header>
      {/* Each step crossfades in place, and the card's height follows: its edge never jumps. */}
      <Grow>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={card.step + (card.easy ? '-easy' : '')}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8, transition: { duration: 0.12 } }}
          transition={{ duration: 0.18, ease }}
          style={{ display: 'flow-root' }}
        >
          <p className="ritual-q">{question}</p>
          {card.step === 'yesterday' && <Chips options={[['close', `Close ${card.prev?.weekday}`]]} act={pick} />}
          {card.step === 'yesterday-mood' && <Chips options={scale('mood')} act={pick} />}
          {card.step === 'sleep' && <Chips options={scale('sleep')} act={pick} />}
          {card.step === 'energy' && <Chips options={scale('energy')} act={pick} />}
          {card.step === 'one' && <Chips options={card.ones.map((o) => [o, o])} act={pick} />}
        </motion.div>
      </AnimatePresence>
      </Grow>
      <footer className="card-foot">
        <span className="foot-note">{card.step === 'one' ? 'Or type it.' : card.easy ? 'Only this today.' : ''}</span>
        <button className="btn ghost small" onClick={() => act({ type: 'skip' })}>
          {card.step === 'one' ? 'Decide later' : 'Skip'}
        </button>
      </footer>
    </div>
  )
}

const RESULT = { better: 'Better', same: 'Same', worse: 'Worse', skipped: 'Skipped' } as const

const sentence = (t: string) => t.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase())

/** Too much: did it help? Then what came before. One tap each, and it is saved. */
function CheckCard({ card, act }: Props<'check'>) {
  if (card.status === 'done') {
    const before = card.picked.map((c) => causeOf(c)?.label.toLowerCase() ?? c).join(', ')
    const parts = [card.what && sentence(card.what), card.result && RESULT[card.result], !card.what && 'Logged', before && `before: ${before}`]
    return <Settled>{parts.filter(Boolean).join(' · ')}</Settled>
  }
  if (card.step === 'why') return <WhyStep key="why" card={card} act={act} />
  return (
    <div className="card ritual" data-tone="needs">
      <Chips
        options={[
          ['better', 'Better'],
          ['same', 'Same'],
          ['worse', 'Worse'],
        ]}
        act={(value) => act({ type: 'pick', value })}
      />
      <footer className="card-foot">
        <span className="foot-note">Hasu learns what helps you.</span>
        <button className="btn ghost small" onClick={() => act({ type: 'skip' })}>
          Skip
        </button>
      </footer>
    </div>
  )
}

/** What came before. What Hasu saw is already picked: one tap on Save is enough. */
function WhyStep({ card, act }: Omit<Props<'check'>, 'now'>) {
  const [picked, setPicked] = useState(card.picked)
  const seen = new Set(card.picked)
  const flip = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <motion.div className="card ritual" data-tone="needs" initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
      <p className="ritual-q">{card.result && card.result !== 'skipped' ? `${RESULT[card.result]}. ` : ''}What came before?</p>
      <div className="chips">
        {card.options.map((id) => (
          <button key={id} className="chip" aria-pressed={picked.includes(id)} onClick={() => flip(id)}>
            {causeOf(id)?.label ?? id}
            {seen.has(id) && <span className="chip-seen" title="Hasu saw this today" />}
          </button>
        ))}
      </div>
      <footer className="card-foot">
        <span className="foot-note">{seen.size ? 'Dot: Hasu saw it today.' : 'Pick any. Hasu looks for the pattern.'}</span>
        <button className="btn ghost small" onClick={() => act({ type: 'skip' })}>
          Don't know
        </button>
        <button className="btn primary small" onClick={() => act({ type: 'causes', values: picked })}>
          Save
        </button>
      </footer>
    </motion.div>
  )
}

/** A signal Hasu noticed: why, one action, Do or Skip. After Do, one tap on whether it helped. */
function NudgeCard({ card, act }: Props<'nudge'>) {
  const a = actionOf(card.action)
  const label = a?.label ?? card.action
  if (card.status === 'skipped') return <Settled icon={<span aria-hidden>–</span>}>Skipped · {label}</Settled>
  if (card.status === 'muted') return <Settled icon={<span aria-hidden>–</span>}>Not useful. {card.until ? muteLine(card.until) : ''}</Settled>
  if (card.status === 'done')
    return <Settled>{[label, card.helped === true ? 'helped' : card.helped === false ? 'did not help' : 'done'].join(' · ')}</Settled>
  if (card.status === 'asked')
    return (
      <motion.div className="card ritual" data-tone="needs" initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
        <p className="ritual-q">{label}. Did it help?</p>
        <Chips
          options={[
            ['yes', 'Yes'],
            ['no', 'Not really'],
          ]}
          act={(value) => act({ type: 'pick', value })}
        />
        <footer className="card-foot">
          <span className="foot-note">Hasu learns what helps you.</span>
          <button className="btn ghost small" onClick={() => act({ type: 'skip' })}>
            Skip
          </button>
        </footer>
      </motion.div>
    )
  return (
    <div className="card" data-tone="needs">
      <p className="nudge-why">{card.why}</p>
      <p className="nudge-do">{label}</p>
      {a && <p className="nudge-line">{a.line}</p>}
      {card.pause === 'ask' && (
        <>
          <p className="nudge-pause">Pause these cards for {MUTE_DAYS} days?</p>
          <Chips
            options={[
              ['yes', 'Yes'],
              ['no', 'No'],
            ]}
            act={(value) => act(value === 'yes' ? { type: 'mute' } : { type: 'pick', value: 'no' })}
          />
        </>
      )}
      <footer className="card-foot">
        <span className="foot-note">{card.evidence ?? ''}</span>
        <button className="btn ghost small nudge-mute" onClick={() => act({ type: 'mute' })}>
          Not useful
        </button>
        <button className="btn ghost" onClick={() => act({ type: 'skip' })}>
          Skip
        </button>
        <button className="btn primary" onClick={() => act({ type: 'accept' })}>
          Do it
        </button>
      </footer>
    </div>
  )
}

/** One pattern from your days, with its counts. Keep it and Hasu uses it. Drop it and it never comes back. */
function Insight({ card, act }: Props<'insight'>) {
  if (card.status === 'kept') return <Settled>Kept · {card.short}</Settled>
  if (card.status === 'rejected') return <Settled icon={<span aria-hidden>–</span>}>Dropped · {card.short}</Settled>
  return (
    <div className="card" data-tone="needs">
      <header className="card-head">
        <span className="card-title">{card.stale ? 'Something you kept' : 'Something in your days'}</span>
      </header>
      <p className="insight-text">{card.text}</p>
      <footer className="card-foot">
        <span className="foot-note">What came with what. Not a cause.</span>
        <button className="btn ghost" onClick={() => act({ type: 'cancel' })}>
          Drop
        </button>
        <button className="btn primary" onClick={() => act({ type: 'accept' })}>
          Keep
        </button>
      </footer>
    </div>
  )
}

function Wins({ card, act }: Props<'wins'>) {
  if (card.status === 'closed')
    return (
      <Settled>
        Day closed · {card.mood ? SCALE.mood[card.mood - 1] : `${card.wins.length} done`}
      </Settled>
    )
  if (card.easy)
    return (
      <div className="card ritual">
        <header className="card-head">
          <span className="card-title">Close the day</span>
        </header>
        <p className="ritual-q">How was today?</p>
        <Chips options={scale('mood', 'mood:')} act={(value) => act({ type: 'pick', value })} />
        <footer className="card-foot">
          <span className="foot-note">One tap closes the day.</span>
        </footer>
      </div>
    )
  return (
    <div className="card">
      <header className="card-head">
        <span className="card-title">Today</span>
        <span className="card-meta num">{card.wins.length} done</span>
      </header>
      <ul className="wins">
        {card.wins.map((w, i) => (
          <motion.li key={w + i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: stagger(i), duration: 0.18, ease }}>
            <Check width={14} height={14} />
            <Rich text={w} />
          </motion.li>
        ))}
      </ul>
      {card.one && (
        <div className="crumb">
          <span className="crumb-label">The one thing · {card.one}</span>
          <Chips
            options={[
              ['one:done', 'Done'],
              ['one:not', 'Not today'],
            ]}
            pressed={card.oneDone === undefined ? undefined : card.oneDone ? 'one:done' : 'one:not'}
            act={(value) => act({ type: 'pick', value })}
          />
        </div>
      )}
      <div className="crumb">
        <span className="crumb-label">Habits · tap to add, − to remove</span>
        <div className="chips">
          {card.habits.map((h) =>
            h.count !== undefined ? (
              <CountChip key={h.id} label={h.label} count={h.count} more={() => act({ type: 'more', itemId: h.id })} less={() => act({ type: 'less', itemId: h.id })} />
            ) : (
              <button key={h.id} className="chip" aria-pressed={h.on} onClick={() => act({ type: 'toggle', itemId: h.id })}>
                {h.label}
                {h.detail && <span className="chip-detail num">{h.detail}</span>}
              </button>
            ),
          )}
        </div>
      </div>
      {card.relief && (
        <div className="crumb">
          <span className="crumb-label">Too much today</span>
          {card.relief}
        </div>
      )}
      {card.ideas && (
        <div className="crumb">
          <span className="crumb-label">Caught today</span>
          {card.ideas}
        </div>
      )}
      {card.activity && (
        <div className="crumb">
          <span className="crumb-label">Tracked today</span>
          {card.activity}
        </div>
      )}
      {card.parked.length > 0 && (
        <div className="crumb">
          <span className="crumb-label">Parked today · they move to tomorrow</span>
          <ul className="parked-in-wins">
            {card.parked.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="crumb">
        <span className="crumb-label">Tomorrow starts with</span>
        <Rich text={card.tomorrow} />
      </div>
      <footer className="card-foot">
        <span className="foot-note">Laptop off after this.</span>
        <button className="btn primary" onClick={() => act({ type: 'close' })}>
          Close the day
        </button>
      </footer>
    </div>
  )
}

export function CardView({ card, act, now }: { card: Card; act: (a: CardAction) => void; now: Minute }) {
  switch (card.kind) {
    case 'checklist':
      return <Checklist card={card} act={act} now={now} />
    case 'plan':
      return <Plan card={card} act={act} now={now} />
    case 'approval':
      return <Approval card={card} act={act} now={now} />
    case 'choice':
      return <Choice card={card} act={act} now={now} />
    case 'transition':
      return <Transition card={card} act={act} now={now} />
    case 'brief':
      return <Brief card={card} act={act} now={now} />
    case 'ideas':
      return <Ideas card={card} act={act} now={now} />
    case 'memory':
      return <MemoryCard card={card} act={act} now={now} />
    case 'wins':
      return <Wins card={card} act={act} now={now} />
    case 'open':
      return <Open card={card} act={act} now={now} />
    case 'check':
      return <CheckCard card={card} act={act} now={now} />
    case 'insight':
      return <Insight card={card} act={act} now={now} />
    case 'nudge':
      return <NudgeCard card={card} act={act} now={now} />
    case 'answer':
      return <AnswerCard card={card} act={act} now={now} />
  }
}

/** A card the model composed: rows, one fact, chips. Once tapped, it settles into what you picked. */
function AnswerCard({ card, act }: Props<'answer'>) {
  if (card.status === 'done') return <Settled>{[card.title, card.picked].filter(Boolean).join(' · ')}</Settled>
  return (
    <div className="card answer">
      {card.title && (
        <header className="card-head">
          <span className="card-title">{card.title}</span>
        </header>
      )}
      {card.rows.map((r, i) => (
        <div className="answer-row" key={i}>
          <span className="answer-text">{r.text}</span>
          {r.meta && <span className="answer-meta num">{r.meta}</span>}
        </div>
      ))}
      {card.note && <p className="answer-note">{card.note}</p>}
      {card.chips.length > 0 && <Chips options={card.chips.map((c) => [c, c])} act={(label) => act({ type: 'tap', label })} />}
    </div>
  )
}
