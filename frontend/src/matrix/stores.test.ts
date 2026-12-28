import { describe, expect, it, vi, afterEach } from 'vitest'
import { IndexedDBStore } from 'matrix-js-sdk'
import {
  SYNC_DB_PREFIX,
  cryptoDatabasesFor,
  cryptoStorePrefix,
  databasesFor,
  forgetCryptoStore,
  forgetStoredData,
  openSyncStore,
  syncDatabaseName,
  syncStoreKey,
} from './stores'

describe('naming the database a user syncs into', () => {
  it('keeps the user id readable, because a developer has to find it in the browser', () => {
    expect(syncStoreKey('@alice:example.org')).toContain('alice')
  })

  it('gives two users two databases', () => {
    expect(syncStoreKey('@alice:example.org')).not.toBe(syncStoreKey('@bob:example.org'))
  })

  it('does not let one user id become another', () => {
    // The naive fix — replace the punctuation with an underscore — maps both
    // of these onto `_a_b.org`. Two accounts would then share one database:
    // the second to sign in would read the first one's rooms.
    expect(syncStoreKey('@a:b.org')).not.toBe(syncStoreKey('@a_b.org'))
    expect(syncStoreKey('@a:b.org')).not.toBe(syncStoreKey('@a.b:org'))
  })

  it('survives a user id with characters a database name would choke on', () => {
    const key = syncStoreKey('@someone/odd:example.org')
    expect(key).not.toContain('/')
    expect(key.length).toBeGreaterThan(0)
  })

  it('says the whole database name, prefix and all, so it can be deleted again', () => {
    expect(syncDatabaseName('@alice:example.org')).toBe(
      `${SYNC_DB_PREFIX}${syncStoreKey('@alice:example.org')}`,
    )
  })
})

describe('naming the database the keys go in', () => {
  it('gives two accounts two prefixes', () => {
    expect(cryptoStorePrefix('@alice:example.org')).not.toBe(
      cryptoStorePrefix('@bob:example.org'),
    )
  })

  it('does not collide the way a cleaned-up user id would', () => {
    expect(cryptoStorePrefix('@a:b.org')).not.toBe(cryptoStorePrefix('@a_b.org'))
  })

  it('is not the default matrix-js-sdk would use, which is shared by everybody', () => {
    expect(cryptoStorePrefix('@alice:example.org')).not.toBe('matrix-js-sdk')
  })
})

describe('everything one account owns', () => {
  it('lists the synced data and both halves of the key store', () => {
    expect(databasesFor('@alice:example.org')).toHaveLength(3)
  })

  it('shares nothing with another account', () => {
    const mine = databasesFor('@alice:example.org')
    const theirs = databasesFor('@bob:example.org')
    expect(mine.filter((name) => theirs.includes(name))).toEqual([])
  })
})

describe('opening a store', () => {
  const realIndexedDB = globalThis.indexedDB

  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: realIndexedDB,
      configurable: true,
      writable: true,
    })
    vi.restoreAllMocks()
  })

  const withIndexedDB = (value: unknown): void => {
    Object.defineProperty(globalThis, 'indexedDB', {
      value,
      configurable: true,
      writable: true,
    })
  }

  it('gives nothing when the browser has no IndexedDB', async () => {
    withIndexedDB(undefined)
    await expect(openSyncStore('@alice:example.org')).resolves.toBeUndefined()
  })

  it('gives a store once it has opened', async () => {
    withIndexedDB({})
    vi.spyOn(IndexedDBStore.prototype, 'startup').mockResolvedValue(undefined)

    await expect(openSyncStore('@alice:example.org')).resolves.toBeDefined()
  })

  it('gives nothing when opening is refused, rather than failing the sign-in', async () => {
    // Firefox in private browsing has an `indexedDB` that throws on use, and
    // it throws from inside `startup` — too late for a try around the
    // constructor. Without this, a person in a private window cannot sign in
    // at all.
    withIndexedDB({})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(IndexedDBStore.prototype, 'startup').mockRejectedValue(
      new Error('not available in private browsing'),
    )

    await expect(openSyncStore('@alice:example.org')).resolves.toBeUndefined()
  })
})

describe('forgetting what was stored', () => {
  const realIndexedDB = globalThis.indexedDB

  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: realIndexedDB,
      configurable: true,
      writable: true,
    })
  })

  const fakeIndexedDB = (
    answer: 'onsuccess' | 'onblocked' = 'onsuccess',
  ): { deleteDatabase: ReturnType<typeof vi.fn> } => {
    const deleteDatabase = vi.fn(() => {
      const request: Record<string, unknown> = {}
      queueMicrotask(() => {
        ;(request[answer] as (() => void) | undefined)?.()
      })
      return request
    })
    Object.defineProperty(globalThis, 'indexedDB', {
      value: { deleteDatabase },
      configurable: true,
      writable: true,
    })
    return { deleteDatabase }
  }

  it('deletes the database belonging to that user and no other', async () => {
    const { deleteDatabase } = fakeIndexedDB()

    await forgetStoredData('@alice:example.org')

    // All three: what was synced, and the two the encryption engine keeps the
    // device's keys in. Leaving the keys behind would be the worse half.
    expect(deleteDatabase.mock.calls.flat()).toEqual(
      expect.arrayContaining(databasesFor('@alice:example.org')),
    )
    expect(deleteDatabase).toHaveBeenCalledTimes(3)
    expect(deleteDatabase).not.toHaveBeenCalledWith(syncDatabaseName('@bob:example.org'))
  })

  it('settles rather than hanging when there is no IndexedDB to delete from', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: undefined,
      configurable: true,
      writable: true,
    })

    await expect(forgetStoredData('@alice:example.org')).resolves.toBe(true)
  })

  it('can forget only the keys, leaving what was synced', async () => {
    const { deleteDatabase } = fakeIndexedDB()

    await expect(forgetCryptoStore('@alice:example.org')).resolves.toBe(true)

    expect(deleteDatabase.mock.calls.flat()).toEqual(cryptoDatabasesFor('@alice:example.org'))
    expect(deleteDatabase).not.toHaveBeenCalledWith(syncDatabaseName('@alice:example.org'))
  })

  it('says so when something is still held open by another tab', async () => {
    fakeIndexedDB('onblocked')

    await expect(forgetStoredData('@alice:example.org')).resolves.toBe(false)
  })

  it('says so when the keys are still held open and have not gone yet', async () => {
    // The caller must not open them again meanwhile: that would wait behind
    // the deletion for as long as somebody holds them.
    fakeIndexedDB('onblocked')

    await expect(forgetCryptoStore('@alice:example.org')).resolves.toBe(false)
  })
})
