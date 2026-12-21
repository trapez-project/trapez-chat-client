import { IndexedDBStore } from 'matrix-js-sdk'
import type { ICreateClientOpts } from 'matrix-js-sdk'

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
 * A store for this account, opened and proven to work — or nothing.
 *
 * Nothing is a legal answer, not an error. Firefox in private browsing exposes
 * an `indexedDB` that exists and then throws the moment it is used, and Safari
 * has had its own ways of saying no. A client that cannot persist should start
 * anyway and sync from scratch — slower, but working — rather than refuse to
 * load.
 *
 * Which is why this opens the store here instead of handing back an unopened
 * one. That kind of failure is asynchronous: constructing the store succeeds
 * and the refusal arrives later, inside `startClient`, where it takes the whole
 * sign-in down with it. Calling `startup` ourselves moves the failure to the
 * one place that can answer it with a shrug. The second call, from
 * `startClient`, sees the store is already up and returns at once.
 */
export async function openSyncStore(
  userId: string,
): Promise<ICreateClientOpts['store']> {
  if (!globalThis.indexedDB) return undefined

  try {
    const store = new IndexedDBStore({
      indexedDB: globalThis.indexedDB,
      dbName: syncStoreKey(userId),
      localStorage: globalThis.localStorage,
    })
    await store.startup()
    return store
  } catch (cause) {
    console.warn('[store] this browser will not persist; syncing from scratch', cause)
    return undefined
  }
}

/**
 * Deletes this account's store.
 *
 * Called when somebody signs out, and the reason is not tidiness. Without it,
 * the rooms, the member lists and the messages of whoever used this browser
 * last stay on the disk, readable by the next person to open the developer
 * tools. Signing out has to mean the data is gone, not hidden.
 *
 * Resolves whatever happens — a sign-out that hangs because a database would
 * not delete is worse than one that leaves something behind and says nothing.
 */
export async function forgetSyncStore(userId: string): Promise<void> {
  const db = globalThis.indexedDB
  if (!db) return

  await new Promise<void>((resolve) => {
    try {
      const request = db.deleteDatabase(syncDatabaseName(userId))
      request.onsuccess = () => resolve()
      request.onerror = () => resolve()
      // Another tab still has the database open. It will be deleted when that
      // tab lets go; there is nothing to wait for here.
      request.onblocked = () => resolve()
    } catch {
      resolve()
    }
  })
}
