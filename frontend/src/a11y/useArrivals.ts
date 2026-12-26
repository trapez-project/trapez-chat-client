import { useEffect, useRef } from 'react'
import { arrivedSince, type Arrival } from './arrivals'

/**
 * Calls `onArrive` with the messages that arrived in an open conversation:
 * not the history it opened with, not older messages loaded above, not your
 * own. `arrivedSince` decides which those are.
 *
 * `conversation` identifies the list: the room for the channel timeline, the
 * thread's first message for a thread. When it changes, the hook starts over
 * and reports nothing about the list it was watching.
 *
 * Shared by what a screen reader is told (`useArrivalAnnouncer`) and by
 * reading new messages aloud, so that both agree on what counts as new.
 */
export function useArrivals<M extends Arrival>(
  conversation: string | null,
  messages: readonly M[],
  me: string | null,
  onArrive: (arrived: M[]) => void,
): void {
  // Starts on no conversation at all, so the first run opens this one and
  // takes the time there rather than during render.
  const seen = useRef<{
    conversation: string | null | undefined
    messages: readonly M[]
    openedAt: number
  }>({ conversation: undefined, messages: [], openedAt: 0 })

  // The latest callback, without making every render a change of conversation.
  const report = useRef(onArrive)
  useEffect(() => {
    report.current = onArrive
  })

  useEffect(() => {
    const before = seen.current
    if (before.conversation !== conversation) {
      seen.current = { conversation, messages, openedAt: Date.now() }
      return
    }
    const arrived = arrivedSince(before.messages, messages, me, before.openedAt, Date.now()) as M[]
    seen.current = { ...before, messages }
    if (arrived.length > 0) report.current(arrived)
  }, [conversation, messages, me])
}
