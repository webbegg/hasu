import { accelOf, KEY_ACTIONS, keyLabel, NOTICE_KINDS, takenBy, type KeyAction, type Settings, type Theme } from './settings'
import type { NoticeKind } from './types'

/**
 * What the Settings window changes, said in chat (T37): the window is a second way in, never
 * the only one. Built by rule, never by the model. `settings` is the whole new settings, for the
 * shell's `settings_set`; `login` goes beside it, as the window sends it.
 */
export type Said = { settings?: Settings; login?: boolean; said: string }

export const KEY_TITLE: Record<KeyAction, string> = {
  open: 'Open Hasu',
  pause: 'Pause or resume tracking',
  noticeDo: 'Do it, from a notice',
  noticeBack: 'Send the notice back',
}

const ACTION = '(open hasu|open|pause tracking|pause|notice do|do it|notice back|send back)'
const actionOf = (words: string): KeyAction =>
  words.startsWith('open') ? 'open' : words.startsWith('pause') ? 'pause' : /do/.test(words) ? 'noticeDo' : 'noticeBack'

const ARROWS: Record<string, string> = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown' }
const NAMED: Record<string, string> = { space: 'Space', enter: 'Enter', return: 'Enter', '↩': 'Enter', tab: 'Tab', esc: 'Escape', escape: 'Escape', ...ARROWS }

/** Keys in words or symbols, "control option H" or "⌃⌥H", as the shell's shortcut. Null when they cannot be one. */
export const accelSaid = (words: string): string | null => {
  const tokens = words
    .replace(/([⌃⌥⇧⌘])/g, ' $1 ')
    .toLowerCase()
    .split(/[\s+]+/)
    .filter((t) => t && t !== 'arrow' && t !== 'key')
  const e = { code: '', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }
  for (const t of tokens) {
    if (/^(control|ctrl|⌃)$/.test(t)) e.ctrlKey = true
    else if (/^(option|opt|alt|⌥)$/.test(t)) e.altKey = true
    else if (/^(command|cmd|⌘)$/.test(t)) e.metaKey = true
    else if (/^(shift|⇧)$/.test(t)) e.shiftKey = true
    else if (e.code) return null
    else e.code = /^[a-z]$/.test(t) ? `Key${t.toUpperCase()}` : /^\d$/.test(t) ? `Digit${t}` : /^f([1-9]|1[0-2])$/.test(t) ? t.toUpperCase() : (NAMED[t] ?? '?')
  }
  return accelOf(e)
}

const keys = (accel: string) => keyLabel(accel).join(' ')

