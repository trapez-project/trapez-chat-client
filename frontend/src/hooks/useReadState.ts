import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { SetPresence } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import { resolvePolicy } from '@trapez-project/matrix-core'
import type { PolicyDecision } from '@trapez-project/matrix-core'
import { getAppConfig } from '../appConfig'
import type { AppConfig } from '../appConfig'
import { buildMessages, unreadCount } from '../matrix/timeline'
import type { ReadMarker } from '../matrix/timeline'
import { browserStore } from '../utils/browserStore'
import type { MatrixMessage } from '../types/matrix'

/**
 * What has been read, who is told about it, and who decides.
 *
 * Three things that look separate and are not. How far somebody has read is
 * one fact; whether it is kept to this browser or sent to the homeserver as
 * an `m.read` receipt is a second; and who is allowed to make that choice —
 * the operator, or the person — is a third. Putting them in one hook is what
 * makes the dangerous case impossible to write by accident: there is exactly
 * one place that sends a receipt, and it cannot be reached without going past
 * the policy.
 *
 * The separation matters for a second reason. Unread counts here are
 * computed from a marker this client keeps, not from the homeserver's
 * notification counts. They have to be: a deployment with read receipts
 * switched off never tells the server anything, so the server's counts would
 * stay frozen for ever. Local marker first, receipt second and only if
 * allowed, is the only order that works in all three policy modes.
 *
 * **What this hook cannot promise.** It stops *this* client from sending
 * receipts. Another Matrix client signed in to the same account sends its
 * own. `doc/admin-configuration.md` says so in those words, because a works
 * council agreement should not be signed on a guarantee nobody can give.
 */

const MARKERS_KEY = 'trapez_read_markers'
const CHOICES_KEY = 'trapez_privacy_choices'

/** What the person has chosen, where the policy lets them choose. */
interface Choices {
  readReceipts: boolean | null
  presence: boolean | null
}

const NO_CHOICES: Choices = { readReceipts: null, presence: null }

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = browserStore.get(key)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return fallback
    return parsed as T
  } catch {
    // A half-written or hand-edited value. Losing a read marker is a small
    // thing; refusing to render the client over one is not.
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    browserStore.set(key, JSON.stringify(value))
  } catch {
    // Storage full, or disabled entirely. Everything here still works for
    // this visit; it just will not be remembered for the next one.
  }
}

/** One switch as the interface needs it: the decision, and a way to change it. */
export interface PrivacySwitch extends PolicyDecision {
  /** Changes it. Does nothing when the policy says the person may not. */
  set: (value: boolean) => void
}

