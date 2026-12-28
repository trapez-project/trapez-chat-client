// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Arrival } from './arrivals'
import { useArrivalAnnouncer } from './useArrivalAnnouncer'

const START = 1_000_000_000

let next = 0
function msg(over: Partial<Arrival> = {}): Arrival {
  next += 1
  return {
    eventId: `$e${next}`,
    sender: '@bob:test',
    senderDisplayName: 'Bob',
    body: `message ${next}`,
    msgtype: 'm.text',
    timestamp: START - 3_600_000 + next,
    ...over,
  }
}

type Props = { room: string | null; messages: Arrival[] }

function setup(initial: Props) {
  return renderHook(({ room, messages }: Props) => useArrivalAnnouncer(room, messages, '@me:test'), {
    initialProps: initial,
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
})
afterEach(() => vi.useRealTimers())

describe('useArrivalAnnouncer', () => {
  it('says nothing about the history a room opens with', () => {
    const { result } = setup({ room: '!a', messages: [msg(), msg(), msg()] })
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.text).toBe('')
  })

  it('announces one new message once the moment has passed', () => {
    const a = msg()
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    rerender({ room: '!a', messages: [a, msg({ body: 'lunch?' })] })
    expect(result.current.text).toBe('')
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.text).toBe('Bob: lunch?')
  })

  it('gathers messages arriving close together into one sentence', () => {
    const a = msg()
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    const b = msg()
    rerender({ room: '!a', messages: [a, b] })
    act(() => vi.advanceTimersByTime(400))
    const c = msg({ sender: '@carol:test', senderDisplayName: 'Carol' })
    rerender({ room: '!a', messages: [a, b, c] })
    act(() => vi.advanceTimersByTime(400))
    rerender({ room: '!a', messages: [a, b, c, msg()] })
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.text).toBe('3 new messages from Bob and Carol')
  })

  it('says nothing when older history is loaded above', () => {
    const a = msg()
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    rerender({ room: '!a', messages: [msg(), msg(), a] })
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.text).toBe('')
  })

  it('keeps where the announced burst starts, and how many it counted', () => {
    const a = msg()
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    expect(result.current.burst).toBeNull()

    const b = msg()
    const c = msg({ sender: '@carol:test', senderDisplayName: 'Carol' })
    rerender({ room: '!a', messages: [a, b, c] })
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.burst).toEqual({ firstEventId: b.eventId, count: 2 })

    // The next burst replaces it.
    const d = msg()
    rerender({ room: '!a', messages: [a, b, c, d] })
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.burst).toEqual({ firstEventId: d.eventId, count: 1 })
  })

  it('offers no way back to the room it has left', () => {
    const a = msg()
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    rerender({ room: '!a', messages: [a, msg()] })
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.burst).not.toBeNull()

    rerender({ room: '!b', messages: [msg()] })
    expect(result.current.burst).toBeNull()
  })

  it('says nothing about the room it has just left', () => {
    const a = msg()
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    rerender({ room: '!a', messages: [a, msg()] })
    rerender({ room: '!b', messages: [msg(), msg()] })
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.text).toBe('')
  })

  it('says nothing about history that fills the room a moment after it opened', () => {
    const { result, rerender } = setup({ room: '!a', messages: [] })
    act(() => vi.advanceTimersByTime(100))
    rerender({ room: '!a', messages: [msg({ timestamp: Date.now() - 5_000 }), msg({ timestamp: Date.now() - 2_000 })] })
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.text).toBe('')
  })

  it('announces the first message in a room that was empty', () => {
    const { result, rerender } = setup({ room: '!a', messages: [] })
    act(() => vi.advanceTimersByTime(5000))
    rerender({ room: '!a', messages: [msg({ timestamp: Date.now(), body: 'first!' })] })
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.text).toBe('Bob: first!')
  })

  it('tells two identical announcements apart, so the second is read too', () => {
    const a = msg()
    const b = msg({ body: 'ok' })
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    rerender({ room: '!a', messages: [a, b] })
    act(() => vi.advanceTimersByTime(1000))
    rerender({ room: '!a', messages: [a, b, msg({ body: 'ok' })] })
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.text).toBe('Bob: ok ')
  })

  it('stays quiet about your own messages', () => {
    const a = msg()
    const { result, rerender } = setup({ room: '!a', messages: [a] })
    rerender({ room: '!a', messages: [a, msg({ sender: '@me:test' })] })
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.text).toBe('')
  })
})
