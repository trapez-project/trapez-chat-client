import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { MatrixEventEvent, RoomEvent } from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk'
import {
  mutedRoomIds as readMutedRoomIds,
  setRoomMuted as writeRoomMuted,
  shouldNotify,
} from '@trapez-project/matrix-core'
import type { NotificationMode, SessionStore } from '@trapez-project/matrix-core'
import { arrivedEncrypted } from '../matrix/crypto'
import { browserStore } from '../utils/browserStore'
import { notificationText, readableContent } from '../utils/notificationText'

/**
 * Desktop notifications, raised by this browser and nobody else.
 *
 * Nothing here registers a pusher and nothing talks to a push gateway. The
 * notification is drawn from the same `/sync` stream the conversation is
 * drawn from, by the tab that is already open — so no message, no room name
 * and no user id is handed to a third party. `doc/admin-configuration.md`
 * promises that Trapez contacts no external service, and this keeps that
 * promise rather than quietly spending it.
 *
 * **Permission is asked for when somebody asks for notifications, never on
 * load.** A prompt that appears before anyone has expressed an interest is
 * the reason browsers now bury the feature: Chrome and Firefox both penalise
 * sites that do it, and the person's answer to a question they did not ask
 * is "block", permanently. So `enable()` is called from a button and from
 * nowhere else.
 *
 * Whether a message deserves one is decided in `@trapez-project/matrix-core`;
 * what it says, in the reader's language, in `utils/notificationText`. Both
 * read the message this browser decrypted, so an encrypted room notifies like
 * any other, and one this device cannot open says only who sent it.
 */

/**
 * How long a message that could not be decrypted waits for its key.
 *
 * A room key travels separately from the message it opens, and now and then
 * arrives a moment after it. The SDK then tries again, and the message becomes
 * readable — but announced at the first failure, it would already have said
 * "New message from Anna", and the readable one would be the second offer of
 * a message already announced.
 */
export const KEY_GRACE_MS = 5_000

/**
 * Passes on each message once it can be read, or once it is clear it cannot.
 *
 * Something not yet through the encryption engine is not passed on at all:
 * the SDK offers it again when it has been. One the engine failed on waits
 * `graceMs` for a key, and is passed on as it is if none comes; a readable
 * version of it arriving in the meantime is passed on instead.
 */
export function whenReadable<R>(
  announce: (event: MatrixEvent, room: R) => void,
  graceMs: number = KEY_GRACE_MS,
): { offer: (event: MatrixEvent, room: R) => void; dispose: () => void } {
  const waiting = new Map<string, ReturnType<typeof setTimeout>>()

  const offer = (event: MatrixEvent, room: R) => {
    if (event.getType() === 'm.room.encrypted') return
    const eventId = event.getId()
    if (eventId && arrivedEncrypted(event)) {
      if (!waiting.has(eventId)) {
        waiting.set(eventId, setTimeout(() => {
          waiting.delete(eventId)
          announce(event, room)
        }, graceMs))
      }
      return
    }
    if (eventId && waiting.has(eventId)) {
      clearTimeout(waiting.get(eventId))
      waiting.delete(eventId)
    }
    announce(event, room)
  }

  const dispose = () => {
    for (const timer of waiting.values()) clearTimeout(timer)
    waiting.clear()
  }

  return { offer, dispose }
}

/** Whether notifications were switched on, remembered between visits. */
const PREFERENCE_KEY = 'trapez.notifications.mode'

/** That the first call has asked, so that no later one asks again. */
export const ASKED_ON_CALL_KEY = 'trapez.notifications.askedOnCall'

export type NotificationPermissionState = 'unsupported' | NotificationPermission

function currentPermission(): NotificationPermissionState {
  if (typeof Notification === 'undefined') return 'unsupported'
  // Reading the current answer does not prompt. Asking does, and that only
  // happens in `enable`.
  return Notification.permission
}

