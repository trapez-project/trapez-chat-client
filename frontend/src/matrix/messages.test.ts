// @vitest-environment jsdom
//
// A DOM, because `sendText` renders Markdown to HTML and `toHtml` runs the
// result through DOMPurify. See the note at the top of timeline.test.ts and
// the entry in TODO.md: `utils/markdown.ts` is the one thing keeping
// `src/matrix/` from running in plain Node.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const authedFetch = vi.fn()
vi.mock('./sessionWorker', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sessionWorker')>()),
  authedFetch: (...args: unknown[]) => authedFetch(...args),
}))
import {
  aggregateReactions,
  canPin,
  canRedact,
  fetchUrlPreview,
  isRemoved,
  msgtypeFor,
  pinnedEventIds,
  powerLevelOf,
  redactEvent,
  roomCreators,
  replyTargets,
  sendEdit,
  sendFile,
  sendPollStart,
  sendReaction,
  sendReply,
  sendText,
  setPinnedEvents,
  togglePinned,
} from './messages'
import type { PowerLevels } from './messages'
import { fakeClient, fakeEvent, fakeMessage, fakeRoom, fakeThreadReply } from '@trapez-project/matrix-core/test'
import { decryptAttachment, encryptedFileOf } from '@trapez-project/matrix-core'
import type { MatrixEvent } from 'matrix-js-sdk'

const ROOM = '!room:example.org'
const ALICE = '@alice:example.org'
const BOB = '@bob:example.org'

/**
 * A reaction event.
 *
 * The library's fakes do not know about reactions yet — they were written
 * before this client could send one. Rather than wait for the library, the
 * shape is spelled out here, which also makes the test readable: a reaction
 * *is* its `m.annotation` relation and nothing else.
 */
function fakeReaction(
  targetId: string,
  key: string,
  { sender = ALICE, id }: { sender?: string; id?: string } = {},
): MatrixEvent {
  return fakeEvent({
    id,
    sender,
    type: 'm.reaction',
    content: { 'm.relates_to': { rel_type: 'm.annotation', event_id: targetId, key } },
  })
}

/** A plain reply — `m.in_reply_to` with no thread anywhere near it. */
function fakeReply(targetId: string, body: string, options: { id?: string } = {}): MatrixEvent {
  return fakeEvent({
    ...options,
    content: {
      msgtype: 'm.text',
      body,
      'm.relates_to': { 'm.in_reply_to': { event_id: targetId } },
    },
  })
}

/**
 * A client that can redact and write room state.
 *
 * `fakeClient` covers what the library needs; deleting a message and pinning
 * one are this repository's additions, so the two methods are added here. Both
 * belong in the library's fakes once redaction moves there.
 */
function fakeClientWithState() {
  const fake = fakeClient()
  const redacted: { roomId: string; eventId: string; reason?: string }[] = []
  const state: { roomId: string; type: string; content: Record<string, unknown> }[] = []
  Object.assign(fake.client, {
    redactEvent: async (
      roomId: string,
      eventId: string,
      _txnId?: string,
      opts?: { reason?: string },
    ) => {
      redacted.push({ roomId, eventId, reason: opts?.reason })
      return { event_id: '$redaction' }
    },
    sendStateEvent: async (roomId: string, type: string, content: Record<string, unknown>) => {
      state.push({ roomId, type, content })
      return { event_id: '$state' }
    },
  })
  return { ...fake, redacted, state }
}

/** A file, without needing a browser to make one. */
function file(name: string, type: string, size = 10): File {
  return { name, type, size } as unknown as File
}

