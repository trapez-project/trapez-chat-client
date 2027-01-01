import { describe, expect, it } from 'vitest'
import { describeRoomMode } from './roomMode'

describe('describeRoomMode', () => {
  it('calls an encrypted room encrypted, private or not', () => {
    expect(describeRoomMode({ encrypted: true, isPrivate: true }).label).toBe('Encrypted')
    expect(describeRoomMode({ encrypted: true, isPrivate: false }).label).toBe('Encrypted')
  })

  it('does not call an invite-only room encrypted', () => {
    // The mistake this test exists to prevent: a padlock earned by the join
    // rule. Invitation only says who gets in, nothing about who can read.
    const words = describeRoomMode({ encrypted: false, isPrivate: true })
    expect(words.mode).toBe('closed')
    expect(words.label).toBe('Not encrypted')
    expect(words.sentence).toContain('the server can read')
  })

  it('says of an open channel that anybody can join it', () => {
    const words = describeRoomMode({ encrypted: false, isPrivate: false })
    expect(words.mode).toBe('open')
    expect(words.sentence).toContain('Anybody on this server')
  })

  it('warns that an encrypted room cannot be turned back', () => {
    const words = describeRoomMode({ encrypted: true })
    expect(words.consequences.join(' ')).toContain('from the moment it is made')
  })

  it('tells an encrypted room that search and previews do not work', () => {
    // Both are things somebody would otherwise discover by being told
    // "no results" for a conversation full of them.
    const text = describeRoomMode({ encrypted: true }).consequences.join(' ')
    expect(text).toContain('Searching does not reach')
    expect(text).toContain('Link previews are not fetched')
  })

  it('speaks of one person where there is only one', () => {
    const words = describeRoomMode({ encrypted: true, isPrivate: true, isSelf: true })
    expect(words.sentence).toBe('Only you can read this. The server holds what it cannot open.')
    const text = words.consequences.join(' ')
    expect(text).toContain('recovery key')
    expect(text).not.toContain('joins')
    // One another app made without encryption: nobody else is in it, and
    // that is not the same as nobody else being able to read it.
    expect(describeRoomMode({ encrypted: false, isPrivate: true, isSelf: true }).sentence).toContain('the server can read')
  })

  it('never claims a room is recorded or not recorded', () => {
    // There is no recording in Trapez. A badge that says "not recorded"
    // describes a feature by its absence, which is how documentation starts
    // describing things that do not exist.
    for (const room of [{ encrypted: true }, { isPrivate: true }, {}]) {
      const words = describeRoomMode(room)
      const text = `${words.label} ${words.sentence} ${words.consequences.join(' ')}`
      expect(text.toLowerCase()).not.toContain('record')
    }
  })
})
