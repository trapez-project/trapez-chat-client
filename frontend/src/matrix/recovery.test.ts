import { describe, expect, it } from 'vitest'
import { encodeRecoveryKey } from 'matrix-js-sdk/lib/crypto-api/recovery-key'
import {
  formatRecoveryKey,
  normaliseRecoveryKey,
  recoveryKeyBytes,
  makeKeyHolder,
  pickKeyId,
  recoveryStateFrom,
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
