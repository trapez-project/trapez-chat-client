import { t } from '@lingui/core/macro'
import type { CallMembership, MatrixRTCSession, Transport } from 'matrix-js-sdk/lib/matrixrtc'
import { MatrixRTCSessionEvent, selectLivekitTransport } from 'matrix-js-sdk/lib/matrixrtc'
import { powerLevelOf } from './powerLevels'
import type { PowerLevels } from './powerLevels'

/**
 * Who is in a call, and how to reach the server that carries it.
 *
 * Matrix says who is in a call — one `m.rtc.member` event per device — and
 * LiveKit carries the audio. This module is the Matrix half: picking the
 * server, naming ourselves to it, and turning memberships into the list a
 * person sees. It holds no connection and touches no microphone; that is
 * `callMedia.ts`, which is the half that needs a browser.
 *
 * **Why this is in the client and not in `@trapez-project/matrix-core`.** It
 * could move there — nothing here needs a DOM. It stays until the shape of a
 * call has settled, because the archivar has no use for it yet and a library
 * API that changes every week is worse than one repository too few.
 *
 * See [doc/calls.md](../../../doc/calls.md).
 */

/**
 * What went wrong, in terms a person can act on.
 *
 * The homeserver and LiveKit both answer in error codes, and a code in the
 * interface is a dead end for whoever reads it. Every failure this client can
 * see is mapped onto one of these, and `explainCallProblem` says it in words.
 */
export type CallProblem =
  | 'no-rtc-support'
  | 'no-transport'
  | 'no-token'
  | 'no-microphone'
  | 'no-camera'
  | 'no-blur'
  | 'blur-too-slow'
  | 'no-screen'
  | 'connection'
  | 'media-refused'
  | 'room-not-ready'
  | 'insecure-page'
  | 'not-allowed'
  | 'cannot-encrypt'

/** A failure with a cause the interface can explain. */
export class CallError extends Error {
  readonly problem: CallProblem
  /**
   * What the library or the homeserver actually said.
   *
   * Declared here rather than inherited: `Error.cause` is ES2022 and this
   * project's TypeScript library target predates it. Keeping the original
   * failure is worth a field of our own — without it, "connection" is all
   * anybody ever learns from a console.
   */
  readonly cause?: unknown

  constructor(problem: CallProblem, options?: { cause?: unknown }) {
    super(`Call failed: ${problem}`)
    this.name = 'CallError'
    this.problem = problem
    this.cause = options?.cause
  }
}

/**
 * What to put in front of the person when a call will not start.
 *
 * Called where the problem is shown, not where it happens, so it comes out in
 * the language the page is in at that moment: the call keeps the code, not the
 * sentence.
 */
export function explainCallProblem(problem: CallProblem): string {
  switch (problem) {
    case 'no-rtc-support':
      return t`This server does not offer calls yet. Ask whoever runs it to turn them on.`
    case 'no-transport':
      return t`This server offers calls but has no media server configured, so there is nowhere to call.`
    case 'no-token':
      return t`The server would not let you into this call. You may no longer be a member of this channel.`
    case 'no-microphone':
      return t`No microphone was available. Check that the browser is allowed to use one, and that nothing else has it.`
    case 'no-camera':
      return t`No camera was available. Check that the browser is allowed to use one, and that nothing else has it. The call carries on in sound only.`
    case 'no-blur':
      return t`The background could not be blurred on this device, so the blur is off now. A camera that was off stayed off, and nothing went out unblurred; one that was on carries on as it was.`
    case 'blur-too-slow':
      return t`This device is too slow to blur the background: with the blur on, the call stopped responding. The camera is off now, and the blur is no longer offered on this device. Turn the camera on to be seen without it.`
    case 'no-screen':
      return t`The screen could not be shared. Check that the browser is allowed to record the screen. The call carries on without it.`
    case 'connection':
      return t`The media server could not be reached from this device, so the call could not start. If it keeps failing here while others can join, tell whoever runs the server which device and which network this was.`
    case 'media-refused':
      return t`The media server answered but did not let this call start. Try again in a moment. If it keeps failing, tell whoever runs the server: this device reaches it, so the network is not the cause.`
    case 'room-not-ready':
      return t`This channel is still loading. Try again in a moment.`
    case 'not-allowed':
      return t`This channel does not allow calls yet, and you are not allowed to change that. Ask somebody who can manage the channel to start a call once.`
    case 'cannot-encrypt':
      return t`Calls in this channel are end-to-end encrypted, and this browser cannot encrypt one. Open Trapez in a current version of Chrome, Edge, Firefox or Safari to join.`
    case 'insecure-page':
      return t`Calls need a secure connection. Open Trapez over https, or over the address localhost on this machine — over a plain address a browser gives out neither a microphone nor the means to identify who is in the call.`
  }
}

