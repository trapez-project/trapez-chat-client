import { describe, expect, it, vi } from 'vitest'
import { RoomEvent } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import { redrawOnQuietChanges } from './useSession'

/**
 * What the SDK changes in a room without a timeline event, and the screen
 * therefore has to be told about some other way.
 */
function listen() {
  const handlers = new Map<string, ((...args: unknown[]) => void)[]>()
  const client = {
    on: (name: string, handler: (...args: unknown[]) => void) => {
      handlers.set(name, [...(handlers.get(name) ?? []), handler])
    },
    emit: (name: string, ...args: unknown[]) => {
      for (const handler of handlers.get(name) ?? []) handler(...args)
    },
  }
  const redraw = vi.fn()
  redrawOnQuietChanges(client as unknown as Pick<MatrixClient, 'on'>, redraw)
  return { client, redraw }
}

const room = { roomId: '!room:example.org' }

describe('redrawOnQuietChanges', () => {
  it('redraws the room when one of your messages gets the id the server gave it', () => {
    // Until then the screen holds the id the SDK made up, and a vote or a
    // reaction made from it points at nothing on the server.
    const { client, redraw } = listen()
    client.emit(RoomEvent.LocalEchoUpdated, {}, room, '~!room:example.org:m1.1', 'sending')
    expect(redraw).toHaveBeenCalledWith('!room:example.org')
  })

  it('redraws the room when something in it is deleted', () => {
    const { client, redraw } = listen()
    client.emit(RoomEvent.Redaction, {}, room)
    expect(redraw).toHaveBeenCalledWith('!room:example.org')
  })

  it('leaves alone a change that belongs to no room', () => {
    const { client, redraw } = listen()
    client.emit(RoomEvent.Redaction, {}, undefined)
    expect(redraw).not.toHaveBeenCalled()
  })
})
