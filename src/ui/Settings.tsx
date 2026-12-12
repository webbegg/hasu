import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { TauriGlobal } from '../activity/tauri'
import {
  accelOf,
  BREAK_CHOICES,
  CLOSE_CHOICES,
  habitId,
  habitName,
  HABITS_MAX,
  keyLabel,
  NOTICE_KINDS,
  OPEN_CHOICES,
  PICKUP_CHOICES,
  settingsOf,
  takenBy,
  WORK_END_CHOICES,
  type KeyAction,
  type Settings as Values,
  type Theme,
} from '../domain/settings'
import { persona } from '../domain/persona'
import { dayKey, minuteOf } from '../domain/live'
import type { HabitDef, Minute, NoticeKind } from '../domain/types'
import { duration } from '../domain/time'
import { KINDS, trackingFrom, trackingLine, type Tracking } from '../domain/tracking'
import type { Category } from '../domain/activity'
import { latest, LOGIN_EVENT, loginOf, replyOf, SETTINGS_EVENT, whenDrawn, type Reply } from '../runtime/settings'
import { ScrollArea } from './ScrollArea'

/**
 * The Settings window (T34): a second way in, next to chat. A sidebar of sections; each row is
 * a title, one plain line, and its control. The shell (src-tauri/src/prefs.rs) owns the values
 * and applies them; this page shows them and sends changes.
 */

type Section = 'general' | 'notices' | 'day' | 'tracking' | 'replies' | 'data' | 'shortcuts'

/** The panel → this window: its tracking (src/runtime/tracking.ts). */
const TRACKING_EVENT = 'hasu://tracking'

const KEY_ROWS: { action: KeyAction; title: string; line: string }[] = [
  { action: 'open', title: 'Open Hasu', line: 'Show or hide the panel, with the cursor in the message box.' },
  { action: 'pause', title: 'Pause or resume tracking', line: 'The same as saying "pause tracking".' },
  { action: 'noticeDo', title: 'Do it, from a notice', line: 'Answers the notice on screen with its main button. The keyboard stays in your app.' },
  { action: 'noticeBack', title: 'Send the notice back', line: 'It waits in Hasu, as with a swipe right.' },
]
const TITLE: Record<KeyAction, string> = { open: 'Open Hasu', pause: 'Pause or resume tracking', noticeDo: 'Do it, from a notice', noticeBack: 'Send the notice back' }

/** Keys inside the panel, for reference. */
const PANEL_KEYS: [string, string[]][] = [
  ['Settings', ['⌘', ',']],
  ['Card stack: dismiss, later', ['←', '→']],
  ['Send a message, new line', ['↩', '⇧↩']],
  ['Focus', ['F']],
  ['Too much', ['Esc', 'Esc']],
]

const LOGIN_LINE: Record<Reply['login'], string> = {
  on: 'Start Hasu when you log in to this Mac, so the day starts with it.',
  off: 'Start Hasu when you log in to this Mac, so the day starts with it.',
  approval: 'Waiting for you in System Settings > General > Login Items.',
  unavailable: 'Only in the installed app.',
}

/**
 * The rows draw at once; a value not loaded yet is a quiet placeholder. `ready` is called once
 * the first rows are drawn, so the shell can show the window at once from then on.
 */
