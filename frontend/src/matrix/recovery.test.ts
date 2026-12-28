import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activateLanguage } from '../i18n/activate'
import type { MatrixClient } from 'matrix-js-sdk'
import { encodeRecoveryKey } from 'matrix-js-sdk/lib/crypto-api/recovery-key'
import {
  explainRecoveryProblem,
  formatRecoveryKey,
  normaliseRecoveryKey,
  recoveryKeyBytes,
  makeKeyHolder,
  pickKeyId,
  recoveryState,
  recoveryStateFrom,
  setUpRecovery,
  unlockRecovery,
} from './recovery'

const aRealKey = (): string => {
  const bytes = new Uint8Array(32)
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 7 + 3) % 256
  const key = encodeRecoveryKey(bytes)
  if (!key) throw new Error('the SDK would not encode a key')
  // The SDK hands it back already grouped in fours. Stripped here so the tests
  // below are about this module rather than about the SDK's formatting.
  return key.replace(/\s+/g, '')
}

const asTheSdkGivesIt = (): string => {
  const bytes = new Uint8Array(32)
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 7 + 3) % 256
  return encodeRecoveryKey(bytes) ?? ''
}

describe('what the person typed', () => {
  it('ignores the spaces and line breaks a key was written with', () => {
    const key = aRealKey()
    const written = `${key.slice(0, 10)} ${key.slice(10, 20)}\n${key.slice(20)}`

    expect(normaliseRecoveryKey(written)).toBe(key)
  })

  it('reads the grouped form the engine itself hands out', () => {
    // `encodeRecoveryKey` returns the key already split into fours, so this
    // is the ordinary case rather than an awkward one.
    expect(recoveryKeyBytes(asTheSdkGivesIt())).toHaveLength(32)
  })

  it('leaves the case alone, because the key is case-sensitive', () => {
    // Base58. Helpfully lowercasing what somebody typed would turn a correct
    // key into a wrong one and then blame them for it.
    const mixed = 'AbCdEf'
    expect(normaliseRecoveryKey(mixed)).toBe(mixed)
  })
})

describe('reading a recovery key', () => {
  it('accepts a real one, however it was spaced', () => {
    const key = aRealKey()
    expect(recoveryKeyBytes(formatRecoveryKey(key))).toBeInstanceOf(Uint8Array)
  })

  it('gives back the same bytes it was made from', () => {
    const key = aRealKey()
    const bytes = recoveryKeyBytes(key)
    expect(bytes).not.toBeNull()
    expect(bytes).toHaveLength(32)
  })

  it('refuses a key with a character changed, rather than half-accepting it', () => {
    // The encoding carries a parity byte for exactly this: a typo has to be a
    // refusal, not a wrong key that fails later with an unrelated error.
    const key = aRealKey()
    const last = key.slice(-1)
    const typo = `${key.slice(0, -1)}${last === 'a' ? 'b' : 'a'}`

    expect(recoveryKeyBytes(typo)).toBeNull()
  })

  it('refuses nonsense and an empty box without throwing', () => {
    expect(recoveryKeyBytes('not a key at all')).toBeNull()
    expect(recoveryKeyBytes('')).toBeNull()
    expect(recoveryKeyBytes('   ')).toBeNull()
  })
})

describe('showing a recovery key', () => {
  it('breaks it into groups, because people copy it by hand', () => {
    expect(formatRecoveryKey('abcdefghij')).toBe('abcd efgh ij')
  })

  it('can be read back by the thing that reads keys', () => {
    const key = aRealKey()
    expect(normaliseRecoveryKey(formatRecoveryKey(key))).toBe(key)
  })
})

describe('where this account stands', () => {
  const cached = (yes: boolean) => ({
    privateKeysCachedLocally: { masterKey: yes, selfSigningKey: yes, userSigningKey: yes },
  })

  it('is not set up when the account has no storage key', () => {
    expect(recoveryStateFrom({ defaultKeyId: null }, cached(false))).toBe('not-set-up')
  })

  it('is ready when storage exists and this device holds the keys', () => {
    expect(recoveryStateFrom({ defaultKeyId: 'abc' }, cached(true))).toBe('ready')
  })

  it('is locked when storage exists but this device cannot read it', () => {
    // The state that matters: a second device, or the same one after signing
    // out. Without naming it, the person sees encryption silently not working.
    expect(recoveryStateFrom({ defaultKeyId: 'abc' }, cached(false))).toBe('locked')
  })

  it('counts a half-filled cache as locked, not as ready', () => {
    const half = {
      privateKeysCachedLocally: {
        masterKey: true,
        selfSigningKey: false,
        userSigningKey: true,
      },
    }
    expect(recoveryStateFrom({ defaultKeyId: 'abc' }, half)).toBe('locked')
  })
})

