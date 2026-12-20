import { describe, expect, it } from 'vitest'
import { getDmPeerByRoom, getDmRoomIds, mapRoom } from './rooms'
import { fakeClient, fakeRoom } from '../test/fakes'

describe('mapRoom', () => {
  it('carries across the things the sidebar and header need', () => {
    const room = mapRoom(fakeRoom({
      roomId: '!a:example.org',
      name: 'general',
      topic: 'anything and everything',
      memberCount: 7,
    }))

    expect(room).toMatchObject({
      roomId: '!a:example.org',
      name: 'general',
      topic: 'anything and everything',
      memberCount: 7,
    })
  })

  it('calls a room private when it can only be joined by invitation', () => {
    expect(mapRoom(fakeRoom({ joinRule: 'invite' })).isPrivate).toBe(true)
    expect(mapRoom(fakeRoom({ joinRule: 'public' })).isPrivate).toBe(false)
  })

  it('does not call a knock room private, because it is not invite-only', () => {
    // Worth pinning down: `isPrivate` drives the padlock in the sidebar, and
    // a room anyone may ask to join should not wear one.
    expect(mapRoom(fakeRoom({ joinRule: 'knock' })).isPrivate).toBe(false)
  })

  it('survives a room with no topic and no join rule', () => {
    const room = mapRoom(fakeRoom({ topic: undefined, joinRule: undefined }))
    expect(room.topic).toBeUndefined()
    expect(room.isPrivate).toBe(false)
  })

  it('marks a space as one', () => {
    expect(mapRoom(fakeRoom({ isSpace: true })).isSpace).toBe(true)
  })
})

describe('reading m.direct', () => {
  const direct = {
    '@bob:example.org': ['!one:example.org'],
    '@carol:example.org': ['!two:example.org', '!three:example.org'],
  }

  it('collects every room any conversation uses', () => {
    expect(getDmRoomIds(fakeClient({ direct }).client))
      .toEqual(new Set(['!one:example.org', '!two:example.org', '!three:example.org']))
  })

  it('says who each room is a conversation with', () => {
    expect(getDmPeerByRoom(fakeClient({ direct }).client)).toEqual({
      '!one:example.org': '@bob:example.org',
      '!two:example.org': '@carol:example.org',
      '!three:example.org': '@carol:example.org',
    })
  })

  it('finds nothing when the account data has never been written', () => {
    // A brand-new account. Throwing here would stop the first sync.
    expect(getDmRoomIds(fakeClient().client)).toEqual(new Set())
    expect(getDmPeerByRoom(fakeClient().client)).toEqual({})
  })
})
