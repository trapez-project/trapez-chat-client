// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import { DEFAULT_DISPLAY, DISPLAY_EVENT, DISPLAY_KEY, applyDisplay } from '../a11y/display'
import { useDisplaySettings } from './useDisplaySettings'

function accountEvent(type: string, content: object) {
  return { getType: () => type, getContent: () => content }
}

function fakeClient(stored?: object) {
  const listeners = new Set<(event: unknown) => void>()
  return {
    getAccountData: vi.fn((type: string) => (type === DISPLAY_EVENT && stored ? accountEvent(type, stored) : undefined)),
    setAccountData: vi.fn(async () => ({})),
    on: vi.fn((name: string, fn: (event: unknown) => void) => {
      if (name === ClientEvent.AccountData) listeners.add(fn)
    }),
    off: vi.fn((_name: string, fn: (event: unknown) => void) => listeners.delete(fn)),
    fire(event: unknown) {
      for (const fn of listeners) fn(event)
    },
    listening: () => listeners.size,
  }
}

function setup(client: ReturnType<typeof fakeClient>, signedIn = true) {
  const ref = { current: client as unknown as MatrixClient }
  return renderHook(({ on }) => useDisplaySettings(ref, on), { initialProps: { on: signedIn } })
}

const root = document.documentElement

describe('useDisplaySettings', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => applyDisplay(root, DEFAULT_DISPLAY))

  it("starts from this browser's copy", () => {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify({ contrast: 'high', controls: 'large', text_scale: 150 }))
    const { result } = setup(fakeClient(), false)
    expect(result.current.display).toEqual({ highContrast: true, largeControls: true, textScale: 150 })
    expect(root.dataset.contrast).toBe('high')
  })

  it("takes the account's settings once signed in, and keeps a copy here", () => {
    const { result } = setup(fakeClient({ contrast: 'high', controls: 'standard', text_scale: 200 }))
    expect(result.current.display).toEqual({ highContrast: true, largeControls: false, textScale: 200 })
    expect(root.style.fontSize).toBe('200%')
    expect(JSON.parse(localStorage.getItem(DISPLAY_KEY)!)).toEqual({ contrast: 'high', controls: 'standard', text_scale: 200 })
  })

  it('keeps the browser copy when the account has none yet', () => {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify({ contrast: 'standard', text_scale: 125 }))
    const { result } = setup(fakeClient())
    expect(result.current.display).toEqual({ highContrast: false, largeControls: false, textScale: 125 })
  })

  it('follows a change made on another device', () => {
    const client = fakeClient()
    const { result } = setup(client)
    act(() => client.fire(accountEvent(DISPLAY_EVENT, { contrast: 'high', controls: 'large', text_scale: 175 })))
    expect(result.current.display).toEqual({ highContrast: true, largeControls: true, textScale: 175 })
    act(() => client.fire(accountEvent('m.direct', { contrast: 'standard' })))
    expect(result.current.display.highContrast).toBe(true)
  })

  it('does not read the account before there is a session', () => {
    const client = fakeClient({ contrast: 'high', text_scale: 200 })
    const { result, rerender } = setup(client, false)
    expect(result.current.display).toEqual(DEFAULT_DISPLAY)
    expect(client.listening()).toBe(0)
    rerender({ on: true })
    expect(result.current.display.highContrast).toBe(true)
    rerender({ on: false })
    expect(client.listening()).toBe(0)
  })

  it('sends a change to the account and draws it at once', () => {
    const client = fakeClient()
    const { result } = setup(client)
    act(() => result.current.setDisplay({ textScale: 150 }))
    act(() => result.current.setDisplay({ highContrast: true }))
    expect(root.dataset.contrast).toBe('high')
    expect(root.style.fontSize).toBe('150%')
    // The whole of it each time, not the field that changed: account data
    // replaces, it does not merge.
    expect(client.setAccountData).toHaveBeenLastCalledWith(DISPLAY_EVENT, {
      contrast: 'high',
      controls: 'standard',
      text_scale: 150,
    })
  })

  it('keeps the change here when the account cannot be written', async () => {
    const client = fakeClient()
    client.setAccountData.mockRejectedValueOnce(new Error('offline'))
    const { result } = setup(client)
    await act(async () => result.current.setDisplay({ largeControls: true }))
    expect(result.current.display.largeControls).toBe(true)
    expect(JSON.parse(localStorage.getItem(DISPLAY_KEY)!).controls).toBe('large')
  })
})
