// @vitest-environment jsdom
//
// A DOM, reluctantly. `buildMessages` sanitises incoming HTML, and the
// sanitiser is DOMPurify, which needs a DOM to parse into. Everything else
// under `src/matrix/` runs in plain Node.
//
// This matters beyond the test: ROADMAP.md requires that `trapez-matrix-core`
// build and run in Node without a DOM, because the archivar has to render
// messages exactly as the client does. DOMPurify supports that — it can be
// handed a jsdom window explicitly — but the wiring does not exist yet, and
// `utils/markdown.ts` is the single thing standing in the way — both
// `sanitizeHtml` and `toHtml` go through DOMPurify. See TODO.md.
import { describe, expect, it } from 'vitest'
import {
  CALL_ENTRY,
  buildMessages,
  ringIntoRunningCall,
  buildThreadMessages,
  firstUnreadIndex,
  hasOlderMessages,
  lastReadIndex,
  latestEdits,
  loadHistoryToStart,
  loadHistoryUntil,
  loadOlderMessages,
  unreadCount,
  withEdit,
} from './timeline'
import type { ReadMarker } from './timeline'
import { POLL_ENTRY } from './polls'
import { JOINED_AT_KEY } from './rtc'
import { fakeEdit, fakeEvent, fakeMessage, fakeRoom, fakeThreadReply } from '@trapez-project/matrix-core/test'
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk'
import type { MatrixMessage } from '../types/matrix'

/**
 * The bug this file exists for shipped once already: edits were sent and never
 * displayed, so ticking a task-list checkbox appeared to do nothing. It took a
 * browser test to find it, because nothing here was tested at all.
 */

describe('latestEdits', () => {
  it('finds nothing in a timeline with no edits in it', () => {
    expect(latestEdits([fakeMessage('one'), fakeMessage('two')]).size).toBe(0)
  })

  it('picks up an edit and files it under the message it replaces', () => {
    const edits = latestEdits([
      fakeMessage('original', { id: '$one' }),
      fakeEdit('$one', 'corrected'),
    ])
    expect(edits.get('$one')).toMatchObject({ body: 'corrected' })
  })

  it('keeps the most recent of several edits, whatever order they arrive in', () => {
    const edits = latestEdits([
      fakeMessage('original', { id: '$one' }),
      fakeEdit('$one', 'third try', { ts: 3000 }),
      fakeEdit('$one', 'second try', { ts: 2000 }),
    ])
    // Timestamp, not position. A timeline is not guaranteed to be sorted the
    // way the edits were made — a backfill can bring an older one in later.
    expect(edits.get('$one')).toMatchObject({ body: 'third try' })
  })

  it('ignores an edit with no new content, rather than blanking the message', () => {
    const malformed = fakeEvent({
      content: {
        msgtype: 'm.text',
        body: '* nothing',
        'm.relates_to': { rel_type: 'm.replace', event_id: '$one' },
      },
    })
    expect(latestEdits([malformed]).size).toBe(0)
  })

  it('ignores anything that is not a message', () => {
    const notAMessage = fakeEvent({
      type: 'm.room.member',
      content: { 'm.relates_to': { rel_type: 'm.replace', event_id: '$one' },
                 'm.new_content': { body: 'no' } },
    })
    expect(latestEdits([notAMessage]).size).toBe(0)
  })
})

describe('withEdit', () => {
  it('returns the original untouched when there is no edit', () => {
    const original = { body: 'hello', msgtype: 'm.text' }
    expect(withEdit(original, undefined)).toBe(original)
  })

  it('keeps fields the edit does not mention', () => {
    // A partial edit carrying only a new body must not drop the message's
    // formatted HTML or its type.
    expect(withEdit(
      { body: 'old', msgtype: 'm.text', format: 'org.matrix.custom.html' },
      { body: 'new' },
    )).toEqual({ body: 'new', msgtype: 'm.text', format: 'org.matrix.custom.html' })
  })
})

