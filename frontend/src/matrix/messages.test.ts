// @vitest-environment jsdom
//
// A DOM, because `sendText` renders Markdown to HTML and `toHtml` runs the
// result through DOMPurify. See the note at the top of timeline.test.ts and
// the entry in TODO.md: `utils/markdown.ts` is the one thing keeping
// `src/matrix/` from running in plain Node.
import { describe, expect, it } from 'vitest'
import {
  fetchUrlPreview,
  msgtypeFor,
  sendEdit,
  sendFile,
  sendText,
} from './messages'
import { fakeClient } from '@trapez-project/matrix-core/test'

const ROOM = '!room:example.org'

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
  it('uploads the file first and sends what came back', async () => {
    const fake = fakeClient({ uploadUri: 'mxc://example.org/xyz' })
    await sendFile(fake.client, ROOM, file('photo.png', 'image/png', 4096))

    expect(fake.uploaded.map((f) => f.name)).toEqual(['photo.png'])
    expect(fake.sent[0].content).toMatchObject({
      msgtype: 'm.image',
      body: 'photo.png',
      url: 'mxc://example.org/xyz',
      info: { mimetype: 'image/png', size: 4096 },
    })
  })

  it('repeats the name for a generic file, which is listed rather than shown', async () => {
    const fake = fakeClient()
    await sendFile(fake.client, ROOM, file('report.pdf', 'application/pdf'))
    expect(fake.sent[0].content.filename).toBe('report.pdf')
  })

  it('does not repeat it for a picture, which needs no caption', async () => {
    const fake = fakeClient()
    await sendFile(fake.client, ROOM, file('photo.png', 'image/png'))
    expect(fake.sent[0].content.filename).toBeUndefined()
  })

  it('can go into a thread like any other message', async () => {
    const fake = fakeClient()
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
