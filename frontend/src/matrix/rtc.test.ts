import { describe, expect, it } from 'vitest'
import type { CallMembership, MatrixRTCSession, Transport } from 'matrix-js-sdk/lib/matrixrtc'
import { MatrixRTCSessionEvent } from 'matrix-js-sdk/lib/matrixrtc'
import { mediaPresence } from '../test/fakeCallMedia'
import {
  CALL_EVENT_TYPES,
  CallError,
  JOINED_AT_KEY,
  announcementFor,
  devicesNotReached,
  joinedAtOf,
  canJoinCalls,
  explainCallProblem,
  includesSelf,
  livekitUrlFrom,
  memberIdFor,
  membersMayJoinCalls,
  onCamera,
  screenArrangement,
  TILE_LIMIT,
  participantsFrom,
  peopleInCall,
  nextRingExpiry,
  powerLevelsAllowingCalls,
  ringToAnswer,
  screenShareIn,
  speakerToShow,
  withRing,
  withoutRing,
  type CallProblem,
  type CallParticipant,
  type IncomingCall,
  type MediaPresence,
  callEncryptionOf,
  keySourceFrom,
} from './rtc'

/**
 * A membership as this module reads it: a handful of getters, no event behind
 * it. Building a real `CallMembership` would mean building a real Matrix
 * event, and none of the fields this module never touches would be any
 * truer for it.
 */
function fakeMembership(fields: {
  userId: string
  deviceId: string
  joinedTs?: number
  identities?: string[]
  memberId?: string
  /** What the membership's application data says, as the SDK reads it back. */
  application?: Record<string, unknown>
}): CallMembership {
  const memberId = fields.memberId ?? `${fields.userId}:${fields.deviceId}`
  return {
    userId: fields.userId,
    deviceId: fields.deviceId,
    memberId,
    backendIdentities: fields.identities ?? [memberId],
    rtcBackendIdentity: fields.identities?.[0] ?? memberId,
    createdTs: () => fields.joinedTs ?? 1000,
    applicationData: { type: 'm.call', ...fields.application },
  } as unknown as CallMembership
}

const me = { userId: '@alice:localhost', deviceId: 'LAPTOP' }

describe('livekitUrlFrom', () => {
  it('takes the WebSocket address of the stable LiveKit transport', () => {
    const transports: Transport[] = [{ type: 'm.livekit', url: 'wss://sfu.example.org' }]
    expect(livekitUrlFrom(transports)).toBe('wss://sfu.example.org')
  })

  it('prefers the stable transport over the older one', () => {
    const transports: Transport[] = [
      { type: 'livekit', url: 'wss://old.example.org' },
      { type: 'm.livekit', url: 'wss://new.example.org' },
    ]
    expect(livekitUrlFrom(transports)).toBe('wss://new.example.org')
  })

  it('refuses a transport that only names the token service', () => {
    // The shape MSC4195 moved away from: it tells the client where to ask for
    // a token and leaves it to find the media server itself. This client never
    // spoke it, and silently treating it as usable would fail later and
    // further away.
    const transports: Transport[] = [
      { type: 'livekit', livekit_service_url: 'https://jwt.example.org' },
    ]
    expect(() => livekitUrlFrom(transports)).toThrow(CallError)
    expect(() => livekitUrlFrom(transports)).toThrow(/no-transport/)
  })

  it('refuses an empty list', () => {
    expect(() => livekitUrlFrom([])).toThrow(CallError)
  })

  it('refuses a transport of a kind it does not speak', () => {
    expect(() => livekitUrlFrom([{ type: 'm.something-else', url: 'wss://x' }])).toThrow(CallError)
  })
})

describe('memberIdFor', () => {
  it('carries the device, because one person can be in a call twice', () => {
    expect(memberIdFor('@alice:localhost', 'LAPTOP')).toBe('@alice:localhost:LAPTOP')
    expect(memberIdFor('@alice:localhost', 'PHONE')).not.toBe(
      memberIdFor('@alice:localhost', 'LAPTOP'),
    )
  })
})