describe('buildMessages', () => {
  it('shows a message, and shows an edited message as edited', () => {
    const messages = buildMessages(fakeRoom({
      events: [fakeMessage('typo heer', { id: '$one' }), fakeEdit('$one', 'typo here')],
    }))

    // One message, not two: the edit is applied, never listed.
    expect(messages).toHaveLength(1)
    expect(messages[0].body).toBe('typo here')
  })

  it('leaves out anything that is not a message', () => {
    const messages = buildMessages(fakeRoom({
      events: [
        fakeEvent({ type: 'm.room.member' }),
        fakeMessage('the only one'),
        fakeEvent({ type: 'm.room.topic' }),
      ],
    }))
    expect(messages.map((m) => m.body)).toEqual(['the only one'])
  })

  describe('thread replies', () => {
    it('keeps one out of the channel when it was not meant for the channel', () => {
      const messages = buildMessages(fakeRoom({
        events: [
          fakeMessage('the root', { id: '$root' }),
          fakeThreadReply('$root', 'quiet reply'),
        ],
      }))
      expect(messages.map((m) => m.body)).toEqual(['the root'])
    })

    it('lets one through when its sender said "also post to channel"', () => {
      const messages = buildMessages(fakeRoom({
        events: [
          fakeMessage('the root', { id: '$root' }),
          fakeThreadReply('$root', 'loud reply', { alsoInChannel: true }),
        ],
      }))
      expect(messages.map((m) => m.body)).toEqual(['the root', 'loud reply'])
    })

    it('keeps a reply from Element in its thread, where its fallback says it belongs', () => {
      // Element marks the `m.in_reply_to` on every thread reply as a fallback
      // for clients without threads. It is not "also post to channel".
      const messages = buildMessages(fakeRoom({
        events: [
          fakeMessage('the root', { id: '$root' }),
          fakeEvent({
            id: '$element',
            type: 'm.room.message',
            content: {
              msgtype: 'm.text',
              body: 'answered in Element',
              'm.relates_to': {
                rel_type: 'm.thread',
                event_id: '$root',
                is_falling_back: true,
                'm.in_reply_to': { event_id: '$root' },
              },
            },
          }),
        ],
      }))
      expect(messages.map((m) => m.body)).toEqual(['the root'])
      expect(messages[0].replyCount).toBe(1)
    })

    it('says which message a reply in the channel answers', () => {
      // What `MessageBubble` draws the rule and the back-link from.
      const messages = buildMessages(fakeRoom({
        events: [
          fakeMessage('the root', { id: '$root' }),
          fakeThreadReply('$root', 'loud reply', { alsoInChannel: true }),
        ],
      }))
      expect(messages[1].threadRootEventId).toBe('$root')
      expect(messages[0].threadRootEventId).toBeUndefined()
    })

    it('counts every reply against its root, channel-bound or not', () => {
      // The count has to include the quiet ones, or "3 replies" would be a lie
      // told to whoever has not opened the thread.
      const messages = buildMessages(fakeRoom({
        events: [
          fakeMessage('the root', { id: '$root' }),
          fakeThreadReply('$root', 'one'),
          fakeThreadReply('$root', 'two', { alsoInChannel: true }),
          fakeThreadReply('$root', 'three'),
        ],
      }))
      expect(messages[0].replyCount).toBe(3)
    })
  })

  describe('HTML from elsewhere', () => {
    it('sanitises formatted bodies, because any server may have sent them', () => {
      const messages = buildMessages(fakeRoom({
        events: [fakeMessage('x', {
          content: {
            format: 'org.matrix.custom.html',
            formatted_body: '<p>hello</p><script>alert(1)</script>',
          },
        })],
      }))
      expect(messages[0].formattedBody).toContain('hello')
      expect(messages[0].formattedBody).not.toContain('<script')
    })

    it('ignores formatted_body in an unknown format rather than trusting it', () => {
      const messages = buildMessages(fakeRoom({
        events: [fakeMessage('x', {
          content: { format: 'something.else', formatted_body: '<script>alert(1)</script>' },
        })],
      }))
      expect(messages[0].formattedBody).toBeUndefined()
    })
  })

  it('names the sender as the room knows them, and falls back to the id', () => {
    const messages = buildMessages(fakeRoom({
      members: { '@alice:example.org': 'Alice Apfel' },
      events: [
        fakeMessage('from alice', { sender: '@alice:example.org' }),
        fakeMessage('from a stranger', { sender: '@zoe:other.org' }),
      ],
    }))
    expect(messages[0].senderDisplayName).toBe('Alice Apfel')
    expect(messages[1].senderDisplayName).toBe('@zoe:other.org')
  })

  it('carries a file\'s details through', () => {
    const messages = buildMessages(fakeRoom({
      events: [fakeEvent({ content: {
        msgtype: 'm.image',
        body: 'photo.png',
        url: 'mxc://example.org/abc',
        info: { mimetype: 'image/png', size: 1234, w: 800, h: 600 },
      } })],
    }))
    expect(messages[0]).toMatchObject({
      msgtype: 'm.image',
      fileName: 'photo.png',
      fileUrl: 'mxc://example.org/abc',
      mimeType: 'image/png',
      fileSize: 1234,
      imageWidth: 800,
      imageHeight: 600,
    })
    expect(messages[0].fileEncryption).toBeUndefined()
  })

  it('carries an encrypted file\'s address and the key to open it', () => {
    // What Element sends, and Trapez now too: the address sits inside `file`,
    // next to the key, and there is no `url` at all.
    const file = {
      url: 'mxc://example.org/ciphertext',
      key: { kty: 'oct', key_ops: ['encrypt', 'decrypt'], alg: 'A256CTR', k: 'a2V5', ext: true },
      iv: 'aXY',
      hashes: { sha256: 'aGFzaA' },
      v: 'v2',
    }
    const messages = buildMessages(fakeRoom({
      events: [fakeEvent({ content: {
        msgtype: 'm.image',
        body: 'photo.png',
        file,
        info: { mimetype: 'image/png', size: 1234 },
      } })],
    }))

    expect(messages[0]).toMatchObject({ fileUrl: 'mxc://example.org/ciphertext', fileEncryption: file })
  })

  it('carries the link previews that came with a message, and says nothing when none were sent', () => {
    const messages = buildMessages(fakeRoom({
      events: [
        fakeEvent({ content: {
          msgtype: 'm.text',
          body: 'https://example.org/',
          'com.beeper.linkpreviews': [{ matched_url: 'https://example.org/', 'og:title': 'Example' }],
        } }),
        fakeEvent({ content: { msgtype: 'm.text', body: 'https://example.org/', 'com.beeper.linkpreviews': [] } }),
        fakeEvent({ content: { msgtype: 'm.text', body: 'https://example.org/' } }),
      ],
    }))

    expect(messages[0].linkPreviews).toEqual([{ matchedUrl: 'https://example.org/', title: 'Example' }])
    expect(messages[1].linkPreviews).toEqual([])
    expect(messages[2]).not.toHaveProperty('linkPreviews')
  })
})