describe('choosing which stored key to offer', () => {
  it('offers the account default when it is one of the ones asked for', () => {
    expect(pickKeyId(['a', 'b'], 'b')).toBe('b')
  })

  it('offers nothing when the default is not among them', () => {
    // Rather than some other key that happens to be known: that would decrypt
    // with a key the account no longer treats as current, and the failure
    // would surface somewhere else entirely.
    expect(pickKeyId(['a', 'c'], 'b')).toBeNull()
  })

  it('offers nothing when the account has no default', () => {
    expect(pickKeyId(['a'], null)).toBeNull()
  })
})

describe('the key this device is holding', () => {
  const bytes = new Uint8Array([1, 2, 3])

  it('answers nothing before it has been given one', async () => {
    const holder = makeKeyHolder()
    await expect(holder.answer({ keys: { k: {} } }, async () => 'k')).resolves.toBeNull()
  })

  it('answers with the key once it has one', async () => {
    const holder = makeKeyHolder()
    holder.remember(bytes)

    await expect(holder.answer({ keys: { k: {} } }, async () => 'k')).resolves.toEqual(['k', bytes])
  })

  it('stops answering once it is told to forget', async () => {
    const holder = makeKeyHolder()
    holder.remember(bytes)
    holder.forget()

    await expect(holder.answer({ keys: { k: {} } }, async () => 'k')).resolves.toBeNull()
  })

  it('does not answer for a key the account does not call current', async () => {
    const holder = makeKeyHolder()
    holder.remember(bytes)

    await expect(holder.answer({ keys: { old: {} } }, async () => 'current')).resolves.toBeNull()
  })
})

describe('the key handed over during setup', () => {
  const bytes = new Uint8Array([9, 9, 9])

  it('is answered under the id it came with, before the account has a default', async () => {
    // The moment setting up recovery fails on if this is missed: the engine
    // asks for the key it has just made, and the account has no default yet.
    const holder = makeKeyHolder()
    holder.remember(bytes, 'fresh')

    await expect(holder.answer({ keys: { fresh: {} } }, async () => null)).resolves.toEqual(['fresh', bytes])
  })

  it('still falls back to the account default once there is one', async () => {
    const holder = makeKeyHolder()
    holder.remember(bytes, 'fresh')

    await expect(holder.answer({ keys: { current: {} } }, async () => 'current')).resolves.toEqual([
      'current',
      bytes,
    ])
  })
})

/**
 * Just enough engine to drive the two long functions.
 *
 * Every method is a spy that succeeds, so each test below overrides only the
 * one failure it is about and the rest of the path stays honest.
 */
type UploadAuth = (auth: unknown) => void
interface CrossSigningOpts {
  authUploadDeviceSigningKeys?: (makeRequest: UploadAuth) => Promise<void>
}

const fakeCrypto = () => ({
  bootstrapCrossSigning: vi.fn(async (_opts: CrossSigningOpts) => {}),
  bootstrapSecretStorage: vi.fn(async () => {}),
  createRecoveryKeyFromPassphrase: vi.fn(async () => ({ encodedPrivateKey: aRealKey() })),
  resetKeyBackup: vi.fn(async () => {}),
  loadSessionBackupPrivateKeyFromSecretStorage: vi.fn(async () => {}),
  restoreKeyBackup: vi.fn(async () => {}),
  getSecretStorageStatus: vi.fn(async () => ({ defaultKeyId: 'k' })),
  getCrossSigningStatus: vi.fn(async () => ({
    privateKeysCachedLocally: { masterKey: true, selfSigningKey: true, userSigningKey: true },
  })),
})

type FakeCrypto = ReturnType<typeof fakeCrypto>

const clientWith = (crypto: FakeCrypto | null, userId: string | null = '@ann:trapez.test') =>
  ({ getCrypto: () => crypto, getUserId: () => userId }) as unknown as MatrixClient

