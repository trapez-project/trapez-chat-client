import { IndexedDBStore, MemoryStore } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'

/**
 * Where this browser keeps what it has already synced.
 *
 * Until now there was no store at all: every page load asked the homeserver
 * for the world again and showed nothing until it answered. On a busy account
 * that is seconds of blank screen, every single time.
 *
 * This module is the browser half. The Matrix half — `startSession` taking a
 * store rather than reaching for one — lives in `@trapez-project/matrix-core`,
 * because the archivar runs the same code in Node, where IndexedDB does not
 * exist.
 */

/** What matrix-js-sdk puts in front of every database name it is given. */
export const SYNC_DB_PREFIX = 'matrix-js-sdk:'

/**
 * The database name for one account.
 *
 * Per user, not per browser: two people sharing a machine must not share a
 * store, and neither must one person's two accounts.
 *
 * `encodeURIComponent` rather than stripping the punctuation out. A Matrix
 * user id is `@localpart:server`, and the obvious fix — replace `@` and `:`
 * with `_` — maps `@a:b.org` and `@a_b.org` onto the same name. Two accounts
 * would then share one database, and the second to sign in would open the
 * first one's rooms. Percent-encoding is reversible, so it cannot collide.
 */
export function syncStoreKey(userId: string): string {
  return `trapez-${encodeURIComponent(userId)}`
}

/** The full database name, prefix included — what it takes to delete one. */
export function syncDatabaseName(userId: string): string {
  return `${SYNC_DB_PREFIX}${syncStoreKey(userId)}`
}

/**
 * The name the encryption engine builds its two databases from.
 *
 * Per account, which it is not by default. Left alone, matrix-js-sdk calls
 * them `matrix-js-sdk::matrix-sdk-crypto` and `…-meta` for everybody, so two
 * accounts on one machine would be writing their device keys into the same
 * place. The sync store is already kept apart; the keys deserve it more.
 */
export function cryptoStorePrefix(userId: string): string {
  return `trapez-crypto-${encodeURIComponent(userId)}`
}

/**
 * Every database this account owns.
 *
 * One list, because signing out has to empty all of them and a list that is
 * kept in two places is a list that will disagree with itself.
 */
export function databasesFor(userId: string): string[] {
  return [syncDatabaseName(userId), ...cryptoDatabasesFor(userId)]
}

/** The two databases the encryption engine keeps this account's device keys in. */
export function cryptoDatabasesFor(userId: string): string[] {
  const crypto = cryptoStorePrefix(userId)
  return [`${crypto}::matrix-sdk-crypto`, `${crypto}::matrix-sdk-crypto-meta`]
}

/**
 * A store for this account, not opened yet — or nothing, in a browser without
 * IndexedDB.
 *
 * Not opened, because it cannot be: the store has to belong to a client
 * before `startup` reads it. What it loads first is everybody's presence, and
 * it turns each one into a `User` that only a client can make. Opened before
 * the client existed, the store worked once — on an empty database, with no
 * presence to load — and failed on every load after that, so every page load
 * synced from scratch and nobody noticed: the failure was caught and answered
 * by syncing from scratch, which is what the store is there to avoid. Found
 * in a console log from the test instance: *`IndexedDBStore.startup` must be
 * called after assigning it to the client, not before!*
 */
export function syncStoreFor(userId: string): IndexedDBStore | undefined {
  if (!globalThis.indexedDB) return undefined
  try {
    return new IndexedDBStore({
      indexedDB: globalThis.indexedDB,
      dbName: syncStoreKey(userId),
      localStorage: globalThis.localStorage,
    })
  } catch (cause) {
    console.warn('[store] this browser will not persist; syncing from scratch', cause)
    return undefined
  }
}

/**
 * Opens the store a client was built with, or swaps it for one in memory.
 *
 * Called after the client is built and before it starts syncing, which is
 * the order matrix-js-sdk asks for. `startClient` does not open the store
 * itself; a store nobody opens is an empty one.
 *
 * A refusal is a legal answer, not an error. Firefox in private browsing has
 * exposed an `indexedDB` that exists and then throws the moment it is used,
 * and Safari has had its own ways of saying no. Such a browser should start
 * anyway and sync from scratch — slower, but working — rather than refuse to
 * sign in. So the half-opened store is replaced by one that keeps everything
 * in memory, before anything has been put in it. Answers whether what this
 * browser syncs will be kept.
 */
export async function openSyncStore(client: MatrixClient, store: IndexedDBStore): Promise<boolean> {
  try {
    await store.startup()
    return true
  } catch (cause) {
    console.warn('[store] this browser will not persist; syncing from scratch', cause)
    client.store = new MemoryStore({ localStorage: globalThis.localStorage })
    return false
  }
}

/**
 * Deletes everything this account left on the machine.
 *
 * Called when somebody signs out, and the reason is not tidiness. Without it,
 * the rooms, the member lists and the messages of whoever used this browser
 * last stay on the disk — and so do this device's encryption keys, which is
 * the worse half. Signing out has to mean the data is gone, not hidden.
 *
 * Resolves whatever happens, and tries every database even if one refuses: a
 * sign-out that hangs because a database would not delete is worse than one
 * that leaves something behind and says nothing. Answers whether all of them
 * went; `false` means one is still held open by another tab, and opening it
 * again now would wait behind the deletion.
 */
export async function forgetStoredData(userId: string): Promise<boolean> {
  return deleteDatabases(databasesFor(userId))
}

/**
 * Deletes the encryption keys stored for this account, and only those.
 *
 * For the one case where the keys in this browser belong to a device the
 * account no longer signs in as: see `startCrypto`. Answers whether they are
 * gone now. `false` means a database is still held open and will go once it
 * is let go of — on the next reload at the latest — which is the caller's cue
 * not to open it again in the meantime.
 */
export async function forgetCryptoStore(userId: string): Promise<boolean> {
  return deleteDatabases(cryptoDatabasesFor(userId))
}

/** Asks for every one of these to be deleted; true when all of them went. */
async function deleteDatabases(names: string[]): Promise<boolean> {
  const db = globalThis.indexedDB
  if (!db) return true

  const outcomes = await Promise.all(
    names.map(
      (name) =>
        new Promise<boolean>((resolve) => {
          try {
            const request = db.deleteDatabase(name)
            request.onsuccess = () => resolve(true)
            request.onerror = () => resolve(false)
            // Another tab still has it open. It goes when that tab lets go;
            // there is nothing to wait for here.
            request.onblocked = () => resolve(false)
          } catch {
            resolve(false)
          }
        }),
    ),
  )
  return outcomes.every(Boolean)
}