/**
 * Asks the browser's permission to notify, once, as the first call starts or
 * is answered.
 *
 * A call that rings in a tab nobody is looking at is only heard if the
 * browser lets Trapez raise a notification, and until now it was asked only
 * from the notification settings, which are about messages. Found on the test
 * instance: the iPhone rang the laptop, and nothing appeared in the system
 * until the browser's settings were changed by hand. Starting or answering a
 * call is the moment the question makes sense to the person being asked.
 *
 * Inside the click, before anything is awaited: Firefox and Safari answer the
 * question only during a user action, and a call takes several round trips
 * before the microphone is even asked for.
 *
 * Once per browser, whatever the answer. Somebody who closed the question
 * without choosing has answered too, and browsers start refusing on a site's
 * behalf when it keeps asking. Message notifications stay off until somebody
 * switches them on: this only gets the browser's permission, which the ring
 * needs and the menu will find already given.
 *
 * Returns the browser's answer, or null when it did not ask.
 */
export function askOnFirstCall(
  store: Pick<SessionStore, 'get' | 'set'>,
  notification: Pick<typeof Notification, 'permission' | 'requestPermission'> | undefined =
    globalThis.Notification,
): Promise<NotificationPermission> | null {
  if (notification === undefined || notification.permission !== 'default') return null
  if (store.get(ASKED_ON_CALL_KEY)) return null
  store.set(ASKED_ON_CALL_KEY, 'yes')
  return notification.requestPermission()
}

function readMode(): NotificationMode {
  const stored = browserStore.get(PREFERENCE_KEY)
  return stored === 'all' || stored === 'mentions' ? stored : 'none'
}

export interface NotificationOptions {
  /** Who is signed in. Also what says the client is ready to listen. */
  currentUserId: string | null
  myDisplayName: string | null
  /** The room on screen; messages arriving in it are not announced. */
  openRoomId: string | null
  /** Rooms that are conversations rather than channels. */
  dmRoomIds: string[]
  /** Clicking a notification should show the room it came from. */
  onOpenRoom: (roomId: string) => void
}

