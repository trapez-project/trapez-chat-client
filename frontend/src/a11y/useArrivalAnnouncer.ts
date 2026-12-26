import { useEffect, useRef, useState } from 'react'
import { arrivedSince, summarise, type Arrival } from './arrivals'

/**
 * How long to gather a burst before saying anything about it.
 *
 * Long enough that messages arriving together — a sync after the laptop woke,
 * somebody pasting five lines as five messages — are counted as one burst;
 * short enough that a single message is still announced while it is new.
 */
const GATHER_MS = 1000

/**
 * Turns messages arriving in an open conversation into one sentence for a
 * screen reader, said once the burst is over.
 *
 * `conversation` is whatever identifies the list: the room for the channel
 * timeline, the thread's first message for a thread. When it changes, the
 * hook starts over and says nothing about the list it was watching.
 *
 * Returns the sentence for a polite live region, or '' before there has been
 * anything to say. The same sentence twice in a row — two separate messages
 * that both say "ok" — is told apart by a trailing space, because a live
 * region whose text does not change says nothing.
 */
export function useArrivalAnnouncer(
  conversation: string | null,
  messages: readonly Arrival[],
  me: string | null,
): string {
  const [announcement, setAnnouncement] = useState('')
  // Starts on no conversation at all, so the first run opens this one and
  // takes the time there rather than during render.
  const seen = useRef<{
    conversation: string | null | undefined
    messages: readonly Arrival[]
    openedAt: number
  }>({ conversation: undefined, messages: [], openedAt: 0 })
  const gathered = useRef<Arrival[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const before = seen.current

    if (before.conversation !== conversation) {
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
      gathered.current = []
      seen.current = { conversation, messages, openedAt: Date.now() }
      return
    }

    const arrived = arrivedSince(before.messages, messages, me, before.openedAt, Date.now())
    seen.current = { ...before, messages }
    if (arrived.length === 0) return

    gathered.current.push(...arrived)
    if (timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      const sentence = summarise(gathered.current)
      gathered.current = []
      if (sentence) setAnnouncement((last) => (last === sentence ? `${sentence} ` : sentence))
    }, GATHER_MS)
  }, [conversation, messages, me])

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
    },
    [],
  )

  return announcement
}
