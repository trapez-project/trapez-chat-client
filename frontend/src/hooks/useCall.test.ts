// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { parseCallNotificationContent } from 'matrix-js-sdk/lib/matrixrtc'
import { useCall } from './useCall'
import { FakeCallMedia } from '../test/fakeCallMedia'
import { ConnectionError } from 'livekit-client'
import { ANNOUNCEMENT_KEY, CallError, JOINED_AT_KEY } from '../matrix/rtc'

/**
 * The SDK's rules for whether a ring is ours are left to the SDK.
 *
 * There are eight of them, they are the whole of MSC4075's receiving side,
 * and re-stating them here would test our restatement rather than the rule.
 * What is ours, and what these tests are about, is the wiring either side of
 * it: hearing the event, offering one call at a time, and the two answers.
 * The rules themselves are proved end to end, between two real browsers, in
 * `e2e/specs/calls.spec.ts`.
 */
vi.mock('matrix-js-sdk/lib/matrixrtc', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  parseCallNotificationContent: vi.fn(),
}))
const acceptsRings = (yes: boolean): void => {
  vi.mocked(parseCallNotificationContent).mockImplementation(async () => {
    if (!yes) throw new Error('not for us')
    return {
      'slot_id': 'm.call#ROOM',
      'm.mentions': { room: true },
      'm.call.intent': 'm.audio',
      'sender_ts': Date.now(),
      'lifetime': 60_000,
    } as never
  })
}

/**
 * A homeserver that offers calls, and a session that remembers what it was
 * asked to publish.
 *
 * Only the handful of calls `useCall` makes are here. Anything it does not
 * use would be a guess about the SDK rather than a fact about this hook.
 */
function fakeClient(
  overrides: {
    transports?: unknown[]
    token?: () => Promise<{ jwt: string }>
    transportsFail?: Error
    /** What `m.room.power_levels` says. Default: calls are already allowed. */
    powerLevels?: Record<string, unknown>
    /** Whether this person may change the power levels. */
    mayChangePowerLevels?: boolean
    /** Whether the room's events are encrypted. Default: not. */
    encrypted?: boolean
    /** Who has joined the room. Default: Alice, Ann and Bob. */
    roomMembers?: string[]
  } = {},
) {
  // The devices the encryption knows of, per person. Changed by a test, then
  // announced with `devicesUpdated`, the way a new sign-in reaches the client.
  const devices = new Map<string, string[]>([
    ['@alice:localhost', ['LAPTOP']],
    ['@ann:localhost', ['A']],
    ['@bob:localhost', ['B']],
  ])
  const roomMembers = overrides.roomMembers ?? ['@alice:localhost', '@ann:localhost', '@bob:localhost']
  const listeners = new Set<() => void>()
  const session = {
    slotId: 'm.call#ROOM',
    memberships: [] as unknown[],
    initialMembershipCalculated: Promise.resolve(),
    join: vi.fn(),
    updateApplicationData: vi.fn().mockResolvedValue(undefined),
    leave: vi.fn().mockResolvedValue(true),
    ensureRtcSlotOpen: vi.fn().mockResolvedValue(undefined),
    on: vi.fn((_event: string, handler: () => void) => listeners.add(handler)),
    off: vi.fn((_event: string, handler: () => void) => listeners.delete(handler)),
    reemitEncryptionKeys: vi.fn(),
  }
  // Kept apart by event name, as the real client keeps them. The hook now
  // listens for two different things here — a room arriving and a message
  // going past — and one shared set would deliver each to both.
  const clientListeners = new Map<string, Set<(...args: never[]) => void>>()
  // A room as the hook holds it while listening for a ring: it subscribes to
  // the room's sticky events and unsubscribes again, and nothing else.
  const fakeRoom = (): unknown => ({ roomId: '!room:localhost', on: vi.fn(), off: vi.fn() })
  const client = {
    // The hook waits for a room that is not in the store yet, so it listens
    // on the client as well as on the session.
    on: vi.fn((event: string, handler: (...args: never[]) => void) => {
      const forEvent = clientListeners.get(event) ?? new Set()
      forEvent.add(handler)
      clientListeners.set(event, forEvent)
    }),
    off: vi.fn((event: string, handler: (...args: never[]) => void) =>
      clientListeners.get(event)?.delete(handler),
    ),
    getUserId: () => '@alice:localhost',
    getDeviceId: () => 'LAPTOP',
    sendStateEvent: vi.fn().mockResolvedValue({ event_id: '$pl' }),
    getRoom: (roomId: string) => ({
      roomId,
      hasEncryptionStateEvent: () => overrides.encrypted ?? false,
      getJoinedMembers: () => roomMembers.map((userId) => ({ userId })),
      currentState: {
        getStateEvents: (type: string) =>
          type === 'm.room.power_levels'
            ? {
                getContent: () =>
                  overrides.powerLevels ?? {
                    events: {
                      'org.matrix.msc3401.call.member': 0,
                      'm.rtc.member': 0,
                      'org.matrix.msc4143.rtc.slot': 0,
                    },
                  },
              }
            : undefined,
        maySendStateEvent: () => overrides.mayChangePowerLevels ?? true,
      },
    }),
    getRTCTransports: vi.fn(async () => {
      if (overrides.transportsFail) throw overrides.transportsFail
      return overrides.transports ?? [{ type: 'm.livekit', url: 'ws://sfu.test:7880' }]
    }),
    getLivekitToken: vi.fn(overrides.token ?? (async () => ({ jwt: 'a-jwt' }))),
    // Every room the client knows, so the hook can listen for a ring in
    // each. Empty here: ringing has its own tests, with real rooms.
    getRooms: () => [] as unknown[],
    sendRtcDecline: vi.fn().mockResolvedValue({ event_id: '$decline' }),
    matrixRTC: { getRoomSession: () => session },
    getCrypto: () => ({
      getUserDeviceInfo: vi.fn(async (userIds: string[]) => {
        const answer = new Map<string, Map<string, unknown>>()
        for (const userId of userIds) {
          answer.set(userId, new Map((devices.get(userId) ?? []).map((deviceId) => [deviceId, { deviceId }])))
        }
        return answer
      }),
    }),
  }
  return {
    client: client as unknown as MatrixClient,
    session,
    /** Pretend the call's members have changed, as the session says it. */
    membersChanged: () => [...listeners].forEach((listener) => listener()),
    devices,
    /** Pretend the encryption has just learnt of these people's devices. */
    devicesUpdated: (userIds: string[]) =>
      clientListeners
        .get('crypto.devicesUpdated')
        ?.forEach((handler) => (handler as (ids: string[], initial: boolean) => void)(userIds, false)),
    /** Pretend a room has just arrived in the store. */
    announceRoom: () =>
      clientListeners
        .get('Room')
        ?.forEach((handler) => (handler as (room: unknown) => void)(fakeRoom())),
  }
}

