import { headerOf, intentOf, replyTitle } from '../domain/inbox'
import { hhmm } from '../domain/time'
import type { Message } from '../domain/types'

/** "Reply" on approval, choice, brief and answer cards (S7): your next message is about this card. */
export function ReplyButton({ message, onReply }: { message: Message; onReply: (m: Message) => void }) {
  if (!message.card || !replyTitle(message.card)) return null
  return (
    <button className="card-reply" onClick={() => onReply(message)}>
      Reply
    </button>
  )
}

/**
 * A card's envelope line (T41 S2, T42): "Do · Slack · 10:40", "until 16:00" when it has an expiry,
 * and the quiet why-now line under it. All of it is set by Hasu's rules. A nudge says its why inside the card.
 */
export function CardHead({ message }: { message: Message }) {
  const head = headerOf(message)
  if (!head || !message.card) return null
  const [word, ...rest] = head.split(' · ')
  const why = message.card.kind === 'nudge' ? undefined : message.why
  return (
    <div className="env-head">
      <p className="env-head-line">
        <span className="num">
          <span className="env-head-intent" data-intent={intentOf(message.card)}>
            {word}
          </span>
          {` · ${rest.join(' · ')}`}
        </span>
        {message.expires !== undefined && <span className="num">until {hhmm(message.expires)}</span>}
      </p>
      {why && <p className="env-head-why">{why}</p>}
    </div>
  )
}
