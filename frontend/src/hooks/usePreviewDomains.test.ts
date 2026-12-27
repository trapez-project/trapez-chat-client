// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import { PREVIEW_DOMAINS_EVENT } from '../matrix/previewDomains'
import { usePreviewDomains } from './usePreviewDomains'

function accountEvent(type: string, content: object) {
  return { getType: () => type, getContent: () => content }
}

function fakeClient(stored?: object) {
  const listeners = new Set<(event: unknown) => void>()
  return {
    getAccountData: vi.fn((type: string) =>
      type === PREVIEW_DOMAINS_EVENT && stored ? accountEvent(type, stored) : undefined,
    ),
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
  return renderHook(({ on }) => usePreviewDomains(ref, on), { initialProps: { on: signedIn } })
}

describe('usePreviewDomains', () => {
  it("reads the account's list once signed in, and nothing before", () => {
    const client = fakeClient({ domains: ['github.com', 'not a domain'] })
    const { result, rerender } = setup(client, false)
    expect(result.current.previewDomains).toEqual([])
    expect(client.listening()).toBe(0)
    rerender({ on: true })
    expect(result.current.previewDomains).toEqual(['github.com'])
    rerender({ on: false })
    expect(result.current.previewDomains).toEqual([])
    expect(client.listening()).toBe(0)
  })

  it('follows a change made on another device', () => {
    const client = fakeClient()
    const { result } = setup(client)
    act(() => client.fire(accountEvent(PREVIEW_DOMAINS_EVENT, { domains: ['codeberg.org'] })))
    expect(result.current.previewDomains).toEqual(['codeberg.org'])
    act(() => client.fire(accountEvent('m.direct', { domains: ['other.example'] })))
    expect(result.current.previewDomains).toEqual(['codeberg.org'])
  })

  it('writes the whole list on every change', async () => {
    const client = fakeClient({ domains: ['github.com'] })
    const { result } = setup(client)
    await act(() => result.current.addPreviewDomain('codeberg.org'))
    expect(result.current.previewDomains).toEqual(['codeberg.org', 'github.com'])
    expect(client.setAccountData).toHaveBeenLastCalledWith(PREVIEW_DOMAINS_EVENT, {
      domains: ['codeberg.org', 'github.com'],
    })
    await act(() => result.current.removePreviewDomain('github.com'))
    expect(client.setAccountData).toHaveBeenLastCalledWith(PREVIEW_DOMAINS_EVENT, { domains: ['codeberg.org'] })
  })

  it('writes nothing when nothing changes', async () => {
    const client = fakeClient({ domains: ['github.com'] })
    const { result } = setup(client)
    await act(() => result.current.addPreviewDomain('github.com'))
    await act(() => result.current.removePreviewDomain('codeberg.org'))
    expect(client.setAccountData).not.toHaveBeenCalled()
  })

  it('puts the list back, and says so, when the account refuses the change', async () => {
    const client = fakeClient({ domains: ['github.com'] })
    client.setAccountData.mockRejectedValueOnce(new Error('offline'))
    const { result } = setup(client)
    let failure: unknown
    await act(async () => {
      await result.current.removePreviewDomain('github.com').catch((err: unknown) => {
        failure = err
      })
    })
    expect(failure).toBeInstanceOf(Error)
    // Somebody who believes they removed a domain must not find it still
    // previewing on their other devices; here, at least, it is plainly back.
    expect(result.current.previewDomains).toEqual(['github.com'])
  })
})
