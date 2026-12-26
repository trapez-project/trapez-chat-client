// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useNewVersion } from './useNewVersion'
import type { Build } from '../utils/newVersion'

const config = { session: { keepSignedIn: false } }
vi.mock('../appConfig', () => ({ getAppConfig: () => Promise.resolve(config) }))

const RUNNING: Build = { assets: ['/assets/index-old.js'], sessionWorker: 'aaaa' }

function served(script: string, worker = 'aaaa'): string {
  return `<!doctype html><html><head>
    <meta name="trapez-session-worker" content="${worker}">
    <script type="module" src="/assets/${script}.js"></script>
  </head><body></body></html>`
}

let html = served('index-old')
const fetched = vi.fn(async () => new Response(html, { status: 200 }))

beforeEach(() => {
  vi.useFakeTimers()
  html = served('index-old')
  config.session.keepSignedIn = false
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** What a browser does when somebody comes back to the tab. */
async function comeBack() {
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
  })
}

describe('useNewVersion', () => {
  it('does not look at the start, because the page was just loaded', async () => {
    renderHook(() => useNewVersion({ running: RUNNING }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(fetched).not.toHaveBeenCalled()
  })

  it('looks when somebody comes back to the tab, and past every cache', async () => {
    renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    expect(fetched).toHaveBeenCalledWith('/index.html', { cache: 'no-store' })
  })

  it('says nothing while the server has the same version', async () => {
    const { result } = renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    expect(result.current.available).toBe(false)
  })

  it('says so when the server has a newer one', async () => {
    html = served('index-new')
    const { result } = renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    expect(result.current.available).toBe(true)
    expect(result.current.reloadSignsOut).toBe(false)
  })

  it('looks every few minutes while the tab is in front of somebody', async () => {
    renderHook(() => useNewVersion({ running: RUNNING }))
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
    expect(fetched).toHaveBeenCalledOnce()
  })

  it('does not look twice for coming back twice in a row', async () => {
    renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    await comeBack()
    expect(fetched).toHaveBeenCalledOnce()
  })

  it('looks at once when loading a part of the code failed', async () => {
    // A tab old enough asks for files the server no longer has.
    renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    await act(async () => {
      window.dispatchEvent(new Event('vite:preloadError'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  it('warns that reloading signs out when the worker changes and the session is in its memory only', async () => {
    html = served('index-new', 'bbbb')
    const { result } = renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    expect(result.current.reloadSignsOut).toBe(true)
  })

  it('does not warn when the session is kept, because the new worker finds it', async () => {
    config.session.keepSignedIn = true
    html = served('index-new', 'bbbb')
    const { result } = renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    expect(result.current.available).toBe(true)
    expect(result.current.reloadSignsOut).toBe(false)
  })

  it('keeps quiet about a version somebody said "later" to, and speaks up for the next', async () => {
    html = served('index-new')
    const { result } = renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    act(() => result.current.later())
    expect(result.current.available).toBe(false)

    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
    expect(result.current.available).toBe(false)

    html = served('index-newer')
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
    expect(result.current.available).toBe(true)
  })

  it('shrugs off a server that cannot be reached', async () => {
    fetched.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    expect(result.current.available).toBe(false)
  })

  it('does not take an error page for a new version', async () => {
    fetched.mockResolvedValueOnce(new Response('<h1>Bad Gateway</h1>', { status: 502 }))
    const { result } = renderHook(() => useNewVersion({ running: RUNNING }))
    await comeBack()
    expect(result.current.available).toBe(false)
  })

  it('stops looking when it is gone', async () => {
    const { unmount } = renderHook(() => useNewVersion({ running: RUNNING }))
    unmount()
    await comeBack()
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
    expect(fetched).not.toHaveBeenCalled()
  })
})
