import { afterEach, describe, expect, it } from 'vitest'
import { activateLanguage } from '../i18n/activate'
import { speakableBody, spokenMessage, type Readable } from './speech'

function msg(over: Partial<Readable> = {}): Readable {
  return { sender: '@bob:test', senderDisplayName: 'Bob', body: 'hello', msgtype: 'm.text', ...over }
}

describe('speakableBody', () => {
  it('leaves plain text alone', () => {
    expect(speakableBody('The deploy is green.')).toBe('The deploy is green.')
  })

  it('announces a code block instead of reading it', () => {
    expect(speakableBody('Try this:\n```ts\nconst a = 1\nconst b = 2\n```\nthen reload')).toBe(
      'Try this: Code block, 2 lines. then reload',
    )
  })

  it('counts a one-line code block in words', () => {
    expect(speakableBody('```\nnpm test\n```')).toBe('Code block, one line.')
  })

  it('names a bare link by its site', () => {
    expect(speakableBody('see https://www.github.com/trapez-project/trapez-chat-client/pull/52')).toBe(
      'see a link to github.com',
    )
  })

  it('keeps the text of a written link and drops its address', () => {
    expect(speakableBody('read [the roadmap](https://trapez.chat/roadmap) first')).toBe(
      'read the roadmap first',
    )
  })

  it('drops emphasis markers', () => {
    expect(speakableBody('this is **important** and _quick_ and ~~gone~~')).toBe(
      'this is important and quick and gone',
    )
  })

  it('keeps an asterisk that is not emphasis', () => {
    expect(speakableBody('2 * 3 = 6')).toBe('2 * 3 = 6')
  })

  it('drops heading, quote and bullet markers, and pauses between lines', () => {
    expect(speakableBody('## Plan\n> as agreed\n- first\n- second')).toBe(
      'Plan. as agreed. first. second',
    )
  })

  it('says whether a task is done', () => {
    expect(speakableBody('- [x] write tests\n- [ ] ship')).toBe('Done: write tests. To do: ship')
  })

  it('reads inline code as the words in it', () => {
    expect(speakableBody('run `just test` now')).toBe('run just test now')
  })
})

describe('spokenMessage', () => {
  it('says who sent it, then what it says', () => {
    expect(spokenMessage(msg({ body: 'lunch?' }))).toBe('Bob: lunch?')
  })

  it('falls back to the user ID without a display name', () => {
    expect(spokenMessage(msg({ senderDisplayName: '' }))).toBe('@bob:test: hello')
  })

  it('says that somebody started a call, rather than reading an empty message', () => {
    expect(spokenMessage(msg({ msgtype: 'trapez.call', body: '', call: { video: false } }))).toBe('Bob started a call.')
    expect(spokenMessage(msg({ msgtype: 'trapez.call', body: '', call: { video: true } }))).toBe('Bob started a video call.')
  })

  it('says that somebody started a poll, then the question and the answers', () => {
    expect(spokenMessage(msg({ msgtype: 'trapez.poll', body: 'Lunch where?\n1. Pizza\n2. Sushi' }))).toBe(
      'Bob started a poll: Lunch where? 1. Pizza. 2. Sushi',
    )
  })

  it('reads an emote the way it is shown', () => {
    expect(spokenMessage(msg({ msgtype: 'm.emote', body: 'waves' }))).toBe('Bob waves')
  })

  it('names a file instead of reading its body', () => {
    expect(spokenMessage(msg({ msgtype: 'm.image', body: 'cat.png', fileName: 'cat.png' }))).toBe(
      'Bob sent a picture, cat.png.',
    )
  })

  it('does not pretend to know what an unreadable message says', () => {
    expect(spokenMessage(msg({ body: '', unreadable: 'no-key' }))).toBe(
      'Bob sent a message this device cannot read.',
    )
  })
})

describe('read aloud in German', () => {
  afterEach(async () => {
    await activateLanguage('en')
  })

  it('says what was sent as a German sentence, with the verb where German puts it', async () => {
    await activateLanguage('de')
    expect(spokenMessage(msg({ msgtype: 'm.image', body: 'photo.jpg', fileName: 'photo.jpg' }))).toBe(
      'Bob hat ein Bild gesendet, photo.jpg.',
    )
    expect(spokenMessage(msg({ msgtype: 'trapez.call', body: '', call: { video: true } }))).toBe(
      'Bob hat einen Videoanruf begonnen.',
    )
  })

  it('announces code, links and task items in German, and leaves what was written alone', async () => {
    await activateLanguage('de')
    expect(speakableBody('siehe https://example.org/x\n- [x] erledigt\n```\na\nb\n```')).toBe(
      'siehe ein Link zu example.org. Erledigt: erledigt. Codeblock, 2 Zeilen.',
    )
  })
})
