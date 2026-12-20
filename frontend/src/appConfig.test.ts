import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAppConfig, resetAppConfigForTests } from './appConfig'

/**
 * These tests exist because of the production image. An administrator edits
 * `config.json` by hand, and the most likely edit is a partial one: set the
 * homeserver, leave the rest alone. Before this, a partial file replaced the
 * whole configuration and the missing sections came back `undefined` — which
 * in the interface is a blank homeserver field with no explanation.
 */

function respondWith(body: unknown, ok = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve({
        ok,
        json: () => Promise.resolve(body),
      } as Response),
    ),
  )
}

beforeEach(() => {
  resetAppConfigForTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('getAppConfig', () => {
  it('reads what the file says', async () => {
    respondWith({
      homeserver: { default: 'https://matrix.example.org' },
      urlPreview: { enabled: false },
    })

    const config = await getAppConfig()

    expect(config.homeserver.default).toBe('https://matrix.example.org')
    expect(config.urlPreview.enabled).toBe(false)
  })

  it('keeps the defaults for a section the file leaves out', async () => {
    respondWith({ homeserver: { default: 'https://matrix.example.org' } })

    const config = await getAppConfig()

    expect(config.homeserver.default).toBe('https://matrix.example.org')
    expect(config.urlPreview.enabled).toBe(true)
  })

  it('falls back to the defaults when the file is not there', async () => {
    respondWith('<html>not found</html>', false)

    const config = await getAppConfig()

    expect(config.urlPreview.enabled).toBe(true)
    expect(config.homeserver.default).toBe('http://localhost:8008')
  })

  it('falls back to the defaults when the file is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.reject(new SyntaxError('Unexpected token <')),
        } as unknown as Response),
      ),
    )

    const config = await getAppConfig()

    expect(config.homeserver.default).toBe('http://localhost:8008')
  })

  it('falls back to the defaults when the file holds something that is not an object', async () => {
    respondWith('a string')

    const config = await getAppConfig()

    expect(config.urlPreview.enabled).toBe(true)
    expect(config.homeserver.default).toBe('http://localhost:8008')
  })

  it('fetches once, however many callers ask', async () => {
    respondWith({ urlPreview: { enabled: true } })

    await Promise.all([getAppConfig(), getAppConfig(), getAppConfig()])

    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
