// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { MatrixMessage } from '../types/matrix'
import { buildExport, exportFileName, exportToHtml, exportToJson } from './exportHistory'

const UTC = { locale: 'en-GB', timeZone: 'UTC' }
const now = new Date('2026-12-27T09:30:00Z')

function message(id: string, overrides: Partial<MatrixMessage> = {}): MatrixMessage {
  return {
    eventId: id,
    roomId: '!room:example.org',
    sender: '@anna:example.org',
    senderDisplayName: 'Anna',
    body: `body of ${id}`,
    msgtype: 'm.text',
    timestamp: Date.parse('2026-12-26T14:03:00Z'),
    replyCount: 0,
    ...overrides,
  }
}

const room = { id: '!room:example.org', name: 'Release planning', topic: 'Q1', encrypted: false }

function build(messages: MatrixMessage[], threads = new Map<string, MatrixMessage[]>(), complete = true) {
  return buildExport(room, messages, threads, { exportedBy: 'Peter (@peter:example.org)', now, complete })
}

describe('buildExport', () => {
  it('says who exported what, when, and whether it is the whole history', () => {
    const data = build([message('$1')], undefined, false)
    expect(data).toMatchObject({
      format: 'chat.trapez.export',
      version: 1,
      exportedAt: '2026-12-27T09:30:00.000Z',
      exportedBy: 'Peter (@peter:example.org)',
      room: { id: '!room:example.org', name: 'Release planning', topic: 'Q1', encrypted: false },
      complete: false,
    })
    expect(data.messages[0]).toEqual({
      id: '$1',
      sender: '@anna:example.org',
      senderName: 'Anna',
      sentAt: '2026-12-26T14:03:00.000Z',
      type: 'm.text',
      text: 'body of $1',
    })
  })

  it('puts each thread under the message that started it', () => {
    const root = message('$root', { replyCount: 2 })
    const threads = new Map([['$root', [message('$r1', { threadRootEventId: '$root' }), message('$r2')]]])
    const data = build([root, message('$after')], threads)
    expect(data.messages.map((m) => m.id)).toEqual(['$root', '$after'])
    expect(data.messages[0].replies?.map((m) => m.id)).toEqual(['$r1', '$r2'])
    expect(data.messages[1].replies).toBeUndefined()
  })

  it('lists a file by name, kind and size, without the file', () => {
    const data = build([
      message('$f', { msgtype: 'm.image', body: 'plan.png', fileName: 'plan.png', mimeType: 'image/png', fileSize: 2048, fileUrl: 'mxc://example.org/abc' }),
    ])
    expect(data.messages[0].file).toEqual({ name: 'plan.png', mimeType: 'image/png', size: 2048, url: 'mxc://example.org/abc' })
  })

  it('marks an encrypted file as encrypted, and leaves its key in the conversation', () => {
    const fileEncryption = {
      url: 'mxc://example.org/ciphertext',
      key: { kty: 'oct' as const, key_ops: ['encrypt', 'decrypt'], alg: 'A256CTR' as const, k: 'c2VjcmV0LWtleQ', ext: true as const },
      iv: 'aXY',
      hashes: { sha256: 'aGFzaA' },
      v: 'v2',
    }
    const data = build([
      message('$e', { msgtype: 'm.image', body: 'plan.png', fileName: 'plan.png', fileUrl: fileEncryption.url, fileEncryption }),
    ])

    expect(data.messages[0].file).toEqual({ name: 'plan.png', url: 'mxc://example.org/ciphertext', encrypted: true })
    expect(JSON.stringify(data)).not.toContain('c2VjcmV0LWtleQ')
  })

  it('records a message this device could not read, with no text pretending otherwise', () => {
    const data = build([message('$x', { unreadable: 'no-key', body: '** Unable to decrypt **' })])
    expect(data.messages[0]).toMatchObject({ unreadable: true, text: '' })
  })

  it('records a call as the fact that somebody started one, not as an empty message', () => {
    const ring = message('$ring', {
      msgtype: 'trapez.call',
      body: '',
      call: { video: true, expiresAt: 0, mine: false, answered: false, declined: true },
    })
    const data = build([ring])
    expect(data.messages[0]).toMatchObject({ type: 'trapez.call', text: '', call: { video: true } })
    expect(data.messages[0]).not.toHaveProperty('call.declined')
    expect(exportToHtml(data, UTC)).toContain('Started a video call')
  })

  it('records a poll with its answers and how the voting stood', () => {
    const poll = message('$poll', {
      msgtype: 'trapez.poll',
      body: 'Lunch where?\n1. Pizza\n2. Sushi',
      poll: {
          question: 'Lunch where?',
          answers: [
            { id: 'a', text: 'Pizza', votes: 1 },
            { id: 'b', text: 'Sushi', votes: 3 },
          ],
          disclosed: true,
          maxSelections: 1,
          voters: 4,
          unreadableVotes: 0,
          mine: [],
          ended: true,
          canEnd: false,
        },
    })
    const data = build([poll])
    expect(data.messages[0].poll).toEqual({
      question: 'Lunch where?',
      answers: [
        { text: 'Pizza', votes: 1 },
        { text: 'Sushi', votes: 3 },
      ],
      voters: 4,
      ended: true,
    })
    const html = exportToHtml(data, UTC)
    expect(html).toContain('Poll: Lunch where?')
    expect(html).toContain('<li>Sushi: 3 votes</li>')
    expect(html).toContain('Ended. 4 votes.')
  })

  it('leaves out the counts of a poll that keeps them back until it ends', () => {
    const poll = message('$poll', {
      msgtype: 'trapez.poll',
      poll: {
          question: 'Lunch where?',
          answers: [
            { id: 'a', text: 'Pizza', votes: 1 },
            { id: 'b', text: 'Sushi', votes: 3 },
          ],
          disclosed: false,
          maxSelections: 1,
          voters: 4,
          unreadableVotes: 0,
          mine: [],
          ended: false,
          canEnd: false,
        },
    })
    const data = build([poll])
    expect(data.messages[0].poll?.answers).toEqual([{ text: 'Pizza' }, { text: 'Sushi' }])
    expect(exportToHtml(data, UTC)).toContain('Still open when this export was made. 4 votes so far.')
  })

  it('sanitises the formatting again on the way out', () => {
    const data = build([message('$h', { formattedBody: '<b>bold</b><img src=x onerror="alert(1)"><script>alert(2)</script>' })])
    expect(data.messages[0].html).toContain('<b>bold</b>')
    expect(data.messages[0].html).not.toMatch(/onerror|<script/)
  })
})