describe('sendText', () => {
  it('sends the Markdown and the HTML it renders to', async () => {
    const fake = fakeClient()
    await sendText(fake.client, ROOM, 'a **bold** claim')

    expect(fake.sent).toHaveLength(1)
    expect(fake.sent[0].roomId).toBe(ROOM)
    expect(fake.sent[0].type).toBe('m.room.message')
    // Both, always: a client that does not speak this one's Markdown shows
    // the HTML, and one that shows neither still has the plain body.
    expect(fake.sent[0].content.body).toBe('a **bold** claim')
    expect(fake.sent[0].content.formatted_body).toContain('<strong>bold</strong>')
  })

  it('sends an action as an emote, formatted like any message', async () => {
    const fake = fakeClient()
    await sendText(fake.client, ROOM, 'waves *slowly*', { emote: true })
    expect(fake.sent[0].content.msgtype).toBe('m.emote')
    expect(fake.sent[0].content.body).toBe('waves *slowly*')
    expect(fake.sent[0].content.formatted_body).toContain('<em>slowly</em>')
  })

  it('sends an ordinary message with no relation at all', async () => {
    const fake = fakeClient()
    await sendText(fake.client, ROOM, 'plain')
    expect(fake.sent[0].content['m.relates_to']).toBeUndefined()
  })

  describe('in a thread', () => {
    it('relates the reply to its root', async () => {
      const fake = fakeClient()
      await sendText(fake.client, ROOM, 'reply', { threadRootId: '$root' })

      expect(fake.sent[0].content['m.relates_to']).toMatchObject({
        rel_type: 'm.thread',
        event_id: '$root',
      })
    })

    it('adds the reply fallback by default, so the reply reaches the channel', async () => {
      const fake = fakeClient()
      await sendText(fake.client, ROOM, 'reply', { threadRootId: '$root' })

      expect(fake.sent[0].content['m.relates_to'])
        .toHaveProperty('m.in_reply_to', { event_id: '$root' })
    })

    it('leaves the fallback out when the sender said not to', async () => {
      // This is the whole of "also post to channel": without the fallback,
      // `buildMessages` keeps the reply out of the channel timeline.
      const fake = fakeClient()
      await sendText(fake.client, ROOM, 'reply', {
        threadRootId: '$root',
        alsoInChannel: false,
      })

      expect(fake.sent[0].content['m.relates_to']).not.toHaveProperty('m.in_reply_to')
    })
  })
})

/**
 * A preview chosen in the message box goes inside the message. Its picture is
 * copied from the homeserver's preview cache into a file of the room —
 * encrypted where attachments are — so that it lasts as long as the message
 * and is as private as the room.
 */
describe('sendText with a preview', () => {
  const picture = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6])
  const result = { title: 'The agenda', description: 'Tuesday', imageUrl: 'mxc://example.org/cached' }

  function withUploads(fake: ReturnType<typeof fakeClient>) {
    const uploads: Array<{ body: Blob; options: unknown }> = []
    fake.client.uploadContent = (async (body: Blob, options: unknown) => {
      uploads.push({ body, options })
      return { content_uri: `mxc://example.org/upload${uploads.length}` }
    }) as never
    return uploads
  }

  afterEach(() => authedFetch.mockReset())

  it('says "none" when the sender removed the preview, so that readers do not fetch one', async () => {
    const fake = fakeClient({ rooms: { [ROOM]: fakeRoom({ roomId: ROOM }) } })
    await sendText(fake.client, ROOM, 'see https://example.org/', { preview: { url: 'https://example.org/', removed: true } })
    expect(fake.sent[0].content['com.beeper.linkpreviews']).toEqual([])
  })

  it('sends nothing about previews when none was chosen', async () => {
    const fake = fakeClient({ rooms: { [ROOM]: fakeRoom({ roomId: ROOM }) } })
    await sendText(fake.client, ROOM, 'see https://example.org/')
    expect(fake.sent[0].content).not.toHaveProperty('com.beeper.linkpreviews')
  })

  it('copies the picture into a file of an open room, under no name', async () => {
    const fake = fakeClient({ rooms: { [ROOM]: fakeRoom({ roomId: ROOM }) } })
    const uploads = withUploads(fake)
    authedFetch.mockResolvedValueOnce(new Response(picture, { headers: { 'Content-Type': 'image/jpeg' } }))

    await sendText(fake.client, ROOM, 'https://example.org/agenda', { preview: { url: 'https://example.org/agenda', result } })

    // A scaled copy from the homeserver's cache, not the full original.
    expect(authedFetch.mock.calls[0][0]).toContain('example.org/cached')
    expect(authedFetch.mock.calls[0][0]).toMatch(/method=scale/)
    expect(uploads[0].options).toEqual({ type: 'image/jpeg', includeFilename: false })
    expect(fake.sent[0].content['com.beeper.linkpreviews']).toEqual([{
      matched_url: 'https://example.org/agenda',
      'og:title': 'The agenda',
      'og:description': 'Tuesday',
      'og:image': 'mxc://example.org/upload1',
      'og:image:type': 'image/jpeg',
      'matrix:image:size': picture.length,
    }])
  })

  it('encrypts the picture in an encrypted room, and the key goes in the message', async () => {
    const fake = fakeClient({ rooms: { [ROOM]: fakeRoom({ roomId: ROOM, encrypted: true }) } })
    const uploads = withUploads(fake)
    authedFetch.mockResolvedValueOnce(new Response(picture, { headers: { 'Content-Type': 'image/jpeg' } }))

    await sendText(fake.client, ROOM, 'https://example.org/agenda', { preview: { url: 'https://example.org/agenda', result } })

    expect(uploads[0].options).toEqual({ type: 'application/octet-stream', includeFilename: false })
    const [entry] = fake.sent[0].content['com.beeper.linkpreviews'] as Array<Record<string, unknown>>
    expect(entry).not.toHaveProperty('og:image')
    const file = encryptedFileOf({ file: entry['beeper:image:encryption'] })
    expect(file?.url).toBe('mxc://example.org/upload1')
    const opened = await decryptAttachment(await uploads[0].body.arrayBuffer(), file!)
    expect([...opened]).toEqual([...picture])
  })

  it('sends the words without the picture when the picture cannot be had', async () => {
    const fake = fakeClient({ rooms: { [ROOM]: fakeRoom({ roomId: ROOM }) } })
    const uploads = withUploads(fake)
    authedFetch.mockResolvedValueOnce(new Response(null, { status: 404 }))

    await sendText(fake.client, ROOM, 'https://example.org/agenda', { preview: { url: 'https://example.org/agenda', result } })

    expect(uploads).toEqual([])
    expect(fake.sent[0].content['com.beeper.linkpreviews']).toEqual([{
      matched_url: 'https://example.org/agenda',
      'og:title': 'The agenda',
      'og:description': 'Tuesday',
    }])
  })

  it('leaves out a picture too large to send along', async () => {
    const fake = fakeClient({ rooms: { [ROOM]: fakeRoom({ roomId: ROOM }) } })
    const uploads = withUploads(fake)
    authedFetch.mockResolvedValueOnce(new Response(new Uint8Array(2 * 1024 * 1024), { headers: { 'Content-Type': 'image/png' } }))

    await sendText(fake.client, ROOM, 'https://example.org/agenda', { preview: { url: 'https://example.org/agenda', result } })

    expect(uploads).toEqual([])
    expect(fake.sent[0].content['com.beeper.linkpreviews']).toEqual([
      expect.not.objectContaining({ 'og:image': expect.anything() }),
    ])
  })
})