export function Settings({ tauri, ready }: { tauri: TauriGlobal; ready?: () => void }) {
  const [r, setR] = useState<Reply | null>(null)
  const [section, setSection] = useState<Section>('general')

  useEffect(() => whenDrawn(ready), [ready])

  const turn = useRef(latest()).current

  const load = useCallback(() => {
    const k = turn.now()
    void tauri.core
      .invoke('settings_get')
      .then((x) => turn.current(k) && setR(replyOf(x)))
      .catch(() => {})
  }, [tauri, turn])

  useEffect(() => {
    load()
    // A page that reloaded while recording a shortcut: they all work again.
    void tauri.core.invoke('shortcuts_hold', { hold: false }).catch(() => {})
    // A change from chat (the sound), and a login item approved in System Settings meanwhile.
    const off = tauri.event.listen(SETTINGS_EVENT, (e) => setR((cur) => cur && { ...cur, settings: settingsOf(e.payload) }))
    // macOS answered about the login item, on its own time.
    const offLogin = tauri.event.listen(LOGIN_EVENT, (e) => {
      const login = loginOf(e.payload)
      if (login) setR((cur) => cur && { ...cur, login })
    })
    const on = () => !document.hidden && load()
    document.addEventListener('visibilitychange', on)
    addEventListener('focus', on)
    return () => {
      void off.then((un) => un()).catch(() => {})
      void offLogin.then((un) => un()).catch(() => {})
      document.removeEventListener('visibilitychange', on)
      removeEventListener('focus', on)
    }
  }, [tauri, load])

  /** Drawn at once; the shell answers at once too, and about the login item when macOS has. */
  const change = (next: Values, login?: boolean) => {
    const k = turn.next()
    setR((cur) => cur && { ...cur, settings: next, login: login === undefined ? cur.login : loginShown(cur.login, login) })
    // The login switch only when flipped: the shell keeps it apart from the rest.
    return tauri.core
      .invoke('settings_set', { settings: next, login: login ?? null })
      .then((x) => void (turn.current(k) && setR(replyOf(x))))
      .catch(() => void (turn.current(k) && load()))
  }

  return (
    <div className="settings-win">
      <header className="settings-bar" data-tauri-drag-region>
        <span data-tauri-drag-region>Settings</span>
      </header>
      <div className="settings-body">
        <nav className="settings-nav">
          <NavItem on={section === 'general'} pick={() => setSection('general')} icon={<IconGeneral />}>
            General
          </NavItem>
          <NavItem on={section === 'notices'} pick={() => setSection('notices')} icon={<IconBell />}>
            Notices
          </NavItem>
          <NavItem on={section === 'day'} pick={() => setSection('day')} icon={<IconDay />}>
            Your day
          </NavItem>
          <NavItem on={section === 'tracking'} pick={() => setSection('tracking')} icon={<IconClock />}>
            Tracking
          </NavItem>
          <NavItem on={section === 'replies'} pick={() => setSection('replies')} icon={<IconSpark />}>
            Replies
          </NavItem>
          <NavItem on={section === 'data'} pick={() => setSection('data')} icon={<IconData />}>
            Data
          </NavItem>
          <NavItem on={section === 'shortcuts'} pick={() => setSection('shortcuts')} icon={<IconKeys />}>
            Shortcuts
          </NavItem>
          {r && <div className="settings-foot num">Hasu {r.version}</div>}
        </nav>
        <ScrollArea className="settings-main" viewClassName="settings-view">
          {section === 'general' && <General r={r} change={change} />}
          {section === 'notices' && <NoticesSection s={r?.settings} change={change} />}
          {section === 'day' && <DaySection s={r?.settings} change={change} />}
          {section === 'tracking' && <TrackingLive tauri={tauri} />}
          {section === 'replies' && <RepliesSection dev={import.meta.env.DEV} />}
          {section === 'data' && <DataLive tauri={tauri} />}
          {section === 'shortcuts' && (r ? <Shortcuts r={r} change={change} tauri={tauri} /> : <ShortcutsWaiting />)}
        </ScrollArea>
      </div>
    </div>
  )
}

/** The login switch as you flipped it, until macOS answers. */
const loginShown = (was: Reply['login'], on: boolean): Reply['login'] => (was === 'unavailable' ? was : on ? (was === 'approval' ? was : 'on') : 'off')

function General({ r, change }: { r: Reply | null; change: (s: Values, login?: boolean) => void }) {
  const s = r?.settings
  const loginOn = r?.login === 'on' || r?.login === 'approval'
  return (
    <section>
      <h2>General</h2>
      <Row title="Open at login" line={LOGIN_LINE[r?.login ?? 'on']}>
        {r && s ? <Switch on={r.login === 'unavailable' ? s.login : loginOn} disabled={r.login === 'unavailable'} label="Open at login" flip={(on) => change({ ...s, login: on }, on)} /> : <Waiting kind="switch" />}
      </Row>
      <Row title="Sounds" line="Soft sounds for your own actions, like closing a card. Hasu never plays a sound on its own.">
        {s ? <Switch on={s.sound} label="Sounds" flip={(on) => change({ ...s, sound: on })} /> : <Waiting kind="switch" />}
      </Row>
      <Row title="Appearance" line="Follow macOS, or keep one.">
        {s ? (
          <select className="settings-select" value={s.theme} aria-label="Appearance" onChange={(e) => change({ ...s, theme: e.target.value as Theme })}>
            <option value="system">Follow macOS</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        ) : (
          <Waiting kind="select" />
        )}
      </Row>
      <Row title="Version" line="Signed on this Mac only, not by Apple yet.">
        {r ? <span className="settings-value num">{r.version}</span> : <Waiting kind="value" />}
      </Row>
    </section>
  )
}

