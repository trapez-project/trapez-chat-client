import { describe, expect, it } from 'vitest'
import { withSelfFirst } from './selfRoom'
import { aRoom } from '../test/matrix'

describe('withSelfFirst', () => {
  const bob = aRoom({ name: 'Bob', dmPeerUserId: '@bob:example.org' })
  const self = aRoom({ name: 'Empty room', roomId: '!me:example.org', isSelf: true })

  it('puts the note to oneself first, under its own name', () => {
    // The SDK calls a room with nobody else in it "Empty room".
    expect(withSelfFirst([bob, self], 'Note to self').map((room) => room.name)).toEqual(['Note to self', 'Bob'])
  })

  it('leaves the list alone when there is none', () => {
    const list = [bob]
    expect(withSelfFirst(list, 'Note to self')).toBe(list)
  })
})