describe('sendEdit', () => {
  it('replaces the message it names', async () => {
    const fake = fakeClient()
    await sendEdit(fake.client, ROOM, '$original', 'corrected')

    expect(fake.sent[0].content['m.relates_to'])
      .toEqual({ rel_type: 'm.replace', event_id: '$original' })
  })

  it('carries the new text twice, for clients that know about edits and those that do not', async () => {
    const fake = fakeClient()
    await sendEdit(fake.client, ROOM, '$original', 'corrected')

    expect(fake.sent[0].content['m.new_content']).toMatchObject({ body: 'corrected' })
    // The starred fallback is what a client with no idea about edits shows.
    // Leaving it out would make every edit read as a bare "* ".
    expect(fake.sent[0].content.body).toBe('* corrected')
  })

  it('renders the new text as HTML too', async () => {
    const fake = fakeClient()
    await sendEdit(fake.client, ROOM, '$original', 'now **bold**')

    const newContent = fake.sent[0].content['m.new_content'] as Record<string, unknown>
    expect(newContent.formatted_body).toContain('<strong>bold</strong>')
  })
})

describe('msgtypeFor', () => {
  it.each([
    ['image/png', 'm.image'],
    ['image/svg+xml', 'm.image'],
    ['video/mp4', 'm.video'],
    ['audio/ogg', 'm.audio'],
    ['application/pdf', 'm.file'],
    ['', 'm.file'],
  ])('calls %s a %s', (mime, expected) => {
    expect(msgtypeFor(mime)).toBe(expected)
  })
})

