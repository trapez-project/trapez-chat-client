import { describe, expect, it, beforeEach } from 'vitest'
import { fakeEvent, fakeMessage } from '@trapez-project/matrix-core/test'
import { activateLanguage } from '../i18n/activate'
import { notificationText, readableContent } from './notificationText'

/**
 * What a desktop notification says.
 *
 * Raised by this browser from the message it decrypted, so the text is there
 * in an encrypted room as in an open one — except for a message this device
 * could not open, which the SDK replaces with an error of its own.
 */

/** What the SDK leaves where a message could not be decrypted. */
function undecryptable() {
  return fakeEvent({
    type: 'm.room.message',
    sender: '@anna:example.org',
    content: {
      msgtype: 'm.bad.encrypted',
      body: "** Unable to decrypt: DecryptionError: The sender's device has not sent us the keys for this message. **",
    },
  })
}

function attachment(msgtype: string, body: string) {
  return fakeEvent({ type: 'm.room.message', sender: '@anna:example.org', content: { msgtype, body } })
}

describe('notificationText', () => {
  beforeEach(async () => {
    await activateLanguage('en')
  })

  it('names the sender and quotes the message in a channel', () => {
    const text = notificationText({ event: fakeMessage('the lift is stuck again'), roomName: 'general', senderName: 'Anna' })
    expect(text).toEqual({ title: 'general', body: 'Anna: the lift is stuck again' })
  })

  it('quotes the message alone in a conversation, where the title says who', () => {
    const text = notificationText({ event: fakeMessage('lunch?'), roomName: 'Anna', senderName: 'Anna', isDirect: true })
    expect(text).toEqual({ title: 'Anna', body: 'lunch?' })
  })

  it('says only who sent a message this device could not decrypt', () => {
    // Before, this read "Anna sent a file: ** Unable to decrypt: … **".
    const text = notificationText({ event: undecryptable(), roomName: 'general', senderName: 'Anna' })
    expect(text.body).toBe('New message from Anna')
  })

  it('gives a reminder’s words without its address', () => {
    const event = fakeEvent({
      type: 'm.room.message',
      sender: '@me:example.org',
      content: {
        msgtype: 'm.text',
        body: 'Reminder: message from Anna in general\nthe lift is stuck\nhttps://chat.example.org/#/room/a/b',
        'chat.trapez.reminder': { room_id: '!a:b', event_id: '$c' },
      },
    })
    expect(notificationText({ event, roomName: 'Empty room', senderName: 'Me' })).toEqual({
      title: 'Note to self',
      body: 'Reminder: message from Anna in general\nthe lift is stuck',
    })
  })

  it('says what kind of attachment came, with its name', () => {
    const say = (msgtype: string, body: string) =>
      notificationText({ event: attachment(msgtype, body), roomName: 'general', senderName: 'Anna' }).body

    expect(say('m.image', 'plan.png')).toBe('Anna sent a picture: plan.png')
    expect(say('m.video', 'demo.mp4')).toBe('Anna sent a video: demo.mp4')
    expect(say('m.audio', 'memo.ogg')).toBe('Anna sent an audio message: memo.ogg')
    expect(say('m.file', 'report.pdf')).toBe('Anna sent a file: report.pdf')
  })

  it('reads /me and a bot notice as what they are, not as files', () => {
    const say = (msgtype: string, body: string) =>
      notificationText({ event: attachment(msgtype, body), roomName: 'general', senderName: 'Anna' }).body

    expect(say('m.emote', 'waves')).toBe('* Anna waves')
    expect(say('m.notice', 'The build passed.')).toBe('Anna: The build passed.')
  })

  it('falls back to the sender when there is no text at all', () => {
    const text = notificationText({ event: fakeEvent({ type: 'm.room.message', content: {} }), senderName: 'Anna' })
    expect(text).toEqual({ title: 'Anna', body: 'New message from Anna' })
  })

  it('cuts a long message short', () => {
    const text = notificationText({ event: fakeMessage('x'.repeat(400)), roomName: 'general', senderName: 'Anna' })
    expect(text.body).toHaveLength(160)
    expect(text.body.endsWith('…')).toBe(true)
  })

  it('speaks the language the interface is in', async () => {
    await activateLanguage('de')
    const say = (event: ReturnType<typeof fakeEvent>) =>
      notificationText({ event, roomName: 'general', senderName: 'Anna' }).body

    expect(say(undecryptable())).toBe('Neue Nachricht von Anna')
    expect(say(attachment('m.image', 'plan.png'))).toBe('Anna hat ein Bild gesendet: plan.png')
    expect(say(fakeMessage('Mittag?'))).toBe('Anna: Mittag?')
  })
})

describe('readableContent', () => {
  it('is the message, for one this device could read', () => {
    expect(readableContent(fakeMessage('hello'))).toMatchObject({ body: 'hello' })
  })

  it('is nothing, for one it could not', () => {
    // Deciding whether a message names you must not read the SDK's error
    // text as if the sender had written it.
    expect(readableContent(undecryptable())).toEqual({})
  })

  it('is nothing, for one not yet through the encryption engine', () => {
    const pending = fakeEvent({ type: 'm.room.encrypted', content: { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'AwgA…' } })
    expect(readableContent(pending)).toEqual({})
  })
})
