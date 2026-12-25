import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  CRYPTO_PROBLEMS,
  explainCryptoProblem,
  pageCanEncrypt,
  startCrypto,
  unreadableReason,
} from './crypto'

const define = (name: string, value: unknown): void => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}

describe('whether this page can encrypt at all', () => {
  const realCrypto = globalThis.crypto
  const realIndexedDB = globalThis.indexedDB

  afterEach(() => {
    define('crypto', realCrypto)
    define('indexedDB', realIndexedDB)
  })

  it('says yes when the browser has both halves', () => {
    define('crypto', { subtle: {} })
    define('indexedDB', {})
    expect(pageCanEncrypt()).toBe(true)
  })

  it('says no over a plain http address, where there is no subtle crypto', () => {
    // A browser withholds `crypto.subtle` outside a secure context. This is
    // the same wall calls ran into, and it is worth naming rather than
    // reporting as a mysterious failure.
    define('crypto', {})
    define('indexedDB', {})
    expect(pageCanEncrypt()).toBe(false)
  })

  it('says no without somewhere to keep the keys', () => {
    define('crypto', { subtle: {} })
    define('indexedDB', undefined)
    expect(pageCanEncrypt()).toBe(false)
  })
})

describe('explaining a problem to whoever is looking at it', () => {
  it('has words for every problem, with no jargon left in', () => {
    for (const problem of CRYPTO_PROBLEMS) {
      const text = explainCryptoProblem(problem)
      expect(text.length).toBeGreaterThan(20)
      expect(text).not.toMatch(/Megolm|IndexedDB|WASM|rust/i)
    }
  })
})

describe('starting encryption', () => {
  const realCrypto = globalThis.crypto
  const realIndexedDB = globalThis.indexedDB

  afterEach(() => {
    define('crypto', realCrypto)
    define('indexedDB', realIndexedDB)
    vi.restoreAllMocks()
  })

  const able = (): void => {
    define('crypto', { subtle: {} })
    define('indexedDB', {})
  }

  it('reports the page itself when the browser cannot do it', async () => {
    define('crypto', {})
    define('indexedDB', {})
    const client = { initRustCrypto: vi.fn() }

    await expect(startCrypto(client as never, '@alice:example.org')).resolves.toBe('insecure-page')
    expect(client.initRustCrypto).not.toHaveBeenCalled()
  })

  it('gives nothing back when it worked, because nothing needs saying', async () => {
    able()
    const client = { initRustCrypto: vi.fn().mockResolvedValue(undefined) }

    await expect(startCrypto(client as never, '@alice:example.org')).resolves.toBeNull()
    expect(client.initRustCrypto).toHaveBeenCalledTimes(1)

    // Named after the account. Left to the default, every account on this
    // machine would keep its device keys in one shared database.
    const passed = client.initRustCrypto.mock.calls[0][0] as { cryptoDatabasePrefix: string }
    expect(passed.cryptoDatabasePrefix).toContain('alice')
  })

  it('reports a failure instead of throwing, so the session still starts', async () => {
    // Signing in must not depend on encryption starting. Without this, one
    // bad browser build would lock somebody out of their own messages
    // entirely, encrypted or not.
    able()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const client = { initRustCrypto: vi.fn().mockRejectedValue(new Error('no wasm')) }

    await expect(startCrypto(client as never, '@alice:example.org')).resolves.toBe('failed')
  })
})

describe('a message this device cannot read', () => {
  const event = (type: string, redacted = false): never =>
    ({ getType: () => type, isRedacted: () => redacted }) as never

  it('is recognised by its type', () => {
    expect(unreadableReason(event('m.room.encrypted'))).toBe('no-key')
  })

  it('is not claimed for one that was deleted', () => {
    // Redacting an encrypted message leaves an `m.room.encrypted` event with
    // its content stripped — the same shape as one this device has no key
    // for. Calling it unreadable would tell a reader there is something there
    // to open, when somebody took it away.
    expect(unreadableReason(event('m.room.encrypted', true))).toBeNull()
  })

  it('is not claimed for an ordinary message', () => {
    expect(unreadableReason(event('m.room.message'))).toBeNull()
  })

  it('is not claimed for a membership change', () => {
    expect(unreadableReason(event('m.room.member'))).toBeNull()
  })
})
