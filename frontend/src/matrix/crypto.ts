import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import { cryptoStorePrefix } from './stores'

/**
 * Switching encryption on, and saying so honestly when it cannot be.
 *
 * This module starts the encryption engine and nothing more. It does not make
 * any room encrypted: that waits until keys can survive a sign-out, because
 * until then an encrypted conversation is one logout away from being
 * unreadable for good. The order is deliberate and is written down in
 * `doc/encryption.md`.
 */

/** Every way starting encryption can fail. */
export const CRYPTO_PROBLEMS = ['insecure-page', 'no-storage', 'failed'] as const

export type CryptoProblem = (typeof CRYPTO_PROBLEMS)[number]

/**
 * Whether this page could encrypt at all, before trying.
 *
 * Two halves, and both are the browser's decision rather than ours. Outside a
 * secure context a browser withholds `crypto.subtle` — the same wall calls ran
 * into — and without a database there is nowhere for this device's keys to
 * live between visits.
 */
export function pageCanEncrypt(): boolean {
  return Boolean(globalThis.crypto?.subtle) && Boolean(globalThis.indexedDB)
}

/** What to tell somebody when encryption did not start. */
export function explainCryptoProblem(problem: CryptoProblem): string {
  switch (problem) {
    case 'insecure-page':
      return (
        'Encryption needs a secure connection. Open Trapez over https, or over the ' +
        'address localhost on this machine — over a plain address a browser will not ' +
        'hand out the means to encrypt anything.'
      )
    case 'no-storage':
      return (
        'This browser will not let Trapez store anything, so there is nowhere to keep ' +
        'the keys this device needs. A private window is the usual reason.'
      )
    case 'failed':
      return (
        'Encryption could not be started on this device. You can still read and write ' +
        'in channels that are not encrypted; anything encrypted will stay unreadable here.'
      )
  }
}

/**
 * Starts the encryption engine for a client.
 *
 * Returns the problem, or `null` when it worked — and never throws. Signing in
 * must not depend on this: a browser that cannot encrypt should still show
 * somebody the channels they can read, rather than refusing them the door.
 *
 * Call it before `startClient`, so that events arriving from the first sync
 * onwards are decrypted as they land rather than after the fact.
 */
export async function startCrypto(
  client: MatrixClient,
  userId: string,
): Promise<CryptoProblem | null> {
  if (!globalThis.indexedDB) return 'no-storage'
  if (!pageCanEncrypt()) return 'insecure-page'

  try {
    // Named per account rather than left to the default. Otherwise every
    // account on this machine writes its device keys into one database.
    await client.initRustCrypto({ cryptoDatabasePrefix: cryptoStorePrefix(userId) })
    return null
  } catch (cause) {
    console.warn('[crypto] encryption did not start on this device', cause)
    return 'failed'
  }
}

/** Why a timeline entry cannot be shown, or `null` when it can. */
export type UnreadableReason = 'no-key'

/**
 * Whether this event is one that arrived encrypted and stayed that way.
 *
 * The SDK decrypts in place: an event it could read reports itself as an
 * ordinary message by the time anybody asks. One still calling itself
 * `m.room.encrypted` is one this device has no key for.
 *
 * Until now such an event was dropped on the floor, because the timeline keeps
 * only `m.room.message`. Being invited into an encrypted room therefore showed
 * an empty channel and no reason for it — which reads as a broken client
 * rather than as a message meant for somebody else's device.
 *
 * A redacted one is excluded, and that case is easy to miss: redacting an
 * encrypted message leaves an `m.room.encrypted` event with its content
 * stripped, which is indistinguishable from one this device has no key for by
 * type alone. Calling it unreadable would tell a reader that a message is
 * sitting there which they cannot open, when in fact somebody deleted it.
 */
export function unreadableReason(event: MatrixEvent): UnreadableReason | null {
  if (event.isRedacted()) return null
  return event.getType() === 'm.room.encrypted' ? 'no-key' : null
}
