import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { ClientEvent, EventType, MatrixEventEvent, RoomEvent } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk'
import { RoomStickyEventsEvent } from 'matrix-js-sdk/lib/models/room-sticky-events'
import {
  MatrixRTCSessionEvent,
  getCallNotificationExpiry,
  parseCallNotificationContent,
  type CallMembership,
  type MatrixRTCSession,
} from 'matrix-js-sdk/lib/matrixrtc'
import {
  ANNOUNCEMENT_KEY,
  CallError,
  type CallProblem,
  JOINED_AT_KEY,
  RING_LIFETIME_MS,
  announcementFor,
  devicesNotReached,
  callEncryptionOf,
  canJoinCalls,
  membersMayJoinCalls,
  includesSelf,
  keySourceFrom,
  livekitUrlFrom,
  memberIdFor,
  nextRingExpiry,
  participantsFrom,
  peopleInCall,
  powerLevelsAllowingCalls,
  ringToAnswer,
  withRing,
  withoutRing,
  type CallParticipant,
  type IncomingCall,
} from '../matrix/rtc'
import { roomCreators } from '../matrix/powerLevels'
import { aroundRings, ringIntoRunningCall } from '../matrix/timeline'
import type { PowerLevels } from '../matrix/powerLevels'
import {
  IDLE_STATE,
  LivekitCallMedia,
  roomHadJustClosed,
  type CallMedia,
  type CallMediaState,
  type VideoSource,
} from '../matrix/callMedia'
import {
  NOTHING_REMEMBERED,
  readRememberedDevices,
  rememberDevice,
  type RememberedDevices,
} from '../utils/callDevices'

/**
 * Being in a call: joining one, leaving it, and who else is there.
 *
 * The call a person is in belongs to this hook and not to the open room, so
 * walking into another channel does not hang up. Two rooms are therefore in
 * play at once and are deliberately named apart: `callRoomId` is where the
 * call is, `currentRoomId` is what is on screen, and they are frequently not
 * the same room.
 *
 * The media connection is handed in so that this can be tested without a
 * microphone; in the running client it is `LivekitCallMedia`.
 */

/** How long to wait for the homeserver to be told we left before giving up. */
const LEAVE_TIMEOUT_MS = 5_000

/**
 * How long to wait after somebody joins before sending our membership again
 * for them. Long enough that several people arriving together are one
 * sending, short enough that a latecomer sees the call at once.
 */
const ANNOUNCE_DELAY_MS = 1_000

export interface UseCallOptions {
  /** The media connection. Defaults to a real one; tests pass a fake. */
  media?: CallMedia
  /** Where the blur and device choices are kept. Defaults to this browser's `localStorage`. */
  storage?: Storage
  /** How long to wait before sending our membership again for a latecomer. Tests pass 0. */
  announceDelayMs?: number
}

/**
 * Where this device remembers that its camera is to be blurred.
 *
 * Per device and not in the account: whether a blur is wanted depends on the
 * room the camera is in, and whether it runs well on the machine. And a
 * server-readable "blurs their background" would say something about a
 * person's home that is nobody's business.
 */
const BLUR_KEY = 'trapez.call.blur'

/**
 * `on`: blur, when the camera comes on. `slow`: this machine was found too
 * slow to blur, so do not offer it. Nothing: the camera as it is.
 */
type BlurChoice = 'on' | 'slow' | null

function readBlur(storage: Storage | undefined): BlurChoice {
  try {
    const value = storage?.getItem(BLUR_KEY)
    return value === 'on' || value === 'slow' ? value : null
  } catch {
    return null
  }
}

function writeBlur(storage: Storage | undefined, choice: BlurChoice): void {
  try {
    if (choice === null) storage?.removeItem(BLUR_KEY)
    else storage?.setItem(BLUR_KEY, choice)
  } catch {
    // A browser that keeps nothing asks again next time; the call is unharmed.
  }
}

/** What a ring is read against: the room's timeline and its sticky section. */
function eventsAroundRings(room: Room): MatrixEvent[] {
  const timeline = typeof room.getLiveTimeline === 'function' ? room.getLiveTimeline().getEvents() : []
  return aroundRings(room, timeline)
}

/** Every device the encryption knows of for these people, as `devicesNotReached` reads them. */
async function devicesOf(client: MatrixClient, userIds: string[]): Promise<Map<string, string[]>> {
  const crypto = client.getCrypto()
  if (crypto === undefined || userIds.length === 0) return new Map()
  const found = await crypto.getUserDeviceInfo(userIds)
  return new Map([...found].map(([userId, devices]) => [userId, [...devices.keys()]]))
}