export function useReadState(
  clientRef: RefObject<MatrixClient | null>,
  currentRoomId: string | null,
) {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [choices, setChoices] = useState<Choices>(() => ({
    ...NO_CHOICES,
    ...readJson<Partial<Choices>>(CHOICES_KEY, {}),
  }))
  const [markers, setMarkers] = useState<Record<string, ReadMarker>>(() =>
    readJson<Record<string, ReadMarker>>(MARKERS_KEY, {}),
  )

  /**
   * How far the person had read when they opened the room.
   *
   * Frozen for the length of the visit. The live marker moves as they read,
   * and a divider drawn from it would walk down the screen ahead of their
   * eyes and then vanish — which is precisely the thing they were looking
   * for.
   */
  const [visitMarker, setVisitMarker] = useState<ReadMarker | null>(null)

  const markersRef = useRef(markers)
  useEffect(() => { markersRef.current = markers }, [markers])

  useEffect(() => {
    getAppConfig().then(setConfig).catch(() => setConfig(null))
  }, [])

  useEffect(() => {
    setVisitMarker(currentRoomId ? (markersRef.current[currentRoomId] ?? null) : null)
  }, [currentRoomId])

  const decide = useCallback(
    (which: keyof Choices): PolicyDecision =>
      config
        ? resolvePolicy(config[which], choices[which])
        // Until config.json has been read, nothing is shown and nothing is
        // sent. Guessing in either direction for a few hundred milliseconds
        // would mean receipts leaving before the operator's policy arrived.
        : { enabled: false, changeable: false, shown: false },
    [config, choices],
  )

  const choose = useCallback((which: keyof Choices, value: boolean) => {
    setChoices((previous) => {
      const next = { ...previous, [which]: value }
      writeJson(CHOICES_KEY, next)
      return next
    })
  }, [])

  const readReceipts: PrivacySwitch = useMemo(() => {
    const decision = decide('readReceipts')
    return {
      ...decision,
      set: (value: boolean) => { if (decision.changeable) choose('readReceipts', value) },
    }
  }, [decide, choose])

  const presence: PrivacySwitch = useMemo(() => {
    const decision = decide('presence')
    return {
      ...decision,
      set: (value: boolean) => { if (decision.changeable) choose('presence', value) },
    }
  }, [decide, choose])

  /**
   * Stop publishing presence when the policy says not to.
   *
   * `setSyncPresence` is what the SDK puts in the `set_presence` parameter of
   * every `/sync`, so `offline` means the homeserver is never told this
   * person is at their desk. It is a client-side promise like the receipts
   * one — the difference is that presence can also be switched off at the
   * server, properly, and the administration page says to do both.
   */
  useEffect(() => {
    const client = clientRef.current
    if (!client || !config) return
    client
      .setSyncPresence(presence.enabled ? SetPresence.Online : SetPresence.Offline)
      .catch((error: unknown) => console.error('[presence] could not be set', error))
  }, [clientRef, config, presence.enabled])

  /**
   * Record that everything currently in `messages` has been read.
   *
   * The local marker always moves. The receipt is sent only where the policy
   * allows it, and only for an event the server has acknowledged: the SDK
   * refuses a receipt for a local echo, which is what a message looks like
   * between pressing Enter and the next sync.
   */
  const markRoomRead = useCallback(
    (roomId: string, messages: MatrixMessage[]) => {
      const newest = messages[messages.length - 1] as MatrixMessage | undefined
      if (!newest || newest.eventId.startsWith('~')) return

      const held = markersRef.current[roomId]
      if (held?.eventId === newest.eventId) return

      const marker: ReadMarker = {
        eventId: newest.eventId,
        timestamp: newest.timestamp,
      }
      setMarkers((previous) => {
        const next = { ...previous, [roomId]: marker }
        writeJson(MARKERS_KEY, next)
        return next
      })

      if (!readReceipts.enabled) return
      const client = clientRef.current
      const event = client?.getRoom(roomId)?.findEventById(newest.eventId)
      if (!client || !event) return
      client
        .sendReadReceipt(event)
        .catch((error: unknown) => console.error('[receipts] not sent', error))
    },
    [clientRef, readReceipts.enabled],
  )

  /**
   * How many messages this person has not read in a room.
   *
   * Counted from what the client has loaded, which is what the person would
   * see if they opened it. A room with more history than has been fetched
   * cannot report more than it holds, and saying "30+" would be inventing a
   * number the client does not have.
   */
  const unreadCountFor = useCallback(
    (roomId: string): number => {
      const room = clientRef.current?.getRoom(roomId)
      if (!room) return 0
      return unreadCount(
        buildMessages(room),
        markers[roomId] ?? null,
        clientRef.current?.getUserId() ?? null,
      )
    },
    // The markers themselves, not the ref that follows them a render later:
    // the list beside the conversation counts again when a room is read, and
    // a ref would have it count from the marker before.
    [clientRef, markers],
  )

  const reset = useCallback(() => {
    setVisitMarker(null)
  }, [])

  return {
    readReceipts,
    presence,
    /** Where the "new messages" line belongs for this visit. */
    visitMarker,
    markRoomRead,
    unreadCountFor,
    reset,
  }
}
