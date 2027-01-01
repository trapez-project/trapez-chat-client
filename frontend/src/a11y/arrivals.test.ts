import { afterEach, describe, expect, it } from 'vitest'
import { activateLanguage } from '../i18n/activate'
import { arrivedSince, summarise, type Arrival } from './arrivals'

const OPENED = 1_000_000_000
const LATER = OPENED + 10_000

let next = 0
function msg(over: Partial<Arrival> = {}): Arrival {
  next += 1
  return {
    eventId: `$e${next}`,
    sender: '@bob:test',
    senderDisplayName: 'Bob',
    body: `message ${next}`,
    msgtype: 'm.text',
    timestamp: OPENED + next,
    ...over,
  }
}

describe('arrivedSince', () => {
  it('finds what was added at the end', () => {
    const a = msg()
    const b = msg()
    const c = msg()
    expect(arrivedSince([a], [a, b, c], '@me:test', OPENED, LATER)).toEqual([b, c])
  })

  it('announces a reminder, which is one’s own and was set long before, without its address', async () => {
    await activateLanguage('en')
    const a = msg()
    const note = msg({ sender: '@me:test' })
    const reminder = msg({ sender: '@me:test', reminder: {}, body: 'Reminder: your note\nbuy milk\nhttps://chat.test/#/room/a/b' })
    const arrived = arrivedSince([a], [a, note, reminder], '@me:test', OPENED, LATER)
    expect(arrived).toEqual([reminder])
    expect(summarise(arrived)).toBe('Reminder: your note\nbuy milk')
  })

  it('leaves out a ring, which the ringing panel announces and which has no words', () => {
    const a = msg()
    const ring = msg({ msgtype: 'trapez.call', body: '' })
    const b = msg()
    expect(arrivedSince([a], [a, ring, b], '@me:test', OPENED, LATER)).toEqual([b])
  })

  it('ignores older history fetched above what was there', () => {
    const old = msg()
    const a = msg()
    expect(arrivedSince([a], [old, a], '@me:test', OPENED, LATER)).toEqual([])
  })

  it('finds both at once: history above, a new message below', () => {
    const old = msg()
    const a = msg()
    const b = msg()
    expect(arrivedSince([a], [old, a, b], '@me:test', OPENED, LATER)).toEqual([b])
  })

  it('leaves out your own messages', () => {
    const a = msg()
    const mine = msg({ sender: '@me:test' })
    const theirs = msg()
    expect(arrivedSince([a], [a, mine, theirs], '@me:test', OPENED, LATER)).toEqual([theirs])
  })

  it('does not announce your message again when the server replaces its stand-in id', () => {
    const a = msg()
    const pending = msg({ eventId: '~local-1', sender: '@me:test' })
    const confirmed = { ...pending, eventId: '$confirmed' }
    expect(arrivedSince([a, pending], [a, confirmed], '@me:test', OPENED, LATER)).toEqual([])
  })

  it('anchors further up when the last message seen is gone', () => {
    const a = msg()
    const pending = msg({ eventId: '~local-2', sender: '@me:test' })
    const reply = msg()
    expect(arrivedSince([a, pending], [a, reply], '@me:test', OPENED, LATER)).toEqual([reply])
  })

  it('says nothing when the list was replaced by another', () => {
    expect(arrivedSince([msg(), msg()], [msg(), msg(), msg()], '@me:test', OPENED, LATER)).toEqual([])
  })

  it('says nothing when nothing changed', () => {
    const list = [msg(), msg()]
    expect(arrivedSince(list, list, '@me:test', OPENED, LATER)).toEqual([])
  })

  it('counts a first message in an empty room as news', () => {
    const first = msg({ timestamp: OPENED + 5_000 })
    expect(arrivedSince([], [first], '@me:test', OPENED, LATER)).toEqual([first])
  })

  it('takes a list that fills an empty room with older messages for history', () => {
    const history = [msg({ timestamp: OPENED - 3_600_000 }), msg({ timestamp: OPENED - 120_000 })]
    expect(arrivedSince([], history, '@me:test', OPENED, LATER)).toEqual([])
  })

  it('takes a list that fills right after the room opened for its history, however recent', () => {
    const history = [msg({ timestamp: OPENED - 2_000 }), msg({ timestamp: OPENED - 1_000 })]
    expect(arrivedSince([], history, '@me:test', OPENED, OPENED + 50)).toEqual([])
  })

  it('allows the server clock to run a little ahead of this one', () => {
    const first = msg({ timestamp: OPENED - 30_000 })
    expect(arrivedSince([], [first], '@me:test', OPENED, LATER)).toEqual([first])
  })
})

describe('summarise', () => {
  it('says nothing when nothing arrived', () => {
    expect(summarise([])).toBeNull()
  })

  it('reads a single message in full, with who sent it', () => {
    expect(summarise([msg({ body: 'Deploy is green' })])).toBe('Bob: Deploy is green')
  })

  it('falls back to the user ID when there is no display name', () => {
    expect(summarise([msg({ senderDisplayName: '', body: 'hi' })])).toBe('@bob:test: hi')
  })

  it('says that a poll was started, and its question, without the answers', () => {
    expect(summarise([msg({ msgtype: 'trapez.poll', body: 'Lunch where?\n1. Pizza\n2. Sushi' })])).toBe(
      'Bob started a poll: Lunch where?',
    )
  })

  it('cuts a long message short', () => {
    const said = summarise([msg({ body: 'x'.repeat(500) })])!
    expect(said.length).toBeLessThan(160)
    expect(said.endsWith('…')).toBe(true)
  })

  it('says what kind of file was sent, and its name', () => {
    expect(summarise([msg({ msgtype: 'm.image', body: 'cat.png', fileName: 'cat.png' })])).toBe(
      'Bob sent a picture, cat.png',
    )
    expect(summarise([msg({ msgtype: 'm.file', body: 'report.pdf' })])).toBe('Bob sent a file')
  })

  it('reads an emote the way it is shown', () => {
    expect(summarise([msg({ msgtype: 'm.emote', body: 'waves' })])).toBe('Bob waves')
  })

  it('does not pretend to know what an unreadable message says', () => {
    expect(summarise([msg({ body: '', unreadable: 'no-key' })])).toBe(
      'Bob sent a message this device cannot read',
    )
  })

  it('counts a burst from one person', () => {
    expect(summarise([msg(), msg(), msg()])).toBe('3 new messages from Bob')
  })

  it('names two people', () => {
    expect(summarise([msg(), msg({ sender: '@carol:test', senderDisplayName: 'Carol' })])).toBe(
      '2 new messages from Bob and Carol',
    )
  })

  it('counts three or more people instead of naming them', () => {
    expect(
      summarise([
        msg(),
        msg({ sender: '@carol:test', senderDisplayName: 'Carol' }),
        msg({ sender: '@dave:test', senderDisplayName: 'Dave' }),
        msg(),
      ]),
    ).toBe('4 new messages from 3 people')
  })
})

describe('the line about new messages, in German', () => {
  afterEach(async () => {
    await activateLanguage('en')
  })

  it('says it as German sentences, the plural and the "und" included', async () => {
    await activateLanguage('de')
    expect(summarise([msg({ msgtype: 'm.file', body: 'a.pdf', fileName: 'a.pdf' })])).toBe(
      'Bob hat eine Datei gesendet, a.pdf',
    )
    expect(summarise([msg(), msg({ sender: '@ann:test', senderDisplayName: 'Ann' })])).toBe(
      '2 neue Nachrichten von Bob und Ann',
    )
  })
})
