import { useEffect, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { MatrixMessage } from '../types/matrix'

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

/**
 * The time, once more when `until` has passed.
 *
 * A ring turns into a missed call at a moment no event marks: nobody sends
 * anything when a call goes unanswered. One timer at that moment is enough.
 */
function useNowUntil(until: number | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until === undefined) return
    // Also when `until` is already past: it moves earlier when the caller
    // gives up, and the time read at the first drawing is from before that.
    const wait = Math.max(0, until - Date.now())
    const timer = setTimeout(() => setNow(Date.now()), wait + 50)
    return () => clearTimeout(timer)
  }, [until])
  return now
}

/**
 * A call that rang in the channel, left behind as a line between the
 * messages: that somebody rang, and what became of it for the person reading.
 *
 * A line rather than a bubble, because nobody wrote it — there is nothing to
 * reply to, react to, edit or quote. It keeps the message's id, so a link to
 * the ring and a jump to it land here.
 */
export default function CallEntry({ message }: { message: MatrixMessage }) {
  const { t } = useLingui()
  const call = message.call
  const now = useNowUntil(call?.expiresAt)
  if (!call) return null

  // Named for the translator, who sees `{name}` rather than `{0}`.
  const name = message.senderDisplayName || message.sender
  const open = !call.mine && !call.answered && !call.declined
  const missed = open && now >= call.expiresAt

  let text: string
  if (call.mine) text = call.video ? t`You started a video call` : t`You started a call`
  else if (call.declined) text = call.video ? t`Video call from ${name}, declined` : t`Call from ${name}, declined`
  else if (call.answered) text = call.video ? t`Video call from ${name}` : t`Call from ${name}`
  else if (!missed) text = t`${name} is calling`
  else text = call.video ? t`Missed video call from ${name}` : t`Missed call from ${name}`

  return (
    <div id={`message-${message.eventId}`} className="my-1 flex justify-center px-4">
      <p
        className={`call-entry flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${
          missed ? 'bg-red-50 font-medium text-red-800' : 'bg-gray-100 text-gray-700'
        }`}
      >
        <svg aria-hidden="true" className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          {call.video ? (
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          ) : (
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.95.68l1.5 4.49a1 1 0 01-.5 1.21l-2.26 1.13a11.04 11.04 0 005.52 5.52l1.13-2.26a1 1 0 011.21-.5l4.49 1.5a1 1 0 01.68.95V19a2 2 0 01-2 2h-1C9.72 21 3 14.28 3 6V5z" />
          )}
        </svg>
        <span>{text}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={new Date(message.timestamp).toISOString()}>{formatTime(message.timestamp)}</time>
      </p>
    </div>
  )
}