describe('joinedAtOf', () => {
  it('reads the join time the membership carries, not when it was sent', () => {
    // Sent again for a latecomer a minute later, the membership is a new
    // event; the person in it joined when they joined.
    const resent = fakeMembership({
      userId: '@bob:localhost',
      deviceId: 'D',
      joinedTs: 61_000,
      application: { [JOINED_AT_KEY]: 1_000 },
    })
    expect(joinedAtOf(resent)).toBe(1_000)
  })

  it('falls back to when it was sent, for a membership from another client', () => {
    expect(joinedAtOf(fakeMembership({ userId: '@bob:localhost', deviceId: 'D', joinedTs: 5_000 }))).toBe(5_000)
    expect(
      joinedAtOf(fakeMembership({ userId: '@bob:localhost', deviceId: 'D', joinedTs: 5_000, application: { [JOINED_AT_KEY]: 'soon' } })),
    ).toBe(5_000)
  })
})

describe('announcementFor', () => {
  const ann = fakeMembership({ userId: '@ann:localhost', deviceId: 'A' })
  const bob = fakeMembership({ userId: '@bob:localhost', deviceId: 'B' })
  const mine = fakeMembership({ userId: '@alice:localhost', deviceId: 'LAPTOP' })
  const alsoMine = fakeMembership({ userId: '@alice:localhost', deviceId: 'PHONE' })

  it('names everybody in the call whom the last sending did not reach', () => {
    expect(announcementFor([mine, ann, bob], me, new Set(['@ann:localhost:A']))).toEqual(['@bob:localhost:B'])
  })

  it('names nobody when the last sending reached everybody', () => {
    expect(announcementFor([mine, ann], me, new Set(['@ann:localhost:A']))).toEqual([])
  })

  it('leaves this device out, and counts the same person on another device', () => {
    // A phone signed in after the laptop joined cannot read the laptop's
    // membership any better than a stranger's device can.
    expect(announcementFor([mine, alsoMine], me, new Set())).toEqual(['@alice:localhost:PHONE'])
  })
})

describe('devicesNotReached', () => {
  const devices = new Map([
    ['@bob:localhost', ['B', 'NEWPHONE']],
    ['@ann:localhost', ['A']],
  ])

  it('names the devices that have appeared since the last sending', () => {
    expect(devicesNotReached(new Set(['@bob:localhost|B', '@ann:localhost|A']), devices)).toEqual([
      '@bob:localhost|NEWPHONE',
    ])
  })

  it('names nothing when every device was there at the last sending', () => {
    expect(
      devicesNotReached(new Set(['@bob:localhost|B', '@bob:localhost|NEWPHONE', '@ann:localhost|A']), devices),
    ).toEqual([])
  })

  it('keeps one person apart from another whose device has the same name', () => {
    // Device ids are chosen by each account, not by the server as a whole.
    expect(devicesNotReached(new Set(['@ann:localhost|B']), new Map([['@bob:localhost', ['B']]]))).toEqual([
      '@bob:localhost|B',
    ])
  })
})

describe('participantsFrom', () => {
  const media = new Map<string, MediaPresence>()

  it('is empty when nobody is in the call', () => {
    expect(participantsFrom([], me, media)).toEqual([])
  })

  it('marks this device as ours and nobody else', () => {
    const participants = participantsFrom(
      [
        fakeMembership({ userId: '@alice:localhost', deviceId: 'LAPTOP' }),
        fakeMembership({ userId: '@alice:localhost', deviceId: 'PHONE' }),
        fakeMembership({ userId: '@bob:localhost', deviceId: 'LAPTOP' }),
      ],
      me,
      media,
    )
    expect(participants.map((p) => p.isSelf)).toEqual([true, false, false])
  })

  it('keeps somebody in their place when their membership is sent again', () => {
    const participants = participantsFrom(
      [
        fakeMembership({ userId: '@bob:localhost', deviceId: 'D', joinedTs: 2000 }),
        fakeMembership({ userId: '@carol:localhost', deviceId: 'D', joinedTs: 9000, application: { [JOINED_AT_KEY]: 1000 } }),
      ],
      me,
      media,
    )
    expect(participants.map((p) => p.userId)).toEqual(['@carol:localhost', '@bob:localhost'])
  })

  it('orders by the time people joined, so the list does not reshuffle', () => {
    const participants = participantsFrom(
      [
        fakeMembership({ userId: '@carol:localhost', deviceId: 'D', joinedTs: 3000 }),
        fakeMembership({ userId: '@alice:localhost', deviceId: 'LAPTOP', joinedTs: 1000 }),
        fakeMembership({ userId: '@bob:localhost', deviceId: 'D', joinedTs: 2000 }),
      ],
      me,
      media,
    )
    expect(participants.map((p) => p.userId)).toEqual([
      '@alice:localhost',
      '@bob:localhost',
      '@carol:localhost',
    ])
  })

  it('breaks a tie by member id rather than by chance', () => {
    const sameMoment = { joinedTs: 1000 }
    const participants = participantsFrom(
      [
        fakeMembership({ userId: '@zoe:localhost', deviceId: 'D', ...sameMoment }),
        fakeMembership({ userId: '@adam:localhost', deviceId: 'D', ...sameMoment }),
      ],
      me,
      media,
    )
    expect(participants.map((p) => p.userId)).toEqual(['@adam:localhost', '@zoe:localhost'])
  })

  it('attaches what the media server says about a member', () => {
    const present = new Map<string, MediaPresence>([
      ['@bob:localhost:D', mediaPresence({ speaking: true })],
    ])
    const participants = participantsFrom(
      [fakeMembership({ userId: '@bob:localhost', deviceId: 'D' })],
      me,
      present,
    )
    expect(participants[0].media).toEqual(mediaPresence({ speaking: true }))
  })

  it('finds a member whichever of their identities the media server used', () => {
    // A membership can carry more than one identity while the format changes.
    // Either one is the same person, and matching only the first would leave
    // them silently unheard.
    const present = new Map<string, MediaPresence>([['second', mediaPresence({ muted: true })]])
    const participants = participantsFrom(
      [
        fakeMembership({
          userId: '@bob:localhost',
          deviceId: 'D',
          identities: ['first', 'second'],
        }),
      ],
      me,
      present,
    )
    expect(participants[0].media).toEqual(mediaPresence({ muted: true }))
  })

  it('keeps a member the media server has not seen yet, without media', () => {
    // Matrix and LiveKit arrive over different connections. Dropping the
    // member until both agree would make people flicker in and out of the
    // list as they join.
    const participants = participantsFrom(
      [fakeMembership({ userId: '@bob:localhost', deviceId: 'D' })],
      me,
      media,
    )
    expect(participants).toHaveLength(1)
    expect(participants[0].media).toBeUndefined()
  })
})