function setUp(
  options: Parameters<typeof fakeClient>[0] & { media?: FakeCallMedia } = {},
) {
  const { client, session, membersChanged, devices, devicesUpdated } = fakeClient(options)
  const media = options.media ?? new FakeCallMedia()
  const clientRef = { current: client }
  const hook = renderHook(() =>
    useCall(clientRef, '@alice:localhost', 'LAPTOP', '!room:localhost', { media, announceDelayMs: 0 }),
  )
  return { hook, client, session, media, membersChanged, devices, devicesUpdated }
}

/** A member of a call, as the session lists them. */
function aMember(userId: string, deviceId: string) {
  return { memberId: `${userId}:${deviceId}`, userId, deviceId, backendIdentities: [], createdTs: () => 1000 }
}

describe('a call in an encrypted channel', () => {
  async function joined(options: Parameters<typeof setUp>[0]) {
    const setup = setUp(options)
    await act(async () => {
      await setup.hook.result.current.joinCall('!room:localhost')
    })
    return setup
  }

  it('is encrypted end to end: keys are made and shared, and the media connection is given them', async () => {
    const { session, media } = await joined({ encrypted: true })
    const [, , config] = session.join.mock.calls[0]
    expect(config.manageMediaKeys).toBe(true)
    expect(media.connects).toHaveLength(1)
    expect(media.connects[0].keys).toBeDefined()

    // The keys handed over are the session's: following them listens to the
    // session, and asks it for the keys that came before.
    const stop = media.connects[0].keys!.follow(() => {})
    expect(session.on).toHaveBeenCalledWith('encryption_key_changed', expect.any(Function))
    expect(session.reemitEncryptionKeys).toHaveBeenCalled()
    stop()
    expect(session.off).toHaveBeenCalledWith('encryption_key_changed', expect.any(Function))
  })

  it('is not encrypted in a channel that is not, and no keys are made', async () => {
    const { session, media } = await joined({ encrypted: false })
    const [, , config] = session.join.mock.calls[0]
    expect(config.manageMediaKeys).toBe(false)
    expect(media.connects[0].keys).toBeUndefined()
  })

  it('does not join in a browser that cannot encrypt, and says why', async () => {
    const media = new FakeCallMedia()
    media.encryptionUnsupported = true
    const { session, hook } = await joined({ encrypted: true, media })
    // Nobody is told we joined, and nothing goes to the media server: a call
    // that quietly was not encrypted would break the channel's promise.
    expect(session.join).not.toHaveBeenCalled()
    expect(media.connects).toHaveLength(0)
    expect(hook.result.current.callProblem).toBe('cannot-encrypt')
  })

  it('joins a channel that is not encrypted in such a browser all the same', async () => {
    const media = new FakeCallMedia()
    media.encryptionUnsupported = true
    const { session, media: used } = await joined({ encrypted: false, media })
    expect(session.join).toHaveBeenCalled()
    expect(used.connects).toHaveLength(1)
  })
})