/**
 * Sends our membership again whenever somebody has joined whom the last
 * sending did not reach — in an encrypted room, where that is somebody who
 * cannot read it. See `announcementFor` for why.
 *
 * And whenever somebody in the room has a device the last sending did not
 * reach, joined or not: a device that only looks needs to read the call to be
 * offered it. See `devicesNotReached`. The encryption says when it learns of
 * a device, which on a sign-in is a second or two after it.
 *
 * `check` is called on every change to the call's members, and waits a moment
 * before sending, so that people arriving together cost one event. It sends
 * nothing in a room that is not encrypted, where everybody could read the
 * membership from the start, and nothing before our own membership is there
 * to send again: the SDK has nothing to update until then, and tries again
 * a moment later instead.
 */
function announcerFor(
  client: MatrixClient,
  session: MatrixRTCSession,
  room: Room,
  me: { userId: string; deviceId: string },
  joinedAt: number,
  delayMs: number,
): { check: () => void; stop: () => void } {
  const encrypted = typeof room.hasEncryptionStateEvent === 'function' && room.hasEncryptionStateEvent()
  // Everybody we can see now was there before us, so their devices existed
  // when our membership was sent: it reached them.
  const announced = new Set(announcementFor(session.memberships, me, new Set()))
  /** The devices in the room at the last sending, `userId|deviceId`. */
  const reached = new Set<string>()
  /** Devices that have appeared since, waiting for the next sending. */
  const owed = new Set<string>()
  const membersOfRoom = (): string[] =>
    typeof room.getJoinedMembers === 'function' ? room.getJoinedMembers().map((member) => member.userId) : []
  // The same holds for every device in the room now. Asked once, and every
  // later question waits for this answer, so that a device is never counted
  // new for having been looked at before the list was in.
  const baseline: Promise<void> = encrypted
    ? devicesOf(client, membersOfRoom())
        .then((devices) => {
          for (const key of devicesNotReached(reached, devices)) reached.add(key)
        })
        .catch(() => {
          // Without the list, a device is counted new when it is next
          // mentioned: one sending too many, which costs one event.
        })
    : Promise.resolve()
  let count = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  const later = (): void => {
    if (!stopped && timer === null) timer = setTimeout(send, delayMs)
  }
  const send = (): void => {
    timer = null
    if (stopped) return
    const fresh = announcementFor(session.memberships, me, announced)
    const devices = [...owed]
    if (fresh.length === 0 && devices.length === 0) return
    if (!includesSelf(session.memberships, me)) {
      later()
      return
    }
    // This sending reaches everybody in the call now, and every device.
    for (const memberId of fresh) announced.add(memberId)
    for (const key of devices) {
      owed.delete(key)
      reached.add(key)
    }
    count += 1
    session
      .updateApplicationData({ [JOINED_AT_KEY]: joinedAt, [ANNOUNCEMENT_KEY]: count })
      .catch(() => {
        // Not sent, so it reached nobody: they are still owed it.
        for (const memberId of fresh) announced.delete(memberId)
        for (const key of devices) {
          reached.delete(key)
          owed.add(key)
        }
        later()
      })
  }

  const onDevices = (userIds: string[]): void => {
    if (!encrypted || stopped) return
    const inRoom = new Set(membersOfRoom())
    const people = userIds.filter((userId) => inRoom.has(userId))
    if (people.length === 0) return
    void baseline
      .then(() => devicesOf(client, people))
      .then((devices) => {
        const fresh = devicesNotReached(reached, devices).filter((key) => !owed.has(key))
        if (fresh.length === 0) return
        for (const key of fresh) owed.add(key)
        later()
      })
      .catch(() => {
        // The list could not be read. The device sees the call once it is
        // sent again for another reason, or once it joins.
      })
  }
  client.on(CryptoEvent.DevicesUpdated, onDevices)

  return {
    check: () => {
      if (encrypted && announcementFor(session.memberships, me, announced).length > 0) later()
    },
    stop: () => {
      stopped = true
      client.off(CryptoEvent.DevicesUpdated, onDevices)
      if (timer !== null) clearTimeout(timer)
      timer = null
    },
  }
}