describe('sendFile', () => {
  /** A client whose room is open, so files go up as they are. */
  const openRoom = (options: Parameters<typeof fakeClient>[0] = {}) =>
    fakeClient({ ...options, rooms: { [ROOM]: fakeRoom({ roomId: ROOM }) } })

  /**
   * The browser reading a picture's size: jsdom loads no pictures, so this
   * one says every picture is 640×480, or that it cannot read any.
   */
  let readable = true
  class FakeImage {
    naturalWidth = 0
    naturalHeight = 0
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(_url: string) {
      queueMicrotask(() => {
        if (!readable) return this.onerror?.()
        this.naturalWidth = 640
        this.naturalHeight = 480
        this.onload?.()
      })
    }
  }
  beforeEach(() => {
    readable = true
    vi.stubGlobal('Image', FakeImage)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:picture')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('uploads the file first and sends what came back, in an open room', async () => {
    const fake = openRoom({ uploadUri: 'mxc://example.org/xyz' })
    await sendFile(fake.client, ROOM, file('photo.png', 'image/png', 4096))

    expect(fake.uploaded.map((f) => f.name)).toEqual(['photo.png'])
    expect(fake.sent[0].content).toMatchObject({
      msgtype: 'm.image',
      body: 'photo.png',
      url: 'mxc://example.org/xyz',
      info: { mimetype: 'image/png', size: 4096, w: 640, h: 480 },
    })
  })

  it('sends a picture without its size when the browser cannot read it, and a file never with one', async () => {
    readable = false
    const fake = openRoom()
    await sendFile(fake.client, ROOM, file('broken.png', 'image/png', 10))
    expect(fake.sent[0].content.info).toEqual({ mimetype: 'image/png', size: 10 })

    readable = true
    await sendFile(fake.client, ROOM, file('report.pdf', 'application/pdf', 10))
    expect(fake.sent[1].content.info).toEqual({ mimetype: 'application/pdf', size: 10 })
  })

  it('repeats the name for a generic file, which is listed rather than shown', async () => {
    const fake = openRoom()
    await sendFile(fake.client, ROOM, file('report.pdf', 'application/pdf'))
    expect(fake.sent[0].content.filename).toBe('report.pdf')
  })

  it('does not repeat it for a picture, which needs no caption', async () => {
    const fake = openRoom()
    await sendFile(fake.client, ROOM, file('photo.png', 'image/png'))
    expect(fake.sent[0].content.filename).toBeUndefined()
  })

  it('can go into a thread like any other message', async () => {
    const fake = openRoom()
    await sendFile(fake.client, ROOM, file('a.png', 'image/png'), {
      threadRootId: '$root',
      alsoInChannel: false,
    })

    expect(fake.sent[0].content['m.relates_to']).toMatchObject({
      rel_type: 'm.thread',
      event_id: '$root',
    })
    expect(fake.sent[0].content['m.relates_to']).not.toHaveProperty('m.in_reply_to')
  })

  describe('in an encrypted room', () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8])
    const encryptedRoom = () => {
      const fake = fakeClient({
        uploadUri: 'mxc://example.org/ciphertext',
        rooms: { [ROOM]: fakeRoom({ roomId: ROOM, encrypted: true }) },
      })
      const uploads: Array<{ body: Blob; options: unknown }> = []
      fake.client.uploadContent = (async (body: Blob, options: unknown) => {
        uploads.push({ body, options })
        return { content_uri: 'mxc://example.org/ciphertext' }
      }) as never
      return { fake, uploads }
    }

    it('uploads ciphertext under no name, and puts the key into the event instead of an address', async () => {
      const { fake, uploads } = encryptedRoom()
      await sendFile(fake.client, ROOM, new File([picture], 'secret.png', { type: 'image/png' }))

      expect(uploads).toHaveLength(1)
      const uploaded = new Uint8Array(await uploads[0].body.arrayBuffer())
      expect(uploaded).toHaveLength(picture.length)
      expect([...uploaded.subarray(0, 8)]).not.toEqual([...picture.subarray(0, 8)])
      expect(uploads[0].options).toEqual({ type: 'application/octet-stream', includeFilename: false })

      const content = fake.sent[0].content
      expect(content).not.toHaveProperty('url')
      expect(content).toMatchObject({
        msgtype: 'm.image',
        body: 'secret.png',
        info: { mimetype: 'image/png', size: picture.length },
        file: { url: 'mxc://example.org/ciphertext', v: 'v2', key: { alg: 'A256CTR' } },
      })
    })

    it('sends what opens again into the file that was chosen', async () => {
      const { fake, uploads } = encryptedRoom()
      await sendFile(fake.client, ROOM, new File([picture], 'secret.png', { type: 'image/png' }))

      const file = encryptedFileOf(fake.sent[0].content)
      expect(file).toBeDefined()
      const opened = await decryptAttachment(await uploads[0].body.arrayBuffer(), file!)
      expect([...opened]).toEqual([...picture])
    })

    it('encrypts when it cannot tell what kind of room this is', async () => {
      const fake = fakeClient()
      const uploads: Blob[] = []
      fake.client.uploadContent = (async (body: Blob) => {
        uploads.push(body)
        return { content_uri: 'mxc://example.org/ciphertext' }
      }) as never

      await sendFile(fake.client, '!unknown:example.org', new File([picture], 'a.png', { type: 'image/png' }))

      expect(fake.sent[0].content).toHaveProperty('file')
      expect(fake.sent[0].content).not.toHaveProperty('url')
    })
  })
})

