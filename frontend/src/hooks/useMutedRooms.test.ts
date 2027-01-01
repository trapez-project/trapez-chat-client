// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import { fakeEvent } from '@trapez-project/matrix-core/test'
import { describe, expect, it, vi } from 'vitest'
import { useMutedRooms } from './useMutedRooms'

/**
 * Which channels are muted, and above all that the bell never says a channel
 * is quiet when it is not: somebody who believes that misses nothing they
 * notice, and finds out from their phone.
 */
const A = '!a:example.org'
const B = '!b:example.org'

function server(...muted: string[]) {
  const rules = new Set(muted)
  const listeners = new Set<(event: MatrixEvent) => void>()
  return {
    rules,
    listeners,
    on: vi.fn((_name: string, listener: (event: MatrixEvent) => void) => listeners.add(listener)),
    off: vi.fn((_name: string, listener: (event: MatrixEvent) => void) => listeners.delete(listener)),
    /** The sync brings the rules as another device left them. */
    syncs(...ids: string[]) {
      const event = fakeEvent({
        type: 'm.push_rules',
        content: { global: { room: ids.map((id) => ({ rule_id: id, actions: [] })) } },
      })
      listeners.forEach((listener) => listener(event))
    },
    getPushRules: vi.fn(() =>
      Promise.resolve({ global: { room: [...rules].map((id) => ({ rule_id: id, actions: [] })) } }),
    ),
    addPushRule: vi.fn((_scope: string, _kind: string, id: string) => {
      rules.add(id)
      return Promise.resolve({})
    }),
    deletePushRule: vi.fn((_scope: string, _kind: string, id: string) => {
      rules.delete(id)
      return Promise.resolve({})
    }),
  }
}

async function signedIn(fake: ReturnType<typeof server>) {
  const clientRef: { current: MatrixClient | null } = { current: fake as unknown as MatrixClient }
  const view = renderHook(({ userId }: { userId: string | null }) => useMutedRooms(clientRef, userId), {
    initialProps: { userId: '@me:example.org' as string | null },
  })
  await waitFor(() => expect(view.result.current.mutedRoomIds).toEqual([...fake.rules]))
  await act(async () => {})
  return { ...view, clientRef }
}

describe('useMutedRooms', () => {
  it('shows a mute before the server has answered', async () => {
    const fake = server()
    const { result } = await signedIn(fake)
    let answer = () => {}
    fake.addPushRule.mockImplementationOnce((_s, _k, id) => new Promise((resolve) => {
      answer = () => { fake.rules.add(id); resolve({}) }
    }))

    let done = Promise.resolve()
    act(() => { done = result.current.setRoomMuted(A, true) })
    expect(result.current.mutedRoomIds).toEqual([A])

    await act(async () => { answer(); await done })
    expect(result.current.mutedRoomIds).toEqual([A])
  })

  it('takes a mute back that the server refused, and says so', async () => {
    const fake = server(B)
    const { result } = await signedIn(fake)
    fake.addPushRule.mockRejectedValueOnce(new Error('offline'))

    await act(async () => {
      await expect(result.current.setRoomMuted(A, true)).rejects.toThrow()
    })

    expect(result.current.mutedRoomIds).toEqual([B])
  })

  it('takes a mute back while nothing can be reached, and keeps the others', async () => {
    const fake = server(B)
    const { result } = await signedIn(fake)
    fake.addPushRule.mockRejectedValue(new Error('offline'))
    fake.getPushRules.mockRejectedValue(new Error('offline'))

    await act(async () => {
      await expect(result.current.setRoomMuted(A, true)).rejects.toThrow()
    })

    expect(result.current.mutedRoomIds).toEqual([B])
  })

  it('says so when a channel could not be unmuted', async () => {
    // The library swallows a failed delete, because there may have been no
    // rule to delete. The rules read back afterwards tell the two apart.
    const fake = server(A)
    const { result } = await signedIn(fake)
    fake.deletePushRule.mockRejectedValueOnce(new Error('offline'))

    await act(async () => {
      await expect(result.current.setRoomMuted(A, false)).rejects.toThrow()
    })

    expect(result.current.mutedRoomIds).toEqual([A])
  })

  it('unmutes a channel', async () => {
    const { result } = await signedIn(server(A, B))
    await act(() => result.current.setRoomMuted(A, false))
    expect(result.current.mutedRoomIds).toEqual([B])
  })

  it('keeps every mute when the rules cannot be read after a change', async () => {
    const fake = server(B)
    const { result } = await signedIn(fake)
    fake.getPushRules.mockRejectedValue(new Error('offline'))

    await act(() => result.current.setRoomMuted(A, true))

    expect(result.current.mutedRoomIds).toEqual([B, A])
  })

  it('follows a mute made on another device', async () => {
    const fake = server(A)
    const { result } = await signedIn(fake)
    act(() => fake.syncs(A, B))
    expect(result.current.mutedRoomIds).toEqual([A, B])
    act(() => fake.syncs(B))
    expect(result.current.mutedRoomIds).toEqual([B])
  })

  it('is not thrown back by an older sync while its own change is on the way', async () => {
    const fake = server()
    const { result } = await signedIn(fake)
    let answer = () => {}
    fake.addPushRule.mockImplementationOnce((_s, _k, id) => new Promise((resolve) => {
      answer = () => { fake.rules.add(id); resolve({}) }
    }))

    let done = Promise.resolve()
    act(() => { done = result.current.setRoomMuted(A, true) })
    act(() => fake.syncs(B))
    expect(result.current.mutedRoomIds).toEqual([A])

    fake.rules.add(B)
    await act(async () => { answer(); await done })
    expect(result.current.mutedRoomIds).toEqual([B, A])
  })

  it('stops listening on signing out', async () => {
    const fake = server(A)
    const { rerender, clientRef } = await signedIn(fake)
    expect(fake.listeners.size).toBe(1)
    clientRef.current = null
    rerender({ userId: null })
    expect(fake.listeners.size).toBe(0)
  })

  it('forgets them on signing out', async () => {
    const { result, rerender, clientRef } = await signedIn(server(A))
    clientRef.current = null
    rerender({ userId: null })
    await waitFor(() => expect(result.current.mutedRoomIds).toEqual([]))
  })
})
