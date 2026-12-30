import { describe, expect, it, vi } from 'vitest'
import { HttpApiEvent, MatrixError, SyncState } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import { endWhenTheTokenIsRefused } from './useSession'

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
  const end = vi.fn()
  endWhenTheTokenIsRefused(client as unknown as Pick<MatrixClient, 'on'>, end)
  return { client, end }
}

describe('a token the server refuses', () => {
  it('ends the session on screen, not only the sync loop behind it', () => {
    // What the SDK does by itself is stop syncing and emit this one event.
    // Everything on the screen would stay where it was and look current.
    const { client, end } = listen()
    client.emit(HttpApiEvent.SessionLoggedOut, new MatrixError({ errcode: 'M_UNKNOWN_TOKEN' }))
    expect(end).toHaveBeenCalledTimes(1)
  })

  it('is not set off by a sync that merely failed', () => {
    const { client, end } = listen()
    client.emit('sync', SyncState.Error, SyncState.Syncing)
    client.emit('sync', SyncState.Reconnecting, SyncState.Error)
    expect(end).not.toHaveBeenCalled()
  })
})
