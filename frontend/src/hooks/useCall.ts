import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient, Room } from 'matrix-js-sdk'
import {
  MatrixRTCSessionEvent,
  type CallMembership,
  type MatrixRTCSession,
} from 'matrix-js-sdk/lib/matrixrtc'
import {
  CallError,
  canJoinCalls,
  membersMayJoinCalls,
  explainCallProblem,
  includesSelf,
  livekitUrlFrom,
  memberIdFor,
  participantsFrom,
  peopleInCall,
  powerLevelsAllowingCalls,
  type CallParticipant,
} from '../matrix/rtc'
import { roomCreators } from '../matrix/powerLevels'
import type { PowerLevels } from '../matrix/powerLevels'
import {
  IDLE_STATE,
  LivekitCallMedia,
  type CallMedia,
  type CallMediaState,
  type VideoSource,
} from '../matrix/callMedia'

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

export interface UseCallOptions {
  /** The media connection. Defaults to a real one; tests pass a fake. */
  media?: CallMedia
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

  const mediaState: CallMediaState = useSyncExternalStore(
    useCallback((listener) => media.subscribe(listener), [media]),
    useCallback(() => media.getState(), [media]),
    () => IDLE_STATE,
  )

  /** The session we joined, if any. Not state: nothing renders from it. */
  const joinedSession = useRef<MatrixRTCSession | null>(null)
  /** The listener on that session, kept so that hanging up can remove it. */
  const followMemberships = useRef<(() => void) | null>(null)

  const [callRoomId, setCallRoomId] = useState<string | null>(null)
  const [callMemberships, setCallMemberships] = useState<CallMembership[]>([])
  const [roomCallMemberships, setRoomCallMemberships] = useState<CallMembership[]>([])
  const [callProblem, setCallProblem] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)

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
        setCallProblem(explainCallProblem('room-not-ready'))
        return
      }

      // A browser hands out a microphone, and a working `crypto.subtle`, only
      // to a secure page. Without the second the client cannot even work out
      // who is in the call, and the whole thing fails quietly: connected, and
      // nobody there. Better to say so before any of it starts.
      if (!window.isSecureContext) {
        setCallProblem(explainCallProblem('insecure-page'))
        return
      }

      setCallProblem(null)
      setJoining(true)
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

        // Matrix first: it is what tells the others somebody is there. If the
        // sound takes two seconds to arrive, they see the call start anyway.
        session.join({ userId, deviceId, memberId }, [transport], {
          callIntent: 'm.audio',
          callCapabilities: ['m.render_audio'],
        })
        joinedSession.current = session

        const follow = (): void => setCallMemberships([...session.memberships])
        follow()
        session.on(MatrixRTCSessionEvent.MembershipsChanged, follow)
        followMemberships.current = follow
        setCallRoomId(roomId)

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
          await media.connect(url, jwt)
        } catch (error) {
          // No microphone is survivable: the person is in the call and can
          // listen. Anything else means there is no call to be in.
          if (error instanceof CallError && error.problem === 'no-microphone') {
            setCallProblem(explainCallProblem('no-microphone'))
          } else {
            throw error
          }
        }
      } catch (error) {
        await hangUp()
        setCallProblem(
          error instanceof CallError
            ? explainCallProblem(error.problem)
            : explainCallProblem('connection'),
        )
      } finally {
        setJoining(false)
      }
    },
    [clientRef, hangUp, media],
  )

  const leaveCall = useCallback(async (): Promise<void> => {
    setCallProblem(null)
    await hangUp()
  }, [hangUp])

  const toggleMute = useCallback(async (): Promise<void> => {
    try {
      await media.setMuted(!media.getState().muted)
    } catch (error) {
      setCallProblem(
        error instanceof CallError ? explainCallProblem(error.problem) : explainCallProblem('no-microphone'),
      )
    }
  }, [media])

  const selectMicrophone = useCallback(
    async (deviceId: string): Promise<void> => {
      try {
        await media.selectMicrophone(deviceId)
      } catch {
        setCallProblem(explainCallProblem('no-microphone'))
      }
    },
    [media],
  )

  const toggleCamera = useCallback(async (): Promise<void> => {
    try {
      await media.setCameraEnabled(!media.getState().cameraOn)
    } catch (error) {
      setCallProblem(
        error instanceof CallError ? explainCallProblem(error.problem) : explainCallProblem('no-camera'),
      )
    }
  }, [media])

  const selectCamera = useCallback(
    async (deviceId: string): Promise<void> => {
      try {
        await media.selectCamera(deviceId)
      } catch {
        setCallProblem(explainCallProblem('no-camera'))
      }
    },
    [media],
  )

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
        error instanceof CallError ? explainCallProblem(error.problem) : explainCallProblem('no-screen'),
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
    }
  }, [currentUserId, hangUp])

  const callParticipants = useMemo(
    () => participantsFrom(callMemberships, me, mediaState.people),
    [callMemberships, me, mediaState.people],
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
    /** We are showing our screen. */
    callSharingScreen: mediaState.sharingScreen,
    /** What went wrong, in words, or `null`. */
    callProblem,
    /** How many people are in the open room's call. Zero means no call. */
    roomCallPeople: peopleInCall(roomCallMemberships),
    /** Whether this device is already in the open room's call. */
    inRoomCall: includesSelf(roomCallMemberships, me),
    joinCall,
    leaveCall,
    toggleMute,
    selectMicrophone,
    toggleCamera,
    selectCamera,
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
