import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import { cryptoStorePrefix, forgetCryptoStore } from './stores'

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

  // Named per account rather than left to the default. Otherwise every
  // account on this machine writes its device keys into one database.
  const start = () => client.initRustCrypto({ cryptoDatabasePrefix: cryptoStorePrefix(userId) })

  try {
    await start()
    return null
  } catch (cause) {
    if (!isStoreFromAnotherDevice(cause)) {
      console.warn('[crypto] encryption did not start on this device', cause)
      return 'failed'
    }

    // The keys kept here are an earlier device's of this same account, and
    // this browser no longer signs in as that device — so nothing can open
    // them again. Left where they are, they keep encryption off in this
    // browser for good, every sign-in, with nothing anybody can click to get
    // out. Their history comes back through recovery, the way it does for any
    // new device.
    console.warn(
      '[crypto] the keys stored here belong to an earlier device of this account; starting afresh',
      cause,
    )
    // Still held open means still there: opening it now would wait behind
    // the deletion. It goes once it is let go of, so the next reload starts
    // clean instead of this one hanging.
    if (!(await forgetCryptoStore(userId))) return 'failed'

    try {
      await start()
      return null
    } catch (again) {
      console.warn('[crypto] encryption did not start on this device', again)
      return 'failed'
    }
  }
}

/**
 * Whether starting failed because the stored keys are another device's.
 *
 * The engine opens its store, finds an account in it for a different device
 * id than the one it was asked to be, and refuses. That happens when a browser
 * signed in again as a new device while the old device's keys stayed behind —
 * which earlier versions of Trapez let happen, and which leaves encryption
 * dead in that browser until the old keys go. Recognised by the engine's own
 * words, because it gives no code. `crypto.test.ts` looks for them in the
 * installed engine itself, so that an update which rewords them fails a test
 * rather than leaving browsers stuck again.
 */
export function isStoreFromAnotherDevice(cause: unknown): boolean {
  const text = cause instanceof Error ? cause.message : String(cause)
  return text.includes("the account in the store doesn't match the account in the constructor")
}

/** Why a timeline entry cannot be shown, or `null` when it can. */
export type UnreadableReason = 'no-key'

/** What the SDK leaves behind where a message it could not decrypt was. */
const BAD_ENCRYPTED = 'm.bad.encrypted'

/**
 * Whether this event arrived encrypted and did not become readable text.
 *
 * There are two shapes of that, and only knowing one of them is a bug this
 * had for a while. The SDK decrypts in place, so an event it could read
 * reports itself as an ordinary message by the time anybody asks. One that is
 * *still* called `m.room.encrypted` has not been through the engine yet.
 *
 * But an event the engine tried and failed on is neither: the SDK overwrites
 * it with an `m.room.message` carrying `msgtype: 'm.bad.encrypted'`. By type
 * it is an ordinary message, so a timeline that only looks at the type takes
 * it for one — and then draws a bubble with a sender, a time and nothing in
 * it, because no renderer knows that message type. Which is exactly the
 * "looks like a broken client" this was supposed to prevent.
 *
 * The replaced content is what settles it rather than the SDK's
 * `isDecryptionFailure`, which answers a near but different question — whether
 * a retry is still expected — and goes false while the content it left behind
 * stays. What will be drawn is what decides how to draw it.
 */
export function arrivedEncrypted(event: MatrixEvent): boolean {
  if (event.getType() === 'm.room.encrypted') return true
  return event.getContent()?.msgtype === BAD_ENCRYPTED
}

/**
 * Why such an event cannot be shown, or `null` when the answer is "it can".
 *
 * A redacted one answers `null`, and that case is easy to miss: redacting an
 * encrypted message leaves the event with its content stripped, which by type
 * alone is indistinguishable from one this device has no key for. Calling it
 * unreadable would tell a reader that a message is sitting there which they
 * cannot open, when in fact somebody deleted it.
 */
export function unreadableReason(event: MatrixEvent): UnreadableReason | null {
  if (event.isRedacted()) return null
  return arrivedEncrypted(event) ? 'no-key' : null
}

/**
 * Relations that make an event part of another one rather than a message.
 *
 * A reference or an annotation points at another event and is drawn, if at
 * all, as part of it: the ring of a call, the answer to a ring, a vote in a
 * poll. An edit is applied to the message it replaces. None of them is a
 * bubble of its own when it can be read.
 */
const PART_OF_ANOTHER_EVENT = new Set(['m.reference', 'm.annotation', 'm.replace'])

/**
 * Whether an event this device cannot open still shows, from the outside,
 * that it is not a message of its own.
 *
 * Encryption hides an event's type, not everything about it. Two things stay
 * in the clear because the server needs them: how long a sticky event lasts
 * (MSC4354), and what the event relates to, which encrypted events carry
 * outside the ciphertext so the server can group them.
 *
 * Either one is enough:
 *
 * - **Sticky** events are what a call is made of. Every join and every leave
 *   of a call membership is one, and in an encrypted room it is encrypted
 *   like everything else. Without this, a device with no keys for the room
 *   drew a morning of calls as a dozen messages it could not read. Found on the
 *   test instance: of fifteen encrypted events in one room, twelve were the
 *   call's own signalling and three were what people had written.
 * - A **relation** of the kinds above. The ring is the case that needs it:
 *   matrix-js-sdk 45.4.0 fails to send it sticky (see doc/calls.md), so the
 *   first test alone would let it through.
 *
 * Thread replies are not decided here. The timeline already has the rule for
 * when one reaches the channel, and their relation is in the clear for it.
 */
export function notAMessageOfItsOwn(event: MatrixEvent): boolean {
  if (event.unstableStickyInfo !== undefined) return true
  const relType = event.getRelation()?.rel_type
  return relType !== undefined && PART_OF_ANOTHER_EVENT.has(relType)
}