/**
 * The address of the media server to call through.
 *
 * The homeserver advertises its own, under `/rtc/transports`. Only a transport
 * with a WebSocket `url` is usable: the older shape, which names the token
 * service instead and leaves the client to discover the server from it, is
 * what MSC4195 moved away from and what this client never spoke.
 *
 * @throws CallError `no-transport` when there is nothing to connect to.
 */
export function livekitUrlFrom(transports: Transport[]): string {
  const transport = selectLivekitTransport(transports)
  const url = transport && 'url' in transport ? transport.url : undefined
  if (typeof url !== 'string' || url === '') throw new CallError('no-transport')
  return url
}

/**
 * What we call ourselves in the call.
 *
 * One person on two devices is two participants, so the name has to carry the
 * device. This is the form the Matrix SDK writes into a membership state event
 * when it is not given one, and the homeserver hands LiveKit an identity
 * derived from it — so it has to be this and not something of our own.
 */
export function memberIdFor(userId: string, deviceId: string): string {
  return `${userId}:${deviceId}`
}

// ── Somebody arriving after the call began ───────────────────────────────────

/**
 * Where a membership carries the moment its member joined the call.
 *
 * A sticky membership (MSC4354) has no join time of its own: the SDK takes
 * the event's, and every membership sent again for the same member is a new
 * event. That is fine until a membership has to be sent again — see
 * `announcementFor` — because then the person who has been in the call for
 * ten minutes looks as if they arrived a moment ago: their tile moves to the
 * end, and a ring sent in between looks like the start of the call rather
 * than somebody joining one. So the client writes the time down itself, in
 * the membership's application data, where it survives being sent again.
 */
export const JOINED_AT_KEY = 'chat.trapez.joined_ts'

/**
 * How many times a membership has been sent again for latecomers.
 *
 * The SDK sends nothing it has sent already: a membership whose content has
 * not changed is not sent again. The count is what changes.
 */
export const ANNOUNCEMENT_KEY = 'chat.trapez.announcement'

/**
 * When this member joined the call: what their membership says, or else
 * when it was sent.
 */
export function joinedAtOf(membership: CallMembership): number {
  const written = (membership.applicationData as Record<string, unknown> | undefined)?.[JOINED_AT_KEY]
  return typeof written === 'number' && Number.isFinite(written) ? written : membership.createdTs()
}

/**
 * Whom our membership has not reached yet, in a room whose events are
 * encrypted.
 *
 * In an encrypted room a membership is encrypted like a message, and a
 * message can be read only by the devices that existed when it was sent: the
 * key goes to them and to nobody later. A device that signs in after we
 * joined cannot read our membership. To it, the call looks empty. It rings
 * the room as if it were starting the call, and it never shows our picture.
 * Found on the test instance: a phone signed in a minute after a laptop had
 * started a call, joined it, rang, and showed only itself.
 *
 * What fixes it is sending the membership again once that device is there,
 * because the key for a new event goes to every device that exists then.
 * This answers the members to send it again for: everybody in the call now
 * whom the last sending did not cover. `announced` holds the member ids that
 * were in the call at the last sending.
 *
 * A member whose own membership we could not read until they sent it again
 * looks new here too, though our membership reached them the first time. One
 * sending too many costs one event; one too few costs somebody the call.
 */
export function announcementFor(
  memberships: CallMembership[],
  me: { userId: string; deviceId: string },
  announced: ReadonlySet<string>,
): string[] {
  return memberships
    .filter((membership) => !(membership.userId === me.userId && membership.deviceId === me.deviceId))
    .map((membership) => membership.memberId)
    .filter((memberId) => !announced.has(memberId))
}