describe('peopleInCall', () => {
  it('counts a person once however many devices they brought', () => {
    const memberships = [
      fakeMembership({ userId: '@alice:localhost', deviceId: 'LAPTOP' }),
      fakeMembership({ userId: '@alice:localhost', deviceId: 'PHONE' }),
      fakeMembership({ userId: '@bob:localhost', deviceId: 'LAPTOP' }),
    ]
    expect(peopleInCall(memberships)).toBe(2)
  })

  it('is zero when the call is over', () => {
    expect(peopleInCall([])).toBe(0)
  })
})

describe('includesSelf', () => {
  it('is true only for this device', () => {
    const fromPhone = [fakeMembership({ userId: '@alice:localhost', deviceId: 'PHONE' })]
    expect(includesSelf(fromPhone, me)).toBe(false)
    expect(includesSelf(fromPhone, { ...me, deviceId: 'PHONE' })).toBe(true)
  })
})

describe('explainCallProblem', () => {
  it('says something a person can act on for every problem', () => {
    const problems = [
      'no-rtc-support',
      'no-transport',
      'no-token',
      'no-microphone',
      'connection',
      'room-not-ready',
      'insecure-page',
    ] as const
    // If a problem is added without a sentence, this stops compiling.
    const covered: Record<CallProblem, true> = Object.fromEntries(
      problems.map((problem) => [problem, true]),
    ) as Record<CallProblem, true>
    expect(Object.keys(covered)).toHaveLength(problems.length)
    for (const problem of problems) {
      const text = explainCallProblem(problem)
      expect(text.length).toBeGreaterThan(20)
      // No error codes and no jargon leaking into the interface.
      expect(text).not.toMatch(/M_[A-Z_]+|MSC\d+|LiveKit/)
    }
  })
})

