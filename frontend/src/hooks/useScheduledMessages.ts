import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  canSchedule as serverCanSchedule,
  cancelScheduled as cancelOnServer,
  listScheduled,
  rateLimitWait,
  scheduleContent as scheduleOnServer,
  sendScheduledNow as sendNowOnServer,
} from '../matrix/scheduled'
import type { ScheduledMessage } from '../matrix/scheduled'
import { readCopies, withCopies, writeCopies } from '../matrix/scheduledCopies'
import { textContent } from '../matrix/messages'
import type { OutgoingPreview } from '../matrix/messages'
import { reminderOf } from '../matrix/reminders'

/** Hands a message whose content is already made to the server, for later. */
export type ScheduleContent = (
  roomId: string,
  content: Record<string, unknown> & { body: string },
  sendAt: number,
) => Promise<void>

export interface ScheduledControl {
  /** Whether this homeserver can hold a message and send it later. */
  canSchedule: boolean
  /** What this account has waiting, soonest first, in every room. */
  scheduled: ScheduledMessage[]
  /** Rejects with the server's error; `delayLimit` reads a time too far off. */
  scheduleMessage: (roomId: string, body: string, sendAt: number, preview?: OutgoingPreview) => Promise<void>
  scheduleContent: ScheduleContent
  cancelScheduled: (delayId: string) => Promise<void>
  sendScheduledNow: (delayId: string) => Promise<void>
}

/** At least this often, so a message sent by the server leaves the list. */
const REFRESH_MS = 60_000

/**
 * The messages this account has waiting on the server, kept current.
 *
 * Read when the session starts, after every change made here, when the
 * window comes back into view, and shortly after the next one is due, so
 * that a message the server has sent leaves the list. See `matrix/scheduled.ts`
 * and, for the text kept in this browser, `matrix/scheduledCopies.ts`.
 */
export function useScheduledMessages(
  clientRef: RefObject<MatrixClient | null>,
  userId: string | null,
  signedIn: boolean,
): ScheduledControl {
  const [supported, setSupported] = useState(false)
  const [scheduled, setScheduled] = useState<ScheduledMessage[]>([])
  // Bumped by every change, so that a list fetched before it does not
  // overwrite what the change left.
  const generation = useRef(0)

  const refresh = useCallback(async () => {
    const client = clientRef.current
    if (!client || !userId) return
    const mine = ++generation.current
    let waiting: ScheduledMessage[] | null = null
    for (let attempt = 0; waiting === null; attempt++) {
      try {
        waiting = await listScheduled(client)
      } catch (error) {
        // Asked too often (see `rateLimitWait`): wait as told and ask again,
        // a few times, rather than show a list that is a change behind.
        // Unreachable: the list stays as it was, and so do the copies.
        // Dropping them now could lose the text of a message still waiting.
        const wait = rateLimitWait(error)
        if (wait === null || attempt >= 3) return
        await new Promise((resolve) => setTimeout(resolve, wait))
        if (mine !== generation.current) return
      }
    }
    if (mine !== generation.current) return
    const { list, keep } = withCopies(waiting, readCopies(userId, localStorage))
    writeCopies(userId, keep, localStorage)
    setScheduled(list)
  }, [clientRef, userId])

  useEffect(() => {
    const client = clientRef.current
    if (!signedIn || !client || !userId) {
      setSupported(false)
      setScheduled([])
      return
    }
    let alive = true
    void serverCanSchedule(client).then((yes) => {
      if (!alive) return
      setSupported(yes)
      if (yes) void refresh()
    })
    return () => {
      alive = false
    }
  }, [clientRef, signedIn, userId, refresh])

  // Back into view, and on a timer: to the next due time, at most a minute.
  useEffect(() => {
    if (!supported) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    const next = scheduled[0]?.sendAt
    const wait = next === undefined ? REFRESH_MS : Math.min(REFRESH_MS, Math.max(2_000, next - Date.now() + 2_000))
    const timer = setTimeout(() => void refresh(), wait)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      clearTimeout(timer)
    }
  }, [supported, scheduled, refresh])

  const scheduleContent = useCallback<ScheduleContent>(
    async (roomId, content, sendAt) => {
      const client = clientRef.current
      if (!client || !userId) throw new Error('Not signed in')
      generation.current++
      const delayId = await scheduleOnServer(client, roomId, content, sendAt)
      const { body } = content
      const reminder = reminderOf(content) ? { reminder: true } : {}
      const copies = readCopies(userId, localStorage)
      copies[delayId] = { roomId, body, sendAt, savedAt: Date.now(), ...reminder }
      writeCopies(userId, copies, localStorage)
      // Shown at once, before the server's list confirms it.
      setScheduled((list) =>
        [...list, { delayId, roomId, sendAt, body, encrypted: false, ...reminder }].sort((a, b) => a.sendAt - b.sendAt),
      )
      void refresh()
    },
    [clientRef, userId, refresh],
  )

  const scheduleMessage = useCallback(
    async (roomId: string, body: string, sendAt: number, preview?: OutgoingPreview) => {
      const client = clientRef.current
      if (!client) throw new Error('Not signed in')
      const content = await textContent(client, roomId, body, preview ? { preview } : {})
      await scheduleContent(roomId, { ...content, body }, sendAt)
    },
    [clientRef, scheduleContent],
  )

  /** Takes it out of the list and this browser's copies, then asks again. */
  const settle = useCallback(
    (delayId: string) => {
      if (userId) {
        const copies = readCopies(userId, localStorage)
        delete copies[delayId]
        writeCopies(userId, copies, localStorage)
      }
      setScheduled((list) => list.filter((message) => message.delayId !== delayId))
      void refresh()
    },
    [userId, refresh],
  )

  const cancelScheduled = useCallback(
    async (delayId: string) => {
      const client = clientRef.current
      if (!client) return
      generation.current++
      await cancelOnServer(client, delayId)
      settle(delayId)
    },
    [clientRef, settle],
  )

  const sendScheduledNow = useCallback(
    async (delayId: string) => {
      const client = clientRef.current
      if (!client) return
      generation.current++
      await sendNowOnServer(client, delayId)
      settle(delayId)
    },
    [clientRef, settle],
  )

  return { canSchedule: supported, scheduled, scheduleMessage, scheduleContent, cancelScheduled, sendScheduledNow }
}