/**
 * The devices, among the people in the room, that our membership has not
 * reached yet. Each is written `userId|deviceId`.
 *
 * `announcementFor` covers a device that joins the call. It does not cover a
 * device that signs in and only looks: until it joins, it is not in the call,
 * so nobody sends anything for it, and it cannot read the memberships that
 * are there. To it the call does not exist. It offers *Start call*, and
 * starting one puts the person into the call that was running all along.
 * Found on the test instance with a phone that signed in while a laptop sat
 * in the call.
 *
 * So the devices in the room are counted as well. `reached` holds those that
 * existed at the last sending; `devices` is what the room's members have now.
 */
export function devicesNotReached(
  reached: ReadonlySet<string>,
  devices: ReadonlyMap<string, Iterable<string>>,
): string[] {
  const fresh: string[] = []
  for (const [userId, deviceIds] of devices) {
    for (const deviceId of deviceIds) {
      const key = `${userId}|${deviceId}`
      if (!reached.has(key)) fresh.push(key)
    }
  }
  return fresh
}

/** What the media server can tell us about one person in the call. */
export interface MediaPresence {
  /** They are sending no audio, either muted or not yet publishing. */
  muted: boolean
  /**
   * What they send is encrypted end to end, or they send nothing yet.
   *
   * Only meaningful in an encrypted call. It is what their media says of
   * itself on the way through the media server: a client that does not
   * encrypt says so, and is drawn as not encrypted, and everybody else is
   * still told the call is not end-to-end encrypted for everybody.
   */
  encrypted: boolean
  /** They are being heard right now. */
  speaking: boolean
  /**
   * Their camera is on and sending.
   *
   * A flag and not the picture itself: this module has to run in Node, and a
   * video track is a browser object. The picture is wired up by `callMedia`,
   * which is the half that is allowed to touch the DOM.
   */
  camera: boolean
  /** They are showing their screen. At most one person usefully is. */
  sharing: boolean
}

/** One device taking part in a call. */
export interface CallParticipant {
  /** Stable across renders: the member id, which carries the device. */
  memberId: string
  userId: string
  deviceId: string
  /** This device, as opposed to somebody else's. */
  isSelf: boolean
  /** When they joined, so the list does not reshuffle while people talk. */
  joinedTs: number
  /**
   * What the media server says about them, or `undefined` while Matrix knows
   * they joined and the media server has not seen them yet. Those two facts
   * arrive over different connections and never at the same moment.
   */
  media?: MediaPresence
  /**
   * The name the media server knows them by, when it has seen them.
   *
   * Carried because it is the only handle with which the interface can ask
   * for their camera picture, and working it out a second time in the
   * component would mean duplicating the matching rule below.
   */
  mediaIdentity?: string
}

/**
 * The identity LiveKit knows a member by.
 *
 * A membership can carry more than one, because the identity format changed
 * and a client may publish both while the change settles. Any of them is the
 * same person.
 */
function identitiesOf(membership: CallMembership): string[] {
  const identities = [...membership.backendIdentities]
  if (membership.rtcBackendIdentity && !identities.includes(membership.rtcBackendIdentity)) {
    identities.push(membership.rtcBackendIdentity)
  }
  return identities
}

/**
 * The people in a call, oldest join first.
 *
 * Matrix provides the list and LiveKit provides what each of them is doing;
 * the two are joined here by the identity the homeserver derives for each
 * member, which is the only thing both sides agree on. A member LiveKit has
 * not seen yet keeps their place in the list without a `media` — they are in
 * the call, they are just not audible.
 */
export function participantsFrom(
  memberships: CallMembership[],
  me: { userId: string; deviceId: string },
  media: ReadonlyMap<string, MediaPresence>,
): CallParticipant[] {
  return memberships
    .map((membership) => {
      const identity = identitiesOf(membership).find((candidate) => media.has(candidate))
      return {
        memberId: membership.memberId,
        userId: membership.userId,
        deviceId: membership.deviceId,
        isSelf: membership.userId === me.userId && membership.deviceId === me.deviceId,
        joinedTs: joinedAtOf(membership),
        media: identity === undefined ? undefined : media.get(identity),
        mediaIdentity: identity,
      }
    })
    .sort((a, b) => a.joinedTs - b.joinedTs || a.memberId.localeCompare(b.memberId))
}

/**
 * How many cameras fit on the stage before it stops being worth showing them
 * all.
 *
 * Past this many, faces are too small to read and the connection is carrying
 * pictures nobody is looking at. Six is two rows of three, which is as far as
 * a tile stays large enough to tell who is nodding.
 */
export const TILE_LIMIT = 6

