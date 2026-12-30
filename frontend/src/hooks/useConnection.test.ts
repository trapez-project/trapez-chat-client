// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { ClientEvent, SyncState, type MatrixClient } from 'matrix-js-sdk'
import { useConnection } from './useConnection'

function fakeClient(state: SyncState | null = null) {
  const handlers = new Set<(next: SyncState) => void>()
  const client = {
    getSyncState: () => state,
    on: (name: string, handler: (next: SyncState) => void) => {
      if (name === ClientEvent.Sync) handlers.add(handler)
    },
    off: (name: string, handler: (next: SyncState) => void) => {
      if (name === ClientEvent.Sync) handlers.delete(handler)
    },
  }
  return {
    ref: { current: client as unknown as MatrixClient },
    sync: (next: SyncState) => act(() => { handlers.forEach((handler) => handler(next)) }),
    listeners: () => handlers.size,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('telling the screen it is not connected', () => {
  it('stays quiet while syncs come back, for as long as they do', () => {
    const client = fakeClient()
    const { result } = renderHook(() => useConnection(client.ref, true))

    for (let i = 0; i < 10; i += 1) {
      client.sync(SyncState.Syncing)
      act(() => { vi.advanceTimersByTime(20_000) })
    }
    expect(result.current).toBe(false)
  })

  it('stays quiet through one dropped answer that the next one makes good', () => {
    const client = fakeClient()
    const { result } = renderHook(() => useConnection(client.ref, true))
    client.sync(SyncState.Prepared)

    client.sync(SyncState.Reconnecting)
    act(() => { vi.advanceTimersByTime(30_000) })
    expect(result.current).toBe(false)
    client.sync(SyncState.Syncing)
    expect(result.current).toBe(false)
  })

  it('says so when the SDK gives up, and stops saying it when a sync comes back', () => {
    const client = fakeClient()
    const { result } = renderHook(() => useConnection(client.ref, true))
    client.sync(SyncState.Prepared)

    client.sync(SyncState.Error)
    expect(result.current).toBe(true)
    client.sync(SyncState.Syncing)
    expect(result.current).toBe(false)
  })

  it('says so when nothing has come back for a minute and a half', () => {
    const client = fakeClient()
    const { result } = renderHook(() => useConnection(client.ref, true))
    client.sync(SyncState.Syncing)

    act(() => { vi.advanceTimersByTime(80_000) })
    expect(result.current).toBe(false)
    act(() => { vi.advanceTimersByTime(20_000) })
    expect(result.current).toBe(true)
  })

  it('says nothing while signed out, and lets go of the client', () => {
    const client = fakeClient(SyncState.Error)
    const { result, rerender } = renderHook(({ on }) => useConnection(client.ref, on), {
      initialProps: { on: true },
    })
    client.sync(SyncState.Error)
    expect(result.current).toBe(true)

    rerender({ on: false })
    expect(result.current).toBe(false)
    expect(client.listeners()).toBe(0)
  })
})