describe('somebody joining after us', () => {
  // In an encrypted room a device that signed in after we joined cannot read
  // our membership; sent again, it can. See `announcementFor` in rtc.ts.
  const me = aMember('@alice:localhost', 'LAPTOP')
  const ann = aMember('@ann:localhost', 'A')
  const bob = aMember('@bob:localhost', 'B')

  async function joined(encrypted: boolean) {
    const setup = setUp({ encrypted })
    setup.session.memberships = [ann]
    await act(async () => {
      await setup.hook.result.current.joinCall('!room:localhost')
    })
    setup.session.memberships = [ann, me]
    await act(async () => setup.membersChanged())
    return setup
  }

  it('writes down when we joined, so that sending the membership again keeps it', async () => {
    const { session } = await joined(true)
    const [, , config] = session.join.mock.calls[0]
    expect(typeof config.applicationData[JOINED_AT_KEY]).toBe('number')
  })

  it('sends our membership again once somebody joins after us, in an encrypted room', async () => {
    const { session, membersChanged } = await joined(true)
    // Ann was there before us: our membership reached her.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).not.toHaveBeenCalled()

    session.memberships = [ann, me, bob]
    await act(async () => membersChanged())
    await waitFor(() => expect(session.updateApplicationData).toHaveBeenCalledTimes(1))
    const joinedAt = session.join.mock.calls[0][2].applicationData[JOINED_AT_KEY]
    expect(session.updateApplicationData).toHaveBeenCalledWith({ [JOINED_AT_KEY]: joinedAt, [ANNOUNCEMENT_KEY]: 1 })

    // Bob has it now. Nothing new, nothing sent.
    await act(async () => membersChanged())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).toHaveBeenCalledTimes(1)
  })

  it('sends nothing again in a room that is not encrypted, where everybody could read it', async () => {
    const { session, membersChanged } = await joined(false)
    session.memberships = [ann, me, bob]
    await act(async () => membersChanged())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).not.toHaveBeenCalled()
  })

  it('tries again when sending it failed', async () => {
    const { session, membersChanged } = await joined(true)
    session.updateApplicationData.mockRejectedValueOnce(new Error('offline'))
    session.memberships = [ann, me, bob]
    await act(async () => membersChanged())
    await waitFor(() => expect(session.updateApplicationData).toHaveBeenCalledTimes(2))
    expect(session.updateApplicationData).toHaveBeenLastCalledWith(expect.objectContaining({ [ANNOUNCEMENT_KEY]: 2 }))
  })

  it('sends our membership again when somebody in the room signs in on a new device, before it joins', async () => {
    // The device only looks. It is not in the call, so nobody would send
    // anything for it, and without a membership it can read the call does
    // not exist for it: it offers "Start call" instead of "Join call".
    const { session, devices, devicesUpdated } = await joined(true)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    devices.set('@bob:localhost', ['B', 'NEWPHONE'])
    await act(async () => devicesUpdated(['@bob:localhost']))
    await waitFor(() => expect(session.updateApplicationData).toHaveBeenCalledTimes(1))
    expect(session.updateApplicationData).toHaveBeenCalledWith(expect.objectContaining({ [ANNOUNCEMENT_KEY]: 1 }))

    // That device has it now. Told again, nothing is sent.
    await act(async () => devicesUpdated(['@bob:localhost']))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).toHaveBeenCalledTimes(1)
  })

  it('counts our own new device, too', async () => {
    const { session, devices, devicesUpdated } = await joined(true)
    devices.set('@alice:localhost', ['LAPTOP', 'PHONE'])
    await act(async () => devicesUpdated(['@alice:localhost']))
    await waitFor(() => expect(session.updateApplicationData).toHaveBeenCalledTimes(1))
  })

  it('sends nothing for a device that was there when we joined', async () => {
    const { session, devicesUpdated } = await joined(true)
    await act(async () => devicesUpdated(['@bob:localhost', '@ann:localhost']))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).not.toHaveBeenCalled()
  })

  it('sends nothing for a new device of somebody who is not in the room', async () => {
    const { session, devices, devicesUpdated } = await joined(true)
    devices.set('@carol:localhost', ['C'])
    await act(async () => devicesUpdated(['@carol:localhost']))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).not.toHaveBeenCalled()
  })

  it('sends nothing for a new device in a room that is not encrypted', async () => {
    const { session, devices, devicesUpdated } = await joined(false)
    devices.set('@bob:localhost', ['B', 'NEWPHONE'])
    await act(async () => devicesUpdated(['@bob:localhost']))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).not.toHaveBeenCalled()
  })

  it('owes a new device the membership again when sending it failed', async () => {
    const { session, devices, devicesUpdated } = await joined(true)
    session.updateApplicationData.mockRejectedValueOnce(new Error('offline'))
    devices.set('@bob:localhost', ['B', 'NEWPHONE'])
    await act(async () => devicesUpdated(['@bob:localhost']))
    await waitFor(() => expect(session.updateApplicationData).toHaveBeenCalledTimes(2))
  })

  it('stops listening for new devices when we hang up', async () => {
    const { hook, session, devices, devicesUpdated } = await joined(true)
    await act(async () => {
      await hook.result.current.leaveCall()
    })
    devices.set('@bob:localhost', ['B', 'NEWPHONE'])
    await act(async () => devicesUpdated(['@bob:localhost']))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).not.toHaveBeenCalled()
  })

  it('stops when we hang up', async () => {
    const { hook, session, membersChanged } = await joined(true)
    session.memberships = [ann, me, bob]
    await act(async () => {
      membersChanged()
      await hook.result.current.leaveCall()
    })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(session.updateApplicationData).not.toHaveBeenCalled()
  })
})

// jsdom does not implement secure contexts, so `isSecureContext` is false
// there whatever the page's address. The client refuses to start a call on an
// insecure page — see `useCall` — and that refusal has a test of its own
// below; everywhere else the page has to look like the real thing.
beforeAll(() => {
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
})