describe('fetchUrlPreview', () => {
  it('reads the Open Graph tags the homeserver found', async () => {
    const fake = fakeClient({ preview: {
      'og:title': 'A page',
      'og:description': 'about something',
      'og:image': 'mxc://example.org/img',
      'og:url': 'https://example.org/canonical',
    } })

    expect(await fetchUrlPreview(fake.client, 'https://example.org/x')).toEqual({
      title: 'A page',
      description: 'about something',
      imageUrl: 'mxc://example.org/img',
      canonicalUrl: 'https://example.org/canonical',
    })
  })

  it('falls back to the URL asked about when the page names no canonical one', async () => {
    const fake = fakeClient({ preview: { 'og:title': 'A page' } })
    const result = await fetchUrlPreview(fake.client, 'https://example.org/x')
    expect(result?.canonicalUrl).toBe('https://example.org/x')
  })

  it('offers nothing when there is no title', async () => {
    // A card with an empty heading looks like something went wrong. A plain
    // link does not.
    const fake = fakeClient({ preview: { 'og:description': 'no title here' } })
    expect(await fetchUrlPreview(fake.client, 'https://example.org/x')).toBeNull()
  })

  it('stays quiet when the server could not fetch the page', async () => {
    // Not an error the person who pasted a link needs to hear about, and
    // certainly not one that should reach a React error boundary.
    const fake = fakeClient({ preview: new Error('M_UNKNOWN') })
    expect(await fetchUrlPreview(fake.client, 'https://example.org/x')).toBeNull()
  })
})

// ── Reactions ────────────────────────────────────────────────────────────────

describe('sendReaction', () => {
  it('annotates the message it names', async () => {
    const fake = fakeClient()
    await sendReaction(fake.client, ROOM, '$one', '👍')

    expect(fake.sent[0].type).toBe('m.reaction')
    expect(fake.sent[0].content['m.relates_to']).toEqual({
      rel_type: 'm.annotation',
      event_id: '$one',
      key: '👍',
    })
  })

  it('sends the emoji itself, not a shortcode', async () => {
    // The picker is local Unicode — no CDN, no image sprite, nothing fetched.
    // A `:thumbsup:` on the wire would make every other client show literal
    // text where an emoji belongs.
    const fake = fakeClient()
    await sendReaction(fake.client, ROOM, '$one', '🎉')
    const rel = fake.sent[0].content['m.relates_to'] as { key: string }
    expect(rel.key).toBe('🎉')
  })
})

describe('aggregateReactions', () => {
  it('finds nothing in a timeline with no reactions in it', () => {
    expect(aggregateReactions([fakeMessage('one'), fakeMessage('two')])).toEqual({})
  })

  it('counts the people who sent the same emoji', () => {
    const groups = aggregateReactions([
      fakeMessage('hello', { id: '$one' }),
      fakeReaction('$one', '👍', { sender: ALICE }),
      fakeReaction('$one', '👍', { sender: BOB }),
    ])
    expect(groups['$one']).toEqual([{ key: '👍', count: 2, senders: [ALICE, BOB] }])
  })

  it('counts one person once, however many times they sent it', () => {
    // Two devices, or a double click. Matrix has no rule against sending the
    // same annotation twice, so the count has to be of people.
    const groups = aggregateReactions([
      fakeReaction('$one', '👍', { sender: ALICE, id: '$r1' }),
      fakeReaction('$one', '👍', { sender: ALICE, id: '$r2' }),
    ])
    expect(groups['$one'][0].count).toBe(1)
  })

  it('keeps different emoji apart, in the order they first appeared', () => {
    const groups = aggregateReactions([
      fakeReaction('$one', '🎉', { sender: BOB }),
      fakeReaction('$one', '👍', { sender: ALICE }),
    ])
    expect(groups['$one'].map((g) => g.key)).toEqual(['🎉', '👍'])
  })

  it('keeps reactions to different messages apart', () => {
    const groups = aggregateReactions([
      fakeReaction('$one', '👍'),
      fakeReaction('$two', '👎'),
    ])
    expect(Object.keys(groups).sort()).toEqual(['$one', '$two'])
  })

  it('names your own reaction, so it can be taken back', () => {
    // Removing a reaction is redacting the event you sent, so the id of that
    // event is the whole of what the interface needs to offer a toggle.
    const groups = aggregateReactions(
      [
        fakeReaction('$one', '👍', { sender: BOB, id: '$bobs' }),
        fakeReaction('$one', '👍', { sender: ALICE, id: '$mine' }),
      ],
      ALICE,
    )
    expect(groups['$one'][0].mineEventId).toBe('$mine')
  })

  it('leaves your own reaction unnamed when none of them is yours', () => {
    const groups = aggregateReactions([fakeReaction('$one', '👍', { sender: BOB })], ALICE)
    expect(groups['$one'][0].mineEventId).toBeUndefined()
  })

  it('forgets a reaction that has been redacted', () => {
    // matrix-js-sdk strips the content of a redacted event in place and leaves
    // it in the timeline. A reaction with no relation left is no longer a
    // reaction, which is exactly what taking one back has to look like — and
    // it is why nothing here asks the SDK whether an event was redacted.
    const redacted = fakeEvent({ type: 'm.reaction', content: {} })
    expect(aggregateReactions([redacted])).toEqual({})
  })

  it('ignores an annotation with no key, rather than counting a blank one', () => {
    const malformed = fakeEvent({
      type: 'm.reaction',
      content: { 'm.relates_to': { rel_type: 'm.annotation', event_id: '$one' } },
    })
    expect(aggregateReactions([malformed])).toEqual({})
  })

  it('ignores a message that merely looks like one', () => {
    expect(aggregateReactions([fakeMessage('👍')])).toEqual({})
  })
})