/**
 * How the pictures fill a phone's screen.
 *
 * On a phone the call is the whole screen, and the arrangement that every
 * video call on a phone has taught people applies: the person you are
 * talking to fills it, and you are a small picture in the corner. In order:
 *
 * 1. **A screen is being shown:** it fills, and every camera goes to the
 *    corner.
 * 2. **One other camera:** it fills, yours is in the corner.
 * 3. **Nobody else on camera:** yours fills, as a mirror while you wait.
 * 4. **More others than fit (`TILE_LIMIT`):** whoever speaks fills, held as
 *    on the band (see `speakerToShow`), and the rest go to the corner.
 * 5. **Otherwise:** the others share the screen equally, yours in the corner.
 */
export interface ScreenArrangement {
  /** What fills the screen, if one thing does. */
  main?: { participant: CallParticipant; source: 'camera' | 'screen' }
  /** The others, sharing the screen equally, when nothing fills it alone. */
  shared: CallParticipant[]
  /** Small pictures in the corner. */
  corner: CallParticipant[]
}

export function screenArrangement(participants: CallParticipant[], held: string | null): ScreenArrangement {
  const cameras = onCamera(participants)
  const own = cameras.filter((participant) => participant.isSelf)
  const others = cameras.filter((participant) => !participant.isSelf)
  const screen = screenShareIn(participants)

  if (screen !== undefined) return { main: { participant: screen, source: 'screen' }, shared: [], corner: cameras }
  if (others.length === 1) return { main: { participant: others[0], source: 'camera' }, shared: [], corner: own }
  if (others.length === 0) {
    return own.length > 0 ? { main: { participant: own[0], source: 'camera' }, shared: [], corner: [] } : { shared: [], corner: [] }
  }
  if (others.length > TILE_LIMIT) {
    const speaker = speakerToShow(others, held) ?? others[0]
    return {
      main: { participant: speaker, source: 'camera' },
      shared: [],
      corner: [...own, ...others.filter((participant) => participant.memberId !== speaker.memberId)],
    }
  }
  return { shared: others, corner: own }
}

/** The person showing their screen, if anybody is. */
export function screenShareIn(participants: CallParticipant[]): CallParticipant | undefined {
  // More than one at a time is possible and nobody benefits from it. The
  // first by join order wins, so the choice does not flicker between them.
  return participants.find((participant) => participant.media?.sharing === true)
}

/** Everybody whose camera is on and whose picture can actually be fetched. */
export function onCamera(participants: CallParticipant[]): CallParticipant[] {
  return participants.filter(
    (participant) => participant.media?.camera === true && participant.mediaIdentity !== undefined,
  )
}

/**
 * Who to show large when there are too many cameras to show them all.
 *
 * The rule is deliberately sticky. Picking whoever is loudest at this instant
 * makes the stage jump on every "mhm", which is unwatchable and is the thing
 * people complain about in other clients. So: somebody who is speaking takes
 * the stage, and when nobody is speaking the last person who was keeps it.
 *
 * `previous` is who held it a moment ago. Returns `undefined` only when there
 * is nobody on camera at all.
 */
export function speakerToShow(
  participants: CallParticipant[],
  previous: string | null,
): CallParticipant | undefined {
  const visible = onCamera(participants)
  if (visible.length === 0) return undefined

  const held = visible.find((participant) => participant.memberId === previous)
  // Whoever still holds the stage keeps it while they are talking, so two
  // people in conversation do not trade it back and forth mid-sentence.
  if (held?.media?.speaking === true) return held

  const speaking = visible.find((participant) => participant.media?.speaking === true)
  if (speaking !== undefined) return speaking

  // Silence: nothing changes. Somebody who stopped talking is still the one
  // worth looking at, right up until somebody else starts.
  return held ?? visible[0]
}

/**
 * How many people are in a call, counting a person once however many devices
 * they brought.
 *
 * The participant list counts devices, because each one is a separate stream.
 * What a channel header should say is how many *people* are in there, and
 * somebody who joined from a laptop and a phone is one person waiting.
 */
export function peopleInCall(memberships: CallMembership[]): number {
  return new Set(memberships.map((membership) => membership.userId)).size
}

/** Whether this device is one of the members of a call. */
export function includesSelf(
  memberships: CallMembership[],
  me: { userId: string; deviceId: string },
): boolean {
  return memberships.some(
    (membership) => membership.userId === me.userId && membership.deviceId === me.deviceId,
  )
}