describe('what a room has to allow', () => {
  it('sees that a fresh channel does not let its members into calls', () => {
    // A channel as Synapse makes one: state events need moderator level, and
    // everybody invited into it has none. This is the default, and it is why
    // the client has to do anything about it at all.
    expect(membersMayJoinCalls({ state_default: 50, users_default: 0 })).toBe(false)
  })

  it('sees that a channel which was fixed once does not need fixing again', () => {
    const allowed = {
      state_default: 50,
      users_default: 0,
      events: {
        'org.matrix.msc3401.call.member': 0,
        'm.rtc.member': 0,
        'org.matrix.msc4143.rtc.slot': 0,
      },
    }
    expect(membersMayJoinCalls(allowed)).toBe(true)
    expect(powerLevelsAllowingCalls(allowed)).toBeNull()
  })

  it('lowers only the call permission and leaves everything else alone', () => {
    const before = {
      users: { '@alice:example.org': 100 },
      users_default: 0,
      state_default: 50,
      events_default: 0,
      redact: 50,
      events: { 'm.room.name': 100 },
    }
    expect(powerLevelsAllowingCalls(before)).toEqual({
      ...before,
      events: {
        'm.room.name': 100,
        'org.matrix.msc3401.call.member': 0,
        'm.rtc.member': 0,
        'org.matrix.msc4143.rtc.slot': 0,
      },
    })
  })

  it('covers every event a call needs, under both names membership goes by', () => {
    // The format is changing. A room told about only one of them would stop
    // allowing calls the day the client switches, and nobody would connect
    // the two events. The slot is here for a different reason: without it
    // nobody but the channel's creator can open a call at all.
    const fixed = powerLevelsAllowingCalls({ state_default: 50 })
    for (const type of CALL_EVENT_TYPES) {
      expect(fixed?.events?.[type]).toBe(0)
    }
  })

  it('does not call a channel open when only the memberships are', () => {
    // Everybody may say they are in a call, nobody may open one. That is a
    // channel where the second person to try gets in and the first does not.
    expect(
      membersMayJoinCalls({
        state_default: 50,
        users_default: 0,
        events: { 'org.matrix.msc3401.call.member': 0, 'm.rtc.member': 0 },
      }),
    ).toBe(false)
  })

  it('does not undo a room that deliberately allows calls at some level', () => {
    // Somebody set it to 25 on purpose. Members at 25 can call; the room is
    // not broken, and rewriting it to 0 would overrule a decision.
    expect(
      membersMayJoinCalls({
        state_default: 50,
        users_default: 25,
        events: {
          'org.matrix.msc3401.call.member': 25,
          'm.rtc.member': 25,
          'org.matrix.msc4143.rtc.slot': 25,
        },
      }),
    ).toBe(true)
  })

  it('knows whether one particular person may be in a call', () => {
    const levels = { state_default: 50, users_default: 0, users: { '@mod:example.org': 50 } }
    expect(canJoinCalls(levels, '@mod:example.org')).toBe(true)
    expect(canJoinCalls(levels, '@someone:example.org')).toBe(false)
    // A room's creator outranks whatever the room says.
    expect(canJoinCalls(levels, '@maker:example.org', ['@maker:example.org'])).toBe(true)
  })
})

describe('who belongs on the stage', () => {
  const someone = (
    name: string,
    media: Partial<MediaPresence> = {},
  ): CallParticipant => ({
    memberId: `@${name}:x:D`,
    userId: `@${name}:x`,
    deviceId: 'D',
    isSelf: false,
    joinedTs: 1,
    media: { muted: false, encrypted: true, speaking: false, camera: true, sharing: false, ...media },
    mediaIdentity: `@${name}:x:D`,
  })

  it('finds the one person showing a screen', () => {
    const people = [someone('a'), someone('b', { sharing: true }), someone('c')]
    expect(screenShareIn(people)?.userId).toBe('@b:x')
  })

  it('settles on one screen when two people share at once', () => {
    // Possible, and useless to everybody. Picking by join order means the
    // choice does not flicker between the two of them.
    const people = [someone('a', { sharing: true }), someone('b', { sharing: true })]
    expect(screenShareIn(people)?.userId).toBe('@a:x')
  })

  it('leaves out a camera whose picture cannot be fetched', () => {
    // Matrix says the camera is on; the media server has not placed them.
    // There is nothing to draw, so there should be no tile.
    const unplaced = { ...someone('ghost'), mediaIdentity: undefined }
    expect(onCamera([someone('a'), unplaced]).map((p) => p.userId)).toEqual(['@a:x'])
  })

  it('gives the stage to whoever is talking', () => {
    const people = [someone('a'), someone('b', { speaking: true })]
    expect(speakerToShow(people, null)?.userId).toBe('@b:x')
  })

  it('leaves the stage where it is while nobody is talking', () => {
    // This is the whole point of the rule. Handing the stage to whoever is
    // loudest at this instant makes it jump on every "mhm", and a silence
    // is not a reason to look at somebody else.
    const people = [someone('a'), someone('b')]
    expect(speakerToShow(people, '@b:x:D')?.userId).toBe('@b:x')
  })

  it('does not take the stage away from somebody mid-sentence', () => {
    // Two people talking at once: the one who already has it keeps it, so a
    // conversation does not swing back and forth between them.
    const people = [someone('a', { speaking: true }), someone('b', { speaking: true })]
    expect(speakerToShow(people, '@b:x:D')?.userId).toBe('@b:x')
  })

  it('moves on when the person holding the stage turns their camera off', () => {
    const people = [someone('a'), someone('b', { camera: false })]
    expect(speakerToShow(people, '@b:x:D')?.userId).toBe('@a:x')
  })

  it('has nobody to show when no camera is on', () => {
    expect(speakerToShow([someone('a', { camera: false })], null)).toBeUndefined()
    expect(speakerToShow([], null)).toBeUndefined()
  })
})