describe('useCall', () => {
  it('starts in no call at all', async () => {
    const { hook } = setUp()
    // The open room's memberships are calculated asynchronously; letting that
    // settle first is what keeps the assertion about the hook rather than
    // about timing.
    await act(async () => {})
    expect(hook.result.current.callRoomId).toBeNull()
    expect(hook.result.current.callParticipants).toEqual([])
    expect(hook.result.current.roomCallPeople).toBe(0)
  })

  it('publishes the membership before it has the sound', async () => {
    // The others should see somebody arrive while their audio is still on
    // its way. Doing it the other way round means a call that looks empty
    // for as long as the slowest connection takes.
    const { hook, session, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(session.join).toHaveBeenCalledTimes(1)
    const [identity, transports] = session.join.mock.calls[0]
    expect(identity).toEqual({
      userId: '@alice:localhost',
      deviceId: 'LAPTOP',
      memberId: '@alice:localhost:LAPTOP',
    })
    expect(transports).toEqual([{ type: 'm.livekit', url: 'ws://sfu.test:7880' }])
    expect(media.connects).toEqual([{ url: 'ws://sfu.test:7880', token: 'a-jwt' }])
    expect(hook.result.current.callRoomId).toBe('!room:localhost')
  })

  it('asks for a token for the slot it just joined', async () => {
    const { hook, client } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(client.getLivekitToken).toHaveBeenCalledWith({
      url: 'ws://sfu.test:7880',
      room_id: '!room:localhost',
      slot_id: 'm.call#ROOM',
      member_id: '@alice:localhost:LAPTOP',
    })
  })

  it('says so in plain words when the homeserver offers no media server', async () => {
    const { hook, session, media } = setUp({ transports: [] })
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(hook.result.current.callProblem).toBe('no-transport')
    expect(hook.result.current.callRoomId).toBeNull()
    expect(session.join).not.toHaveBeenCalled()
    expect(media.connects).toEqual([])
  })

  it('leaves the Matrix side again when the token is refused', async () => {
    // Otherwise the room shows somebody in a call they never got into, for
    // as long as the membership takes to expire.
    const { hook, session, media } = setUp({
      token: async () => {
        throw new Error('M_FORBIDDEN')
      },
    })
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(session.join).toHaveBeenCalled()
    expect(session.leave).toHaveBeenCalled()
    expect(media.connects).toEqual([])
    expect(hook.result.current.callRoomId).toBeNull()
    expect(hook.result.current.callProblem).toBe('no-token')
  })

  it('stays in the call when there is no microphone, because listening still counts', async () => {
    const noMicrophone = new FakeCallMedia()
    noMicrophone.failConnect = new CallError('no-microphone')
    const { hook, session } = setUp({ media: noMicrophone })

    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(hook.result.current.callRoomId).toBe('!room:localhost')
    expect(session.leave).not.toHaveBeenCalled()
    expect(hook.result.current.callProblem).toBe('no-microphone')
  })

  it('joins with a fresh pass when the room closed between the pass and the join', async () => {
    // The media server closes an empty room twenty seconds after the last
    // person left. Calling again in that second gets a pass for a room that
    // has just gone; asking again opens it afresh, and nobody hears of it.
    const closing = new FakeCallMedia()
    closing.failNextConnects = [
      new CallError('media-refused', {
        cause: ConnectionError.notAllowed('requested room does not exist', 404),
      }),
    ]
    const { hook, client, session } = setUp({ media: closing })

    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(client.getLivekitToken).toHaveBeenCalledTimes(2)
    expect(closing.connects).toHaveLength(2)
    expect(hook.result.current.callRoomId).toBe('!room:localhost')
    expect(hook.result.current.callProblem).toBeNull()
    expect(session.leave).not.toHaveBeenCalled()
  })

  it('asks for a fresh pass once only, then says the server turned the call away', async () => {
    const refusing = new FakeCallMedia()
    refusing.failConnect = new CallError('media-refused', {
      cause: ConnectionError.notAllowed('requested room does not exist', 404),
    })
    const { hook, client, session } = setUp({ media: refusing })

    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(client.getLivekitToken).toHaveBeenCalledTimes(2)
    expect(refusing.connects).toHaveLength(2)
    expect(hook.result.current.callRoomId).toBeNull()
    expect(session.leave).toHaveBeenCalled()
    expect(hook.result.current.callProblem).toBe('media-refused')
  })

  it('does not try again when the media server gave no answer', async () => {
    const silent = new FakeCallMedia()
    silent.failConnect = new CallError('connection', {
      cause: ConnectionError.serverUnreachable('server was not reachable'),
    })
    const { hook, client } = setUp({ media: silent })

    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(client.getLivekitToken).toHaveBeenCalledTimes(1)
    expect(silent.connects).toHaveLength(1)
    expect(hook.result.current.callProblem).toBe('connection')
  })

  it('gives up the call when the media server cannot be reached at all', async () => {
    const unreachable = new FakeCallMedia()
    unreachable.failConnect = new CallError('connection')
    const { hook, session } = setUp({ media: unreachable })

    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(hook.result.current.callRoomId).toBeNull()
    expect(session.leave).toHaveBeenCalled()
    expect(hook.result.current.callProblem).toBe('connection')

    // And it stays until it is put away: the call bar now shows it on its
    // own, so nothing else will clear it.
    act(() => hook.result.current.dismissCallProblem())
    expect(hook.result.current.callProblem).toBeNull()
  })

  it('tears down both halves when leaving', async () => {
    const { hook, session, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    await act(async () => {
      await hook.result.current.leaveCall()
    })
    expect(media.disconnects).toBeGreaterThan(0)
    expect(session.leave).toHaveBeenCalled()
    expect(hook.result.current.callRoomId).toBeNull()
    expect(hook.result.current.callProblem).toBeNull()
  })

  it('follows what the media connection reports', async () => {
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(hook.result.current.callStatus).toBe('connected')

    act(() => media.emit({ status: 'reconnecting' }))
    await waitFor(() => expect(hook.result.current.callStatus).toBe('reconnecting'))

    act(() => media.emit({ audioBlocked: true }))
    await waitFor(() => expect(hook.result.current.callAudioBlocked).toBe(true))
  })

  it('turns the microphone off and on again', async () => {
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    await act(async () => {
      await hook.result.current.toggleMute()
    })
    expect(media.getState().muted).toBe(true)
    await act(async () => {
      await hook.result.current.toggleMute()
    })
    expect(media.getState().muted).toBe(false)
  })

  it('waits for a channel that has only just been joined', async () => {
    // Joining a channel opens it before the client's store has it, and the
    // effect that watches for a call used to give up at that point: nothing
    // changes the open room afterwards, so the channel you just walked into
    // never showed a call for as long as you stayed in it.
    const { client, session, announceRoom } = fakeClient()
    const rooms = new Map<string, unknown>()
    ;(client as unknown as { getRoom: (id: string) => unknown }).getRoom = (roomId) =>
      rooms.get(roomId)

    // Hoisted, like the ref the provider holds: a fresh object on every
    // render would restart the effect on every render.
    const clientRef = { current: client }
    const media = new FakeCallMedia()
    const hook = renderHook(() =>
      useCall(clientRef, '@alice:localhost', 'LAPTOP', '!room:localhost', { media }),
    )
    await act(async () => {})
    expect(hook.result.current.roomCallPeople).toBe(0)

    // The room arrives, with a call already running in it.
    session.memberships = [
      { userId: '@bob:localhost', deviceId: 'D', memberId: '@bob:localhost:D' },
    ]
    rooms.set('!room:localhost', { roomId: '!room:localhost' })
    await act(async () => {
      announceRoom()
    })
    await waitFor(() => expect(hook.result.current.roomCallPeople).toBe(1))
  })

  it('lets everybody into a call by lowering the one permission, once', async () => {
    // Saying "I am in this call" is a state event, and a channel demands
    // moderator level for those by default — so everybody but its creator is
    // refused, and refused silently. The first person who can change that
    // does, when they start the first call.
    const { hook, client, session } = setUp({
      powerLevels: { state_default: 50, users: { '@alice:localhost': 100 } },
    })
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(client.sendStateEvent).toHaveBeenCalledTimes(1)
    const [, type, content] = (client.sendStateEvent as unknown as { mock: { calls: unknown[][] } })
      .mock.calls[0]
    expect(type).toBe('m.room.power_levels')
    expect(content).toMatchObject({
      state_default: 50,
      users: { '@alice:localhost': 100 },
      events: { 'org.matrix.msc3401.call.member': 0, 'm.rtc.member': 0 },
    })
    expect(session.join).toHaveBeenCalled()
  })

  it('changes nothing when the channel already allows calls', async () => {
    const { hook, client } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(client.sendStateEvent).not.toHaveBeenCalled()
  })

  it('says who to ask when it may not lower the permission itself', async () => {
    const { hook, session } = setUp({
      // An ordinary member: no rank, and no say over the channel's settings.
      powerLevels: { state_default: 50, users_default: 0 },
      mayChangePowerLevels: false,
    })
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(session.join).not.toHaveBeenCalled()
    expect(hook.result.current.callProblem).toBe('not-allowed')
  })

  it('refuses to start on a page the browser does not consider secure', async () => {
    // Over a plain http address that is not localhost — testing from another
    // machine over the network, say — a browser hands out neither a
    // microphone nor `crypto.subtle`. The call would connect and then show an
    // empty room. Saying so first is the only useful thing to do.
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true })
    try {
      const { hook, session, media } = setUp()
      await act(async () => {
        await hook.result.current.joinCall('!room:localhost')
      })
      expect(session.join).not.toHaveBeenCalled()
      expect(media.connects).toEqual([])
      expect(hook.result.current.callProblem).toBe('insecure-page')
    } finally {
      Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
    }
  })

  it('hangs up when the person signs out', async () => {
    const { client } = fakeClient()
    const media = new FakeCallMedia()
    const clientRef = { current: client }
    const hook = renderHook(
      ({ userId }: { userId: string | null }) =>
        useCall(clientRef, userId, 'LAPTOP', '!room:localhost', { media }),
      { initialProps: { userId: '@alice:localhost' as string | null } },
    )
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(media.disconnects).toBe(0)

    hook.rerender({ userId: null })
    await waitFor(() => expect(media.disconnects).toBeGreaterThan(0))
  })

  it('does not keep a failed call\'s reason for whoever signs in next', async () => {
    const { client } = fakeClient()
    const media = new FakeCallMedia()
    media.failConnect = new CallError('connection')
    const clientRef = { current: client }
    const hook = renderHook(
      ({ userId }: { userId: string | null }) =>
        useCall(clientRef, userId, 'LAPTOP', '!room:localhost', { media }),
      { initialProps: { userId: '@alice:localhost' as string | null } },
    )
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    expect(hook.result.current.callProblem).not.toBeNull()

    hook.rerender({ userId: null })
    await waitFor(() => expect(hook.result.current.callProblem).toBeNull())
  })

  it('turns the camera on and off without touching the call', async () => {
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })

    await act(async () => {
      await hook.result.current.toggleCamera()
    })
    expect(hook.result.current.callCameraOn).toBe(true)

    await act(async () => {
      await hook.result.current.toggleCamera()
    })
    expect(hook.result.current.callCameraOn).toBe(false)
    // The connection was never torn down to do it.
    expect(media.disconnects).toBe(0)
    expect(hook.result.current.callRoomId).toBe('!room:localhost')
  })

  it('remembers on this device that the camera is to be blurred', async () => {
    localStorage.clear()
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.toggleBlur()
    })
    expect(media.blurCalls).toEqual([true])
    expect(hook.result.current.callBlurred).toBe(true)
    expect(localStorage.getItem('trapez.call.blur')).toBe('on')

    // The next time the client starts here, the wish is there before any call.
    const again = setUp()
    expect(again.media.blurCalls).toEqual([true])

    await act(async () => {
      await hook.result.current.toggleBlur()
    })
    expect(localStorage.getItem('trapez.call.blur')).toBeNull()
    localStorage.clear()
  })

  it('says so, and forgets the wish, when the blur cannot start', async () => {
    localStorage.setItem('trapez.call.blur', 'on')
    const { hook, media } = setUp()
    await waitFor(() => expect(hook.result.current.callBlurred).toBe(true))
    // Off, then on again, and this time it fails.
    await act(async () => {
      await hook.result.current.toggleBlur()
    })
    media.failBlur = new Error('no WebGL')
    await act(async () => {
      await hook.result.current.toggleBlur()
    })
    expect(hook.result.current.callProblem).toBe('no-blur')
    expect(hook.result.current.callBlurred).toBe(false)
    expect(localStorage.getItem('trapez.call.blur')).toBeNull()
    localStorage.clear()
  })

  it('remembers a machine found too slow to blur, and says so once', async () => {
    localStorage.setItem('trapez.call.blur', 'on')
    const { hook, media } = setUp()
    await waitFor(() => expect(hook.result.current.callBlurred).toBe(true))

    // The watch on the running blur gives up on this machine.
    act(() => media.emit({ blurTooSlow: true, blurAvailable: false, blurred: false, cameraOn: false }))

    expect(hook.result.current.callProblem).toBe('blur-too-slow')
    expect(hook.result.current.callBlurAvailable).toBe(false)
    expect(localStorage.getItem('trapez.call.blur')).toBe('slow')

    // Asked again anyway, the verdict stays: it is not a wish to forget.
    await act(async () => {
      await hook.result.current.toggleBlur()
    })
    expect(localStorage.getItem('trapez.call.blur')).toBe('slow')

    // Started again on this device, the blur is not offered at all.
    const again = setUp()
    expect(again.media.forbidden).toBe(true)
    expect(again.media.blurCalls).toEqual([])
    expect(again.hook.result.current.callBlurAvailable).toBe(false)
    expect(again.hook.result.current.callBlurTooSlow).toBe(true)

    // A new graphics driver later: the verdict can be taken back.
    act(() => again.hook.result.current.retryBlur())
    expect(localStorage.getItem('trapez.call.blur')).toBeNull()
    expect(again.media.forbidden).toBe(false)
    expect(again.hook.result.current.callBlurTooSlow).toBe(false)
    expect(again.hook.result.current.callBlurAvailable).toBe(true)
    localStorage.clear()
  })

  it('remembers on this device, for this account, the microphone and the camera chosen in a call', async () => {
    localStorage.clear()
    const { hook, media } = setUp()
    expect(media.preferred).toEqual({ microphoneId: null, cameraId: null })
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })

    await act(async () => {
      await hook.result.current.selectMicrophone('headset')
    })
    await act(async () => {
      await hook.result.current.selectCamera('usb-camera')
    })

    // The next call in this tab, and the next time the client starts here.
    expect(media.preferred).toEqual({ microphoneId: 'headset', cameraId: 'usb-camera' })
    expect(setUp().media.preferred).toEqual({ microphoneId: 'headset', cameraId: 'usb-camera' })
    // Choosing it does not turn the camera on.
    expect(hook.result.current.callCameraOn).toBe(false)
    localStorage.clear()
  })

  it('keeps each account\'s devices to itself', async () => {
    localStorage.clear()
    const { client } = fakeClient()
    const media = new FakeCallMedia()
    const clientRef = { current: client }
    const hook = renderHook(
      ({ userId }: { userId: string | null }) =>
        useCall(clientRef, userId, 'LAPTOP', '!room:localhost', { media, announceDelayMs: 0 }),
      { initialProps: { userId: '@alice:localhost' as string | null } },
    )
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    await act(async () => {
      await hook.result.current.selectMicrophone('headset')
    })

    hook.rerender({ userId: '@bob:localhost' })
    expect(media.preferred).toEqual({ microphoneId: null, cameraId: null })
    hook.rerender({ userId: null })
    expect(media.preferred).toEqual({ microphoneId: null, cameraId: null })
    hook.rerender({ userId: '@alice:localhost' })
    expect(media.preferred).toEqual({ microphoneId: 'headset', cameraId: null })
    localStorage.clear()
  })

  it('forgets a device when the default is chosen instead', async () => {
    localStorage.clear()
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    await act(async () => {
      await hook.result.current.selectMicrophone('headset')
    })
    await act(async () => {
      await hook.result.current.selectMicrophone('')
    })
    expect(media.preferred).toEqual({ microphoneId: null, cameraId: null })
    expect(Object.keys(localStorage).filter((key) => key.startsWith('trapez.call.devices'))).toEqual([])
  })

  it('does not remember a device it could not switch to', async () => {
    localStorage.clear()
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    media.failSelectDevice = new Error('NotReadableError')

    await act(async () => {
      await hook.result.current.selectCamera('usb-camera')
    })

    expect(hook.result.current.callProblem).toBe('no-camera')
    expect(media.preferred).toEqual({ microphoneId: null, cameraId: null })
    expect(setUp().media.preferred).toEqual({ microphoneId: null, cameraId: null })
  })

  it('stays in the call when the machine turns out to have no camera', async () => {
    // A camera is not what somebody joined for. Losing it has to cost them
    // the picture and nothing else — hanging up would be a far worse answer
    // than carrying on in sound.
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    media.failCamera = new Error('NotFoundError')

    await act(async () => {
      await hook.result.current.toggleCamera()
    })

    expect(hook.result.current.callRoomId).toBe('!room:localhost')
    expect(hook.result.current.callCameraOn).toBe(false)
    expect(hook.result.current.callProblem).toMatch(/camera/i)
    expect(media.disconnects).toBe(0)
  })

  it('says nothing when the person closes the screen picker without choosing', async () => {
    // Opening the picker and then deciding against it is an answer, not a
    // fault. Putting an error in front of somebody for changing their mind
    // is how an interface teaches people to distrust its messages.
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    media.declineScreenShare = true

    await act(async () => {
      await hook.result.current.toggleScreenShare()
    })

    expect(hook.result.current.callSharingScreen).toBe(false)
    expect(hook.result.current.callProblem).toBeNull()
    expect(hook.result.current.callRoomId).toBe('!room:localhost')
  })

  it('stays in the call when the screen cannot be shared at all', async () => {
    const { hook, media } = setUp()
    await act(async () => {
      await hook.result.current.joinCall('!room:localhost')
    })
    media.failScreenShare = new Error('NotSupportedError')

    await act(async () => {
      await hook.result.current.toggleScreenShare()
    })

    expect(hook.result.current.callProblem).toMatch(/screen/i)
    expect(hook.result.current.callRoomId).toBe('!room:localhost')
    expect(media.disconnects).toBe(0)
  })
})

