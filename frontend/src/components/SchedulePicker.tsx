import { useState } from 'react'
import type { FormEvent } from 'react'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import Dialog from '../a11y/Dialog'
import PanelHeader from './ui/PanelHeader'
import { delayLimit } from '../matrix/scheduled'
import { plainError } from '../utils/plainError'
import { SOONEST_MS, fromLocalInput, nextWeekdayAt, toLocalInput, tomorrowAt } from '../utils/scheduleTimes'

type Choice = 'hour' | 'tomorrow' | 'monday' | 'other'

const MORNING = 8
const MONDAY = 1
const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

/**
 * Choosing when a message is sent: tomorrow morning, Monday morning, or a
 * time of one's own.
 *
 * The two mornings are there because they are what this is for — written
 * in the evening or at the weekend, read when the working day starts. Every
 * time is shown with its time zone, as every time in Trapez is.
 *
 * Also where a reminder's time is chosen (`reminder`), which adds an hour
 * from now: a message to others is rarely meant for that, a reminder often.
 *
 * No latest time is set here. The server decides that (`max_event_delay_duration`,
 * 31 days as delivered), and when a time is too far off its answer says how
 * far it will go, which is said here in words.
 */
export default function SchedulePicker({
  onClose,
  onSchedule,
  encrypted,
  onlyMe = false,
  reminder = false,
  now = () => new Date(),
}: {
  onClose: () => void
  /** Rejects with the server's error, which is explained here. */
  onSchedule: (sendAt: number) => Promise<void>
  /** Whether the conversation is encrypted, which changes who can read it. */
  encrypted: boolean
  /** Whether nobody else is in it, so nobody can join too late to read it. */
  onlyMe?: boolean
  /** Whether what is sent is a reminder to oneself rather than a message. */
  reminder?: boolean
  now?: () => Date
}) {
  const { t, i18n } = useLingui()
  const [start] = useState(now)
  const hour = new Date(start.getTime() + HOUR_MS)
  const tomorrow = tomorrowAt(start, MORNING)
  const monday = nextWeekdayAt(start, MONDAY, MORNING)
  // On a Sunday, tomorrow is Monday: one choice, not the same one twice.
  const mondayIsTomorrow = monday.getTime() === tomorrow.getTime()
  const [choice, setChoice] = useState<Choice>('tomorrow')
  const [other, setOther] = useState(toLocalInput(tomorrow))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<React.ReactNode>(null)

  const when = (date: Date): string =>
    i18n.date(date, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    })
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone

  function chosen(): Date | null {
    if (choice === 'hour') return hour
    if (choice === 'tomorrow') return tomorrow
    if (choice === 'monday') return monday
    return fromLocalInput(other)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const sendAt = chosen()
    if (!sendAt || sendAt.getTime() < now().getTime() + SOONEST_MS) {
      setProblem(t`Choose a time at least a minute from now.`)
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await onSchedule(sendAt.getTime())
      onClose()
    } catch (err: unknown) {
      setBusy(false)
      const limit = delayLimit(err)
      if (limit === null) {
        setProblem(reminder
          ? plainError(err, t`The reminder could not be set. Try again.`)
          : plainError(err, t`The message could not be scheduled. Try again.`, {
              words: { M_FORBIDDEN: t`You are not allowed to send messages here.` },
            }))
      } else if (limit >= DAY_MS) {
        const days = Math.floor(limit / DAY_MS)
        setProblem(
          <Plural
            value={days}
            one="This server holds a message for at most # day. Choose an earlier time."
            other="This server holds a message for at most # days. Choose an earlier time."
          />,
        )
      } else if (limit > 0) {
        const hours = Math.max(1, Math.floor(limit / HOUR_MS))
        setProblem(
          <Plural
            value={hours}
            one="This server holds a message for at most # hour. Choose an earlier time."
            other="This server holds a message for at most # hours. Choose an earlier time."
          />,
        )
      } else {
        setProblem(t`This is further ahead than this server holds a message. Choose an earlier time.`)
      }
    }
  }

  const title = reminder ? t`Remind me` : t`Send later`
  const option = 'flex items-start gap-3 rounded-lg px-3 py-2 ring-1 ring-gray-700 has-[:checked]:ring-purple-400'

  return (
    <Dialog
      onClose={onClose}
      label={title}
      panelClassName="w-[28rem] max-w-[92vw] max-h-[90dvh] overflow-y-auto rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      {/* `noValidate`: a time already past is explained below, in Trapez's
          words and language, rather than in the browser's bubble. `min`
          still keeps the browser's date picker from offering one. */}
      <form onSubmit={handleSubmit} noValidate className="text-sm text-gray-100">
        <PanelHeader title={title} onClose={onClose} />
        <p className="mt-1 text-xs text-gray-300">
          {reminder ? (
            <Trans>At the time you choose, a link to this message arrives in your Note to self.</Trans>
          ) : (
            <Trans>The server sends it at the time you choose, even if none of your devices is
            online then.</Trans>
          )}
        </p>

        <fieldset className="mt-3 space-y-2">
          <legend className="sr-only"><Trans>When</Trans></legend>
          {reminder && (
            <label className={option}>
              <input type="radio" name="when" className="mt-1" checked={choice === 'hour'} onChange={() => setChoice('hour')} />
              <span>
                <span className="block font-medium"><Trans>In an hour</Trans></span>
                <span className="block text-xs text-gray-300">{when(hour)}</span>
              </span>
            </label>
          )}
          <label className={option}>
            <input type="radio" name="when" className="mt-1" checked={choice === 'tomorrow'} onChange={() => setChoice('tomorrow')} />
            <span>
              <span className="block font-medium"><Trans>Tomorrow morning</Trans></span>
              <span className="block text-xs text-gray-300">{when(tomorrow)}</span>
            </span>
          </label>
          {!mondayIsTomorrow && (
            <label className={option}>
              <input type="radio" name="when" className="mt-1" checked={choice === 'monday'} onChange={() => setChoice('monday')} />
              <span>
                <span className="block font-medium"><Trans>Monday morning</Trans></span>
                <span className="block text-xs text-gray-300">{when(monday)}</span>
              </span>
            </label>
          )}
          <label className={option}>
            <input type="radio" name="when" className="mt-1" checked={choice === 'other'} onChange={() => setChoice('other')} />
            <span className="block font-medium"><Trans>Another time</Trans></span>
          </label>
        </fieldset>

        {choice === 'other' && (
          <div className="mt-3">
            <label htmlFor="schedule-at" className="block text-xs font-semibold text-gray-200">
              <Trans>Date and time ({zone})</Trans>
            </label>
            <input
              id="schedule-at"
              type="datetime-local"
              value={other}
              min={toLocalInput(new Date(start.getTime() + SOONEST_MS))}
              onChange={(e) => setOther(e.target.value)}
              className="mt-1 w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white ring-1 ring-gray-600 focus:ring-purple-400"
            />
          </div>
        )}

        {encrypted && (
          <p className="mt-3 text-xs text-gray-300">
            {reminder ? (
              <Trans>Until then the text is kept in this browser, so you can see it there. Signing
              out deletes that copy, not the reminder.</Trans>
            ) : onlyMe ? (
              <Trans>It is encrypted now. Until it is sent the text is kept in this browser, so
              you can see and change it; signing out deletes that copy.</Trans>
            ) : (
              <Trans>It is encrypted now, for the people in this conversation now. Somebody who joins
              before it is sent cannot read it. Until then the text is kept in this browser, so
              you can see and change it; signing out deletes that copy.</Trans>
            )}
          </p>
        )}

        {problem && (
          <p role="alert" className="mt-3 text-xs text-red-300">{problem}</p>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
          >
            {busy
              ? (reminder ? t`Setting…` : t`Scheduling…`)
              : (reminder ? t`Set reminder` : t`Schedule`)}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