export function useCall(
  clientRef: RefObject<MatrixClient | null>,
  currentUserId: string | null,
  currentDeviceId: string | null,
  currentRoomId: string | null,
  options: UseCallOptions = {},
) {
  // One media connection for the lifetime of the component: built once, by
  // `useState`'s lazy initialiser rather than a ref, so that it is never
  // constructed twice and never read during a render that did not make it.
  const [media] = useState<CallMedia>(() => options.media ?? new LivekitCallMedia())
  const storage = options.storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
  const announceDelayMs = options.announceDelayMs ?? ANNOUNCE_DELAY_MS

  // The choice made on this device last time. Only a wish until a camera is on.
  useEffect(() => {
    const choice = readBlur(storage)
    if (choice === 'slow') media.forbidBlur()
    else if (choice === 'on') void media.setBlur(true).catch(() => {})
  }, [media, storage])

  // The microphone and the camera this account chose on this device last
  // time, for the next call. Kept under the account, so that whoever signs in
  // next starts on the browser's default; see `utils/callDevices.ts`.
  useEffect(() => {
    media.preferDevices(currentUserId === null ? NOTHING_REMEMBERED : readRememberedDevices(currentUserId, storage))
  }, [media, storage, currentUserId])

  const mediaState: CallMediaState = useSyncExternalStore(
    useCallback((listener) => media.subscribe(listener), [media]),
    useCallback(() => media.getState(), [media]),
    () => IDLE_STATE,
  )

  /** The session we joined, if any. Not state: nothing renders from it. */
  const joinedSession = useRef<MatrixRTCSession | null>(null)
  /** The listener on that session, kept so that hanging up can remove it. */
  const followMemberships = useRef<(() => void) | null>(null)
  /** Stops sending our membership again for latecomers. */
  const stopAnnouncing = useRef<(() => void) | null>(null)

  const [callRoomId, setCallRoomId] = useState<string | null>(null)
  const [callMemberships, setCallMemberships] = useState<CallMembership[]>([])
  const [roomCallMemberships, setRoomCallMemberships] = useState<CallMembership[]>([])
  const [callProblem, setCallProblem] = useState<CallProblem | null>(null)
  const [joining, setJoining] = useState(false)
  const [rings, setRings] = useState<IncomingCall[]>([])

  // Found too slow just now, while blurring: remembered here, and said once.
  // Read from the media side's own listener rather than from rendered state,
  // so it is said when it happens and not again on the next render.
  useEffect(() => {
    let known = media.getState().blurTooSlow
    return media.subscribe(() => {
      const tooSlow = media.getState().blurTooSlow
      if (tooSlow && !known && readBlur(storage) !== 'slow') {
        writeBlur(storage, 'slow')
        setCallProblem('blur-too-slow')
      }
      known = tooSlow
    })
  }, [media, storage])

  // Who this device is, as the call sees it. Both halves come from the
  // session rather than from the client, because a value read off the client
  // during a render is a value React cannot know has changed.
  const me = useMemo(
    () => ({ userId: currentUserId ?? '', deviceId: currentDeviceId ?? '' }),
    [currentUserId, currentDeviceId],
  )

  /**
   * Who is in the call on screen, whether or not we are in it.
   *
   * This watches the open room rather than scanning every room, because a
   * scan would have to be kept in step with every membership change in every
   * room to stay truthful, and an almost-right number in a channel header is
   * worse than no number.
   */
  useEffect(() => {
    const client = clientRef.current

    let session: MatrixRTCSession | null = null
    const read = (): void =>
      setRoomCallMemberships((previous) => {
        const next = session === null ? [] : [...session.memberships]
        // Nothing to nothing is not a change. Without this the effect's own
        // first read re-renders every time it runs, which turns an unstable
        // dependency into an endless loop rather than a slight waste.
        return previous.length === 0 && next.length === 0 ? previous : next
      })

    // Whatever the last room had, this one has not got yet.
    read()
    if (client === null || currentRoomId === null) return

    const watch = (): boolean => {
      const room = client.getRoom(currentRoomId)
      if (!room) return false
      session = client.matrixRTC.getRoomSession(room)
      read()
      // The first calculation is asynchronous; without this, a call already
      // running when the room is opened stays invisible until somebody moves.
      void session.initialMembershipCalculated.then(read, () => {})
      session.on(MatrixRTCSessionEvent.MembershipsChanged, read)
      return true
    }

    /**
     * A room the person has only just joined is not in the client's store
     * yet, and the client opens it the moment the join returns.
     *
     * Giving up here used to mean that the channel you just walked into never
     * showed a call for as long as you stayed in it — there is nothing left
     * to change `currentRoomId`, so the effect never runs again. Waiting for
     * the room to arrive is the whole fix.
     */
    const onRoom = (): void => {
      if (watch()) client.off(ClientEvent.Room, onRoom)
    }
    if (!watch()) client.on(ClientEvent.Room, onRoom)

    return () => {
      client.off(ClientEvent.Room, onRoom)
      session?.off(MatrixRTCSessionEvent.MembershipsChanged, read)
    }
  }, [clientRef, currentRoomId, currentUserId])

  /** Everything that undoes a join, in the order that leaves nothing behind. */
  const hangUp = useCallback(async (): Promise<void> => {
    const session = joinedSession.current
    const follow = followMemberships.current
    joinedSession.current = null
    followMemberships.current = null
    stopAnnouncing.current?.()
    stopAnnouncing.current = null
    await media.disconnect()
    if (session !== null) {
      if (follow !== null) session.off(MatrixRTCSessionEvent.MembershipsChanged, follow)
      await session.leave(LEAVE_TIMEOUT_MS).catch(() => {
        // The homeserver will expire the membership by itself. Failing to say
        // goodbye is not a reason to leave the person stuck in a call.
      })
    }
    setCallRoomId(null)
    setCallMemberships([])
  }, [media])

  const joinCall = useCallback(
    async (roomId: string): Promise<void> => {
      const client = clientRef.current
      const userId = client?.getUserId()
      const deviceId = client?.getDeviceId()
      if (!client || !userId || !deviceId) return
      if (joinedSession.current !== null) await hangUp()

      const room = client.getRoom(roomId)
      if (!room) {
        // Pressing the button the instant a channel is joined can get here:
        // the client opens the room before the room is in its store. Saying
        // so beats a button that does nothing.
        setCallProblem('room-not-ready')
        return
      }

      // A browser hands out a microphone, and a working `crypto.subtle`, only
      // to a secure page. Without the second the client cannot even work out
      // who is in the call, and the whole thing fails quietly: connected, and
      // nobody there. Better to say so before any of it starts.
      if (!window.isSecureContext) {
        setCallProblem('insecure-page')
        return
      }

      // A call in an encrypted channel is encrypted end to end, with no
      // switch: it is what the channel promises, and a call that quietly was
      // not would break that promise for everybody in it. A browser that
      // cannot do it is told so before anybody is told it joined.
      const encrypted = room.hasEncryptionStateEvent()
      if (encrypted && !media.canEncrypt()) {
        setCallProblem('cannot-encrypt')
        return
      }

      setCallProblem(null)
      setJoining(true)
      // A ring for this call is spent the moment we act on it — whether we
      // pressed Answer or walked into the channel and pressed Join. Leaving
      // it in the list would ring us again the moment we hang up, which is
      // the one thing hanging up is supposed to stop.
      setRings((previous) => previous.filter((ring) => ring.roomId !== roomId))
      try {
        let url: string
        try {
          url = livekitUrlFrom(await client.getRTCTransports())
        } catch (error) {
          // A homeserver with no MatrixRTC at all and one with no media
          // server read the same way from here — both leave us with nothing
          // to connect to — but they are different things to fix.
          throw error instanceof CallError ? error : new CallError('no-rtc-support', { cause: error })
        }

        await allowCalls(client, room, userId)

        const session = client.matrixRTC.getRoomSession(room)
        const memberId = memberIdFor(userId, deviceId)
        const transport = { type: 'm.livekit', url }

        // The slot is the call itself — the address everybody else meets at.
        // It has to exist before anybody is told to come, because the rule
        // for accepting a ring is "is there an open call to accept into".
        try {
          await session.ensureRtcSlotOpen()
        } catch (cause) {
          throw new CallError('not-allowed', { cause })
        }

        // Matrix first: it is what tells the others somebody is there. If the
        // sound takes two seconds to arrive, they see the call start anyway.
        const joinedAt = Date.now()
        session.join({ userId, deviceId, memberId }, [transport], {
          callIntent: 'm.audio',
          callCapabilities: ['m.render_audio'],
          // Ring the room, but only if we are the first one in — the SDK
          // works that out for itself and stays quiet for everybody after.
          notificationType: 'ring',
          notificationLifetimeMs: RING_LIFETIME_MS,
          // Memberships as sticky events, which is what carries the call id
          // a ring points at. See doc/calls.md on what this costs.
          unstableSendStickyEvents: true,
          // When we joined, kept through every sending of the membership.
          applicationData: { [JOINED_AT_KEY]: joinedAt },
          // Make a key for what we send, hand it to everybody in the call
          // over encrypted device messages, and replace it when somebody
          // leaves. Only in an encrypted channel.
          manageMediaKeys: encrypted,
        })
        joinedSession.current = session

        const announce = announcerFor(client, session, room, { userId, deviceId }, joinedAt, announceDelayMs)
        stopAnnouncing.current = announce.stop
        const follow = (): void => {
          setCallMemberships([...session.memberships])
          announce.check()
        }
        follow()
        session.on(MatrixRTCSessionEvent.MembershipsChanged, follow)
        followMemberships.current = follow
        setCallRoomId(roomId)

        // Twice at most, and the second time only for a room that closed in
        // the moment between the pass and the join (see `roomHadJustClosed`):
        // a fresh pass opens it again, and the person never hears of it. Not
        // for a call that was left in the meantime.
        for (let attempt = 1; ; attempt += 1) {
          let jwt: string
          try {
            const answer = await client.getLivekitToken({
              url,
              room_id: roomId,
              slot_id: session.slotId,
              member_id: memberId,
            })
            jwt = answer.jwt
          } catch (cause) {
            throw new CallError('no-token', { cause })
          }

          try {
            await media.connect(url, jwt, encrypted ? keySourceFrom(session) : undefined)
          } catch (error) {
            if (attempt === 1 && roomHadJustClosed(error) && joinedSession.current === session) {
              continue
            }
            // No microphone is survivable: the person is in the call and can
            // listen. Anything else means there is no call to be in.
            if (error instanceof CallError && error.problem === 'no-microphone') {
              setCallProblem('no-microphone')
            } else {
              throw error
            }
          }
          break
        }
      } catch (error) {
        await hangUp()
        setCallProblem(
          error instanceof CallError
            ? error.problem
            : 'connection',
        )
      } finally {
        setJoining(false)
      }
    },
    [clientRef, hangUp, media, announceDelayMs],
  )

  const leaveCall = useCallback(async (): Promise<void> => {
    setCallProblem(null)
    await hangUp()
  }, [hangUp])

  const dismissCallProblem = useCallback((): void => {
    setCallProblem(null)
  }, [])

  const toggleMute = useCallback(async (): Promise<void> => {
    try {
      await media.setMuted(!media.getState().muted)
    } catch (error) {
      setCallProblem(
        error instanceof CallError ? error.problem : 'no-microphone',
      )
    }
  }, [media])

  /** A device chosen in the call, once it is in use: the next call starts on it. */
  const rememberChoice = useCallback(
    (kind: keyof RememberedDevices, deviceId: string): void => {
      if (currentUserId === null) return
      media.preferDevices(rememberDevice(currentUserId, kind, deviceId, storage))
    },
    [media, storage, currentUserId],
  )

  const selectMicrophone = useCallback(
    async (deviceId: string): Promise<void> => {
      try {
        await media.selectMicrophone(deviceId)
      } catch {
        setCallProblem('no-microphone')
        return
      }
      rememberChoice('microphoneId', deviceId)
    },
    [media, rememberChoice],
  )

  const toggleCamera = useCallback(async (): Promise<void> => {
    try {
      await media.setCameraEnabled(!media.getState().cameraOn)
    } catch (error) {
      const problem = error instanceof CallError ? error.problem : 'no-camera'
      // The media side has dropped the wish; this device forgets it too.
      if (problem === 'no-blur') writeBlur(storage, null)
      setCallProblem(problem)
    }
  }, [media, storage])

  const selectCamera = useCallback(
    async (deviceId: string): Promise<void> => {
      try {
        await media.selectCamera(deviceId)
      } catch {
        setCallProblem('no-camera')
        return
      }
      rememberChoice('cameraId', deviceId)
    },
    [media, rememberChoice],
  )

  /** The verdict "too slow" taken back on this device, to try again. */
  const retryBlur = useCallback((): void => {
    writeBlur(storage, null)
    media.allowBlur()
    setCallProblem((problem) => (problem === 'blur-too-slow' ? null : problem))
  }, [media, storage])

  const toggleBlur = useCallback(async (): Promise<void> => {
    const on = !media.getState().blurred
    // A machine found too slow keeps that verdict whatever is pressed.
    const remember = (choice: BlurChoice): void => {
      if (readBlur(storage) !== 'slow') writeBlur(storage, choice)
    }
    try {
      await media.setBlur(on)
      remember(on ? 'on' : null)
    } catch (error) {
      remember(null)
      setCallProblem(error instanceof CallError ? error.problem : 'no-blur')
    }
  }, [media, storage])

  /**
   * Hearing a call ring.
   *
   * The homeserver delivers an `rtc.notification` event; whether we should
   * ring for it is a question with eight parts — is it mine, has it run out,
   * does it name me, am I already in that call, did I say no to it — and the
   * SDK answers all eight in `parseCallNotificationContent`. We do not
   * second-guess it: a rule we got wrong here would either ring for calls
   * that are not ours or stay silent for calls that are.
   *
   * Two ways in, because there are two ways the event can arrive. A sticky
   * event (MSC4354) is re-delivered after a gap in the sync, so a device that
   * was asleep still rings; a plain timeline event is not. Today every
   * notification takes the second path — see `doc/calls.md` — and listening
   * for both means ringing keeps working on the day that changes.
   *
   * And a third moment, which is not a way in but a second look: in an
   * encrypted room the ring arrives as `m.room.encrypted`, and only says it
   * is a ring once it has been opened, after the timeline has already told
   * us about it. So the opened event is considered again. A ring seen both
   * times rings once (`withRing` keeps one per notification), and whether it
   * rang into a running call is judged by when it was sent, not by when we
   * looked, so the second look asks the same question with more of the room
   * readable. Found on the test instance: a phone rang for a call in an open
   * channel and never for one in an encrypted conversation.
   */
  useEffect(() => {
    const client = clientRef.current
    if (client === null || currentUserId === null) return

    const consider = (event: MatrixEvent, room: Room | undefined): void => {
      if (event.getType() !== EventType.RTCNotification || room === undefined) return
      // Somebody joining a call that was already running: not a call to
      // answer. See `ringIntoRunningCall`.
      if (ringIntoRunningCall(event, eventsAroundRings(room))) return
      void parseCallNotificationContent(event, { room, userId: currentUserId })
        .then((content) => {
          const notificationId = event.getId()
          const callerId = event.getSender()
          if (notificationId === undefined || callerId === undefined) return
          setRings((previous) =>
            withRing(previous, {
              roomId: room.roomId,
              notificationId,
              callerId,
              expiresAt: getCallNotificationExpiry(content, event.getTs()),
              intent: content['m.call.intent'] ?? 'm.audio',
            }),
          )
        })
        .catch(() => {
          // Not a ring for us. That is the ordinary case — every call rings
          // the whole room, and most of them are already answered, already
          // declined, or already ours.
        })
    }

    const onTimeline = (event: MatrixEvent, room: Room | undefined): void => consider(event, room)
    client.on(RoomEvent.Timeline, onTimeline)
    // Fired when an event could not be opened, too; that one is still
    // `m.room.encrypted`, and `consider` lets it go.
    const onDecrypted = (event: MatrixEvent): void =>
      consider(event, client.getRoom(event.getRoomId() ?? '') ?? undefined)
    client.on(MatrixEventEvent.Decrypted, onDecrypted)

    // Sticky events are not re-emitted by the client, only by the room that
    // holds them, so every room has to be listened to one at a time.
    const stop: (() => void)[] = []
    const watchSticky = (room: Room): void => {
      const onSticky = (
        added: MatrixEvent[],
        updated: { current: MatrixEvent }[],
      ): void => {
        for (const event of added) consider(event, room)
        for (const { current } of updated) consider(current, room)
      }
      room.on(RoomStickyEventsEvent.Update, onSticky)
      stop.push(() => room.off(RoomStickyEventsEvent.Update, onSticky))
    }
    for (const room of client.getRooms()) watchSticky(room)
    const onRoom = (room: Room): void => watchSticky(room)
    client.on(ClientEvent.Room, onRoom)

    return () => {
      client.off(RoomEvent.Timeline, onTimeline)
      client.off(MatrixEventEvent.Decrypted, onDecrypted)
      client.off(ClientEvent.Room, onRoom)
      for (const off of stop) off()
    }
  }, [clientRef, currentUserId])

  /**
   * A ring stops ringing when it runs out.
   *
   * One timer for the whole list, set to whichever ring expires first, and
   * the only place expiry is decided. A timer each would be the same answer
   * for more code, and asking every second would be the same answer for more
   * wakeups.
   */
  useEffect(() => {
    if (rings.length === 0) return
    const now = Date.now()
    const at = nextRingExpiry(rings, now)
    // Nothing left to wait for. Anything still in the list has run out, and
    // `ringToAnswer` passes over it without needing it swept away first.
    if (at === undefined) return
    const timer = setTimeout(
      () => setRings((previous) => previous.filter((ring) => ring.expiresAt > Date.now())),
      at - now,
    )
    return () => clearTimeout(timer)
  }, [rings])

  /**
   * A ring stops ringing when the call it points at empties out.
   *
   * Hanging up before anybody picks up should stop the ringing, and the
   * proper way to say so is to withdraw the notification — which needs the
   * event to have been delivered as a sticky one, and today it is not. So we
   * read it off the call instead: nobody in it, nothing to be called into.
   * This is honest either way and will not need taking out later.
   */
  useEffect(() => {
    const client = clientRef.current
    if (client === null || rings.length === 0) return

    const stop: (() => void)[] = []
    for (const roomId of new Set(rings.map((ring) => ring.roomId))) {
      const room = client.getRoom(roomId)
      if (!room) continue
      const session = client.matrixRTC.getRoomSession(room)
      const check = (): void => {
        if (session.memberships.length > 0) return
        setRings((previous) => previous.filter((ring) => ring.roomId !== roomId))
      }
      // Not on arrival: the first calculation is asynchronous, and an empty
      // list before it has run means "not known yet", not "nobody there".
      void session.initialMembershipCalculated.then(check, () => {})
      session.on(MatrixRTCSessionEvent.MembershipsChanged, check)
      stop.push(() => session.off(MatrixRTCSessionEvent.MembershipsChanged, check))
    }
    return () => {
      for (const off of stop) off()
    }
  }, [clientRef, rings])

  /** The one call to put in front of the person, if any. */
  const incomingCall = useMemo(() => ringToAnswer(rings), [rings])

  /** Takes the call that is ringing: joins it, and stops the ringing. */
  const answerCall = useCallback(async (): Promise<void> => {
    if (incomingCall === undefined) return
    setRings((previous) => withoutRing(previous, incomingCall.notificationId))
    await joinCall(incomingCall.roomId)
  }, [incomingCall, joinCall])

  /**
   * Says no to the call that is ringing.
   *
   * The decline is sent as well as remembered, so that the caller sees the
   * answer and this person's other devices stop ringing too. If sending it
   * fails there is still nothing more to do here — the ringing stops on this
   * device either way, which is what the person just asked for.
   */
  const declineCall = useCallback(async (): Promise<void> => {
    if (incomingCall === undefined) return
    setRings((previous) => withoutRing(previous, incomingCall.notificationId))
    await clientRef.current
      ?.sendRtcDecline(incomingCall.roomId, incomingCall.notificationId)
      .catch(() => {})
  }, [clientRef, incomingCall])

  /**
   * Draws one person's camera into an element until it is taken away again.
   *
   * Handed through as it is, so that a component can return it straight out
   * of an effect. Everything about what the picture *is* stays in the media
   * half; this hook only passes the element along.
   */
  const attachCallVideo = useCallback(
    (identity: string, source: VideoSource, element: HTMLVideoElement): (() => void) =>
      media.attachVideo(identity, source, element),
    [media],
  )

  /**
   * Starts or stops showing our screen.
   *
   * Nothing is reported when the person closes the browser's picker without
   * choosing: that is them saying no, and an error message for it would be
   * telling them off for changing their mind.
   */
  const toggleScreenShare = useCallback(async (): Promise<void> => {
    try {
      await media.setScreenShareEnabled(!media.getState().sharingScreen)
    } catch (error) {
      setCallProblem(
        error instanceof CallError ? error.problem : 'no-screen',
      )
    }
  }, [media])

  const startCallAudio = useCallback(async (): Promise<void> => {
    await media.startAudio().catch(() => {})
  }, [media])

  const setCallAudioContainer = useCallback(
    (container: HTMLElement | null): void => media.setAudioContainer(container),
    [media],
  )

  /**
   * Signing out, or leaving the page, must not leave a membership behind.
   *
   * Written as the cleanup of being signed in rather than as a reaction to
   * being signed out: it then covers unmounting as well, and there is no
   * moment where the identity is already gone and the call is still up. The
   * hook watches for this itself rather than being told by the session,
   * because the one thing that must not be forgotten is the thing nobody
   * remembers to wire up.
   */
  useEffect(() => {
    if (currentUserId === null) return
    return () => {
      void hangUp()
      // Now that a failed call stays on screen until it is read, it would
      // otherwise greet whoever signs in next.
      setCallProblem(null)
    }
  }, [currentUserId, hangUp])

  const callParticipants = useMemo(
    () => participantsFrom(callMemberships, me, mediaState.people),
    [callMemberships, me, mediaState.people],
  )
  const callEncryption = useMemo(
    () => callEncryptionOf(mediaState.encrypted, mediaState.people.values()),
    [mediaState.encrypted, mediaState.people],
  )

  return {
    /** The room whose call we are in, or `null`. Not the room on screen. */
    callRoomId,
    /** Everyone in the call we are in, oldest join first. */
    callParticipants,
    /** How the connection to the media server is doing. */
    callStatus: mediaState.status,
    /** A join is under way. */
    callJoining: joining,
    /** Our own microphone is off. */
    callMuted: mediaState.muted,
    /** The browser is holding back the sound until the person asks for it. */
    callAudioBlocked: mediaState.audioBlocked,
    /** The microphones to choose between, once the browser will name them. */
    callMicrophones: mediaState.microphones,
    callMicrophoneId: mediaState.microphoneId,
    /** Our own camera is on and sending. */
    callCameraOn: mediaState.cameraOn,
    /** The cameras to choose between, once the browser will name them. */
    callCameras: mediaState.cameras,
    callCameraId: mediaState.cameraId,
    /** This browser can blur our camera's background. */
    callBlurAvailable: mediaState.blurAvailable,
    /** Our camera is blurred, or will start blurred. */
    callBlurred: mediaState.blurred,
    /** The blur is being set up. */
    callBlurStarting: mediaState.blurStarting,
    callBlurTooSlow: mediaState.blurTooSlow,
    /** We are showing our screen. */
    callSharingScreen: mediaState.sharingScreen,
    /** How far the call is encrypted end to end. */
    callEncryption,
    /** What went wrong, in words, or `null`. */
    callProblem,
    /** A call ringing on this device, waiting to be answered, or `undefined`. */
    incomingCall,
    /** How many people are in the open room's call. Zero means no call. */
    roomCallPeople: peopleInCall(roomCallMemberships),
    /** Whether this device is already in the open room's call. */
    inRoomCall: includesSelf(roomCallMemberships, me),
    joinCall,
    answerCall,
    declineCall,
    leaveCall,
    dismissCallProblem,
    toggleMute,
    selectMicrophone,
    toggleCamera,
    selectCamera,
    toggleBlur,
    retryBlur,
    toggleScreenShare,
    attachCallVideo,
    startCallAudio,
    setCallAudioContainer,
  }
}

