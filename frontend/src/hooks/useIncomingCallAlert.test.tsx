// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { alertText, useIncomingCallAlert, type IncomingCallAlert } from './useIncomingCallAlert'
import type { Ringer } from '../utils/ringer'

/**
 * What a call does besides drawing a bar.
 *
 * The bar was the whole of "ringing" until a call was tried on two real
 * devices and nobody noticed it. These tests pin the two things added: that a
 * sound starts and stops at the right moments, and that the person is told
 * once rather than once per render.
 */

function fakeRinger(): Ringer & { starts: number; stops: number } {
  let starts = 0
  let stops = 0
  return {
    get starts() {
      return starts
    },
    get stops() {
      return stops
    },
    get ringing() {
      return starts > stops
    },
    start: () => {
      starts += 1
    },
    stop: () => {
      stops += 1
    },
  }
}

const call: IncomingCallAlert = {
  key: '$ring',
  callerName: 'Anna',
  roomName: 'standup',
  video: false,
}

describe('what the notification says', () => {
  it('names the caller first, because that is what decides whether to pick up', () => {
    expect(alertText(call)).toEqual({ title: 'Anna is calling', body: 'Call in standup' })
  })

  it('says so when a camera is expected', () => {
    expect(alertText({ ...call, video: true }).body).toBe('Video call in standup')
  })
})

describe('announcing an incoming call', () => {
  it('stays quiet while nothing is ringing', () => {
    const ringer = fakeRinger()
    const notify = vi.fn()
    renderHook(() => useIncomingCallAlert(null, { makeRinger: () => ringer, notify }))
    expect(ringer.starts).toBe(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('rings and tells the system when a call arrives', () => {
    const ringer = fakeRinger()
    const notify = vi.fn()
    renderHook(() => useIncomingCallAlert(call, { makeRinger: () => ringer, notify }))
    expect(ringer.starts).toBe(1)
    expect(notify).toHaveBeenCalledWith('Anna is calling', 'Call in standup')
  })

  it('does not start a second ring over the first when the page re-renders', () => {
    const ringer = fakeRinger()
    const notify = vi.fn()
    const { rerender } = renderHook(
      // A fresh object every render, as a component would build it.
      () => useIncomingCallAlert({ ...call }, { makeRinger: () => ringer, notify }),
    )
    rerender()
    rerender()
    expect(ringer.starts).toBe(1)
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('falls silent when the call is answered or gives up', () => {
    const ringer = fakeRinger()
    const close = vi.fn()
    const { rerender } = renderHook(
      ({ alert }: { alert: IncomingCallAlert | null }) =>
        useIncomingCallAlert(alert, { makeRinger: () => ringer, notify: () => close }),
      { initialProps: { alert: call as IncomingCallAlert | null } },
    )
    rerender({ alert: null })
    expect(ringer.stops).toBe(1)
    expect(close).toHaveBeenCalled()
  })

  it('rings again for a second call rather than staying silent after the first', () => {
    const ringer = fakeRinger()
    const notify = vi.fn()
    const { rerender } = renderHook(
      ({ alert }: { alert: IncomingCallAlert | null }) =>
        useIncomingCallAlert(alert, { makeRinger: () => ringer, notify }),
      { initialProps: { alert: call as IncomingCallAlert | null } },
    )
    rerender({ alert: { ...call, key: '$second', callerName: 'Bo' } })
    expect(ringer.starts).toBe(2)
    expect(notify).toHaveBeenLastCalledWith('Bo is calling', 'Call in standup')
  })

  it('releases the sound card when the client goes away mid-ring', () => {
    const ringer = fakeRinger()
    const { unmount } = renderHook(() =>
      useIncomingCallAlert(call, { makeRinger: () => ringer, notify: () => {} }),
    )
    unmount()
    expect(ringer.ringing).toBe(false)
  })

  it('carries on when the browser offers no notifications at all', () => {
    const ringer = fakeRinger()
    expect(() =>
      renderHook(() =>
        useIncomingCallAlert(call, { makeRinger: () => ringer, notify: () => undefined }),
      ),
    ).not.toThrow()
    expect(ringer.starts).toBe(1)
  })
})

describe('getting the sound ready before a call arrives', () => {
  it('listens for taps as soon as there is a client, not only once it rings', () => {
    const stop = vi.fn()
    const primeAudio = vi.fn(() => stop)
    renderHook(() =>
      useIncomingCallAlert(null, { makeRinger: fakeRinger, notify: vi.fn(), primeAudio }),
    )
    expect(primeAudio).toHaveBeenCalledTimes(1)
  })

  it('listens once, however often the client re-renders', () => {
    const primeAudio = vi.fn(() => () => {})
    const { rerender } = renderHook(
      ({ alert }: { alert: IncomingCallAlert | null }) =>
        useIncomingCallAlert(alert, { makeRinger: fakeRinger, notify: vi.fn(), primeAudio }),
      { initialProps: { alert: null as IncomingCallAlert | null } },
    )
    rerender({ alert: call })
    rerender({ alert: null })
    expect(primeAudio).toHaveBeenCalledTimes(1)
  })

  it('stops listening when the client goes away', () => {
    const stop = vi.fn()
    const { unmount } = renderHook(() =>
      useIncomingCallAlert(null, { makeRinger: fakeRinger, notify: vi.fn(), primeAudio: () => stop }),
    )
    unmount()
    expect(stop).toHaveBeenCalledTimes(1)
  })
})