describe('how the pictures fill a phone', () => {
  const someone = (
    name: string,
    fields: Omit<Partial<CallParticipant>, 'media'> & { media?: Partial<MediaPresence> } = {},
  ): CallParticipant => ({
    memberId: `@${name}:x:D`,
    userId: `@${name}:x`,
    deviceId: 'D',
    isSelf: false,
    joinedTs: 1,
    mediaIdentity: `@${name}:x:D`,
    ...fields,
    media: { muted: false, encrypted: true, speaking: false, camera: true, sharing: false, ...fields.media },
  })
  const me = someone('me', { isSelf: true })
  const names = (people: CallParticipant[]) => people.map((person) => person.userId)

  it('fills the screen with the one person you are talking to, and puts you in the corner', () => {
    const arranged = screenArrangement([me, someone('fred')], null)
    expect(arranged.main?.participant.userId).toBe('@fred:x')
    expect(arranged.main?.source).toBe('camera')
    expect(names(arranged.corner)).toEqual(['@me:x'])
    expect(arranged.shared).toEqual([])
  })

  it('fills it with a shared screen, and puts every camera in the corner', () => {
    const arranged = screenArrangement([me, someone('fred', { media: { sharing: true } })], null)
    expect(arranged.main).toEqual({ participant: expect.objectContaining({ userId: '@fred:x' }), source: 'screen' })
    expect(names(arranged.corner)).toEqual(['@me:x', '@fred:x'])
  })

  it('shows you to yourself while nobody else is on camera', () => {
    const arranged = screenArrangement([me, someone('fred', { media: { camera: false } })], null)
    expect(arranged.main?.participant.userId).toBe('@me:x')
    expect(arranged.corner).toEqual([])
  })

  it('shows nothing when no camera is on', () => {
    expect(screenArrangement([someone('fred', { media: { camera: false } })], null)).toEqual({ shared: [], corner: [] })
  })

  it('lets several others share the screen equally', () => {
    const arranged = screenArrangement([me, someone('a'), someone('b'), someone('c')], null)
    expect(arranged.main).toBeUndefined()
    expect(names(arranged.shared)).toEqual(['@a:x', '@b:x', '@c:x'])
    expect(names(arranged.corner)).toEqual(['@me:x'])
  })

  it('gives the screen to whoever speaks once there are too many to share it', () => {
    const crowd = Array.from({ length: TILE_LIMIT + 1 }, (_, i) => someone(`p${i}`, { media: { speaking: i === 3 } }))
    const arranged = screenArrangement([me, ...crowd], null)
    expect(arranged.main?.participant.userId).toBe('@p3:x')
    expect(arranged.corner).toHaveLength(TILE_LIMIT + 1)
    expect(names(arranged.corner)).not.toContain('@p3:x')
  })
})

