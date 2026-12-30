// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
// The guard's own source, read as text and run against a window made here:
// it is a plain script in public/, never a module of the bundle.
import SOURCE from '../../public/stale-page.js?raw'

const ORIGIN = 'https://chat.example.org'

function loadGuard({ storage = new Map<string, string>(), refuseStorage = false, language = 'en-GB' } = {}) {
  const handlers: Array<(event: Event) => void> = []
  const reload = vi.fn()
  const w = {
    addEventListener: (type: string, handler: (event: Event) => void, capture?: boolean) => {
      if (type === 'error' && capture) handlers.push(handler)
    },
    location: { href: `${ORIGIN}/`, origin: ORIGIN, reload },
    sessionStorage: {
      getItem: (key: string) => {
        if (refuseStorage) throw new Error('SecurityError')
        return storage.get(key) ?? null
      },
      setItem: (key: string, value: string) => {
        if (refuseStorage) throw new Error('SecurityError')
        storage.set(key, value)
      },
    },
    navigator: { language },
    document,
    URL,
  }
  new Function('window', SOURCE)(w)

  const fail = (tagName: string, address: string): void => {
    const target = { tagName, src: tagName === 'SCRIPT' ? address : '', href: tagName === 'LINK' ? address : '' }
    handlers.forEach((handler) => handler({ target } as unknown as Event))
  }
  return { reload, fail, storage }
}

const said = () => document.getElementById('trapez-stale-page')

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('a page whose own build has gone', () => {
  it('reloads once when its bundle is not there any more', () => {
    const guard = loadGuard()
    guard.fail('SCRIPT', `${ORIGIN}/assets/index-old.js`)

    expect(guard.reload).toHaveBeenCalledTimes(1)
    expect(said()).toBeNull()
  })

  it('reloads for a missing stylesheet too', () => {
    const guard = loadGuard()
    guard.fail('LINK', `${ORIGIN}/assets/index-old.css`)
    expect(guard.reload).toHaveBeenCalledTimes(1)
  })

  it('says so instead of reloading again when the reload did not help', () => {
    const storage = new Map<string, string>()
    loadGuard({ storage }).fail('SCRIPT', `${ORIGIN}/assets/index-old.js`)

    // The page that came back from that reload, still missing its bundle.
    const again = loadGuard({ storage })
    again.fail('SCRIPT', `${ORIGIN}/assets/index-old.js`)

    expect(again.reload).not.toHaveBeenCalled()
    expect(said()).toHaveAttribute('role', 'alert')
    expect(said()).toHaveTextContent(/tell whoever runs the server/)
  })

  it('tries again an hour later, rather than holding one bad moment against the tab', () => {
    const storage = new Map([['trapez-stale-page-reload', String(Date.now() - 3_600_000)]])
    const guard = loadGuard({ storage })
    guard.fail('SCRIPT', `${ORIGIN}/assets/index-old.js`)
    expect(guard.reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload at all where it could not tell that it already had', () => {
    // Without the mark there is no way to stop a loop.
    const guard = loadGuard({ refuseStorage: true })
    guard.fail('SCRIPT', `${ORIGIN}/assets/index-old.js`)

    expect(guard.reload).not.toHaveBeenCalled()
    expect(said()).not.toBeNull()
  })

  it('speaks German to a German browser, formally', () => {
    loadGuard({ refuseStorage: true, language: 'de-DE' }).fail('SCRIPT', `${ORIGIN}/assets/x.js`)
    expect(said()).toHaveTextContent(/Bitte laden Sie die Seite neu/)
  })

  it('offers the reload as a button, and once', () => {
    const guard = loadGuard({ refuseStorage: true })
    guard.fail('SCRIPT', `${ORIGIN}/assets/a.js`)
    guard.fail('LINK', `${ORIGIN}/assets/b.css`)

    expect(document.querySelectorAll('#trapez-stale-page')).toHaveLength(1)
    said()!.querySelector('button')!.click()
    expect(guard.reload).toHaveBeenCalledTimes(1)
  })
})

describe('what is none of its business', () => {
  it('leaves an image, another site and the worker alone', () => {
    const guard = loadGuard()
    guard.fail('IMG', `${ORIGIN}/assets/logo.png`)
    guard.fail('SCRIPT', 'https://elsewhere.example/assets/index.js')
    guard.fail('SCRIPT', `${ORIGIN}/session-worker.js`)

    expect(guard.reload).not.toHaveBeenCalled()
    expect(said()).toBeNull()
  })
})
