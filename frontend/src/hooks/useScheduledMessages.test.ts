// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { MatrixClient } from 'matrix-js-sdk'
import { useScheduledMessages } from './useScheduledMessages'

const ME = '@anna:example.org'
const ROOM = '!room:example.org'
const KEY = `trapez.scheduled.v1:${ME}`

vi.mock('../matrix/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../matrix/messages')>()),
  textContent: vi.fn(async (_c: unknown, _r: string, body: string) => ({ msgtype: 'm.text', body })),
}))

function aClient(scheduled: unknown[] = [], supported = true) {
  const client = {
    doesServerSupportUnstableFeature: vi.fn().mockResolvedValue(supported),
    _unstable_getDelayedEvents: vi.fn().mockResolvedValue({ scheduled }),
    _unstable_sendDelayedEvent: vi.fn().mockResolvedValue({ delay_id: 'new' }),
    _unstable_cancelScheduledDelayedEvent: vi.fn().mockResolvedValue({}),
    _unstable_sendScheduledDelayedEvent: vi.fn().mockResolvedValue({}),
  }
  return { client, ref: { current: client as unknown as MatrixClient } }
}

afterEach(() => localStorage.clear())

describe('useScheduledMessages', () => {
  it('offers nothing where the server cannot hold a message', async () => {
    const { client, ref } = aClient([], false)
    const { result } = renderHook(() => useScheduledMessages(ref, ME, true))
    await waitFor(() => expect(client.doesServerSupportUnstableFeature).toHaveBeenCalled())
    expect(result.current.canSchedule).toBe(false)
    expect(client._unstable_getDelayedEvents).not.toHaveBeenCalled()
  })

  it('lists an open room’s message, and an encrypted one only with this browser’s copy', async () => {
    localStorage.setItem(KEY, JSON.stringify({ mine: { roomId: ROOM, body: 'secret plan', sendAt: 5 } }))
    const { ref } = aClient([
      { delay_id: 'open', room_id: ROOM, type: 'm.room.message', content: { body: 'hello' }, delay: 10, running_since: 0 },
      { delay_id: 'mine', room_id: ROOM, type: 'm.room.encrypted', content: {}, delay: 5, running_since: 0 },
      { delay_id: 'call', room_id: ROOM, type: 'm.room.encrypted', content: {}, delay: 1, running_since: 0 },
    ])
    const { result } = renderHook(() => useScheduledMessages(ref, ME, true))
    await waitFor(() => expect(result.current.scheduled).toHaveLength(2))
    expect(result.current.canSchedule).toBe(true)
    expect(result.current.scheduled.map((m) => m.body)).toEqual(['secret plan', 'hello'])
  })

  it('keeps a copy of what it schedules, and drops it when the message is taken back', async () => {
    const { client, ref } = aClient()
    const { result } = renderHook(() => useScheduledMessages(ref, ME, true))
    await waitFor(() => expect(result.current.canSchedule).toBe(true))

    await act(() => result.current.scheduleMessage(ROOM, 'Monday at eight', Date.now() + 60 * 60_000))
    expect(JSON.parse(localStorage.getItem(KEY)!).new.body).toBe('Monday at eight')
    expect(result.current.scheduled.map((m) => m.delayId)).toContain('new')

    await act(() => result.current.cancelScheduled('new'))
    expect(client._unstable_cancelScheduledDelayedEvent).toHaveBeenCalledWith('new')
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(result.current.scheduled).toEqual([])
  })

  it('remembers that what waits is a reminder, which an encrypted room’s server cannot say', async () => {
    const { client, ref } = aClient()
    const { result } = renderHook(() => useScheduledMessages(ref, ME, true))
    await waitFor(() => expect(result.current.canSchedule).toBe(true))
    const content = { body: 'Reminder', 'chat.trapez.reminder': { room_id: ROOM, event_id: '$e' } }
    client._unstable_getDelayedEvents.mockResolvedValue({
      scheduled: [{ delay_id: 'new', room_id: ROOM, type: 'm.room.encrypted', content: {}, delay: 10, running_since: 0 }],
    })

    await act(() => result.current.scheduleContent(ROOM, content, Date.now() + 60 * 60_000))
    await waitFor(() => expect(client._unstable_getDelayedEvents).toHaveBeenCalledTimes(2))
    expect(result.current.scheduled).toMatchObject([{ delayId: 'new', reminder: true }])
  })

  it('asks again when the server says it was asked too often', async () => {
    const { client, ref } = aClient([
      { delay_id: 'open', room_id: ROOM, type: 'm.room.message', content: { body: 'hello' }, delay: 10, running_since: 0 },
    ])
    client._unstable_getDelayedEvents.mockRejectedValueOnce({
      httpStatus: 429,
      data: { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 20 },
    })
    const { result } = renderHook(() => useScheduledMessages(ref, ME, true))
    await waitFor(() => expect(result.current.scheduled).toHaveLength(1))
    expect(client._unstable_getDelayedEvents).toHaveBeenCalledTimes(2)
  })

  it('forgets nothing when the list cannot be read', async () => {
    localStorage.setItem(KEY, JSON.stringify({ mine: { roomId: ROOM, body: 'secret plan', sendAt: 5 } }))
    const { client, ref } = aClient()
    client._unstable_getDelayedEvents.mockRejectedValue(new Error('offline'))
    renderHook(() => useScheduledMessages(ref, ME, true))
    await waitFor(() => expect(client._unstable_getDelayedEvents).toHaveBeenCalled())
    expect(JSON.parse(localStorage.getItem(KEY)!).mine.body).toBe('secret plan')
  })
})