// ── Replies ──────────────────────────────────────────────────────────────────

describe('sendReply', () => {
  it('points at the message it answers', async () => {
    const fake = fakeClient()
    await sendReply(fake.client, ROOM, 'quite so', '$one')

    expect(fake.sent[0].content['m.relates_to'])
      .toEqual({ 'm.in_reply_to': { event_id: '$one' } })
  })

  it('is not a thread, and says so by having no thread relation', async () => {
    // The two must not be confused: a reply is inline in the channel, a thread
    // reply lives in the thread pane. `buildMessages` tells them apart by
    // `rel_type`, so a reply must not carry one.
    const fake = fakeClient()
    await sendReply(fake.client, ROOM, 'quite so', '$one')
    const rel = fake.sent[0].content['m.relates_to'] as Record<string, unknown>
    expect(rel.rel_type).toBeUndefined()
  })

  it('carries the Markdown and the HTML, like any other message', async () => {
    const fake = fakeClient()
    await sendReply(fake.client, ROOM, 'a **bold** answer', '$one')
    expect(fake.sent[0].content.body).toBe('a **bold** answer')
    expect(fake.sent[0].content.formatted_body).toContain('<strong>bold</strong>')
  })
})

describe('replyTargets', () => {
  it('files a reply under the message it answers', () => {
    expect(replyTargets([fakeReply('$one', 'quite so', { id: '$two' })]))
      .toEqual({ $two: '$one' })
  })

  it('leaves an ordinary message out', () => {
    expect(replyTargets([fakeMessage('hello')])).toEqual({})
  })

  it('does not mistake a thread reply for a reply', () => {
    // A thread reply posted to the channel as well carries `m.in_reply_to` as
    // a fallback — that is how `buildMessages` decides it belongs in the
    // channel. Reading it as a quote-reply would draw every thread reply
    // twice: once as a thread, once as a quote.
    const alsoInChannel = fakeThreadReply('$root', 'in the thread', {
      alsoInChannel: true,
      id: '$two',
    })
    expect(replyTargets([alsoInChannel])).toEqual({})
  })

  it('ignores an edit, whose relation is about replacement', () => {
    const edit = fakeEvent({
      id: '$edit',
      content: {
        msgtype: 'm.text',
        body: '* corrected',
        'm.new_content': { msgtype: 'm.text', body: 'corrected' },
        'm.relates_to': {
          rel_type: 'm.replace',
          event_id: '$one',
          'm.in_reply_to': { event_id: '$zero' },
        },
      },
    })
    expect(replyTargets([edit])).toEqual({})
  })

  it('ignores anything that is not a message', () => {
    const notAMessage = fakeEvent({
      type: 'm.room.member',
      content: { 'm.relates_to': { 'm.in_reply_to': { event_id: '$one' } } },
    })
    expect(replyTargets([notAMessage])).toEqual({})
  })
})

// ── Deleting ─────────────────────────────────────────────────────────────────

describe('redactEvent', () => {
  it('asks the server to redact the event in the room it is in', async () => {
    const fake = fakeClientWithState()
    await redactEvent(fake.client, ROOM, '$one')
    expect(fake.redacted).toEqual([{ roomId: ROOM, eventId: '$one', reason: undefined }])
  })

  it('passes a reason on when one was given', async () => {
    const fake = fakeClientWithState()
    await redactEvent(fake.client, ROOM, '$one', 'posted by mistake')
    expect(fake.redacted[0].reason).toBe('posted by mistake')
  })
})

