// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { useRoomActions } from './useRoomActions'

/**
 * What a room is created with, and what happens when it cannot be.
 *
 * The library decides how a room is made; this decides whether to ask it at
 * all. The distinction matters because the answer is permanent: a room is
 * encrypted from its first message or never, so a client that quietly made a
 * readable one would be making a decision nobody could undo.
 */

const ME = '@alice:example.org'

function setUp(canEncrypt: boolean, listing: () => Promise<void> = async () => {}) {
  const created: Record<string, unknown>[] = []
  const stateSent: { type: string; content: Record<string, unknown> }[] = []
  const client = {
    getUserId: () => ME,
    getRooms: () => [],
    getRoom: () => null,
    getAccountData: () => undefined,
    setAccountData: vi.fn(async () => {}),
    createRoom: vi.fn(async (options: Record<string, unknown>) => {
      created.push(options)
      return { room_id: '!new:example.org' }
    }),
    setRoomDirectoryVisibility: vi.fn(listing),
    sendStateEvent: vi.fn(async (_roomId: string, type: string, content: Record<string, unknown>) => {
      stateSent.push({ type, content })
      return { event_id: '$state' }
    }),
  } as unknown as MatrixClient

  const openRoom = vi.fn()
  const { result } = renderHook(() =>
    useRoomActions({ current: client }, ME, openRoom, vi.fn(), vi.fn(), canEncrypt),
  )
  return { actions: result.current, client, created, openRoom, stateSent }
}

describe('starting a conversation', () => {
  it('encrypts it', async () => {
    const { actions, created } = setUp(true)

    await actions.createDm('bob')

    expect(created[0].initial_state).toContainEqual(
      expect.objectContaining({ type: 'm.room.encryption' }),
    )
  })

  it('refuses when the engine never started', async () => {
    // The alternative is a conversation that is readable by the server for
    // ever, created because of a browser setting on one afternoon.
    const { actions, created } = setUp(false)

    await expect(actions.createDm('bob')).rejects.toThrow(/Encryption did not start/)
    expect(created).toEqual([])
  })

  it('refuses a group conversation for the same reason', async () => {
    const { actions, created } = setUp(false)

    await expect(actions.createGroupDm(['bob', 'carol'])).rejects.toThrow(/Encryption did not start/)
    expect(created).toEqual([])
  })
})

describe('the note to oneself', () => {
  it('is encrypted, with nobody invited, and opened', async () => {
    const { actions, created, openRoom } = setUp(true)

    await actions.openSelfRoom()

    expect(created[0]).not.toHaveProperty('invite')
    expect(created[0].initial_state).toContainEqual(
      expect.objectContaining({ type: 'm.room.encryption' }),
    )
    expect(openRoom).toHaveBeenCalledWith('!new:example.org')
  })

  it('is made once, however often it is asked for before it arrives', async () => {
    // Until the sync hands the new room back, the client does not know it,
    // and looking for it finds nothing. A second press made a second one.
    const { actions, created, openRoom } = setUp(true)

    await Promise.all([actions.openSelfRoom(), actions.openSelfRoom()])
    await actions.openSelfRoom()

    expect(created).toHaveLength(1)
    expect(openRoom).toHaveBeenCalledTimes(3)
  })

  it('can be asked for again after it failed', async () => {
    const { actions, client, openRoom } = setUp(true)
    vi.mocked(client.createRoom).mockRejectedValueOnce(new Error('offline'))

    await expect(actions.openSelfRoom()).rejects.toThrow('offline')
    await actions.openSelfRoom()

    expect(openRoom).toHaveBeenCalledWith('!new:example.org')
  })

  it('is not made readable when the engine never started', async () => {
    const { actions, created } = setUp(false)

    await expect(actions.openSelfRoom()).rejects.toThrow(/Encryption did not start/)
    expect(created).toEqual([])
  })
})

describe('creating a channel', () => {
  it('passes the answer the dialogue got', async () => {
    const { actions, created } = setUp(true)

    await actions.createChannel('secret', undefined, false, true, true)

    expect(created[0].initial_state).toContainEqual(
      expect.objectContaining({ type: 'm.room.encryption' }),
    )
  })

  it('makes an unencrypted channel when that is what was asked for', async () => {
    const { actions, created } = setUp(true)

    await actions.createChannel('general', undefined, true, true, false)

    expect(created[0]).not.toHaveProperty('initial_state')
  })

  it('refuses an encrypted channel the engine cannot deliver, and says what to do', async () => {
    const { actions } = setUp(false)

    await expect(actions.createChannel('secret', undefined, false, true, true))
      .rejects.toThrow(/Turn encryption off/)
  })

  it('still makes an unencrypted channel when the engine is down', async () => {
    // Nothing about a readable channel needs the engine, and refusing it
    // would make a broken browser into a broken client.
    const { actions, created } = setUp(false)

    await actions.createChannel('general', undefined, true, true, false)

    expect(created).toHaveLength(1)
  })
})

describe('a public channel and the directory', () => {
  const refused = () => Promise.reject(Object.assign(new Error('Not allowed to publish room'), {
    httpStatus: 403,
    errcode: 'M_UNKNOWN',
  }))

  it('opens the new channel and hands back that it was listed', async () => {
    const { actions, openRoom } = setUp(true)

    await expect(actions.createChannel('general', undefined, true, true, false))
      .resolves.toEqual({ roomId: '!new:example.org', listing: 'listed', isPublic: true })
    expect(openRoom).toHaveBeenCalledWith('!new:example.org')
  })

  it('opens it invite-only when the server would not list it, and says so', async () => {
    // The channel exists and works; what the person is missing is the news
    // that it now lets in only the people they invite.
    const { actions, openRoom, stateSent } = setUp(true, refused)

    await expect(actions.createChannel('general', undefined, true, true, false))
      .resolves.toEqual({ roomId: '!new:example.org', listing: 'not-allowed', isPublic: false })
    expect(stateSent).toEqual([{ type: 'm.room.join_rules', content: { join_rule: 'invite' } }])
    expect(openRoom).toHaveBeenCalledWith('!new:example.org')
  })

  it('reports no listing for a private channel', async () => {
    const { actions } = setUp(true)

    await expect(actions.createChannel('secret', undefined, false, true, true))
      .resolves.toMatchObject({ listing: null, isPublic: false })
  })

  it('asks again for a channel just created under the same rule as creating it', async () => {
    await expect(setUp(true).actions.listOrClose('!new:example.org'))
      .resolves.toEqual({ listing: 'listed', isPublic: true })
    const refusedAgain = setUp(true, refused)
    await expect(refusedAgain.actions.listOrClose('!new:example.org'))
      .resolves.toEqual({ listing: 'not-allowed', isPublic: false })
    expect(refusedAgain.stateSent).toHaveLength(1)
  })

  it('asks again for a channel that exists, with the same three answers', async () => {
    await expect(setUp(true).actions.listChannel('!g:example.org')).resolves.toBe('listed')
    await expect(setUp(true, refused).actions.listChannel('!g:example.org')).resolves.toBe('not-allowed')
  })
})