describe('a call ringing', () => {
  /** A notification event as the hook reads it. */
  const notification = (fields: { id?: string; sender?: string; ts?: number } = {}) =>
    ({
      getType: () => 'org.matrix.msc4075.rtc.notification',
      getId: () => fields.id ?? '$ring',
      getSender: () => fields.sender ?? '@anna:localhost',
      getTs: () => fields.ts ?? Date.now(),
      getContent: () => ({}),
    }) as never

  /** The room the ring comes from, as the hook holds it. */
  const ringingRoom = () => ({ roomId: '!call:localhost', on: vi.fn(), off: vi.fn() }) as never

  /**
   * Somebody rings.
   *
   * The session is given a member first, because a ring for a call with
   * nobody in it is one this hook deliberately drops — hanging up before
   * anybody picks up has to stop the ringing.
   */
  function ringUp(
    client: MatrixClient,
    session: { memberships: unknown[] },
    event = notification(),
  ) {
    session.memberships = [
      {
        memberId: '@anna:localhost:PHONE',
        userId: '@anna:localhost',
        deviceId: 'PHONE',
        backendIdentities: [],
        createdTs: () => 1000,
      },
    ]
    const on = vi.mocked((client as unknown as { on: ReturnType<typeof vi.fn> }).on)
    const timeline = on.mock.calls.find(([name]) => name === 'Room.timeline')?.[1] as (
      event: unknown,
      room: unknown,
    ) => void
    act(() => timeline(event, ringingRoom()))
  }

  it('offers a call that rings', async () => {
    acceptsRings(true)
    const { hook, client, session } = setUp()
    ringUp(client, session)
    await waitFor(() => expect(hook.result.current.incomingCall?.callerId).toBe('@anna:localhost'))
    expect(hook.result.current.incomingCall?.roomId).toBe('!call:localhost')
  })

  it('rings for a call in an encrypted room, once the ring has been opened', async () => {
    // The timeline hands the event over still sealed; it says it is a ring
    // only after it has been decrypted. Found on the test instance: a phone
    // never rang for a call in an encrypted conversation.
    acceptsRings(true)
    const { hook, client, session } = setUp()
    let type = 'm.room.encrypted'
    const sealed = {
      getType: () => type,
      getId: () => '$sealed',
      getSender: () => '@anna:localhost',
      getTs: () => Date.now(),
      getContent: () => ({}),
      getRoomId: () => '!call:localhost',
    }
    ringUp(client, session, sealed as never)
    await act(async () => {})
    expect(hook.result.current.incomingCall).toBeUndefined()

    type = 'org.matrix.msc4075.rtc.notification'
    const on = vi.mocked((client as unknown as { on: ReturnType<typeof vi.fn> }).on)
    const decrypted = on.mock.calls.find(([name]) => name === 'Event.decrypted')?.[1] as (event: unknown) => void
    act(() => decrypted(sealed))
    await waitFor(() => expect(hook.result.current.incomingCall?.callerId).toBe('@anna:localhost'))
    expect(hook.result.current.incomingCall?.roomId).toBe('!call:localhost')
  })

  it('stays quiet about an encrypted event that could not be opened', async () => {
    acceptsRings(true)
    const { hook, client, session } = setUp()
    const unreadable = {
      getType: () => 'm.room.encrypted',
      getId: () => '$unreadable',
      getSender: () => '@anna:localhost',
      getTs: () => Date.now(),
      getContent: () => ({}),
      getRoomId: () => '!call:localhost',
    }
    ringUp(client, session, unreadable as never)
    const on = vi.mocked((client as unknown as { on: ReturnType<typeof vi.fn> }).on)
    const decrypted = on.mock.calls.find(([name]) => name === 'Event.decrypted')?.[1] as (event: unknown) => void
    act(() => decrypted(unreadable))
    await act(async () => {})
    expect(hook.result.current.incomingCall).toBeUndefined()
    expect(parseCallNotificationContent).not.toHaveBeenCalledWith(unreadable, expect.anything())
  })

  it('stays quiet about a ring into a call somebody else was already in', async () => {
    // Somebody joining, not somebody calling: their device could not see the
    // call had begun. The SDK would ring; the room knows better.
    acceptsRings(true)
    const { hook, client, session } = setUp()
    const fredWasThere = {
      getType: () => 'm.rtc.member',
      getId: () => '$fred',
      getSender: () => '@fred:localhost',
      getTs: () => Date.now() - 120_000,
      getContent: () => ({ slot_id: 'm.call#ROOM', member: { id: '@fred:localhost:LAPTOP', membership: 'join' } }),
    }
    const room = { ...(ringingRoom() as object), getLiveTimeline: () => ({ getEvents: () => [fredWasThere] }) }
    session.memberships = [aMember('@anna:localhost', 'PHONE')]
    const on = vi.mocked((client as unknown as { on: ReturnType<typeof vi.fn> }).on)
    const timeline = on.mock.calls.find(([name]) => name === 'Room.timeline')?.[1] as (event: unknown, room: unknown) => void
    act(() => timeline(notification(), room))
    await act(async () => {})
    expect(hook.result.current.incomingCall).toBeUndefined()
  })

  it('stays quiet about a ring the rules turn down', async () => {
    // Already in the call, already declined, expired, somebody else's — the
    // SDK says no in all of them, and no is no.
    acceptsRings(false)
    const { hook, client, session } = setUp()
    ringUp(client, session)
    await act(async () => {})
    expect(hook.result.current.incomingCall).toBeUndefined()
  })

  it('rings once for a notification that arrives twice', async () => {
    // It can come down the timeline and again as a sticky event.
    acceptsRings(true)
    const { hook, client, session } = setUp()
    ringUp(client, session)
    await waitFor(() => expect(hook.result.current.incomingCall).toBeDefined())
    const first = hook.result.current.incomingCall
    ringUp(client, session)
    await act(async () => {})
    expect(hook.result.current.incomingCall).toBe(first)
  })

  it('joins the call when the ring is answered, and stops ringing', async () => {
    acceptsRings(true)
    const { hook, client, session } = setUp()
    ringUp(client, session)
    await waitFor(() => expect(hook.result.current.incomingCall).toBeDefined())

    await act(async () => {
      await hook.result.current.answerCall()
    })
    expect(session.join).toHaveBeenCalled()
    expect(hook.result.current.callRoomId).toBe('!call:localhost')
    expect(hook.result.current.incomingCall).toBeUndefined()
  })

  it('tells the caller when the ring is declined, and stops ringing', async () => {
    acceptsRings(true)
    const { hook, client, session } = setUp()
    ringUp(client, session)
    await waitFor(() => expect(hook.result.current.incomingCall).toBeDefined())

    await act(async () => {
      await hook.result.current.declineCall()
    })
    const decline = (client as unknown as { sendRtcDecline: ReturnType<typeof vi.fn> })
      .sendRtcDecline
    expect(decline).toHaveBeenCalledWith('!call:localhost', '$ring')
    expect(hook.result.current.incomingCall).toBeUndefined()
    // Saying no does not join anything.
    expect(session.join).not.toHaveBeenCalled()
  })

  it('does not ring again for a call that was joined from the channel and then left', async () => {
    // Found in the browser: the ring was only hidden while we were in the
    // call, so hanging up brought it straight back — and hanging up is the
    // one thing that is supposed to stop a call bothering you.
    acceptsRings(true)
    const { hook, client, session } = setUp()
    ringUp(client, session)
    await waitFor(() => expect(hook.result.current.incomingCall).toBeDefined())

    // Joined by pressing Join in the channel, not by answering the ring.
    await act(async () => {
      await hook.result.current.joinCall('!call:localhost')
    })
    await act(async () => {
      await hook.result.current.leaveCall()
    })
    expect(hook.result.current.callRoomId).toBeNull()
    expect(hook.result.current.incomingCall).toBeUndefined()
  })

  it('stops ringing by itself once the ring runs out', async () => {
    vi.useFakeTimers()
    try {
      acceptsRings(true)
      const { hook, client, session } = setUp()
      ringUp(client, session)
      await act(async () => {})
      expect(hook.result.current.incomingCall).toBeDefined()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(61_000)
      })
      expect(hook.result.current.incomingCall).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers the ring that has been waiting longest when two come in', async () => {
    acceptsRings(true)
    const { hook, client, session } = setUp()
    ringUp(client, session, notification({ id: '$early', sender: '@anna:localhost' }))
    await waitFor(() => expect(hook.result.current.incomingCall).toBeDefined())
    ringUp(client, session, notification({ id: '$late', sender: '@bob:localhost' }))
    await act(async () => {})
    expect(hook.result.current.incomingCall?.callerId).toBe('@anna:localhost')
  })
})