export function useNotifications(
  clientRef: RefObject<MatrixClient | null>,
  options: NotificationOptions,
) {
  const [permission, setPermission] = useState<NotificationPermissionState>(currentPermission)
  const [mode, setMode] = useState<NotificationMode>(readMode)
  const [mutedRoomIds, setMutedRoomIds] = useState<string[]>([])

  // The timeline handler is registered once per session and outlives every
  // render, so everything it reads has to come through a ref.
  const latest = useRef({ ...options, mode, mutedRoomIds })
  useEffect(() => {
    latest.current = { ...options, mode, mutedRoomIds }
  })

  const focused = useRef(true)
  useEffect(() => {
    focused.current = typeof document === 'undefined' || document.hasFocus()
    const onFocus = () => { focused.current = true }
    const onBlur = () => { focused.current = false }
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  /** Which rooms the account has muted, as push rules on the homeserver. */
  const refreshMuted = useCallback(async () => {
    const client = clientRef.current
    if (!client) {
      setMutedRoomIds([])
      return
    }
    try {
      setMutedRoomIds(readMutedRoomIds(await client.getPushRules()))
    } catch {
      // An account whose push rules cannot be read is not a muted account,
      // and nothing here is worth interrupting the person for.
      setMutedRoomIds([])
    }
  }, [clientRef])

  // Signing in reads the account's push rules; signing out clears them.
  useEffect(() => {
    refreshMuted()
  }, [options.currentUserId, refreshMuted])

  // Listening to what arrives. Registered on sign-in, taken down on sign-out.
  useEffect(() => {
    const client = clientRef.current
    const myUserId = options.currentUserId
    if (!client || !myUserId) return

    // Everything already in the room when this tab opened is history.
    const startedAt = Date.now()

    // One notification per message, however many times the message is
    // offered. An encrypted one is offered twice — once as it arrives and
    // once as it is decrypted — and so is one that was already readable when
    // it arrived.
    const announced = new Set<string>()

    // An arrow function rather than a declaration: a declaration is hoisted,
    // so the compiler cannot see that it only exists past the guard above and
    // loses the fact that `myUserId` is a string by now.
    const announce = (event: MatrixEvent, room: Room) => {
      const eventId = event.getId()
      if (eventId && announced.has(eventId)) return
      const now = latest.current
      if (now.mode === 'none' || currentPermission() !== 'granted') return

      // A fresh sync replays the last events of every room; announcing those
      // would mean a burst of notifications about yesterday on every reload.
      if (event.getTs() < startedAt) return

      const decision = shouldNotify(
        {
          type: event.getType(),
          roomId: room.roomId,
          sender: event.getSender() ?? '',
          content: readableContent(event),
        },
        {
          me: { userId: myUserId, displayName: now.myDisplayName ?? undefined },
          openRoomId: now.openRoomId,
          focused: focused.current,
          mutedRoomIds: now.mutedRoomIds,
          mode: now.mode,
        },
      )
      if (!decision) return
      if (eventId) announced.add(eventId)

      const sender = event.getSender() ?? ''
      const { title, body } = notificationText({
        event,
        roomName: room.name,
        senderName: room.getMember(sender)?.name || sender,
        isDirect: now.dmRoomIds.includes(room.roomId),
      })

      try {
        const notification = new Notification(title, {
          body,
          // One per room: a conversation that is going quickly should replace
          // its own notification rather than stack twenty of them.
          tag: room.roomId,
        })
        notification.onclick = () => {
          window.focus()
          latest.current.onOpenRoom(room.roomId)
          notification.close()
        }
      } catch {
        // Some browsers refuse to construct a Notification outside a service
        // worker. Nothing to do about it, and nothing worth breaking for.
      }
    }

    const readable = whenReadable<Room>(announce)

    const onTimeline = (event: MatrixEvent, room: Room | undefined, toStart?: boolean) => {
      // `toStart` marks an event arriving from pagination — history being
      // read backwards, not something that has just been said.
      if (toStart || !room) return

      // An encrypted message is left to the handler below. Announced here it
      // would say "New message from Anna" and nothing else, for a message
      // this device can read in full a moment later — and the moment later is
      // what the reader is owed. `Decrypted` fires whether the decryption
      // worked or not, so the message that cannot be opened still arrives
      // there, and still gets its bodyless notification.
      readable.offer(event, room)
    }

    const onDecrypted = (event: MatrixEvent) => {
      const room = client.getRoom(event.getRoomId() ?? '')
      if (room) readable.offer(event, room)
    }

    client.on(RoomEvent.Timeline, onTimeline)
    client.on(MatrixEventEvent.Decrypted, onDecrypted)

    return () => {
      client.off(RoomEvent.Timeline, onTimeline)
      client.off(MatrixEventEvent.Decrypted, onDecrypted)
      readable.dispose()
    }
    // Everything else the handler needs is read through `latest`, so that a
    // changing room or display name does not tear the listener down and
    // build it again on every render.
  }, [clientRef, options.currentUserId])

  /**
   * Switches notifications on, asking the browser's permission.
   *
   * Only ever called from a control the person operated. Returns what the
   * browser said, so the interface can explain a refusal instead of looking
   * broken.
   */
  const enable = useCallback(
    async (wanted: Exclude<NotificationMode, 'none'> = 'all'): Promise<NotificationPermissionState> => {
      if (typeof Notification === 'undefined') {
        setPermission('unsupported')
        return 'unsupported'
      }

      const answer =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission
      setPermission(answer)

      if (answer !== 'granted') return answer
      setMode(wanted)
      browserStore.set(PREFERENCE_KEY, wanted)
      return answer
    },
    [],
  )

  /** The first call's question; see `askOnFirstCall`. Call it from the click. */
  const askForCallNotifications = useCallback(() => {
    askOnFirstCall(browserStore)?.then(setPermission, () => {})
  }, [])

  /** Switches them off again. The browser permission is the person's to keep. */
  const disable = useCallback(() => {
    setMode('none')
    browserStore.set(PREFERENCE_KEY, 'none')
  }, [])

  const setRoomMuted = useCallback(
    async (roomId: string, muted: boolean) => {
      const client = clientRef.current
      if (!client) return
      // Shown immediately, then confirmed: a mute that waits for a round trip
      // feels broken, and the room is already quiet locally either way.
      setMutedRoomIds((current) =>
        muted ? [...new Set([...current, roomId])] : current.filter((id) => id !== roomId),
      )
      await writeRoomMuted(client, roomId, muted)
      await refreshMuted()
    },
    [clientRef, refreshMuted],
  )

  return {
    notificationPermission: permission,
    notificationMode: mode,
    enableNotifications: enable,
    askForCallNotifications,
    disableNotifications: disable,
    mutedRoomIds,
    setRoomMuted,
  }
}
