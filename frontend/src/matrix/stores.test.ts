import { describe, expect, it, vi, afterEach } from 'vitest'
import { IndexedDBStore, MemoryStore, createClient } from 'matrix-js-sdk'
import { LocalIndexedDBStoreBackend } from 'matrix-js-sdk/lib/store/indexeddb-local-backend'
import {
  SYNC_DB_PREFIX,
  cryptoDatabasesFor,
  cryptoStorePrefix,
  databasesFor,
  forgetCryptoStore,
  forgetStoredData,
  openSyncStore,
  syncDatabaseName,
  syncStoreFor,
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

  it('gives nothing when the browser has no IndexedDB', () => {
    withIndexedDB(undefined)
    expect(syncStoreFor('@alice:example.org')).toBeUndefined()
  })

  it('gives a store without opening it: it cannot be opened before a client owns it', () => {
    withIndexedDB({})
    const startup = vi.spyOn(IndexedDBStore.prototype, 'startup')
    expect(syncStoreFor('@alice:example.org')).toBeInstanceOf(IndexedDBStore)
    expect(startup).not.toHaveBeenCalled()
  })

  /**
   * A database that has been written to once: it holds somebody's presence.
   *
   * The first load of an account has none, which is why opening the store
   * too early worked exactly once and never again.
   */
  const savedBefore = (): void => {
    vi.spyOn(LocalIndexedDBStoreBackend.prototype, 'connect').mockResolvedValue(undefined)
    vi.spyOn(LocalIndexedDBStoreBackend.prototype, 'getUserPresenceEvents').mockResolvedValue([
      ['@bob:example.org', { type: 'm.presence', sender: '@bob:example.org', content: { presence: 'online' } }],
    ] as never)
  }

  it('opens a store that has been written to, once the client owns it', async () => {
    // Found in a console log from the test instance. The store was opened
    // before the client was built; from the second page load on, that threw,
    // the warning was logged, and every load synced from scratch.
    withIndexedDB({})
    savedBefore()
    const store = syncStoreFor('@alice:example.org')!
    const client = createClient({ baseUrl: 'https://matrix.example.org', userId: '@alice:example.org', store })

    await expect(openSyncStore(client, store)).resolves.toBe(true)
    expect(client.store).toBe(store)
    expect(client.getUser('@bob:example.org')?.presence).toBe('online')
  })

  it('could not open that same store before a client owned it', async () => {
    // The other half of the test above: the order is the whole fix.
    withIndexedDB({})
    savedBefore()
    await expect(syncStoreFor('@alice:example.org')!.startup()).rejects.toThrow(/after assigning it to the client/)
  })

  it('keeps everything in memory when opening is refused, rather than failing the sign-in', async () => {
    // Firefox in private browsing has had an `indexedDB` that throws on use,
    // and it throws from inside `startup` — too late for a try around the
    // constructor. Without this, a person in a private window cannot sign in
    // at all.
    withIndexedDB({})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(IndexedDBStore.prototype, 'startup').mockRejectedValue(new Error('not available in private browsing'))
    const store = syncStoreFor('@alice:example.org')!
    const client = createClient({ baseUrl: 'https://matrix.example.org', userId: '@alice:example.org', store })

    await expect(openSyncStore(client, store)).resolves.toBe(false)
    expect(client.store).toBeInstanceOf(MemoryStore)
    expect(client.store).not.toBeInstanceOf(IndexedDBStore)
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