describe('exportToJson', () => {
  it('is the data, readable by people as well as programs', () => {
    const data = build([message('$1')])
    const json = exportToJson(data)
    expect(JSON.parse(json)).toEqual(data)
    expect(json).toContain('\n  "format"')
  })
})

describe('exportToHtml', () => {
  it('is a page that runs nothing and fetches nothing when opened', () => {
    const html = exportToHtml(build([message('$1')]), UTC)
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(html).toContain(`content="default-src 'none'; style-src 'unsafe-inline'"`)
    expect(html).not.toMatch(/<script|<link|src="http/)
  })

  it('escapes what people typed, everywhere it appears', () => {
    const html = exportToHtml(
      build([message('$1', { senderDisplayName: '<b>Eve</b>', body: '<img src=x onerror=alert(1)> & "quotes"' })]),
      UTC,
    )
    expect(html).toContain('&lt;b&gt;Eve&lt;/b&gt;')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quotes&quot;')
    expect(html).not.toContain('<img')
  })

  it('heads each day once, and gives every message its time', () => {
    const html = exportToHtml(
      build([
        message('$1', { timestamp: Date.parse('2026-12-26T14:03:00Z') }),
        message('$2', { timestamp: Date.parse('2026-12-26T15:10:00Z') }),
        message('$3', { timestamp: Date.parse('2026-12-27T08:00:00Z') }),
      ]),
      UTC,
    )
    expect(html.match(/<h2>/g)).toHaveLength(2)
    expect(html).toContain('<h2>Saturday, 26 December 2026</h2>')
    expect(html).toContain('<time datetime="2026-12-26T15:10:00.000Z">15:10</time>')
  })

  it('shows a thread as a section of replies under its message', () => {
    const threads = new Map([['$root', [message('$r1', { body: 'the answer' })]]])
    const html = exportToHtml(build([message('$root', { replyCount: 1 })], threads), UTC)
    expect(html).toMatch(/<section class="thread" aria-label="Thread: 1 reply"><article id="\$r1">.*the answer/)
  })

  it('names files, emotes and unreadable messages in words', () => {
    const html = exportToHtml(
      build([
        message('$f', { msgtype: 'm.file', body: 'report.pdf', fileName: 'report.pdf', fileSize: 3 * 1024 * 1024 }),
        message('$e', { msgtype: 'm.emote', body: 'waves' }),
        message('$x', { unreadable: 'no-key' }),
      ]),
      UTC,
    )
    expect(html).toContain('File: report.pdf, 3.0 MB')
    expect(html).toContain('<div class="emote">Anna <p>waves</p></div>')
    expect(html).toContain('could not be read on the device that made this export')
  })

  it('warns that an encrypted conversation is in plain text, and says when the history is cut short', () => {
    const data = buildExport({ ...room, encrypted: true }, [message('$1')], new Map(), {
      exportedBy: 'Peter',
      now,
      complete: false,
    })
    const html = exportToHtml(data, UTC)
    expect(html).toContain('This file holds it in plain text')
    expect(html).toContain('It does not reach back to the first message')
    expect(exportToHtml(build([message('$1')]), UTC)).toContain('It reaches back to the first message')
  })

  it('says so when there is nothing to export', () => {
    expect(exportToHtml(build([]), UTC)).toContain('There are no messages in this conversation.')
  })
})

describe('exportFileName', () => {
  it('names the file after the conversation and the day', () => {
    expect(exportFileName('Release planning', now, 'html')).toBe('trapez-release-planning-2026-12-27.html')
    expect(exportFileName('Ärger & Übergabe!', now, 'json')).toBe('trapez-arger-ubergabe-2026-12-27.json')
  })

  it('falls back to a word when the name has nothing usable', () => {
    expect(exportFileName('🚀🚀', now, 'html')).toBe('trapez-conversation-2026-12-27.html')
  })
})