describe('isRemoved', () => {
  it('recognises what a redaction leaves behind: nothing', () => {
    // A redacted event stays in the timeline with its content stripped, so
    // the message built from it has no body, no HTML and no file. Without
    // this it draws as an empty bubble with a name and a time above it.
    expect(isRemoved({ body: '', formattedBody: undefined, fileUrl: undefined })).toBe(true)
  })

  it('leaves an ordinary message alone', () => {
    expect(isRemoved({ body: 'still here' })).toBe(false)
  })

  it('leaves a file alone even when it has no body', () => {
    expect(isRemoved({ body: '', fileUrl: 'mxc://example.org/x' })).toBe(false)
  })

  it('leaves a message alone when only its HTML survived', () => {
    expect(isRemoved({ body: '', formattedBody: '<p>hi</p>' })).toBe(false)
  })
})

describe('roomCreators', () => {
  it('reads the creator from who sent the create event', () => {
    // Room version 11 took the `creator` field out of the content: whoever
    // sent `m.room.create` is the creator, and nothing else says so.
    expect(roomCreators(ALICE, {})).toEqual([ALICE])
  })

  it('reads the others a version 12 room names beside them', () => {
    expect(roomCreators(ALICE, { additional_creators: [BOB] })).toEqual([ALICE, BOB])
  })

  it('ignores anything in that list that is not a user id', () => {
    expect(roomCreators(ALICE, { additional_creators: [BOB, 7, null] })).toEqual([ALICE, BOB])
  })

  it('still reads the field an old room used', () => {
    expect(roomCreators(undefined, { creator: ALICE })).toEqual([ALICE])
  })

  it('names nobody when there is no create event to read', () => {
    expect(roomCreators(undefined, undefined)).toEqual([])
  })
})

describe('powerLevelOf', () => {
  it('reads the level the room gave this person', () => {
    expect(powerLevelOf({ users: { [ALICE]: 100 } }, ALICE)).toBe(100)
  })

  it('falls back to what everybody else has', () => {
    expect(powerLevelOf({ users_default: 10 }, BOB)).toBe(10)
  })

  it('treats a room with no power levels at all as everyone at zero', () => {
    expect(powerLevelOf(undefined, ALICE)).toBe(0)
  })

  it('gives nobody anything', () => {
    expect(powerLevelOf({ users_default: 50 }, null)).toBe(0)
  })

  it('puts a room creator above every level the room sets', () => {
    // This is not a nicety. Synapse creates version 12 rooms, where the
    // creator is **not** listed in `users` at all — the power levels event of
    // a freshly made channel reads `"users": {}` — and the creator's power
    // comes from having sent `m.room.create`. Reading only `users` makes the
    // person who made the channel look like a visitor in it, which is how the
    // pin control came to be missing for the one person certain to have it.
    expect(powerLevelOf({ users: {}, users_default: 0 }, ALICE, [ALICE]))
      .toBe(Number.POSITIVE_INFINITY)
  })

  it('leaves everybody else where the room put them', () => {
    expect(powerLevelOf({ users: { [BOB]: 50 } }, BOB, [ALICE])).toBe(50)
  })
})

describe('canRedact', () => {
  const moderated: PowerLevels = { users: { [ALICE]: 50 }, users_default: 0, redact: 50 }

  it('lets you delete your own message in an ordinary room', () => {
    expect(canRedact({}, BOB, BOB)).toBe(true)
  })

  it('does not let you delete somebody else’s', () => {
    // The control is hidden rather than offered and refused: a button that
    // fails is worse than no button.
    expect(canRedact(moderated, BOB, ALICE)).toBe(false)
  })

  it('lets a moderator delete somebody else’s', () => {
    expect(canRedact(moderated, ALICE, BOB)).toBe(true)
  })

  it('refuses even your own when the room will not take the redaction event', () => {
    // A read-only announcement room: nobody below the bar may send anything,
    // and a redaction is an event like any other.
    const announcements: PowerLevels = { events_default: 50, users_default: 0 }
    expect(canRedact(announcements, BOB, BOB)).toBe(false)
  })

  it('lets the creator of a version 12 room delete anything in it', () => {
    expect(canRedact({ users: {}, users_default: 0, redact: 50 }, ALICE, BOB, [ALICE]))
      .toBe(true)
  })

  it('reads the level set for redactions in particular over the general one', () => {
    const levels: PowerLevels = {
      events: { 'm.room.redaction': 0 },
      events_default: 50,
      users_default: 0,
    }
    expect(canRedact(levels, BOB, BOB)).toBe(true)
  })
})

// ── Pinning ──────────────────────────────────────────────────────────────────