// ── What a room has to allow before anyone can be in a call ──────────────────

/**
 * The state events a device sends to say it is in a call.
 *
 * Two, because the format is changing. The SDK sends the first today and will
 * send the second once sticky events are the norm; a room whose power levels
 * mention only the first would quietly stop allowing calls the day that
 * switch happens, and nobody would connect the two events.
 */
export const CALL_MEMBERSHIP_EVENT_TYPES = [
  'org.matrix.msc3401.call.member',
  'm.rtc.member',
] as const

/**
 * The event that opens a call in a channel, for everybody else to join.
 *
 * It is a state event, so the same moderator-level default applies to it as
 * to a membership — and with the same consequence. Somebody who may announce
 * themselves but may not open the call can only ever join one that is already
 * running, which in an empty channel means never.
 */
export const CALL_SLOT_EVENT_TYPE = 'org.matrix.msc4143.rtc.slot'

/** Every event type somebody must be allowed to send to take part in a call. */
export const CALL_EVENT_TYPES = [
  ...CALL_MEMBERSHIP_EVENT_TYPES,
  CALL_SLOT_EVENT_TYPE,
] as const

/** The level this room demands before somebody may say they are in a call. */
function levelToJoinCalls(levels: PowerLevels | undefined): number {
  return Math.max(
    ...CALL_EVENT_TYPES.map(
      (type) => levels?.events?.[type] ?? levels?.state_default ?? 50,
    ),
  )
}

/**
 * Whether this person may take part in a call here at all.
 *
 * Being in a call is a *state* event in the room, and a room's default for
 * state events is moderator level. So in an ordinary channel everybody except
 * the person who made it is refused — which is not what anybody means by
 * "this channel has calls". The client raises the permission when it can; see
 * `powerLevelsAllowingCalls`.
 */
export function canJoinCalls(
  levels: PowerLevels | undefined,
  userId: string | null | undefined,
  creators: string[] = [],
): boolean {
  return powerLevelOf(levels, userId, creators) >= levelToJoinCalls(levels)
}

/**
 * Whether an ordinary member — somebody with no rank in the room — may be in
 * a call here.
 *
 * This, and not whether *you* may, is what decides if the channel has calls.
 * The person starting the first one is usually the one who made the channel,
 * and they can always send state events; asking only about them would leave
 * everybody they invite unable to join, which is the failure this is here to
 * prevent.
 */
export function membersMayJoinCalls(levels: PowerLevels | undefined): boolean {
  return (levels?.users_default ?? 0) >= levelToJoinCalls(levels)
}

/**
 * The room's power levels, changed so that every member can join a call.
 *
 * Returns `null` when nothing needs changing, so that the caller sends no
 * event in the ordinary case. Everything else in the content is left exactly
 * as it was: this is a read-modify-write of somebody else's settings, and the
 * only honest change is the one being asked for.
 */
export function powerLevelsAllowingCalls(
  levels: PowerLevels | undefined,
): PowerLevels | null {
  const events = { ...(levels?.events ?? {}) }
  let changed = false
  for (const type of CALL_EVENT_TYPES) {
    const required = events[type] ?? levels?.state_default ?? 50
    if (required > 0) {
      events[type] = 0
      changed = true
    }
  }
  return changed ? { ...levels, events } : null
}

/**
 * A call ringing on this device, waiting to be answered.
 *
 * One per notification: the caller sends a single `rtc.notification` event
 * when they are the first into the call, and that event is what this stands
 * for. The event id matters beyond identity — declining refers back to it.
 */
export interface IncomingCall {
  /** Where the call is. Rarely the room on screen. */
  roomId: string
  /** The notification event. What a decline points at. */
  notificationId: string
  /** Who started it. */
  callerId: string
  /** When this stops being offered, in ms since the epoch. */
  expiresAt: number
  /** What they set out to do: `m.audio`, `m.video`, or something else. */
  intent: string
}

/**
 * How long we ring somebody before giving up.
 *
 * Sixty seconds: long enough to walk to a desk, short enough that a call
 * nobody is near stops bothering the room. MSC4075 allows two minutes and
 * caps anything longer, so this is well inside what every client will accept.
 */
export const RING_LIFETIME_MS = 60_000