describe('a call ringing', () => {
  const ring = (fields: Partial<IncomingCall> = {}): IncomingCall => ({
    roomId: '!room:example.org',
    notificationId: '$ring1',
    callerId: '@anna:example.org',
    expiresAt: 2_000,
    intent: 'm.audio',
    ...fields,
  })

  it('offers the one that has been waiting longest', () => {
    // Not the newest. Somebody twenty seconds into a ring should not be
    // pushed aside by somebody one second in — and a ring that jumps to the
    // newest call is a ring that gets answered by accident.
    const early = ring({ notificationId: '$early', expiresAt: 2_000 })
    const late = ring({ notificationId: '$late', expiresAt: 5_000 })
    expect(ringToAnswer([late, early])?.notificationId).toBe('$early')
  })

  it('offers nothing when nothing is ringing', () => {
    expect(ringToAnswer([])).toBeUndefined()
  })

  it('does not reorder the list it was handed', () => {
    // It is read straight out of React state, and sorting in place would be
    // changing state behind React's back.
    const rings = [ring({ notificationId: '$late', expiresAt: 5_000 }), ring({ notificationId: '$early' })]
    ringToAnswer(rings)
    expect(rings[0].notificationId).toBe('$late')
  })

  it('rings once for a notification that arrives twice', () => {
    // It can reach us down the timeline and again as a sticky event. Ringing
    // twice for one call would be worse than missing it.
    const once = withRing([], ring())
    expect(withRing(once, ring())).toBe(once)
    expect(once).toHaveLength(1)
  })

  it('tells two calls apart', () => {
    const both = withRing(withRing([], ring()), ring({ notificationId: '$ring2' }))
    expect(both).toHaveLength(2)
  })

  it('takes a ring away by notification, and leaves the list alone otherwise', () => {
    const rings = withRing([], ring())
    expect(withoutRing(rings, '$ring1')).toHaveLength(0)
    // Same array back: a state updater must not re-render for a ring that
    // was never there.
    expect(withoutRing(rings, '$other')).toBe(rings)
  })

  it('asks to be woken at the soonest expiry', () => {
    const rings = [ring({ notificationId: '$a', expiresAt: 9_000 }), ring({ notificationId: '$b', expiresAt: 3_000 })]
    expect(nextRingExpiry(rings, 1_000)).toBe(3_000)
  })

  it('ignores expiries that have already passed when choosing the moment', () => {
    // Otherwise the timer is set for the past, fires at once, finds the same
    // spent ring, and sets itself again — forever.
    const rings = [ring({ notificationId: '$gone', expiresAt: 500 }), ring({ notificationId: '$live', expiresAt: 4_000 })]
    expect(nextRingExpiry(rings, 1_000)).toBe(4_000)
  })

  it('asks for no timer when nothing is left to expire', () => {
    expect(nextRingExpiry([], 1_000)).toBeUndefined()
    expect(nextRingExpiry([ring({ expiresAt: 500 })], 1_000)).toBeUndefined()
  })
})

describe('the keys of an encrypted call', () => {
  // The SDK as far as the key source sees it: it says each key as an event,
  // and says all of them again when asked.
  type Key = [Uint8Array<ArrayBuffer>, number, unknown, string]
  function aSession() {
    const listeners = new Set<(...key: Key) => void>()
    const held: Key[] = []
    const say = (key: Key) => listeners.forEach((listener) => listener(...key))
    const session = {
      on: (event: string, listener: (...key: Key) => void) => {
        if (event === MatrixRTCSessionEvent.EncryptionKeyChanged) listeners.add(listener)
      },
      off: (_event: string, listener: (...key: Key) => void) => listeners.delete(listener),
      reemitEncryptionKeys: () => held.forEach(say),
    }
    const arrives = (bytes: number[], index: number, identity: string) => {
      const key: Key = [new Uint8Array(bytes), index, {}, identity]
      held.push(key)
      say(key)
    }
    return { session: session as unknown as MatrixRTCSession, arrives }
  }

  it('hands over the keys that arrived before anybody listened, and those that come after', () => {
    const { session, arrives } = aSession()
    // Our own key is made when we join, before the media connection exists.
    arrives([1, 2, 3], 0, 'me')

    const seen: [number[], number, string][] = []
    keySourceFrom(session).follow((key, index, identity) => seen.push([[...key], index, identity]))
    expect(seen).toEqual([[[1, 2, 3], 0, 'me']])

    arrives([4, 5], 1, 'ann')
    expect(seen).toEqual([
      [[1, 2, 3], 0, 'me'],
      [[4, 5], 1, 'ann'],
    ])
  })

  it('stops handing keys over once told to', () => {
    const { session, arrives } = aSession()
    const seen: string[] = []
    const stop = keySourceFrom(session).follow((_key, _index, identity) => seen.push(identity))
    stop()
    arrives([9], 0, 'ann')
    expect(seen).toEqual([])
  })
})

describe('how far a call is encrypted', () => {
  it('says nothing about a call in a channel that is not encrypted', () => {
    expect(callEncryptionOf(false, [mediaPresence({ encrypted: false })])).toBe('none')
  })

  it('calls an encrypted call encrypted only while everybody in it sends encrypted', () => {
    expect(callEncryptionOf(true, [mediaPresence(), mediaPresence()])).toBe('everybody')
    // Another client, which does not encrypt, joined: the media server can
    // hear that person, and the bar must not say otherwise.
    expect(callEncryptionOf(true, [mediaPresence(), mediaPresence({ encrypted: false })])).toBe('not-everybody')
  })
})
