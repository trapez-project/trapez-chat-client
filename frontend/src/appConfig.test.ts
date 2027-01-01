import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAppConfig, resetAppConfigForTests } from './appConfig'
import shipped from '../public/config.json'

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

  it("reads the administrator's preview domains, and drops what is not one", async () => {
    respondWith({ urlPreview: { domains: ['Intranet.Example.com', 'not a domain', 7, '*.git.example.com'] } })

    const config = await getAppConfig()

    expect(config.urlPreview).toEqual({
      enabled: true,
      openRooms: 'ask',
      domains: ['git.example.com', 'intranet.example.com'],
    })
  })

  it('still reads the list under its old name, so that a file written for it keeps working', async () => {
    respondWith({ urlPreview: { encryptedRoomDomains: ['intranet.example.com'], domains: ['git.example.com'] } })

    expect((await getAppConfig()).urlPreview.domains).toEqual(['git.example.com', 'intranet.example.com'])
  })

  it('has no preview domains unless the file lists them', async () => {
    respondWith({ urlPreview: { enabled: true, domains: 'intranet.example.com' } })

    expect((await getAppConfig()).urlPreview.domains).toEqual([])
  })

  it('asks before previewing in open rooms unless the file says automatic', async () => {
    respondWith({ urlPreview: { enabled: true } })
    expect((await getAppConfig()).urlPreview.openRooms).toBe('ask')

    resetAppConfigForTests()
    respondWith({ urlPreview: { openRooms: 'automatic' } })
    expect((await getAppConfig()).urlPreview.openRooms).toBe('automatic')
  })

  it('asks when the open-room setting is misspelt: the mistake costs a press, not a link', async () => {
    respondWith({ urlPreview: { openRooms: 'automatically' } })

    expect((await getAppConfig()).urlPreview.openRooms).toBe('ask')
  })
})

/**
 * The two policy switches.
 *
 * These are the settings a works-council agreement names, so the way a
 * malformed file is read matters more here than anywhere else in this file.
 * The rule is the same as the library's: anything we do not recognise is
 * treated as `off`. A deployment that believes it switched read receipts off
 * and is sending them is the failure worth preventing.
 */
describe('getAppConfig — the policy switches', () => {
  it('starts with nothing forced and nothing new switched on', async () => {
    respondWith({})

    const config = await getAppConfig()

    // An installation that has not decided must not decide for the person.
    expect(config.readReceipts).toEqual({ mode: 'user', userDefault: false })
    // Presence keeps the behaviour the client has today, so upgrading does
    // not silently change what is published about anybody.
    expect(config.presence).toEqual({ mode: 'user', userDefault: true })
  })

  it('reads both switches when the file sets them', async () => {
    respondWith({
      readReceipts: { mode: 'off', userDefault: false },
      presence: { mode: 'on', userDefault: true },
    })

    const config = await getAppConfig()

    expect(config.readReceipts.mode).toBe('off')
    expect(config.presence.mode).toBe('on')
  })

  it('keeps them independent — they are two agreements, not one', async () => {
    respondWith({ readReceipts: { mode: 'off' } })

    const config = await getAppConfig()

    expect(config.readReceipts.mode).toBe('off')
    expect(config.presence.mode).toBe('user')
  })

  it('keeps userDefault when the file names only the mode', async () => {
    respondWith({ presence: { mode: 'user' } })

    expect((await getAppConfig()).presence.userDefault).toBe(true)
  })

  it('treats a mode it does not recognise as off', async () => {
    respondWith({ readReceipts: { mode: 'disabled', userDefault: true } })

    // Not `user`, and emphatically not `on`: a typo must not leave receipts
    // being sent by a deployment that thinks it stopped them.
    expect((await getAppConfig()).readReceipts.mode).toBe('off')
  })

  it('treats a userDefault that is not a boolean as not set', async () => {
    respondWith({ presence: { mode: 'user', userDefault: 'yes' } })

    // `"yes"` is truthy, and silently reading it as `true` would be a setting
    // that works by accident until somebody writes `"no"`.
    expect((await getAppConfig()).presence.userDefault).toBe(true)
    expect(typeof (await getAppConfig()).presence.userDefault).toBe('boolean')
  })

  it('treats a switch that is not an object at all as unset', async () => {
    respondWith({ readReceipts: 'off' })

    expect((await getAppConfig()).readReceipts).toEqual({
      mode: 'user',
      userDefault: false,
    })
  })
})

/**
 * Whether a sign-in may outlive the browser.
 *
 * Read strictly, for the same reason as the policy switches above and one
 * more: this one decides whether a credential is written to disk at all. The
 * safe reading is the one that applies to anybody who has not thought about
 * it, and to anybody whose file has a typo in it.
 */
describe('getAppConfig — staying signed in', () => {
  it('is off when the file says nothing', async () => {
    respondWith({})
    expect((await getAppConfig()).session).toEqual({ keepSignedIn: false })
  })

  it('is on only for a real true', async () => {
    respondWith({ session: { keepSignedIn: true } })
    expect((await getAppConfig()).session.keepSignedIn).toBe(true)
  })

  it.each([['"true"', 'true'], ['1', 1], ['"yes"', 'yes'], ['null', null]])(
    'refuses to read %s as yes',
    async (_shown, written) => {
      // `"false"` is a truthy string, and so is every other word somebody
      // might write here. A security setting that is on because the value
      // happens to be truthy is worse than one that is simply off.
      respondWith({ session: { keepSignedIn: written } })
      expect((await getAppConfig()).session.keepSignedIn).toBe(false)
    },
  )
})

describe('getAppConfig — reading aloud', () => {
  it('is on when the file says nothing', async () => {
    respondWith({})
    expect((await getAppConfig()).readAloud).toEqual({ enabled: true })
  })

  it('is off for a real false', async () => {
    respondWith({ readAloud: { enabled: false } })
    expect((await getAppConfig()).readAloud.enabled).toBe(false)
  })

  it('stays on for anything that is not false', async () => {
    respondWith({ readAloud: { enabled: 'no' } })
    expect((await getAppConfig()).readAloud.enabled).toBe(true)
  })
})

describe('the config.json that ships', () => {
  it('spells out every setting, at its default', async () => {
    // JSON has no comments, so a setting left out of the file is one an
    // administrator never hears about. `scripts/check-docs.py` holds the
    // guides to this file.
    respondWith(null, false)
    expect(shipped).toEqual(await getAppConfig())
  })
})