/** The kinds of notice in chat's words (T39). */
const KIND_WORDS: [NoticeKind, RegExp][] = [
  ['leave', /^(?:leaving|leave|time to leave|the school run|school|pickup|meetings?)$/],
  ['breaks', /^(?:breaks?|lunch)$/],
  ['dayEnd', /^(?:(?:the )?end of (?:the )?(?:day|work)|day end|work end|evening|bedtime)$/],
]
export const KIND_SAID: Record<NoticeKind, string> = { leave: 'leaving', breaks: 'breaks', dayEnd: 'the end of the day' }
const kindOf = (w: string | undefined) => (w === undefined ? undefined : KIND_WORDS.find(([, r]) => r.test(w.trim()))?.[0])
const list = (ks: NoticeKind[], and = 'and') => {
  const w = ks.map((k) => KIND_SAID[k])
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} ${and} ${w.at(-1)}` : (w[0] ?? '')
}
const upper = (t: string) => t[0].toUpperCase() + t.slice(1)
const ALL_OFF = 'Notices are off. Every card waits in Hasu until you open it.'
const first = (t: string, res: RegExp[]) => {
  for (const r of res) {
    const k = kindOf(r.exec(t)?.[1])
    if (k) return k
  }
  return undefined
}

/** Notices said in chat (T35, T39): all on or off, one kind on or off, only one kind, and which ones come. */
const noticesSaid = (t: string, now: Settings): Said | null => {
  if (/^(?:notices off|no notices|turn off(?: the)? notices|turn(?: the)? notices off)$/.test(t)) return { settings: { ...now, notices: 'off' }, said: ALL_OFF }
  if (/^(?:notices on|turn on(?: the)? notices|turn(?: the)? notices on)$/.test(t)) {
    const off = now.noticesOff
    return { settings: { ...now, notices: 'urgent' }, said: `Notices are on${off.length ? `, not for ${list(off)}` : ''}.` }
  }
  if (/^(?:which|what|my) notices(?: come| do i get)?$/.test(t)) {
    if (now.notices === 'off') return { said: ALL_OFF }
    const on = NOTICE_KINDS.filter((k) => !now.noticesOff.includes(k))
    // S23: in quiet hours, leaving and breaks wait; the end of the day and reminders still come.
    const waits = on.filter((k) => k !== 'dayEnd')
    const quiet = waits.length ? ` In quiet hours, notices for ${list(waits)} wait in Hasu.` : ''
    const said = !on.length
      ? `No notices come for ${list(NOTICE_KINDS, 'or')}. Reminders you set still come.`
      : `Notices come for ${list(on)}${now.noticesOff.length ? `, not for ${list(now.noticesOff, 'or')}` : ''}. Reminders you set always come.${quiet}`
    return { said }
  }
  const only = first(t, [/^only (?:notices|notify me|tell me) (?:for|about|when it is time to|when it's time to) (.+)$/])
  if (only) {
    const rest = NOTICE_KINDS.filter((k) => k !== only)
    return { settings: { ...now, noticesOff: rest }, said: `Notices only for ${KIND_SAID[only]}. ${upper(list(rest))} wait in Hasu.` }
  }
  const off = first(t, [/^(?:no|turn off(?: the)?|stop(?: the)?) notices (?:for|about) (.+)$/, /^notices (?:for|about) (.+) off$/, /^(?:no|turn off(?: the)?|stop(?: the)?) (.+) notices$/, /^(.+) notices off$/])
  if (off) {
    const noticesOff = NOTICE_KINDS.filter((k) => k === off || now.noticesOff.includes(k))
    return { settings: { ...now, noticesOff }, said: `No notices for ${KIND_SAID[off]} now. They wait in Hasu.` }
  }
  const on = first(t, [/^(?:turn on(?: the)? )?notices (?:for|about) (.+?)(?: on| again)?$/, /^(?:turn on(?: the)? )?(.+) notices(?: on| again)$/, /^turn on(?: the)? (.+) notices$/])
  if (on) {
    const all = now.notices === 'off' ? ' All notices are off now: say "notices on" to get them.' : ''
    return { settings: { ...now, noticesOff: now.noticesOff.filter((k) => k !== on) }, said: `Notices for ${KIND_SAID[on]} are on.${all}` }
  }
  return null
}

export const settingsSaid = (text: string, now: Settings): Said | null => {
  const t = text.trim().toLowerCase().replace(/[.?]$/, '')

  const theme = /^(dark|light) (?:mode|appearance)$/.exec(t)?.[1] ?? /^appearance:? (dark|light|system)$/.exec(t)?.[1] ?? (/^(follow the (system|mac)|(use the )?system appearance)$/.test(t) ? 'system' : undefined)
  if (theme) return { settings: { ...now, theme: theme as Theme }, said: theme === 'system' ? 'Appearance follows the Mac.' : `Appearance: ${theme}.` }

  if (/^(?:don'?t|do not|never) (?:open|start) (?:hasu )?at login$/.test(t)) return { login: false, said: 'Hasu no longer opens when you log in.' }
  if (/^(?:open|start) (?:hasu )?at login$/.test(t)) return { login: true, said: 'Hasu opens when you log in to this Mac.' }

  const notices = noticesSaid(t, now)
  if (notices) return notices

  if (/^(?:my |the )?shortcuts$/.test(t))
    return { said: KEY_ACTIONS.map((a) => `${KEY_TITLE[a]}: ${now.keys[a] ? keys(now.keys[a]) : 'none'}.`).join(' ') }

  const off = new RegExp(`^(?:no|remove(?: the)?|clear(?: the)?) ${ACTION} shortcut$`).exec(t)
  if (off) {
    const a = actionOf(off[1])
    return { settings: { ...now, keys: { ...now.keys, [a]: null } }, said: `${KEY_TITLE[a]} has no shortcut now.` }
  }

  const set = new RegExp(`^(?:set )?(?:the )?${ACTION} shortcut(?: to| is)? (.+)$`).exec(text.trim().replace(/[.?]$/, '').toLowerCase())
  if (set) {
    const a = actionOf(set[1])
    const accel = accelSaid(set[2])
    if (!accel) return { said: 'A shortcut needs Control, Option or Command, and one key, like "open shortcut control option H".' }
    const other = takenBy(now.keys, a, accel)
    if (other) return { said: `${keys(accel)} is already ${KEY_TITLE[other]}. Say other keys.` }
    return { settings: { ...now, keys: { ...now.keys, [a]: accel } }, said: `${KEY_TITLE[a]} is now ${keys(accel)}.` }
  }
  return null
}
