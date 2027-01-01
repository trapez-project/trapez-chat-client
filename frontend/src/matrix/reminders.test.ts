import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { activateLanguage } from '../i18n/activate'
import { aMessage } from '../test/matrix'
import { reminderContent, reminderOf, reminderText, roomKnown } from './reminders'

const ME = '@alice:example.org'
const NOTE = '!note:example.org'
const ROOM = '!general:example.org'
const page = { origin: 'https://chat.example.org', pathname: '/' }

function aRoom(name: string, encrypted: boolean, members = 3) {
  return {
    name,
    hasEncryptionStateEvent: () => encrypted,
    getMyMembership: () => 'join',
    getInvitedAndJoinedMemberCount: () => members,
  }
}

function aClient(rooms: Record<string, ReturnType<typeof aRoom>>) {
  return { getUserId: () => ME, getRoom: (id: string) => rooms[id] ?? null } as unknown as MatrixClient
}

const theirs = (overrides = {}) =>
  aMessage({ eventId: '$e', roomId: ROOM, sender: '@bob:example.org', senderDisplayName: 'Bob', body: 'the lift is stuck', ...overrides })

describe('reminderContent', () => {
  beforeEach(async () => {
    await activateLanguage('en')
  })

  const usual = () => aClient({ [ROOM]: aRoom('general', true), [NOTE]: aRoom('', true, 1) })

  it('says whose message it is and where, quotes it, and links to it', () => {
    const content = reminderContent(usual(), theirs(), NOTE, page)
    expect(content.body.split('\n')).toEqual([
      'Reminder: message from Bob in general',
      'the lift is stuck',
      'https://chat.example.org/#/room/!general%3Aexample.org/%24e',
    ])
    expect(reminderOf(content)).toEqual({ roomId: ROOM, eventId: '$e' })
    expect(reminderText(content.body)).toBe('Reminder: message from Bob in general\nthe lift is stuck')
  })

  it('names a direct message, one’s own and a note for what they are', () => {
    const heading = (client: MatrixClient, message = theirs()) =>
      reminderContent(client, message, NOTE, page).body.split('\n')[0]
    expect(heading(aClient({ [ROOM]: aRoom('Bob', true, 2) }))).toBe('Reminder: message from Bob')
    expect(heading(usual(), theirs({ sender: ME }))).toBe('Reminder: your message in general')
    expect(heading(usual(), theirs({ sender: ME, roomId: NOTE }))).toBe('Reminder: your note')
  })

  it('quotes other people’s words as text, never as markup', () => {
    const content = reminderContent(usual(), theirs({ body: '<img src=x> **loud**\n\nsecond' }), NOTE, page)
    expect(content.formatted_body).toContain('<blockquote>&lt;img src=x&gt; **loud** second</blockquote>')
  })

  it('cuts a long message, and quotes nothing of one this device cannot read', () => {
    expect(reminderContent(usual(), theirs({ body: 'x'.repeat(900) }), NOTE, page).body.split('\n')[1]).toBe(`${'x'.repeat(300)}…`)
    expect(reminderContent(usual(), theirs({ body: '', unreadable: 'no-key' }), NOTE, page).body.split('\n')).toHaveLength(2)
  })

  it('leaves an encrypted message’s words out of a note to self that is not encrypted', () => {
    // Another Matrix app can have made such a room. The server reads it.
    const open = aClient({ [ROOM]: aRoom('general', true), [NOTE]: aRoom('', false, 1) })
    expect(JSON.stringify(reminderContent(open, theirs(), NOTE, page))).not.toContain('lift')
    const bothOpen = aClient({ [ROOM]: aRoom('general', false), [NOTE]: aRoom('', false, 1) })
    expect(reminderContent(bothOpen, theirs(), NOTE, page).body).toContain('lift')
  })
})

describe('reminderOf', () => {
  it('takes nothing else for a reminder', () => {
    expect(reminderOf(undefined)).toBeNull()
    expect(reminderOf({ body: 'hello' })).toBeNull()
    expect(reminderOf({ 'chat.trapez.reminder': 'yes' })).toBeNull()
  })
})

describe('roomKnown', () => {
  it('waits for the sync to hand back a room just made', async () => {
    const getRoom = vi.fn().mockReturnValueOnce(null).mockReturnValue({})
    await roomKnown({ getRoom } as unknown as MatrixClient, NOTE)
    expect(getRoom).toHaveBeenCalledTimes(2)
  })

  it('gives up with a sentence rather than sending into a room it does not know', async () => {
    await activateLanguage('en')
    const client = { getRoom: () => null } as unknown as MatrixClient
    await expect(roomKnown(client, NOTE, 0)).rejects.toThrow('Your note to self is not ready yet. Try again in a moment.')
  })
})