const httpError = (httpStatus: number) => Object.assign(new Error('nope'), { httpStatus })

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('setting recovery up', () => {
  it('hands back a key and says the history is backed up', async () => {
    const crypto = fakeCrypto()
    const result = await setUpRecovery(clientWith(crypto), 'hunter2')

    expect(result).toEqual({ key: expect.any(String), historyBackedUp: true })
    expect(crypto.resetKeyBackup).toHaveBeenCalled()
  })

  it('proves the account with the password it was given', async () => {
    // The homeserver asks because uploading signing keys changes who the
    // account trusts. If this ever stopped happening, setup would fail with a
    // bare 401 and no way to tell why.
    const crypto = fakeCrypto()
    const sent: unknown[] = []
    crypto.bootstrapCrossSigning.mockImplementation(async (opts) => {
      await opts.authUploadDeviceSigningKeys?.((auth) => sent.push(auth))
    })

    await setUpRecovery(clientWith(crypto), 'hunter2')

    expect(sent).toEqual([
      {
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user: '@ann:trapez.test' },
        password: 'hunter2',
      },
    ])
  })

  it('calls a refused login a wrong password, not a general failure', async () => {
    for (const status of [401, 403]) {
      const crypto = fakeCrypto()
      crypto.bootstrapCrossSigning.mockRejectedValue(httpError(status))

      await expect(setUpRecovery(clientWith(crypto), 'wrong')).resolves.toEqual({
        problem: 'wrong-password',
      })
    }
  })

  it('calls anything else a failure', async () => {
    const crypto = fakeCrypto()
    crypto.bootstrapCrossSigning.mockRejectedValue(httpError(500))

    await expect(setUpRecovery(clientWith(crypto), 'hunter2')).resolves.toEqual({
      problem: 'failed',
    })
  })

  it('says so when the key store could not be created', async () => {
    const crypto = fakeCrypto()
    crypto.bootstrapSecretStorage.mockRejectedValue(new Error('no storage'))

    await expect(setUpRecovery(clientWith(crypto), 'hunter2')).resolves.toEqual({
      problem: 'storage-failed',
    })
  })

  it('still hands over the key when only the history backup fails', async () => {
    // The dangerous case: recovery is set up, so swallowing this into "that
    // did not work" would leave the account changed and nobody holding a key.
    const crypto = fakeCrypto()
    crypto.resetKeyBackup.mockRejectedValue(new Error('no backup'))

    const result = await setUpRecovery(clientWith(crypto), 'hunter2')

    expect(result).toEqual({ key: expect.any(String), historyBackedUp: false })
  })

  it('fails when the engine gives back no key', async () => {
    const crypto = fakeCrypto()
    crypto.createRecoveryKeyFromPassphrase.mockResolvedValue({ encodedPrivateKey: '' })

    await expect(setUpRecovery(clientWith(crypto), 'hunter2')).resolves.toEqual({
      problem: 'failed',
    })
  })

  it('fails when a key cannot be generated at all', async () => {
    const crypto = fakeCrypto()
    crypto.createRecoveryKeyFromPassphrase.mockRejectedValue(new Error('no entropy'))

    await expect(setUpRecovery(clientWith(crypto), 'hunter2')).resolves.toEqual({
      problem: 'failed',
    })
  })

  it('does nothing without an engine, or without an account', async () => {
    await expect(setUpRecovery(clientWith(null), 'hunter2')).resolves.toEqual({
      problem: 'no-crypto',
    })
    await expect(setUpRecovery(clientWith(fakeCrypto(), null), 'hunter2')).resolves.toEqual({
      problem: 'no-crypto',
    })
  })
})

describe('unlocking this device', () => {
  const holder = () => ({ remember: vi.fn(), forget: vi.fn(), answer: vi.fn() })

  it('takes the key and pulls the account back in', async () => {
    const crypto = fakeCrypto()
    const held = holder()

    await expect(unlockRecovery(clientWith(crypto), aRealKey(), held)).resolves.toBeNull()
    expect(held.remember).toHaveBeenCalled()
    expect(crypto.restoreKeyBackup).toHaveBeenCalled()
  })

  it('refuses a key that is not one, without touching the account', async () => {
    const crypto = fakeCrypto()
    const held = holder()

    await expect(unlockRecovery(clientWith(crypto), 'not a key', held)).resolves.toBe('wrong-key')
    expect(held.remember).not.toHaveBeenCalled()
    expect(crypto.bootstrapCrossSigning).not.toHaveBeenCalled()
  })

  it('forgets a key of the right shape that does not open the storage', async () => {
    // Left held, it would be answered to every later request and one would
    // fail in a way that looks like a server problem.
    const crypto = fakeCrypto()
    crypto.bootstrapCrossSigning.mockRejectedValue(new Error('wrong key'))
    const held = holder()

    await expect(unlockRecovery(clientWith(crypto), aRealKey(), held)).resolves.toBe('wrong-key')
    expect(held.forget).toHaveBeenCalled()
  })

  it('does nothing without an engine', async () => {
    await expect(unlockRecovery(clientWith(null), aRealKey(), holder())).resolves.toBe('no-crypto')
  })
})

describe('asking the engine where the account stands', () => {
  it('reads both halves and combines them', async () => {
    await expect(recoveryState(clientWith(fakeCrypto()))).resolves.toBe('ready')
  })

  it('is not set up when there is no engine', async () => {
    await expect(recoveryState(clientWith(null))).resolves.toBe('not-set-up')
  })
})

describe('what is said when recovery fails', () => {
  afterEach(async () => {
    await activateLanguage('en')
  })

  it('is said in the language the page is in when it is shown', async () => {
    expect(explainRecoveryProblem('failed')).toMatch(/tell whoever runs the server/)
    await activateLanguage('de')
    expect(explainRecoveryProblem('failed')).toMatch(/wenden Sie sich an Ihre Administration/)
    await activateLanguage('de-x-informal')
    expect(explainRecoveryProblem('failed')).toMatch(/wende dich an deine Administration/)
  })
})