describe('canPin', () => {
  it('needs the level the room asks for state events', () => {
    expect(canPin({ users_default: 0 }, BOB)).toBe(false)
    expect(canPin({ users: { [ALICE]: 50 } }, ALICE)).toBe(true)
  })

  it('reads the level set for pinning in particular', () => {
    // A room may deliberately let everyone pin. Half the point of the check
    // is that it is the room's answer, not this client's guess.
    expect(canPin({ events: { 'm.room.pinned_events': 0 }, users_default: 0 }, BOB)).toBe(true)
  })

  it('falls back to the room’s state default', () => {
    expect(canPin({ state_default: 0, users_default: 0 }, BOB)).toBe(true)
  })

  it('lets whoever made the channel pin in it', () => {
    // A version 12 room lists nobody in `users`. Without the creator rule the
    // person who created the channel cannot pin in their own channel.
    expect(canPin({ users: {}, users_default: 0, state_default: 50 }, ALICE, [ALICE]))
      .toBe(true)
  })
})

describe('pinnedEventIds', () => {
  it('reads the list the room state holds', () => {
    expect(pinnedEventIds({ pinned: ['$one', '$two'] })).toEqual(['$one', '$two'])
  })

  it('treats a room that has never pinned anything as empty', () => {
    expect(pinnedEventIds(undefined)).toEqual([])
    expect(pinnedEventIds({})).toEqual([])
  })

  it('drops anything in the list that is not an event id', () => {
    // The state event comes from a server nobody here controls, and this list
    // is handed straight to a lookup. Numbers and objects do not belong in it.
    expect(pinnedEventIds({ pinned: ['$one', 7, null, { event_id: '$two' }] }))
      .toEqual(['$one'])
  })

  it('survives a pinned list that is not a list', () => {
    expect(pinnedEventIds({ pinned: 'all of them' })).toEqual([])
  })
})

describe('togglePinned', () => {
  it('adds a message that is not pinned yet, at the end', () => {
    expect(togglePinned(['$one'], '$two')).toEqual(['$one', '$two'])
  })

  it('takes one away that is', () => {
    expect(togglePinned(['$one', '$two'], '$one')).toEqual(['$two'])
  })

  it('leaves the list it was given alone', () => {
    // The caller holds this array in React state; changing it in place would
    // not re-render, which is the kind of bug that looks like a server delay.
    const before = ['$one']
    togglePinned(before, '$two')
    expect(before).toEqual(['$one'])
  })
})

describe('setPinnedEvents', () => {
  it('writes the whole list as room state', () => {
    // `m.room.pinned_events` is one state event holding the entire list, so
    // pinning is always a read-modify-write of the lot.
    const fake = fakeClientWithState()
    return setPinnedEvents(fake.client, ROOM, ['$one', '$two']).then(() => {
      expect(fake.state).toEqual([
        { roomId: ROOM, type: 'm.room.pinned_events', content: { pinned: ['$one', '$two'] } },
      ])
    })
  })
})

describe('isRemoved, over a message nobody removed', () => {
  it('does not call an undecryptable message deleted', () => {
    // It is empty in exactly the way a redacted message is, and it is the
    // opposite claim: one says somebody took the content away, the other that
    // it is there and this device has no key. Reporting an act nobody
    // performed is not a cosmetic slip in a product that sells an audit
    // trail — and it is what the screen said the first day rooms were
    // encrypted.
    expect(isRemoved({ body: '', unreadable: 'no-key' })).toBe(false)
  })

  it('still calls a redacted message removed', () => {
    expect(isRemoved({ body: '' })).toBe(true)
  })
})

describe('sendPollStart', () => {
  const content = { 'org.matrix.msc3381.poll.start': { question: { 'org.matrix.msc1767.text': 'Lunch?' } } }

  it('starts a poll in the channel as it was given', async () => {
    const fake = fakeClient()
    await sendPollStart(fake.client, ROOM, content)
    expect(fake.sent[0].type).toBe('org.matrix.msc3381.poll.start')
    expect(fake.sent[0].content).toEqual(content)
  })

  it('starts one in a thread as a reply there, in the channel too only when asked', async () => {
    const fake = fakeClient()
    await sendPollStart(fake.client, ROOM, content, { threadRootId: '$root', alsoInChannel: false })
    await sendPollStart(fake.client, ROOM, content, { threadRootId: '$root' })
    expect(fake.sent[0].content['m.relates_to']).toEqual({ rel_type: 'm.thread', event_id: '$root', is_falling_back: false })
    expect(fake.sent[1].content['m.relates_to']).toEqual({
      rel_type: 'm.thread',
      event_id: '$root',
      is_falling_back: false,
      'm.in_reply_to': { event_id: '$root' },
    })
  })
})
