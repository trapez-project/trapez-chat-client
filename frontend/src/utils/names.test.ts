import { describe, expect, it } from 'vitest'
import { displayNameFor, initialsOf } from './names'

describe('initialsOf', () => {
  it('takes the first letter of each part, at most two', () => {
    expect(initialsOf('Anna Marie Schmidt')).toBe('AM')
    expect(initialsOf('Bob')).toBe('B')
  })

  it('treats underscores, hyphens and dots as separators, the way names are written', () => {
    expect(initialsOf('anna-marie')).toBe('AM')
    expect(initialsOf('anna_marie')).toBe('AM')
  })

  it('takes a raw user id, because that is what is left when a display name is missing', () => {
    expect(initialsOf('@alice:example.org')).toBe('A')
  })

  it('answers with a question mark rather than an empty circle', () => {
    // The two implementations this replaces disagreed here: one drew "?" and
    // the other drew nothing at all, which on screen is an avatar with no
    // letter in it.
    expect(initialsOf('')).toBe('?')
    expect(initialsOf('   ')).toBe('?')
  })
})

describe('displayNameFor', () => {
  it('prefers the name the person chose', () => {
    expect(displayNameFor('Anna', '@anna:example.org')).toBe('Anna')
  })

  it('falls back to the name part of the user id', () => {
    expect(displayNameFor(undefined, '@anna:example.org')).toBe('anna')
    expect(displayNameFor(null, '@anna:example.org:8448')).toBe('anna')
  })

  it('uses the caller’s own word when there is no id either', () => {
    expect(displayNameFor(null, null, 'you')).toBe('you')
    expect(displayNameFor(null, null)).toBe('')
  })

  it('does not treat an empty display name as a name', () => {
    expect(displayNameFor('', '@anna:example.org')).toBe('anna')
  })
})
