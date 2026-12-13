import { AnimatePresence, motion } from 'motion/react'
import { chipsFor } from '../domain/chips'
import { homeOf, opensHistory } from '../domain/inbox'
import { stackOf } from '../domain/selectors'
import { hhmm } from '../domain/time'
import type { CardAction, Message, State } from '../domain/types'
import { CardView } from './Cards'
import { CardHead, ReplyButton } from './CardHead'
import { Deck } from './GoThrough'
import { Mark } from './Mark'
import { ScrollArea } from './ScrollArea'
import { LiveText, LongText, ReplyChips, type Wait } from './Stream'

const ease = [0.2, 0.8, 0.2, 1] as const
const fold = {
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: 'auto' },
  exit: { opacity: 0, height: 0, transition: { duration: 0.12 } },
  transition: { duration: 0.18, ease },
  style: { overflow: 'hidden' },
} as const

export type StackActions = {
  dismiss: (cardId: string) => void
  undismiss: (cardId: string) => void
  later: (cardId: string, until: number) => void
  clear: () => void
}

/** The line slot (S4, S6): Hasu's newest line or know card, one at a time, or what it is doing now. */
function LineSlot({
  state,
  line,
  act,
  onSay,
  onHistory,
  onReply,
  wait,
}: {
  state: State
  wait?: Wait
  line?: Message
  act: (cardId: string, a: CardAction) => void
  onSay: (text: string) => void
  onHistory: () => void
  onReply: (m: Message) => void
}) {
  const working = state.agent.status === 'working' && !!state.agent.activity && !line?.streaming
  // The T38 chips: only under Hasu's newest line, when it is the last word in the day (`chipsFor`).
  const chips = line && state.messages.filter((m) => !m.held).at(-1)?.id === line.id ? chipsFor(state) : []
  return (
    <div className="slot">
      <AnimatePresence initial={false} mode="popLayout">
        {working ? (
          <motion.div key="live" className="live" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.18, ease }}>
            <Mark state="working" size={18} />
            <LiveText activity={state.agent.activity} wait={wait} />
          </motion.div>
        ) : (
          line && (
            <motion.div key={line.id} className="slot-line" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.18, ease }}>
              {line.card ? (
                <>
                  <CardHead message={line} />
                  <CardView card={line.card} act={(a) => act(line.card!.id, a)} now={state.now} />
                  <ReplyButton message={line} onReply={onReply} />
                </>
              ) : (
                <div className="slot-text">
                  <time className="slot-time num">{hhmm(line.at)}</time>
                  <div className="slot-body">
                    <LongText text={line.text ?? ''} done={!line.streaming} />
                    {line.streaming && <span className="caret" />}
                    {line.aside && !line.streaming && <p className="aside">{line.aside}</p>}
                  </div>
                  {opensHistory(state, line) && (
                    <button className="slot-open" onClick={onHistory}>
                      Open ›
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          )
        )}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {chips.length > 0 && line && (
          <motion.div key={`chips-${line.id}`} {...fold}>
            <ReplyChips chips={chips} onSay={onSay} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * The home (T42, S6): the top waiting card whole, what else waits, the line slot, what was
 * handled, and History one tap away. Built by `homeOf`; this only renders it.
 */
export function Home({
  state,
  act,
  stack,
  onSay,
  onHistory,
  onLine,
  onReply,
  onComposer,
  keys,
  wait,
}: {
  /** A long Claude wait (S19). */
  wait?: Wait
  /** Reply on a card: the composer gets "About: <title>". */
  onReply: (m: Message) => void
  /** Focus the composer (S7). */
  onComposer?: () => void
  /** The arrow keys work on the top card. */
  keys: boolean
  state: State
  act: (cardId: string, a: CardAction) => void
  stack: StackActions
  onSay: (text: string) => void
  onHistory: () => void
  onLine?: () => void
}) {
  const home = homeOf(state)
  // One scroll view holds the deck and the line slot, so a tall card in one pushes the other down
  // (the home scrolls) instead of the deck spilling over the slot.
  return (
    <ScrollArea className="home" viewClassName="home-view">
      <main className="home-body">
        <Deck
          state={state}
          cards={stackOf(state)}
          waiting={home.waiting}
          act={act}
          dismiss={stack.dismiss}
          undismiss={stack.undismiss}
          later={stack.later}
          onClear={stack.clear}
          onLine={onLine}
          onReply={onReply}
          onComposer={onComposer}
          keys={keys}
        >
          <p className="deck-empty-title">{home.empty}</p>
          {home.next && <p className="deck-empty-next">{home.next}</p>}
        </Deck>
        <div className="home-foot">
          <LineSlot state={state} line={home.line} act={act} onSay={onSay} onHistory={onHistory} onReply={onReply} wait={wait} />
          <div className="home-row">
            {home.handledLine ? (
              <button className="home-handled num" onClick={onHistory}>
                {home.handledLine}
              </button>
            ) : (
              <span />
            )}
            <button className="home-history" onClick={onHistory}>
              History ›
            </button>
          </div>
        </div>
      </main>
    </ScrollArea>
  )
}