describe('buildThreadMessages', () => {
  const events = [
    fakeMessage('the root', { id: '$root' }),
    fakeThreadReply('$root', 'first reply'),
    fakeThreadReply('$other', 'belongs to another thread'),
    fakeMessage('an ordinary message'),
    fakeThreadReply('$root', 'second reply', { alsoInChannel: true }),
  ]

  it('returns the replies to this thread and nothing else', () => {
    expect(buildThreadMessages(fakeRoom({ events }), '$root').map((m) => m.body))
      .toEqual(['first reply', 'second reply'])
  })

  it('shows an edited reply as edited', () => {
    // The half that was missing: the channel applied edits and the thread
    // pane did not, so the same message read differently in two places.
    const edited = buildThreadMessages(fakeRoom({
      events: [
        fakeMessage('the root', { id: '$root' }),
        fakeThreadReply('$root', 'before', { id: '$reply' }),
        fakeEdit('$reply', 'after'),
      ],
    }), '$root')

    expect(edited.map((m) => m.body)).toEqual(['after'])
  })

  it('is empty for a thread nobody has replied to', () => {
    expect(buildThreadMessages(fakeRoom({ events }), '$untouched')).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Loading older messages, and knowing what has not been read
//
// Everything below was written before the functions existed. The fakes are
// local rather than from `@trapez-project/matrix-core/test`, because what is
// exercised here — a pagination token, a room that grows when you ask it to —
// is not something the library's own tests need and the library is another
// agent's ground this week.
// ---------------------------------------------------------------------------

/**
 * A room whose history can be asked for.
 *
 * `pages` are the batches a server would hand back, oldest last — the order
 * `scrollback` delivers them in. `token` going null is how matrix-js-sdk says
 * "that was the beginning of the room".
 */
function paginatingRoom(options: {
  pages: ReturnType<typeof fakeMessage>[][]
  live?: ReturnType<typeof fakeMessage>[]
  /** Hand back a token for ever, with nothing attached to it. */
  endless?: boolean
}) {
  const pages = [...options.pages]
  let events = [...(options.live ?? [])]
  const room = {
    ...fakeRoom(),
    oldState: { paginationToken: 'first-token' as string | null },
    getLiveTimeline: () => ({ getEvents: () => events }),
  } as unknown as Room

  const asked: number[] = []
  const client = {
    scrollback: (_room: Room, limit?: number) => {
      asked.push(limit ?? 30)
      const page = pages.shift()
      if (page) events = [...page, ...events]
      if (!pages.length && !options.endless) {
        ;(room as unknown as { oldState: { paginationToken: string | null } })
          .oldState.paginationToken = null
      }
      return Promise.resolve(room)
    },
  } as unknown as MatrixClient

  return { room, client, asked }
}

describe('hasOlderMessages', () => {
  it('is true while the server still has a token for us', () => {
    const { room } = paginatingRoom({ pages: [[fakeMessage('older')]] })
    expect(hasOlderMessages(room)).toBe(true)
  })

  it('is false once the token is gone — that is the start of the room', () => {
    const room = { oldState: { paginationToken: null } } as unknown as Room
    expect(hasOlderMessages(room)).toBe(false)
  })

  it('is false for a room the SDK has not filled in yet, rather than throwing', () => {
    expect(hasOlderMessages({} as unknown as Room)).toBe(false)
  })
})

describe('loadOlderMessages', () => {
  it('puts the older messages in front of the ones already there', async () => {
    const { room, client } = paginatingRoom({
      pages: [[fakeMessage('older one'), fakeMessage('older two')]],
      live: [fakeMessage('the newest')],
    })

    const { messages } = await loadOlderMessages(client, room)

    expect(messages.map((m) => m.body)).toEqual(['older one', 'older two', 'the newest'])
  })

  it('asks for as many as it was told to', async () => {
    const { room, client, asked } = paginatingRoom({ pages: [[fakeMessage('older')]] })
    await loadOlderMessages(client, room, 75)
    expect(asked).toEqual([75])
  })

  it('says when that was the start of the conversation', async () => {
    const { room, client } = paginatingRoom({ pages: [[fakeMessage('the very first')]] })
    expect((await loadOlderMessages(client, room)).reachedStart).toBe(true)
  })

  it('says when there is more behind it', async () => {
    const { room, client } = paginatingRoom({
      pages: [[fakeMessage('a page')], [fakeMessage('another page')]],
    })
    expect((await loadOlderMessages(client, room)).reachedStart).toBe(false)
  })
})

describe('loadHistoryToStart', () => {
  it('keeps going until the beginning of the room', async () => {
    const { room, client } = paginatingRoom({
      pages: [[fakeMessage('page three')], [fakeMessage('page two')], [fakeMessage('page one')]],
      live: [fakeMessage('now')],
    })

    const { messages, reachedStart } = await loadHistoryToStart(client, room)

    expect(reachedStart).toBe(true)
    expect(messages.map((m) => m.body))
      .toEqual(['page one', 'page two', 'page three', 'now'])
  })

  it('gives up rather than looping for ever when a page brings nothing', async () => {
    // The hazard this function exists to contain: a homeserver that keeps
    // answering with a token and no events. Without the guard this is a tab
    // that spins until it is closed.
    const { room, client, asked } = paginatingRoom({ pages: [], endless: true })

    const { reachedStart } = await loadHistoryToStart(client, room)

    expect(reachedStart).toBe(false)
    expect(asked.length).toBe(1)
  })

  it('stops at the page limit it was given, however much history there is', async () => {
    const pages = Array.from({ length: 10 }, (_, i) => [fakeMessage(`page ${i}`)])
    const { room, client, asked } = paginatingRoom({ pages })

    const { reachedStart } = await loadHistoryToStart(client, room, { maxPages: 3 })

    expect(asked.length).toBe(3)
    expect(reachedStart).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// What has not been read
// ---------------------------------------------------------------------------

const message = (overrides: Partial<MatrixMessage>): MatrixMessage => ({
  eventId: '$x',
  roomId: '!room:example.org',
  sender: '@zoe:example.org',
  senderDisplayName: 'Zoe',
  body: 'hello',
  msgtype: 'm.text',
  timestamp: 1_000,
  replyCount: 0,
  ...overrides,
})

/** Four messages from somebody else, one second apart. */
const fromOthers: MatrixMessage[] = [
  message({ eventId: '$a', timestamp: 1_000 }),
  message({ eventId: '$b', timestamp: 2_000 }),
  message({ eventId: '$c', timestamp: 3_000 }),
  message({ eventId: '$d', timestamp: 4_000 }),
]

const marker = (eventId: string, timestamp: number): ReadMarker => ({ eventId, timestamp })

describe('lastReadIndex', () => {
  it('is before the first message when there is no marker and nothing of ours', () => {
    expect(lastReadIndex(fromOthers, null, '@alice:example.org')).toBe(-1)
  })

  it('is the message the marker names', () => {
    expect(lastReadIndex(fromOthers, marker('$b', 2_000), '@alice:example.org')).toBe(1)
  })

  it('does not take a reminder for something the person has just written', () => {
    // It comes in their name, sent by the server while they may be asleep.
    const reminded = [
      ...fromOthers,
      message({ eventId: '$r', timestamp: 5_000, sender: '@alice:example.org', reminder: { roomId: '!x:y', eventId: '$a' } }),
    ]
    expect(lastReadIndex(reminded, marker('$d', 4_000), '@alice:example.org')).toBe(3)
    expect(unreadCount(reminded, marker('$d', 4_000), '@alice:example.org')).toBe(1)
  })

  it('falls back to the time when the marked event is no longer in the list', () => {
    // A marker can outlive the event it names — redacted, or simply older
    // than the window that is loaded. Reading that as "nothing has been read"
    // would show the whole room as unread, which is the bug people notice.
    expect(lastReadIndex(fromOthers, marker('$gone', 2_500), '@alice:example.org')).toBe(1)
  })

  it('treats our own message as proof we had read everything before it', () => {
    const mixed = [
      ...fromOthers.slice(0, 2),
      message({ eventId: '$mine', timestamp: 2_500, sender: '@alice:example.org' }),
      ...fromOthers.slice(2),
    ]
    expect(lastReadIndex(mixed, null, '@alice:example.org')).toBe(2)
  })

  it('takes whichever is later, the marker or our own last message', () => {
    const mixed = [
      ...fromOthers.slice(0, 2),
      message({ eventId: '$mine', timestamp: 2_500, sender: '@alice:example.org' }),
      ...fromOthers.slice(2),
    ]
    // Marker behind our own message: our message wins.
    expect(lastReadIndex(mixed, marker('$a', 1_000), '@alice:example.org')).toBe(2)
    // Marker ahead of it: the marker wins.
    expect(lastReadIndex(mixed, marker('$d', 4_000), '@alice:example.org')).toBe(4)
  })

  it('does not take somebody else\'s message as ours', () => {
    expect(lastReadIndex(fromOthers, null, '@alice:example.org')).toBe(-1)
  })

  it('copes with nobody being signed in', () => {
    expect(lastReadIndex(fromOthers, null, null)).toBe(-1)
  })
})

describe('firstUnreadIndex and unreadCount', () => {
  it('agree with each other, always', () => {
    // The invariant worth asserting: the divider goes above the first unread
    // message, and the count says how many messages are below the divider.
    // Two separate walks of the same list is how those two came apart in
    // every client that has ever had this feature.
    const cases: (ReadMarker | null)[] = [
      null,
      marker('$a', 1_000),
      marker('$c', 3_000),
      marker('$d', 4_000),
      marker('$gone', 2_500),
    ]
    for (const m of cases) {
      const first = firstUnreadIndex(fromOthers, m, '@alice:example.org')
      const count = unreadCount(fromOthers, m, '@alice:example.org')
      if (first === -1) expect(count).toBe(0)
      else expect(count).toBe(fromOthers.length - first)
    }
  })

  it('counts everything when nothing has been read', () => {
    expect(unreadCount(fromOthers, null, '@alice:example.org')).toBe(4)
    expect(firstUnreadIndex(fromOthers, null, '@alice:example.org')).toBe(0)
  })

  it('counts nothing once the marker is on the last message', () => {
    expect(unreadCount(fromOthers, marker('$d', 4_000), '@alice:example.org')).toBe(0)
    expect(firstUnreadIndex(fromOthers, marker('$d', 4_000), '@alice:example.org')).toBe(-1)
  })

  it('never counts our own messages as unread', () => {
    const mine = [
      message({ eventId: '$a', timestamp: 1_000 }),
      message({ eventId: '$mine', timestamp: 2_000, sender: '@alice:example.org' }),
    ]
    expect(unreadCount(mine, null, '@alice:example.org')).toBe(0)
  })

  it('has nothing to say about an empty room', () => {
    expect(unreadCount([], null, '@alice:example.org')).toBe(0)
    expect(firstUnreadIndex([], null, '@alice:example.org')).toBe(-1)
  })
})

/**
 * An event this device could not decrypt, as the SDK hands it over.
 *
 * What survives encryption is exactly what the server needs to see: the
 * relation to another event, outside the ciphertext, and the lifetime of a
 * sticky event (MSC4354). The fakes from matrix-core know nothing of either,
 * so they are added here the way a real `MatrixEvent` answers for them.
 */
function sealed(options: {
  relation?: Record<string, unknown>
  sticky?: boolean
  redacted?: boolean
  id?: string
} = {}): MatrixEvent {
  const { relation, sticky = false, redacted = false, id } = options
  const event = fakeEvent({
    id,
    type: 'm.room.encrypted',
    content: relation ? { 'm.relates_to': relation } : {},
    redacted,
  })
  return Object.assign(event, {
    // As the SDK has it: a relation only counts with a type and a target.
    getRelation: () => (relation?.rel_type && relation.event_id ? relation : null),
    unstableStickyInfo: sticky ? { duration_ms: 3_600_000 } : undefined,
  })
}

describe('an encrypted event that never became a message', () => {
  it('shows a deleted one as deleted, not as one it cannot read', () => {
    // Redaction strips the content and leaves the type alone, so by type this
    // is indistinguishable from a message meant for other devices. Treating
    // it as unreadable would tell a reader something is sitting there that
    // they cannot open; dropping it would erase the fact that anything was
    // ever said.
    const room = fakeRoom({ events: [sealed({ redacted: true })] })

    const [message] = buildMessages(room)

    expect(message.unreadable).toBeUndefined()
    expect(message.body).toBe('')
  })

  it('shows one it has no key for as exactly that', () => {
    const room = fakeRoom({ events: [sealed()] })

    expect(buildMessages(room)[0].unreadable).toBe('no-key')
  })

  it("does not draw a call's signalling as messages it cannot read", () => {
    // Found on the test instance. A device with no keys for an encrypted
    // channel showed fifteen messages it could not read; three were what
    // people had written, the other twelve were joins, leaves and rings. Each
    // of those is a sticky event, and stickiness stays in the clear.
    const room = fakeRoom({
      events: [
        sealed({ id: '$said' }),
        sealed({ sticky: true }),
        sealed({ sticky: true }),
        sealed({ id: '$answered' }),
        sealed({ sticky: true }),
      ],
    })

    expect(buildMessages(room).map((message) => message.eventId)).toEqual(['$said', '$answered'])
  })

  it('does not draw a ring, a vote or an edit as a message of its own', () => {
    // The ring needs this rule rather than the sticky one: the SDK sends it
    // with a relation, and that path loses the sticky marker (doc/calls.md).
    const room = fakeRoom({
      events: [
        sealed({ id: '$said' }),
        sealed({ relation: { rel_type: 'm.reference', event_id: '$membership' } }),
        sealed({ relation: { rel_type: 'm.annotation', event_id: '$said', key: '👍' } }),
        sealed({ relation: { rel_type: 'm.replace', event_id: '$said' } }),
      ],
    })

    expect(buildMessages(room).map((message) => message.eventId)).toEqual(['$said'])
  })

  it('still shows a reply it cannot read', () => {
    // A reply is a message in its own right. Its `m.in_reply_to` has no
    // relation type, so it is no relation at all in the sense above.
    const room = fakeRoom({
      events: [sealed({ id: '$reply', relation: { 'm.in_reply_to': { event_id: '$said' } } })],
    })

    expect(buildMessages(room).map((message) => message.eventId)).toEqual(['$reply'])
  })

  it('treats a thread reply it cannot read like one it can', () => {
    const room = fakeRoom({
      events: [
        sealed({ id: '$threadOnly', relation: {
          rel_type: 'm.thread', event_id: '$root', is_falling_back: true,
          'm.in_reply_to': { event_id: '$root' },
        } }),
        sealed({ id: '$alsoInChannel', relation: {
          rel_type: 'm.thread', event_id: '$root', is_falling_back: false,
          'm.in_reply_to': { event_id: '$root' },
        } }),
      ],
    })

    expect(buildMessages(room).map((message) => message.eventId)).toEqual(['$alsoInChannel'])
  })

  it('does not count a call as unread messages', () => {
    // The badge in the channel list is counted from the same timeline, so a
    // call in a channel this device cannot read made it look busy.
    const room = fakeRoom({ events: [sealed({ sticky: true }), sealed({ sticky: true })] })

    expect(unreadCount(buildMessages(room), null, '@bob:example.org')).toBe(0)
  })
})

describe('loadHistoryUntil', () => {
  it('stops at the page that brings the message, not at the start of the room', async () => {
    const { room, client, asked } = paginatingRoom({
      pages: [[fakeMessage('page three')], [fakeMessage('the one', { id: '$wanted' })], [fakeMessage('page one')]],
      live: [fakeMessage('now')],
    })

    const { found, reachedStart, messages } = await loadHistoryUntil(client, room, '$wanted')

    expect(found).toBe(true)
    expect(asked).toHaveLength(2)
    expect(reachedStart).toBe(false)
    expect(messages.map((m) => m.body)).toEqual(['the one', 'page three', 'now'])
  })

  it('fetches nothing when the message is already there', async () => {
    const { room, client, asked } = paginatingRoom({
      pages: [[fakeMessage('older')]],
      live: [fakeMessage('here', { id: '$wanted' })],
    })
    expect((await loadHistoryUntil(client, room, '$wanted')).found).toBe(true)
    expect(asked).toEqual([])
  })

  it('says not found at the start of the room, and on a server that answers with nothing', async () => {
    const start = paginatingRoom({ pages: [[fakeMessage('a')], [fakeMessage('b')]] })
    const atStart = await loadHistoryUntil(start.client, start.room, '$gone')
    expect(atStart).toMatchObject({ found: false, reachedStart: true })

    const endless = paginatingRoom({ pages: [], endless: true })
    expect((await loadHistoryUntil(endless.client, endless.room, '$gone')).found).toBe(false)
    expect(endless.asked).toHaveLength(1)
  })
})

describe('a call that rang in the channel', () => {
  // What a reader is owed afterwards: that somebody rang, and whether they
  // picked up. Built from what the room already holds — the ring, the joins
  // and the declines — and nothing is sent for it.
  const ME = '@bob:example.org'
  const CALLER = '@alice:example.org'
  const RANG_AT = 1_700_000_000_000

  const ring = ({ id = '$ring', sender = CALLER, intent = 'm.audio', lifetime = 60_000 as number | undefined } = {}) =>
    fakeEvent({
      id,
      type: 'org.matrix.msc4075.rtc.notification',
      sender,
      ts: RANG_AT,
      content: {
        notification_type: 'ring',
        sender_ts: RANG_AT,
        ...(lifetime === undefined ? {} : { lifetime }),
        'm.call.intent': intent,
        'm.mentions': { user_ids: [], room: true },
      },
    })
  // What the SDK sends today: the stable name, and a sticky membership that
  // says "leave" rather than emptying itself.
  const JOIN = { slot_id: 'm.call#ROOM', member: { id: 'x', membership: 'join' }, msc4354_sticky_key: 'x' }
  const LEAVE = { slot_id: 'm.call#ROOM', member: { id: 'x', membership: 'leave' }, msc4354_sticky_key: 'x' }
  const joining = (sender: string, ts: number, content: Record<string, unknown> = JOIN, type = 'm.rtc.member') =>
    fakeEvent({ type, sender, ts, content })
  const declining = (sender: string, ringId = '$ring') =>
    fakeEvent({
      type: 'org.matrix.msc4310.rtc.decline',
      sender,
      ts: RANG_AT + 5_000,
      content: { 'm.relates_to': { rel_type: 'm.reference', event_id: ringId } },
    })
  const roomWith = (events: MatrixEvent[], sticky: MatrixEvent[] = []) =>
    ({
      ...fakeRoom({ events, members: { [CALLER]: 'Alice' } }),
      myUserId: ME,
      _unstable_getStickyEvents: () => sticky,
    }) as unknown as Room
  const callIn = (events: MatrixEvent[], sticky: MatrixEvent[] = []) =>
    buildMessages(roomWith(events, sticky)).find((m) => m.msgtype === CALL_ENTRY)

  it('is left in the channel, between the messages around it, and the signalling is not', () => {
    const messages = buildMessages(roomWith([
      fakeMessage('before', { ts: RANG_AT - 1_000 }),
      ring(),
      joining(CALLER, RANG_AT + 1),
      fakeMessage('after', { ts: RANG_AT + 1_000 }),
    ]))
    expect(messages.map((m) => m.msgtype)).toEqual(['m.text', CALL_ENTRY, 'm.text'])
    expect(messages[1]).toMatchObject({
      eventId: '$ring',
      sender: CALLER,
      senderDisplayName: 'Alice',
      call: { video: false, expiresAt: RANG_AT + 60_000, mine: false, answered: false, declined: false },
    })
  })

  it('knows a video call from a voice call', () => {
    expect(callIn([ring({ intent: 'm.video' })])?.call?.video).toBe(true)
  })

  it('counts as answered only when this account joined while it was ringing', () => {
    expect(callIn([ring(), joining(ME, RANG_AT + 3_000)])?.call?.answered).toBe(true)
    expect(callIn([ring(), joining(ME, RANG_AT + 120_000)])?.call?.answered).toBe(false)
    expect(callIn([ring(), joining('@carol:example.org', RANG_AT + 3_000)])?.call?.answered).toBe(false)
    // Leaving is not answering, whichever way it is said.
    expect(callIn([ring(), joining(ME, RANG_AT + 3_000, LEAVE)])?.call?.answered).toBe(false)
    expect(callIn([ring(), joining(ME, RANG_AT + 3_000, {})])?.call?.answered).toBe(false)
    // The unstable name counts too.
    expect(callIn([ring(), joining(ME, RANG_AT + 3_000, JOIN, 'org.matrix.msc4143.rtc.member')])?.call?.answered).toBe(true)
  })

  it('finds an answer or a decline that came only through the sticky section, after a gap in the sync', () => {
    expect(callIn([ring()], [joining(ME, RANG_AT + 2_000)])?.call?.answered).toBe(true)
    expect(callIn([ring()], [declining(ME)])?.call?.declined).toBe(true)
  })

  it('counts as declined only when this account said no to this ring', () => {
    expect(callIn([ring(), declining(ME)])?.call?.declined).toBe(true)
    expect(callIn([ring(), declining('@carol:example.org')])?.call?.declined).toBe(false)
    expect(callIn([ring(), declining(ME, '$another')])?.call?.declined).toBe(false)
  })

  it('stops ringing when the caller gives up, as the ring on screen does', () => {
    expect(callIn([ring(), joining(CALLER, RANG_AT + 1), joining(CALLER, RANG_AT + 8_000, LEAVE)])?.call?.expiresAt)
      .toBe(RANG_AT + 8_000)
    // A state membership leaves by emptying itself.
    expect(callIn([ring(), joining(CALLER, RANG_AT + 9_000, {}, 'org.matrix.msc3401.call.member')])?.call?.expiresAt)
      .toBe(RANG_AT + 9_000)
    // Somebody else leaving does not end it.
    expect(callIn([ring(), joining('@carol:example.org', RANG_AT + 8_000, LEAVE)])?.call?.expiresAt)
      .toBe(RANG_AT + 60_000)
  })

  it('knows a call this account started', () => {
    expect(callIn([ring({ sender: ME })])?.call?.mine).toBe(true)
  })

  it('rings for a minute when the ring does not say how long, and never past two', () => {
    expect(callIn([ring({ lifetime: undefined })])?.call?.expiresAt).toBe(RANG_AT + 60_000)
    expect(callIn([ring({ lifetime: 3_600_000 })])?.call?.expiresAt).toBe(RANG_AT + 120_000)
  })
})

describe('a ring into a call that was already running', () => {
  // Somebody joined; nobody started a call. The device that rang could not
  // see who was in it — in an encrypted room, one that signed in after the
  // call began — and everybody who can see more draws nothing for it.
  const FRED = '@fred:example.org'
  const KLAUS = '@klaus:example.org'
  const RANG_AT = 1_700_000_000_000

  const member = (sender: string, device: string, ts: number, options: { leave?: boolean; joinedAt?: number; id?: string; slot?: string } = {}) =>
    fakeEvent({
      id: options.id,
      type: 'm.rtc.member',
      sender,
      ts,
      content: options.leave
        ? { slot_id: options.slot ?? 'm.call#ROOM', member: { id: `${sender}:${device}`, membership: 'leave' }, msc4354_sticky_key: `${sender}:${device}` }
        : {
            slot_id: options.slot ?? 'm.call#ROOM',
            application: { type: 'm.call', ...(options.joinedAt === undefined ? {} : { [JOINED_AT_KEY]: options.joinedAt }) },
            member: { id: `${sender}:${device}`, device_id: device, user_id: sender, membership: 'join' },
            msc4354_sticky_key: `${sender}:${device}`,
          },
    })
  const ring = (sender = KLAUS, parent?: string) =>
    fakeEvent({
      id: '$ring',
      type: 'org.matrix.msc4075.rtc.notification',
      sender,
      ts: RANG_AT,
      content: {
        slot_id: 'm.call#ROOM',
        notification_type: 'ring',
        sender_ts: RANG_AT,
        lifetime: 60_000,
        'm.mentions': { user_ids: [], room: true },
        ...(parent === undefined ? {} : { 'm.relates_to': { rel_type: 'm.reference', event_id: parent } }),
      },
    })
  const roomOf = (events: MatrixEvent[], me = FRED) =>
    ({ ...fakeRoom({ events }), myUserId: me, _unstable_getStickyEvents: () => [] }) as unknown as Room
  const drawn = (events: MatrixEvent[], me = FRED) =>
    buildMessages(roomOf(events, me)).some((m) => m.msgtype === CALL_ENTRY)

  it('is no line for whoever was already in the call: no missed call', () => {
    // The case from the test instance: Fred started the call, Klaus's new
    // phone joined two minutes later and rang.
    expect(drawn([member(FRED, 'LAPTOP', RANG_AT - 120_000), member(KLAUS, 'PHONE', RANG_AT - 1, { id: '$k' }), ring(KLAUS, '$k')])).toBe(false)
    expect(ringIntoRunningCall(ring(KLAUS, '$k'), [member(FRED, 'LAPTOP', RANG_AT - 120_000), member(KLAUS, 'PHONE', RANG_AT - 1, { id: '$k' })])).toBe(true)
  })

  it('is no line for the one who rang either, once the membership reaches them again', () => {
    // Sent again for the phone after it rang, but carrying when Fred joined.
    expect(drawn([member(KLAUS, 'PHONE', RANG_AT - 1, { id: '$k' }), ring(KLAUS, '$k'), member(FRED, 'LAPTOP', RANG_AT + 1_500, { joinedAt: RANG_AT - 120_000 })], KLAUS)).toBe(false)
  })

  it('is still a call when nobody else was in it', () => {
    expect(drawn([member(KLAUS, 'PHONE', RANG_AT - 1, { id: '$k' }), ring(KLAUS, '$k')])).toBe(true)
  })

  it('is still a call when the others joined only after it rang: that is answering', () => {
    expect(drawn([member(KLAUS, 'PHONE', RANG_AT - 1, { id: '$k' }), ring(KLAUS, '$k'), member(FRED, 'LAPTOP', RANG_AT + 3_000)])).toBe(true)
  })

  it('is still a call when the one who was there had left again, or their membership had run out', () => {
    expect(drawn([
      member(FRED, 'LAPTOP', RANG_AT - 120_000),
      member(FRED, 'LAPTOP', RANG_AT - 60_000, { leave: true }),
      ring(KLAUS),
    ])).toBe(true)
    expect(drawn([member(FRED, 'LAPTOP', RANG_AT - 3_600_000), ring(KLAUS)])).toBe(true)
  })

  it('counts somebody who left and came back before the ring', () => {
    expect(drawn([
      member(FRED, 'LAPTOP', RANG_AT - 120_000),
      member(FRED, 'LAPTOP', RANG_AT - 60_000, { leave: true }),
      member(FRED, 'LAPTOP', RANG_AT - 30_000),
      ring(KLAUS),
    ])).toBe(false)
  })

  it("does not count the ringer's own device, but does count their other one", () => {
    // Klaus on the laptop all along, then on the phone as well.
    expect(drawn([member(KLAUS, 'LAPTOP', RANG_AT - 120_000), member(KLAUS, 'PHONE', RANG_AT - 1, { id: '$k' }), ring(KLAUS, '$k')])).toBe(false)
    // Without the membership the ring belongs to, everything the ringer sent is left out.
    expect(drawn([member(KLAUS, 'LAPTOP', RANG_AT - 120_000), ring(KLAUS)])).toBe(true)
  })

  it('does not count somebody in a different call', () => {
    expect(drawn([member(FRED, 'LAPTOP', RANG_AT - 120_000, { slot: 'm.call#OTHER' }), ring(KLAUS)])).toBe(true)
  })
})

describe('polls in the timeline', () => {
  const ME = '@me:example.org'
  const ANN = '@ann:example.org'
  const BOB = '@bob:example.org'
  const MOD = '@mod:example.org'

  /** A fake event with the relation a real one reads from its content. */
  const withRelation = (event: MatrixEvent): MatrixEvent =>
    Object.assign(event, {
      getRelation: () => (event.getContent() as { 'm.relates_to'?: unknown })['m.relates_to'] ?? null,
    })
  const start = (sender = ANN, kind = 'org.matrix.msc3381.poll.disclosed') =>
    withRelation(fakeEvent({
      id: '$poll',
      type: 'org.matrix.msc3381.poll.start',
      sender,
      ts: 1_000,
      content: {
        'org.matrix.msc3381.poll.start': {
          question: { 'org.matrix.msc1767.text': 'Lunch where?' },
          kind,
          max_selections: 1,
          answers: [
            { id: 'a', 'org.matrix.msc1767.text': 'Pizza' },
            { id: 'b', 'org.matrix.msc1767.text': 'Sushi' },
          ],
        },
        'org.matrix.msc1767.text': 'Lunch where?\n1. Pizza\n2. Sushi',
      },
    }))
  const vote = (sender: string, ts: number, answers: string[]) =>
    withRelation(fakeEvent({
      type: 'org.matrix.msc3381.poll.response',
      sender,
      ts,
      content: {
        'm.relates_to': { rel_type: 'm.reference', event_id: '$poll' },
        'org.matrix.msc3381.poll.response': { answers },
      },
    }))
  const ending = (sender: string, ts: number) =>
    withRelation(fakeEvent({
      type: 'org.matrix.msc3381.poll.end',
      sender,
      ts,
      content: { 'm.relates_to': { rel_type: 'm.reference', event_id: '$poll' }, 'org.matrix.msc3381.poll.end': {} },
    }))
  const roomWith = (events: MatrixEvent[]) =>
    ({
      ...fakeRoom({ events, members: { [ANN]: 'Ann' } }),
      myUserId: ME,
      currentState: { maySendRedactionForEvent: (_event: MatrixEvent, userId: string) => userId === MOD },
    }) as unknown as Room
  const pollIn = (events: MatrixEvent[]) => buildMessages(roomWith(events)).find((m) => m.msgtype === POLL_ENTRY)

  it('draws the start as one entry, and the votes and the end as part of it', () => {
    const messages = buildMessages(roomWith([
      withRelation(fakeMessage('before', { ts: 500 })),
      start(),
      vote(BOB, 2_000, ['a']),
      ending(ANN, 3_000),
    ]))
    expect(messages.map((m) => m.msgtype)).toEqual(['m.text', POLL_ENTRY])
    expect(messages[1]).toMatchObject({
      eventId: '$poll',
      senderDisplayName: 'Ann',
      body: 'Lunch where?\n1. Pizza\n2. Sushi',
    })
  })

  it('counts the votes, and knows which is mine', () => {
    const poll = pollIn([start(), vote(BOB, 2_000, ['a']), vote(ME, 2_100, ['b']), vote(BOB, 2_200, ['b'])])?.poll
    expect(poll).toMatchObject({
      question: 'Lunch where?',
      answers: [
        { id: 'a', text: 'Pizza', votes: 0 },
        { id: 'b', text: 'Sushi', votes: 2 },
      ],
      voters: 2,
      mine: ['b'],
      ended: false,
      disclosed: true,
    })
  })

  it('ends with an end from whoever started it, or from a moderator, and not from anybody else', () => {
    expect(pollIn([start(), ending(BOB, 2_000)])?.poll?.ended).toBe(false)
    expect(pollIn([start(), ending(ANN, 2_000)])?.poll?.ended).toBe(true)
    expect(pollIn([start(), ending(MOD, 2_000)])?.poll?.ended).toBe(true)
  })

  it('stops counting at the end', () => {
    const poll = pollIn([start(), vote(BOB, 2_000, ['a']), ending(ANN, 3_000), vote(BOB, 4_000, ['b'])])?.poll
    expect(poll?.answers.map((a) => a.votes)).toEqual([1, 0])
  })

  it('may be ended by whoever started it, while it runs', () => {
    expect(pollIn([start(ME)])?.poll?.canEnd).toBe(true)
    expect(pollIn([start(ANN)])?.poll?.canEnd).toBe(false)
    expect(pollIn([start(ME), ending(ME, 2_000)])?.poll?.canEnd).toBe(false)
  })

  it('says how many votes it could not read, rather than leaving them out without a word', () => {
    const sealed = withRelation(fakeEvent({
      type: 'm.room.encrypted',
      sender: BOB,
      ts: 2_000,
      content: { 'm.relates_to': { rel_type: 'm.reference', event_id: '$poll' }, algorithm: 'm.megolm.v1.aes-sha2' },
    }))
    const messages = buildMessages(roomWith([start(), sealed]))
    // Not drawn as a message it cannot read: it is a vote.
    expect(messages).toHaveLength(1)
    expect(messages[0].poll?.unreadableVotes).toBe(1)
  })

  it('shows a poll it cannot read as the text that came with it', () => {
    const odd = withRelation(fakeEvent({
      type: 'org.matrix.msc3381.poll.start',
      content: { 'org.matrix.msc1767.text': 'A poll from the future' },
    }))
    expect(buildMessages(roomWith([odd]))).toMatchObject([{ msgtype: 'm.text', body: 'A poll from the future' }])
  })

  describe('in a thread', () => {
    const root = () => withRelation(fakeMessage('Where shall we eat?', { id: '$root', ts: 500 }))
    /** A poll started in the thread under `$root`, as Element sends one. */
    const inThread = (fallingBack = true) => {
      const poll = start()
      const content = poll.getContent() as Record<string, unknown>
      content['m.relates_to'] = {
        rel_type: 'm.thread',
        event_id: '$root',
        is_falling_back: fallingBack,
        'm.in_reply_to': { event_id: '$root' },
      }
      return poll
    }

    it('shows it in the thread, with its votes, and not in the channel', () => {
      const room = roomWith([root(), inThread(), vote(BOB, 2_000, ['b'])])
      const channel = buildMessages(room)
      expect(channel.map((m) => m.eventId)).toEqual(['$root'])
      expect(channel[0].replyCount).toBe(1)

      const thread = buildThreadMessages(room, '$root')
      expect(thread).toHaveLength(1)
      expect(thread[0]).toMatchObject({ msgtype: POLL_ENTRY, threadRootEventId: '$root' })
      expect(thread[0].poll?.answers.map((a) => a.votes)).toEqual([0, 1])
    })

    it('shows it in the channel too when it was sent there as well', () => {
      const room = roomWith([root(), inThread(false)])
      expect(buildMessages(room).map((m) => m.msgtype)).toEqual(['m.text', POLL_ENTRY])
      expect(buildThreadMessages(room, '$root').map((m) => m.msgtype)).toEqual([POLL_ENTRY])
    })
  })
})