/** A choice kept even when it is not one the window offers (set some other way). */
const withOwn = <T,>(choices: T[], own: T) => (choices.includes(own) ? choices : [...choices, own].sort((a, b) => (a < b ? -1 : 1)))

/** The kinds of notice, as the window names them (T39). Chat says them as in `domain/said.ts`. */
const KIND_ROW: Record<NoticeKind, { title: string; line: string }> = {
  leave: { title: 'Time to leave', line: 'School and pickup: 10 minutes before and at the time, pickup also 20 minutes before.' },
  breaks: { title: 'Breaks', line: 'Lunch, a block done, a long stretch with no break, focus going to messages.' },
  dayEnd: { title: 'End of the day', line: 'Focus still on after work ends, bedtime.' },
}

export function NoticesSection({ s, change }: { s?: Values; change: (s: Values) => void }) {
  const off = s?.notices === 'off'
  return (
    <section>
      <h2>Notices</h2>
      <p className="settings-lead">A notice is a small window, top right, while Hasu is closed. It never takes the keyboard and never plays a sound.</p>
      <Row title="Notices" line={off ? 'None. Every card waits in Hasu until you open it.' : 'Urgent cards come as a notice, for the kinds turned on below. Reminders you set always come.'}>
        {s ? (
          <select className="settings-select" value={s.notices} aria-label="Notices" onChange={(e) => change({ ...s, notices: e.target.value === 'off' ? 'off' : 'urgent' })}>
            <option value="urgent">Urgent only</option>
            <option value="off">Off</option>
          </select>
        ) : (
          <Waiting kind="select" />
        )}
      </Row>
      {NOTICE_KINDS.map((k) => (
        <Row key={k} title={KIND_ROW[k].title} line={KIND_ROW[k].line}>
          {s ? (
            <Switch
              on={!s.noticesOff.includes(k)}
              disabled={off}
              label={`Notices: ${KIND_ROW[k].title}`}
              flip={(on) => change({ ...s, noticesOff: NOTICE_KINDS.filter((x) => (x === k ? !on : s.noticesOff.includes(x))) })}
            />
          ) : (
            <Waiting kind="switch" />
          )}
        </Row>
      ))}
      <Row title="Over full-screen apps" line="Show notices over a full-screen app, like a call or a film. Off, they show when you leave it.">
        {s ? <Switch on={s.overFullScreen} disabled={off} label="Over full-screen apps" flip={(on) => change({ ...s, overFullScreen: on })} /> : <Waiting kind="switch" />}
      </Row>
      <Row title="Break after" line="Time at the computer with no break before Hasu asks you to stand.">
        {s ? (
          <select className="settings-select" value={s.breakAfter} aria-label="Break after" onChange={(e) => change({ ...s, breakAfter: Number(e.target.value) })}>
            {withOwn(BREAK_CHOICES, s.breakAfter).map((m) => (
              <option key={m} value={m}>
                {duration(m)}
              </option>
            ))}
          </select>
        ) : (
          <Waiting kind="select" />
        )}
      </Row>
      <Row title="Work ends at" line="After this time, Hasu says so when focus is still on.">
        {s ? (
          <select className="settings-select num" value={s.workEnd} aria-label="Work ends at" onChange={(e) => change({ ...s, workEnd: e.target.value })}>
            {withOwn(WORK_END_CHOICES, s.workEnd).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : (
          <Waiting kind="select" />
        )}
      </Row>
    </section>
  )
}

/** Monday first, as `Date.getDay()`. */
const WEEK: [number, string, string][] = [
  [1, 'M', 'Monday'],
  [2, 'T', 'Tuesday'],
  [3, 'W', 'Wednesday'],
  [4, 'T', 'Thursday'],
  [5, 'F', 'Friday'],
  [6, 'S', 'Saturday'],
  [0, 'S', 'Sunday'],
]

function TimeSelect({ value, choices, label, pick }: { value: string; choices: string[]; label: string; pick: (t: string) => void }) {
  return (
    <select className="settings-select num" value={value} aria-label={label} onChange={(e) => pick(e.target.value)}>
      {withOwn(choices, value).map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  )
}

export function DaySection({ s, change }: { s?: Values; change: (s: Values) => void }) {
  const flipDay = (d: number) => s && change({ ...s, workdays: s.workdays.includes(d) ? s.workdays.filter((x) => x !== d) : [...s.workdays, d].sort() })
  return (
    <section>
      <h2>Your day</h2>
      <p className="settings-lead">The plan for each day starts from these, from tomorrow. To change one day, ask in chat.</p>
      <Row title="Workdays" line="School and work. The other days are free days.">
        {s ? (
          <span className="settings-days" role="group" aria-label="Workdays">
            {WEEK.map(([d, short, name]) => (
              <button key={d} className="settings-day" aria-label={name} aria-pressed={s.workdays.includes(d)} data-on={s.workdays.includes(d) || undefined} onClick={() => flipDay(d)}>
                {short}
              </button>
            ))}
          </span>
        ) : (
          <Waiting kind="value" />
        )}
      </Row>
      <Row title="Open the day" line="Quiet hours end, and Hasu offers Open the day. Free days start 30 min later.">
        {s ? <TimeSelect value={s.openAt} choices={OPEN_CHOICES} label="Open the day" pick={(t) => change({ ...s, openAt: t })} /> : <Waiting kind="select" />}
      </Row>
      <Row title="Close the day" line="Shut down the day starts, and Hasu offers Close the day. Quiet hours start 30 min later.">
        {s ? <TimeSelect value={s.closeAt} choices={CLOSE_CHOICES} label="Close the day" pick={(t) => change({ ...s, closeAt: t })} /> : <Waiting kind="select" />}
      </Row>
      <Row title="Pickup" line={`${persona.kid}, at the ${persona.school}. Hasu says when to leave, 15 min before.`}>
        {s ? <TimeSelect value={s.pickup} choices={PICKUP_CHOICES} label="Pickup" pick={(t) => change({ ...s, pickup: t })} /> : <Waiting kind="select" />}
      </Row>
      <Row
        title="Habits"
        line="Counted at Close. You can also log one in chat."
        below={
          s && (
            <div className="settings-chips">
              {s.habits.map((h) => (
                <Chip key={h.id} remove={() => change({ ...s, habits: s.habits.filter((x) => x.id !== h.id) })} label={h.label}>
                  {h.label}
                  {h.unit === 'min' && <b>min</b>}
                </Chip>
              ))}
              {s.habits.length < HABITS_MAX && <AddHabit have={s.habits} add={(h) => change({ ...s, habits: [...s.habits, h] })} />}
            </div>
          )
        }
      >
        {!s && <Waiting kind="value" />}
      </Row>
    </section>
  )
}

/** "+ Add habit": a name, and whether it counts times or minutes. */
function AddHabit({ have, add }: { have: HabitDef[]; add: (h: HabitDef) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [unit, setUnit] = useState<HabitDef['unit']>('count')
  if (!open)
    return (
      <button className="settings-chip settings-add" onClick={() => setOpen(true)}>
        + Add habit
      </button>
    )
  const done = () => {
    const label = habitName(name)
    // A name chat could not log keeps the field open; an empty one closes it.
    if (!label && name.trim()) return
    const id = label && habitId(label)
    if (label && id && !have.some((h) => h.id === id)) add({ id, label, unit })
    setName('')
    setOpen(false)
  }
  return (
    <span className="settings-adding">
      <input
        autoFocus
        className="settings-input"
        value={name}
        placeholder="Habit"
        aria-label="Habit"
        maxLength={30}
        title="Letters and spaces, so you can log it in chat"
        onChange={(e) => setName(e.target.value.replace(/[^a-z ]/gi, ''))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done()
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      <select className="settings-select settings-kind" value={unit} aria-label="Counted as" onChange={(e) => setUnit(e.target.value === 'min' ? 'min' : 'count')}>
        <option value="count">Times</option>
        <option value="min">Minutes</option>
      </select>
      <button className="settings-button" onClick={done}>
        Add
      </button>
    </span>
  )
}

export function RepliesSection({ dev }: { dev: boolean }) {
  return (
    <section>
      <h2>Replies</h2>
      <Row title="Replies from" line="Hasu's rules work offline. Claude uses your Claude plan.">
        <span className="settings-value">{dev ? 'Switch in the TEST bar' : "Hasu's rules"}</span>
      </Row>
      <Row title="What Claude sees" line="Your plan for today, habits and kept insights. Never app names, never your email.">
        {null}
      </Row>
      {!dev && <p className="settings-lead">Claude works only in the dev build for now. The app you installed uses Hasu's rules.</p>}
    </section>
  )
}

/** The panel → this window: erased (true), or it could not (false). */
const ERASED_EVENT = 'hasu://erased'
/** No answer from the panel within this long: it is said, and you can try again. */
const ANSWER_MS = 5000

/** `saved`: the copy's file name, false if it could not be saved, nothing before. */
export type DataState = { saved?: string | false; erase: 'idle' | 'confirm' | 'erasing' | 'done' | 'failed' | 'silent' }
type DataDo = 'reveal' | 'export' | 'erase' | 'keep' | 'confirm'

function DataLive({ tauri }: { tauri: TauriGlobal }) {
  const [st, setSt] = useState<DataState>({ erase: 'idle' })
  useEffect(() => {
    const off = tauri.event.listen(ERASED_EVENT, (e) => setSt((cur) => ({ ...cur, erase: e.payload === true ? 'done' : 'failed' })))
    return () => void off.then((un) => un()).catch(() => {})
  }, [tauri])
  const act = (d: DataDo) => {
    if (d === 'reveal') void tauri.core.invoke('data_reveal').catch(() => {})
    if (d === 'export')
      void tauri.core
        .invoke('data_export', { date: dayKey(new Date()) })
        .then((name) => setSt((cur) => ({ ...cur, saved: typeof name === 'string' ? name : false })))
        .catch(() => setSt((cur) => ({ ...cur, saved: false })))
    if (d === 'erase') setSt((cur) => ({ ...cur, erase: 'confirm' }))
    if (d === 'keep') setSt((cur) => ({ ...cur, erase: 'idle' }))
    if (d === 'confirm') {
      setSt((cur) => ({ ...cur, erase: 'erasing' }))
      void tauri.core.invoke('data_erase').catch(() => setSt((cur) => ({ ...cur, erase: 'failed' })))
      setTimeout(() => setSt((cur) => (cur.erase === 'erasing' ? { ...cur, erase: 'silent' } : cur)), ANSWER_MS)
    }
  }
  return <DataSection st={st} act={act} />
}

const ERASE_LINE: Record<DataState['erase'], string> = {
  idle: 'Removes every day, idea and insight. Hasu asks once more first.',
  confirm: 'Erase every day, idea and insight? This cannot be undone. Your settings stay.',
  erasing: 'Erasing.',
  done: 'Erased. Hasu started a fresh day with nothing in it.',
  failed: 'Hasu could not erase everything. Try again.',
  silent: 'Hasu did not answer. Try again.',
}

export function DataSection({ st, act }: { st: DataState; act: (d: DataDo) => void }) {
  const exported = st.saved === undefined ? 'A JSON copy of your days, ideas and insights, saved to Downloads.' : st.saved ? `Saved to Downloads: ${st.saved}` : 'Hasu could not save the copy. Try again.'
  return (
    <section>
      <h2>Data</h2>
      <p className="settings-lead">Everything stays on this Mac.</p>
      <Row title="Where it lives" line="~/Library/Application Support/com.webbegg.hasu/hasu.db">
        <button className="settings-button" onClick={() => act('reveal')}>
          Show in Finder
        </button>
      </Row>
      <Row title="Export" line={exported}>
        <button className="settings-button" onClick={() => act('export')}>
          Export
        </button>
      </Row>
      <Row title="Erase everything" line={ERASE_LINE[st.erase]}>
        {st.erase === 'confirm' ? (
          <span className="settings-adding">
            <button className="settings-button" autoFocus onClick={() => act('keep')}>
              Keep
            </button>
            <button className="settings-button" onClick={() => act('confirm')}>
              Erase
            </button>
          </span>
        ) : st.erase === 'erasing' ? null : (
          <button className="settings-button" onClick={() => act('erase')}>
            Erase…
          </button>
        )}
      </Row>
    </section>
  )
}

/** A tracking change for the panel, as the window sends it. */
export type TrackingDo = { t: 'pause' } | { t: 'resume' } | { t: 'kind'; app: string; kind: Category } | { t: 'forget'; app: string }

/** The change drawn at once; the panel's answer follows. `now` is the minute of the day, for the switch's "since". */
export const applied = (t: Tracking, d: TrackingDo, now: Minute): Tracking => {
  if (d.t === 'pause' || d.t === 'resume') {
    const paused = d.t === 'pause'
    return t.paused === paused ? t : { ...t, paused, since: now }
  }
  const { [d.app]: _old, ...apps } = t.apps
  const hidden = t.hidden.filter((h) => h !== d.app)
  if (d.t === 'forget') return { ...t, apps, hidden }
  return d.kind === 'private' ? { ...t, apps, hidden: [...hidden, d.app] } : { ...t, hidden, apps: { ...apps, [d.app]: d.kind } }
}

/** A change the panel did not answer within this long is drawn as the panel has it. */
const CONFIRM_MS = 1000

function TrackingLive({ tauri }: { tauri: TauriGlobal }) {
  const [t, setT] = useState<Tracking | null>(null)
  /** Snapshots heard from the panel, so a change it answered is not fetched again. */
  const heard = useRef(0)
  useEffect(() => {
    void tauri.core
      .invoke('tracking_get')
      .then((x) => setT((cur) => cur ?? trackingFrom(x)))
      .catch(() => {})
    const off = tauri.event.listen(TRACKING_EVENT, (e) => {
      heard.current++
      setT(trackingFrom(e.payload))
    })
    return () => void off.then((un) => un()).catch(() => {})
  }, [tauri])
  const act = (d: TrackingDo) => {
    const now = minuteOf(new Date())
    setT((cur) => cur && applied(cur, d, now))
    const before = heard.current
    void tauri.core.invoke('tracking_do', { act: d }).catch(() => {})
    // Nothing changed in the panel (it was already so, or it could not): show what it has.
    setTimeout(() => {
      if (heard.current !== before) return
      void tauri.core
        .invoke('tracking_get')
        .then((x) => heard.current === before && setT(trackingFrom(x)))
        .catch(() => {})
    }, CONFIRM_MS)
  }
  return <TrackingSection t={t} act={act} />
}

export function TrackingSection({ t, act }: { t: Tracking | null; act: (d: TrackingDo) => void }) {
  const rules = t ? Object.entries(t.apps).sort(([a], [b]) => (a < b ? -1 : 1)) : []
  const named = (k: Category) => KINDS.find(([x]) => x === k)?.[1] ?? k
  const fresh = t ? t.seen.filter((a) => !t.hidden.includes(a) && !(a in t.apps)) : []
  return (
    <section>
      <h2>Tracking</h2>
      <p className="settings-lead">Hasu notes which app is in front and when you are away. Never window titles. The model never sees app names.</p>
      <Row title="Tracking" line={t ? trackingLine(t) : 'Off is the same as "pause tracking".'}>
        {t ? <Switch on={!t.paused} label="Tracking" flip={(on) => act({ t: on ? 'resume' : 'pause' })} /> : <Waiting kind="switch" />}
      </Row>
      <Row
        title="Private apps"
        line="Counted as private, never named."
        below={
          t && (
            <div className="settings-chips">
              {t.hidden.map((app) => (
                <Chip key={app} remove={() => act({ t: 'forget', app })} label={app}>
                  {app}
                </Chip>
              ))}
              <AddApp label="Add app" seen={fresh} add={(app) => act({ t: 'kind', app, kind: 'private' })} />
            </div>
          )
        }
      >
        {!t && <Waiting kind="value" />}
      </Row>
      <Row
        title="Your app rules"
        line="What kind of work an app is."
        below={
          t && (
            <div className="settings-chips">
              {rules.map(([app, kind]) => (
                <Chip key={app} remove={() => act({ t: 'forget', app })} label={`${app}, ${named(kind)}`}>
                  {app} <b>{named(kind).toLowerCase()}</b>
                </Chip>
              ))}
              <AddApp label="Add rule" seen={fresh} kinds add={(app, kind) => act({ t: 'kind', app, kind: kind ?? 'other' })} />
            </div>
          )
        }
      >
        {!t && <Waiting kind="value" />}
      </Row>
      <Row title="What Hasu keeps" line="Today: stretches by app. Earlier days: totals only.">
        {null}
      </Row>
    </section>
  )
}

function Chip({ remove, label, children }: { remove: () => void; label: string; children: ReactNode }) {
  return (
    <span className="settings-chip">
      {children}
      <button aria-label={`Remove ${label}`} onClick={remove}>
        ×
      </button>
    </span>
  )
}

/** "+ Add": an app name (today's apps offered), and with `kinds` what kind of work it is. */
function AddApp({ label, seen, kinds, add }: { label: string; seen: string[]; kinds?: boolean; add: (app: string, kind?: Category) => void }) {
  const [open, setOpen] = useState(false)
  const [app, setApp] = useState('')
  const [kind, setKind] = useState<Category>('code')
  const list = `settings-seen-${kinds ? 'rule' : 'private'}`
  if (!open)
    return (
      <button className="settings-chip settings-add" onClick={() => setOpen(true)}>
        + {label}
      </button>
    )
  const done = () => {
    const name = app.trim()
    if (name) add(name, kinds ? kind : undefined)
    setApp('')
    setOpen(false)
  }
  return (
    <span className="settings-adding">
      <input
        autoFocus
        className="settings-input"
        list={list}
        value={app}
        placeholder="App name"
        aria-label="App name"
        maxLength={80}
        onChange={(e) => setApp(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done()
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      <datalist id={list}>
        {seen.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      {kinds && (
        <select className="settings-select settings-kind" value={kind} aria-label="Kind of work" onChange={(e) => setKind(e.target.value as Category)}>
          {KINDS.map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
      )}
      <button className="settings-button" onClick={done}>
        Add
      </button>
    </span>
  )
}

/** A value not loaded yet: the size of its control, no motion. */
function Waiting({ kind }: { kind: 'switch' | 'select' | 'value' | 'keys' }) {
  return <span className="settings-skeleton" data-kind={kind} aria-hidden />
}

function ShortcutsWaiting() {
  return (
    <section>
      <h2>Shortcuts</h2>
      <p className="settings-lead">These work from any app. Click a shortcut, then press the new keys. Delete clears it, Esc keeps it.</p>
      {KEY_ROWS.map(({ action, title, line }) => (
        <Row key={action} title={title} line={line}>
          <Waiting kind="keys" />
        </Row>
      ))}
      <PanelKeys />
    </section>
  )
}

function PanelKeys() {
  return (
    <>
      <h2 className="settings-sub">In the panel</h2>
      <div className="settings-keys">
        {PANEL_KEYS.map(([what, keys]) => (
          <div key={what}>
            <span>{what}</span>
            <span className="settings-caps">
              {keys.map((k, i) => (
                <kbd key={i}>{k}</kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </>
  )
}

function Shortcuts({ r, change, tauri }: { r: Reply; change: (s: Values) => Promise<void> | void; tauri: TauriGlobal }) {
  const s = r.settings
  const [recording, setRecording] = useState<KeyAction | null>(null)
  const [hint, setHint] = useState<{ action: KeyAction; text: string } | null>(null)

  /** Recording: Hasu's shortcuts pause, so pressing one records it instead of running it. */
  const start = (action: KeyAction) => {
    setHint(null)
    setRecording(action)
    void tauri.core.invoke('shortcuts_hold', { hold: true }).catch(() => {})
  }
  const stop = useCallback(
    (save?: { action: KeyAction; accel: string | null }) => {
      setRecording(null)
      const done = save ? change({ ...s, keys: { ...s.keys, [save.action]: save.accel } }) : undefined
      void Promise.resolve(done).then(() => tauri.core.invoke('shortcuts_hold', { hold: false }).catch(() => {}))
    },
    [change, s, tauri],
  )

  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat) return
      const bare = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
      if (bare && e.key === 'Escape') return stop()
      if (bare && (e.key === 'Backspace' || e.key === 'Delete')) return stop({ action: recording, accel: null })
      if (/^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code)) return
      const accel = accelOf(e)
      if (!accel) return setHint({ action: recording, text: 'Use ⌃, ⌥ or ⌘ with a key.' })
      const other = takenBy(s.keys, recording, accel)
      if (other) return setHint({ action: recording, text: `Already used for ${TITLE[other]}.` })
      setHint(null)
      stop({ action: recording, accel })
    }
    const away = () => stop()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', away)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', away)
    }
  }, [recording, s.keys, stop])

  return (
    <section>
      <h2>Shortcuts</h2>
      <p className="settings-lead">These work from any app. Click a shortcut, then press the new keys. Delete clears it, Esc keeps it.</p>
      {KEY_ROWS.map(({ action, title, line }) => {
        const failed = r.failed.includes(action)
        const note = hint?.action === action ? hint.text : failed ? 'Another app uses this shortcut. Pick other keys.' : undefined
        return (
          <Row key={action} title={title} line={line} note={note}>
            <KeyField accel={s.keys[action]} recording={recording === action} record={() => (recording === action ? stop() : start(action))} clear={() => change({ ...s, keys: { ...s.keys, [action]: null } })} label={title} />
          </Row>
        )
      })}
      <PanelKeys />
    </section>
  )
}

function KeyField({ accel, recording, record, clear, label }: { accel: string | null; recording: boolean; record: () => void; clear: () => void; label: string }) {
  return (
    <span className="settings-keyfield" data-recording={recording || undefined}>
      <button className="settings-keycaps" aria-label={`${label}: ${accel ? keyLabel(accel).join(' ') : 'none'}. Click to change.`} onClick={record}>
        {recording ? (
          <span className="settings-placeholder">Press keys…</span>
        ) : accel ? (
          keyLabel(accel).map((k, i) => <kbd key={i}>{k}</kbd>)
        ) : (
          <span className="settings-placeholder">None</span>
        )}
      </button>
      {accel && !recording && (
        <button className="settings-clear" aria-label={`Clear ${label}`} onClick={clear}>
          ×
        </button>
      )}
    </span>
  )
}

function Row({ title, line, note, below, children }: { title: string; line: string; note?: string; below?: ReactNode; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-text">
        <div>{title}</div>
        <p>{line}</p>
        {note && <p className="settings-note">{note}</p>}
        {below}
      </div>
      {children}
    </div>
  )
}

function Switch({ on, flip, label, disabled }: { on: boolean; flip: (on: boolean) => void; label: string; disabled?: boolean }) {
  return <button className="settings-switch" role="switch" aria-checked={on} aria-label={label} disabled={disabled} data-on={on || undefined} onClick={() => flip(!on)} />
}

function NavItem({ on, pick, icon, children }: { on: boolean; pick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button className="settings-navitem" data-on={on || undefined} aria-current={on ? 'page' : undefined} onClick={pick}>
      {icon}
      {children}
    </button>
  )
}

function IconGeneral() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" />
    </svg>
  )
}

function IconBell() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3z" />
      <path d="M6.5 14h3" />
    </svg>
  )
}

function IconDay() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <rect x="2" y="3" width="12" height="11" rx="1.5" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </svg>
  )
}

function IconSpark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <path d="M8 2.5l1.5 3.5 3.5 1.5-3.5 1.5L8 12.5 6.5 9 3 7.5 6.5 6z" />
    </svg>
  )
}

function IconData() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <ellipse cx="8" cy="4" rx="5" ry="2" />
      <path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4M3 8c0 1.1 2.2 2 5 2s5-.9 5-2" />
    </svg>
  )
}

function IconClock() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </svg>
  )
}

function IconKeys() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <rect x="1.5" y="4" width="13" height="8" rx="1.5" />
      <path d="M4 7h1M7 7h2M11 7h1M5 9.5h6" />
    </svg>
  )
}
