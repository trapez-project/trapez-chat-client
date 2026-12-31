import type { MatrixClient } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'
import type { RustCrypto } from 'matrix-js-sdk/lib/rust-crypto/rust-crypto'

/**
 * What signing out would cost this device's encryption keys.
 *
 * - `nothing-to-keep`: no encryption here, or no encrypted conversation.
 * - `backed-up`: every key this device holds is in the key backup.
 * - `not-backed-up`: this device keeps no backup at all (not unlocked, or no
 *   recovery on the account), so its keys go with it.
 * - `unfinished`: a backup exists, but the upload did not finish in time.
 */
export type KeysAtSignOut = 'nothing-to-keep' | 'backed-up' | 'not-backed-up' | 'unfinished'

/** Long enough for the SDK's start delay (up to ten seconds) and a slow upload. */
export const KEEP_KEYS_TIMEOUT_MS = 30_000

/**
 * Makes sure the key backup has every key this device holds, before signing
 * out deletes them.
 *
 * Signing out deletes the device's keys (see `forgetStoredData`), and from
 * then on only the backup can open what was said. matrix-js-sdk uploads keys
 * in a loop it starts when backup is switched on and when a key arrives from
 * somebody else, not when this device makes one by sending. On the test
 * instance a message written on an unlocked device and a scheduled message
 * were each lost that way: the session that encrypted them was made after
 * the loop had last run, and the next sign-out came before anything started
 * it again. Their keys were never in the backup, and the sender could not
 * read their own messages afterwards.
 *
 * So the loop is started here and waited for: it reports how many keys are
 * left after each batch and 0 when it is done, including when there was
 * nothing to send. The only way to start it from outside is the callback the
 * crypto engine calls when keys change (`onRoomKeysUpdated`), with nothing
 * in it. Should a future SDK take that away, nothing reports 0 and this ends
 * in `unfinished`, so the person is asked rather than told it is safe.
 */
export async function keepKeysBeforeSignOut(
  client: MatrixClient,
  timeoutMs: number = KEEP_KEYS_TIMEOUT_MS,
): Promise<KeysAtSignOut> {
  const crypto = client.getCrypto()
  if (!crypto) return 'nothing-to-keep'

  const encrypted = client.getRooms().some(
    (room) => room.getMyMembership() === 'join' && room.hasEncryptionStateEvent(),
  )
  if (!encrypted) return 'nothing-to-keep'

  if ((await crypto.getActiveSessionBackupVersion()) === null) return 'not-backed-up'

  return new Promise<KeysAtSignOut>((resolve) => {
    function finish(result: KeysAtSignOut) {
      clearTimeout(timer)
      client.off(CryptoEvent.KeyBackupSessionsRemaining, onRemaining)
      resolve(result)
    }
    function onRemaining(remaining: number) {
      if (remaining === 0) finish('backed-up')
    }
    const timer = setTimeout(() => finish('unfinished'), timeoutMs)
    client.on(CryptoEvent.KeyBackupSessionsRemaining, onRemaining)

    const engine = crypto as Partial<Pick<RustCrypto, 'onRoomKeysUpdated'>>
    if (typeof engine.onRoomKeysUpdated === 'function') void engine.onRoomKeysUpdated([])
  })
}
