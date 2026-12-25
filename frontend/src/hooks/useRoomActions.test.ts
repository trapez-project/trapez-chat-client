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

function setUp(canEncrypt: boolean) {
  const created: Record<string, unknown>[] = []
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
    setRoomDirectoryVisibility: vi.fn(async () => {}),
  } as unknown as MatrixClient

  const openRoom = vi.fn()
  const { result } = renderHook(() =>
    useRoomActions({ current: client }, ME, openRoom, vi.fn(), vi.fn(), canEncrypt),
  )
  return { actions: result.current, created, openRoom }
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
