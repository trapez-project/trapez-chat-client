import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk'

/**
 * Just enough of matrix-js-sdk to test against.
 *
 * Not a mock of the SDK — a stand-in for the handful of methods `src/matrix/`
 * actually calls. That is the point of the split: the code under test takes a
 * `Room` or a `MatrixClient` and reads from it, so a plain object with the
 * right shape is a complete substitute, and the tests run in Node in
 * milliseconds with no server and no browser.
 *
 * The casts are deliberate and the honest way to say what this is. The SDK's
 * types describe hundreds of members; writing them all out would not make
 * these fakes any more faithful, it would only make them longer. If a test
 * fails because something here returns `undefined`, the fake is missing a
 * method the real code now calls — add it.
 */

export interface FakeEventOptions {
  id?: string
  type?: string
  sender?: string
  ts?: number
  content?: Record<string, unknown>
}

let nextEventId = 0

export function fakeEvent(options: FakeEventOptions = {}): MatrixEvent {
  const {
    id = `$event${++nextEventId}`,
    type = 'm.room.message',
    sender = '@alice:example.org',
    ts = 1_700_000_000_000,
    content = { msgtype: 'm.text', body: 'hello' },
  } = options

  return {
    getId: () => id,
    getType: () => type,
    getSender: () => sender,
    getTs: () => ts,
    getContent: () => content,
  } as unknown as MatrixEvent
}

/** A message, which is what nearly every test wants. */
export function fakeMessage(body: string, options: FakeEventOptions = {}): MatrixEvent {
  return fakeEvent({
    ...options,
    content: { msgtype: 'm.text', body, ...(options.content ?? {}) },
  })
}

/** An `m.replace` event: an edit of `targetId`. */
export function fakeEdit(
  targetId: string,
  newBody: string,
  options: FakeEventOptions = {},
): MatrixEvent {
  return fakeEvent({
    ...options,
    content: {
      msgtype: 'm.text',
      body: `* ${newBody}`,
      'm.new_content': { msgtype: 'm.text', body: newBody },
      'm.relates_to': { rel_type: 'm.replace', event_id: targetId },
    },
  })
}

/**
 * A thread reply.
 *
 * `alsoInChannel` adds the `m.in_reply_to` fallback, which is the only thing
 * that decides whether the reply reaches the channel timeline as well.
 */
export function fakeThreadReply(
  rootId: string,
  body: string,
  { alsoInChannel = false, ...options }: FakeEventOptions & { alsoInChannel?: boolean } = {},
): MatrixEvent {
  return fakeEvent({
    ...options,
    content: {
      msgtype: 'm.text',
      body,
      'm.relates_to': {
        rel_type: 'm.thread',
        event_id: rootId,
        is_falling_back: false,
        ...(alsoInChannel ? { 'm.in_reply_to': { event_id: rootId } } : {}),
      },
    },
  })
}

export interface FakeRoomOptions {
  roomId?: string
  name?: string
  topic?: string
  joinRule?: string
  isSpace?: boolean
  memberCount?: number
  events?: MatrixEvent[]
  /** Display name per user id; anyone absent is known only by their id. */
  members?: Record<string, string>
  /** Avatar mxc url per user id. */
  avatars?: Record<string, string>
}

export function fakeRoom(options: FakeRoomOptions = {}): Room {
  const {
    roomId = '!room:example.org',
    name = 'general',
    topic,
    joinRule = 'public',
    isSpace = false,
    memberCount = 2,
    events = [],
    members = {},
    avatars = {},
  } = options

  const state: Record<string, Record<string, unknown> | undefined> = {
    'm.room.join_rules': { join_rule: joinRule },
    'm.room.topic': topic === undefined ? undefined : { topic },
  }

  return {
    roomId,
    name,
    isSpaceRoom: () => isSpace,
    getJoinedMemberCount: () => memberCount,
    getLiveTimeline: () => ({ getEvents: () => events }),
    currentState: {
      getStateEvents: (type: string) => {
        const content = state[type]
        return content === undefined ? null : { getContent: () => content }
      },
    },
    getMember: (userId: string) =>
      members[userId] === undefined && avatars[userId] === undefined
        ? null
        : {
            name: members[userId] ?? userId,
            events: {
              member: {
                getContent: () => ({ avatar_url: avatars[userId] }),
              },
            },
          },
  } as unknown as Room
}

/** A client that knows only which rooms `m.direct` calls conversations. */
export function fakeClient({
  direct = {},
}: { direct?: Record<string, string[]> } = {}): MatrixClient {
  return {
    getAccountData: (type: string) =>
      type === 'm.direct' ? { getContent: () => direct } : undefined,
  } as unknown as MatrixClient
}
