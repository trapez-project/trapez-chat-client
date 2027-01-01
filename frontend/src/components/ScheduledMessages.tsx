import { useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { plainError } from '../utils/plainError'
import type { ScheduledMessage } from '../matrix/scheduled'
import { reminderText } from '../matrix/reminders'

/**
 * The messages waiting to be sent in the open conversation, above the box
 * they were written in.
 *
 * Each can go now, go back into the box to be changed, or be taken back.
 * Changing one takes it back from the server first and puts its text in the
 * box: the server holds a message as it was handed over and cannot change
 * it. Taking one back asks first, because it cannot be undone and the text
 * goes with it.
 */
export default function ScheduledMessages({ onEdit }: {
  /** Puts the text of a message taken back into the box. */
  onEdit: (text: string) => void
}) {
  const { currentRoomId, scheduled } = useMatrix()
  const { t } = useLingui()
  const here = scheduled.filter((message) => message.roomId === currentRoomId)
  if (here.length === 0) return null

  return (
    <section
      aria-label={t`Scheduled messages`}
      className="max-h-48 shrink-0 overflow-y-auto border-t border-gray-200 bg-gray-50 px-3 py-2 sm:px-4"
    >
      <ul className="space-y-1">
        {here.map((message) => (
          <Row key={message.delayId} message={message} onEdit={onEdit} />
        ))}
      </ul>
    </section>
  )
}

function Row({ message, onEdit }: { message: ScheduledMessage; onEdit: (text: string) => void }) {
  const { cancelScheduled, sendScheduledNow } = useMatrix()
  const { t, i18n } = useLingui()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const when = i18n.date(new Date(message.sendAt), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  })
  const body = message.reminder ? reminderText(message.body ?? '') : (message.body ?? '')

  async function act(action: () => Promise<void>, failed: string) {
    setBusy(true)
    setProblem(null)
    try {
      await action()
    } catch (err: unknown) {
      setProblem(plainError(err, failed))
      setBusy(false)
    }
  }

  const button = 'rounded-md px-2 py-1 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-40'

  return (
    <li className="rounded-md text-sm text-gray-800">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <time dateTime={new Date(message.sendAt).toISOString()} className="shrink-0 text-xs font-semibold text-gray-700">
          {when}
        </time>
        <span className="min-w-0 flex-1 truncate text-gray-700">{body}</span>
        {confirming ? (
          <span className="flex items-center gap-1">
            <span className="text-xs text-gray-700"><Trans>Delete it? It will not be sent.</Trans></span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(() => cancelScheduled(message.delayId), t`It could not be deleted. Try again.`)}
              className="rounded-md bg-red-700 px-2 py-1 text-xs font-medium text-white hover:bg-red-600 disabled:opacity-40"
            >
              <Trans>Delete</Trans>
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={button}>
              <Trans>Keep</Trans>
            </button>
          </span>
        ) : (
          <span className="flex items-center gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(() => sendScheduledNow(message.delayId), t`It could not be sent. Try again.`)}
              aria-label={t`Send now: ${body}`}
              className={button}
            >
              <Trans>Send now</Trans>
            </button>
            {/* A reminder's text is Trapez's, and in the box it would become a
                note like any other. Deleted and set again, it is changed. */}
            {!message.reminder && <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await cancelScheduled(message.delayId)
                  onEdit(body)
                }, t`It could not be taken back to change. Try again.`)
              }
              aria-label={t`Edit: ${body}`}
              className={button}
            >
              <Trans>Edit</Trans>
            </button>}
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(true)}
              aria-label={t`Delete: ${body}`}
              className={button}
            >
              <Trans>Delete</Trans>
            </button>
          </span>
        )}
      </div>
      {problem && <p role="alert" className="mt-1 text-xs text-red-700">{problem}</p>}
    </li>
  )
}
