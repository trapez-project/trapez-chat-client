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
import { buildMessages, buildThreadMessages, latestEdits, withEdit } from './timeline'
import { fakeEdit, fakeEvent, fakeMessage, fakeRoom, fakeThreadReply } from '@trapez-project/matrix-core/test'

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