/**
 * The call to put in front of the person, out of everything ringing.
 *
 * The oldest ring wins. Somebody who has been waiting twenty seconds should
 * not be pushed aside by somebody who has waited one — and a ring that jumps
 * to the newest call is a ring that gets answered by accident.
 *
 * Expiry is deliberately not checked here. A ring is dropped from the list
 * when it runs out, by the one timer that watches for it; checking again
 * would be the same rule written twice, and two copies of a rule are two
 * chances to disagree.
 */
export function ringToAnswer(rings: IncomingCall[]): IncomingCall | undefined {
  return [...rings].sort((a, b) => a.expiresAt - b.expiresAt)[0]
}

/**
 * The same list with one ring taken out, by notification.
 *
 * Returns the list it was given when nothing matched, so that a caller using
 * this as a state updater does not re-render for a ring that was not there.
 */
export function withoutRing(rings: IncomingCall[], notificationId: string): IncomingCall[] {
  const next = rings.filter((ring) => ring.notificationId !== notificationId)
  return next.length === rings.length ? rings : next
}

/**
 * The same list with one ring added, unless that call is already ringing.
 *
 * A notification can reach us twice — once down the timeline and once as a
 * sticky event — and ringing twice for one call would be worse than missing
 * it. Identity is the notification's event id, which is the same on both
 * paths. A ring already in the list is returned unchanged rather than
 * replaced: nothing in it can have moved, and a new array would re-render
 * the interface for no reason.
 */
export function withRing(rings: IncomingCall[], ring: IncomingCall): IncomingCall[] {
  const known = rings.some((other) => other.notificationId === ring.notificationId)
  return known ? rings : [...rings, ring]
}

/**
 * When to look at the ring list again, or `undefined` for never.
 *
 * The soonest expiry. A single timer at that moment is enough to keep the
 * list honest; a timer per ring, or a poll every second, would both be more
 * code for the same answer.
 */
export function nextRingExpiry(rings: IncomingCall[], now: number): number | undefined {
  return rings
    .map((ring) => ring.expiresAt)
    .filter((at) => at > now)
    .sort((a, b) => a - b)[0]
}

/**
 * Where the media keys of an encrypted call come from.
 *
 * Each person in an encrypted call encrypts what they send with a key of
 * their own, and the Matrix SDK hands that key to the others over encrypted
 * device messages, the same way a room key for messages travels. The media
 * server forwards what it cannot open. This is the seam between the SDK,
 * which knows the keys, and the media connection, which uses them.
 *
 * `identity` is the name the media server knows the key's owner by, which is
 * what the media connection needs to tell whose frames a key opens.
 */
export interface CallKeySource {
  /**
   * Calls `onKey` for every key known now and for every key that arrives
   * later, our own included. Returns a way to stop.
   */
  follow(onKey: (key: Uint8Array<ArrayBuffer>, index: number, identity: string) => void): () => void
}

/**
 * The keys of a joined call, as the SDK tells them.
 *
 * Keys can arrive before the media connection exists: our own is made when
 * we join, and somebody else's can come in while the token is still being
 * fetched. So following starts by asking the SDK to say every key it holds
 * again, and nothing that arrived early is lost.
 */
export function keySourceFrom(
  session: Pick<MatrixRTCSession, 'on' | 'off' | 'reemitEncryptionKeys'>,
): CallKeySource {
  return {
    follow(onKey) {
      const listener = (
        key: Uint8Array<ArrayBuffer>,
        index: number,
        _member: unknown,
        identity: string,
      ): void => onKey(key, index, identity)
      session.on(MatrixRTCSessionEvent.EncryptionKeyChanged, listener)
      session.reemitEncryptionKeys()
      return () => {
        session.off(MatrixRTCSessionEvent.EncryptionKeyChanged, listener)
      }
    },
  }
}

/**
 * How far a call is encrypted end to end, for the call bar.
 *
 * - `none`: the channel is not encrypted, so neither is the call. The channel
 *   header already says so.
 * - `everybody`: our own media and everybody else's goes out encrypted.
 * - `not-everybody`: somebody sends unencrypted, which our client never does
 *   in an encrypted channel but another client might. The media server can
 *   hear them, and the bar must not claim otherwise.
 */
export type CallEncryption = 'none' | 'everybody' | 'not-everybody'

export function callEncryptionOf(
  encryptedCall: boolean,
  people: Iterable<MediaPresence>,
): CallEncryption {
  if (!encryptedCall) return 'none'
  for (const person of people) if (!person.encrypted) return 'not-everybody'
  return 'everybody'
}