export type CallState = ReturnType<typeof useCall>
export type { CallParticipant }

/**
 * Makes sure the room will accept a call membership from this person.
 *
 * Saying "I am in this call" is a *state* event, and a room's default for
 * state events is moderator level — so in an ordinary channel everybody but
 * the person who created it is refused, silently: the client connects to the
 * media server and the participant list stays empty.
 *
 * So the first person to start a call here, if they are allowed to change the
 * channel's settings, lowers that one permission to zero. It is a visible
 * change to room state, it happens once, and it is what "this channel has
 * calls" actually means. Somebody who cannot make that change gets told so
 * rather than being left in an empty call.
 */
async function allowCalls(client: MatrixClient, room: Room, userId: string): Promise<void> {
  const state = room.currentState
  const levels = state.getStateEvents('m.room.power_levels', '')?.getContent() as
    | PowerLevels
    | undefined
  const create = state.getStateEvents('m.room.create', '')
  const creators = roomCreators(
    Array.isArray(create) ? undefined : create?.getSender(),
    Array.isArray(create) ? undefined : create?.getContent(),
  )

  // The question is whether *everybody* here can be in a call, not whether
  // this person can: the one starting the first call is usually the one who
  // made the channel, and they could always send state events.
  if (membersMayJoinCalls(levels)) return

  const next = powerLevelsAllowingCalls(levels)
  if (next === null || !state.maySendStateEvent('m.room.power_levels', userId)) {
    // A moderator who cannot change the settings can still be in a call
    // themselves. Nobody they invite will be able to join, but refusing them
    // as well would help no one.
    if (canJoinCalls(levels, userId, creators)) return
    throw new CallError('not-allowed')
  }
  try {
    // The same `as never` the pinning code needs: the SDK's map of state
    // event types to content is not open to types it does not know.
    await client.sendStateEvent(room.roomId, 'm.room.power_levels' as never, next as never, '')
  } catch (cause) {
    throw new CallError('not-allowed', { cause })
  }
}
