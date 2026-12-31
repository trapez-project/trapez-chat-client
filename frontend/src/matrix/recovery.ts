import { t } from '@lingui/core/macro'
import { decodeRecoveryKey } from 'matrix-js-sdk/lib/crypto-api/recovery-key'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'
import type { CrossSigningStatus, SecretStorageStatus } from 'matrix-js-sdk/lib/crypto-api'

/**
 * The recovery key, and what it is for.
 *
 * Matrix hands out message keys per device. A device that signs out loses
 * them, and Trapez deletes them on the way out on purpose. Without somewhere
 * to put them that survives that, every encrypted conversation would end at
 * the first logout.
 *
 * Secure Secret Storage is that somewhere, and the shape of it is the point:
 * the keys are encrypted on this device with a key derived from a recovery
 * key, and only the ciphertext is handed to the server. The operator stores
 * it and cannot read it. That is not a loophole in the no-spare-key rule —
 * it is how the rule is kept while still letting somebody move to a new
 * laptop. See `doc/encryption.md`.
 */

/** Where this account stands, as far as this device can tell. */
export type RecoveryState =
  /** Nobody has set recovery up on this account yet. */
  | 'not-set-up'
  /** Set up, and this device can read it. */
  | 'ready'
  /** Set up, but this device needs the recovery key before it can join in. */
  | 'locked'

/**
 * Which of the three states this is, from what the engine reports.
 *
 * Kept apart from the engine so it can be reasoned about and tested on its
 * own — the difference between *ready* and *locked* is the one a person
 * actually feels, and getting it wrong means either nagging somebody who is
 * already set up or saying nothing to somebody whose new device is deaf.
 *
 * Ready takes two things: the account's signing keys on this device, and the
 * account's signature on this device. The keys alone were taken for ready
 * once, and a phone that had them by way of another device showed no unlock
 * prompt while the server held no signature for it — so the account's other
 * devices did not trust it, and the key backup was never handed its keys.
 */
export function recoveryStateFrom(
  storage: Pick<SecretStorageStatus, 'defaultKeyId'>,
  crossSigning: Pick<CrossSigningStatus, 'privateKeysCachedLocally'>,
  vouchedFor: boolean,
): RecoveryState {
  if (!storage.defaultKeyId) return 'not-set-up'
  return keysAreHere(crossSigning) && vouchedFor ? 'ready' : 'locked'
}

/**
 * All three, not any: a half-filled cache cannot sign a new device, and
 * calling that "ready" would leave somebody wondering why nothing works.
 */
function keysAreHere(crossSigning: Pick<CrossSigningStatus, 'privateKeysCachedLocally'>): boolean {
  const cached = crossSigning.privateKeysCachedLocally
  return cached.masterKey && cached.selfSigningKey && cached.userSigningKey
}

/**
 * Asks the engine where this account stands, and has the account vouch for
 * this device on the way when this device holds the keys to do it.
 */
export async function recoveryState(client: MatrixClient): Promise<RecoveryState> {
  const crypto = client.getCrypto()
  if (!crypto) return 'not-set-up'

  const [storage, crossSigning] = await Promise.all([
    crypto.getSecretStorageStatus(),
    crypto.getCrossSigningStatus(),
  ])
  const vouched = storage.defaultKeyId && keysAreHere(crossSigning)
    ? await vouchForThisDevice(client)
    : false
  return recoveryStateFrom(storage, crossSigning, vouched)
}

/**
 * Makes sure the account vouches for this device, when this device can, and
 * answers whether it does.
 *
 * The engine signs a device itself on one road only: when it fetches the
 * account's signing keys out of secret storage. A device can come by those
 * keys another way — handed over by another of the account's devices once
 * the two have verified each other — and then nobody signs it. It holds the
 * keys to sign itself, so it does, here.
 *
 * Signing is also what makes this device trust the account's key backup, and
 * a device that does not trust the backup sends it nothing: every message key
 * it holds stays in this browser alone. So the backup is looked at again
 * straight after, which is what starts the upload. On the test instance two
 * scheduled messages became unreadable for good because the only key to them
 * lived in a browser that had never been signed, and was signed out.
 *
 * True once the signature is sent, without waiting for the engine to hear it
 * back from the server: the engine's own record of this device is refreshed
 * later, and reading it straight away would still say no.
 */
export async function vouchForThisDevice(client: MatrixClient): Promise<boolean> {
  const crypto = client.getCrypto()
  const userId = client.getUserId()
  const deviceId = client.getDeviceId()
  if (!crypto || !userId || !deviceId) return false

  const status = await crypto.getDeviceVerificationStatus(userId, deviceId)
  if (status?.signedByOwner) return true
  if (!keysAreHere(await crypto.getCrossSigningStatus())) return false

  try {
    await crypto.crossSignDevice(deviceId)
  } catch (cause) {
    console.warn('[recovery] this device holds the keys but could not sign itself', cause)
    return false
  }
  try {
    await crypto.checkKeyBackupAndEnable()
  } catch (cause) {
    // Signed all the same; the engine looks at the backup again by itself.
    console.warn('[recovery] signed, but could not look at the key backup again', cause)
  }
  return true
}

/** How long a burst of changes is let settle before recovery is read again. */
export const RECOVERY_SETTLE_MS = 300

/**
 * Asks for `reread` whenever what `recoveryState` answers may have changed
 * without this device doing anything.
 *
 * Comparing pictures with another device is the case that made this needed.
 * The other device signs this one and sends over the account's keys, all
 * after both screens said "verified", and none of it went through anything
 * that read recovery again: the device kept asking for a recovery key it no
 * longer needed until the page was reloaded. Recovery set up or reset from
 * another device lands here too, through the account data.
 *
 * Changes come in bursts, a signature and three keys and a backup key in a
 * second or so, so they are let settle and read once. Gives back what stops
 * the watching.
 */
export function watchRecovery(
  client: MatrixClient,
  reread: () => void,
  settleMs = RECOVERY_SETTLE_MS,
): () => void {
  const ownUserId = client.getUserId()
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(reread, settleMs)
  }
  const onTrust = (userId: string) => {
    if (userId === ownUserId) soon()
  }
  const onDevices = (userIds: string[]) => {
    if (ownUserId && userIds.includes(ownUserId)) soon()
  }
  const onAccountData = (event: MatrixEvent) => {
    const type = event.getType()
    if (type.startsWith('m.secret_storage.') || type.startsWith('m.cross_signing.')
      || type === 'm.megolm_backup.v1') soon()
  }

  client.on(CryptoEvent.UserTrustStatusChanged, onTrust)
  client.on(CryptoEvent.KeysChanged, soon)
  client.on(CryptoEvent.DevicesUpdated, onDevices)
  client.on(CryptoEvent.KeyBackupDecryptionKeyCached, soon)
  client.on(ClientEvent.AccountData, onAccountData)
  return () => {
    clearTimeout(timer)
    client.off(CryptoEvent.UserTrustStatusChanged, onTrust)
    client.off(CryptoEvent.KeysChanged, soon)
    client.off(CryptoEvent.DevicesUpdated, onDevices)
    client.off(CryptoEvent.KeyBackupDecryptionKeyCached, soon)
    client.off(ClientEvent.AccountData, onAccountData)
  }
}

/**
 * What somebody typed, made comparable.
 *
 * Whitespace goes, because the key is shown in groups and gets copied with
 * line breaks in it. Case stays: this is base58, and helpfully lowercasing
 * what was typed would turn a correct key into a wrong one and then blame
 * the person for it.
 */
export function normaliseRecoveryKey(typed: string): string {
  return typed.replace(/\s+/g, '')
}

/** The key split into groups of four, which is how people copy it by hand. */
export function formatRecoveryKey(key: string): string {
  return (normaliseRecoveryKey(key).match(/.{1,4}/g) ?? []).join(' ')
}

/**
 * The bytes behind a typed key, or `null` if it is not one.
 *
 * Never throws. The encoding carries a parity byte precisely so a typo can be
 * refused rather than accepted as some other key and failing later with an
 * error about something else entirely.
 */
export function recoveryKeyBytes(typed: string): StoredKeyBytes | null {
  const text = normaliseRecoveryKey(typed)
  if (!text) return null

  try {
    return decodeRecoveryKey(text)
  } catch {
    return null
  }
}

/**
 * Which stored key to offer when the engine asks for one.
 *
 * The engine may name several; the advice in the SDK is to answer with the
 * account's current default and otherwise with nothing. Offering some other
 * key that happens to be known would decrypt with a key the account no longer
 * considers current — which works until the day it does not, and then fails
 * somewhere far away from here.
 */
export function pickKeyId(requested: string[], defaultKeyId: string | null): string | null {
  if (!defaultKeyId) return null
  return requested.includes(defaultKeyId) ? defaultKeyId : null
}

/**
 * Holds the key this device was given, so the engine can ask for it.
 *
 * In memory only, and deliberately: the whole point of secret storage is that
 * the key never goes anywhere the server or another script could reach. It
 * lives for as long as the tab does.
 */
export interface KeyHolder {
  /**
   * Takes the key, and the id it is filed under when that is known.
   *
   * The id is known when the engine hands the key over itself, during setup.
   * It is not known when somebody types a recovery key, and then the account's
   * current default is the right answer.
   */
  remember(bytes: StoredKeyBytes, keyId?: string): void
  forget(): void
  /**
   * The answer matrix-js-sdk's `getSecretStorageKey` callback wants.
   *
   * `defaultKeyId` is passed in rather than captured, so that the holder can
   * be built before there is a client to ask — and so that nothing reads the
   * client while React is rendering.
   */
  answer(
    opts: { keys: Record<string, unknown> },
    defaultKeyId: () => Promise<string | null>,
  ): Promise<[string, StoredKeyBytes] | null>
}

/**
 * The raw key, typed as the SDK types it.
 *
 * `Uint8Array` alone is `Uint8Array<ArrayBufferLike>`, which includes a view
 * onto a SharedArrayBuffer and so will not satisfy the callback's signature.
 * Naming it once here keeps that out of everywhere else.
 */
export type StoredKeyBytes = Uint8Array<ArrayBuffer>

export function makeKeyHolder(): KeyHolder {
  let held: StoredKeyBytes | null = null
  let heldId: string | null = null

  return {
    remember(bytes, keyId) {
      held = bytes
      heldId = keyId ?? null
    },
    forget() {
      held = null
      heldId = null
    },
    async answer(opts, defaultKeyId) {
      if (!held) return null
      const asked = Object.keys(opts.keys)

      // During setup the engine asks for the key it has just made, before the
      // account has a default at all. Answering with the id it gave us is the
      // only way through that moment — asking for the default would come back
      // empty and the whole setup would fail with a callback that "returned
      // falsey", a long way from the actual reason.
      if (heldId && asked.includes(heldId)) return [heldId, held]

      const keyId = pickKeyId(asked, await defaultKeyId())
      return keyId ? [keyId, held] : null
    },
  }
}

/**
 * Every way setting up or unlocking recovery can fail.
 *
 * A recovery key that does not work has four different causes, and each
 * needs somebody to do something different: retype it, find the other one,
 * set recovery up again, or wait and try later. One message for all four
 * sent people hunting for a typo in a key that was right.
 */
export const RECOVERY_PROBLEMS = [
  'no-crypto',
  'wrong-password',
  /** What was typed is not a recovery key at all: a typo, most likely. */
  'not-a-key',
  /** A real recovery key, but not the one this account's recovery opens with. */
  'wrong-key',
  /** The server holds no recovery for this account, so no key can open it. */
  'no-recovery',
  /** The key is right, but what it opens could not be fetched. */
  'unlock-failed',
  'storage-failed',
  'failed',
] as const

export type RecoveryProblem = (typeof RECOVERY_PROBLEMS)[number]

/** What to tell somebody when it did not work. */
export function explainRecoveryProblem(problem: RecoveryProblem): string {
  switch (problem) {
    case 'no-crypto':
      return t`Encryption is not running on this device, so there is nothing to set up yet. Open Trapez over https, or over the address localhost on this machine.`
    case 'wrong-password':
      return t`That is not your password. Setting up recovery asks for it because it changes who your account trusts.`
    // One sentence for both on purpose, though the code tells them apart.
    // Saying "a recovery key, but not this account's" confirms that what
    // somebody typed is a real key; Peter wants a wrong key refused the same
    // way whatever it is (test instance, 31 Dec 2026). The check digits that
    // tell the two apart are public, so this hides nothing from anybody who
    // can compute them; it is about not saying more than needed.
    case 'not-a-key':
    case 'wrong-key':
      return t`That recovery key does not open this account's recovery. Check that no character is missing or swapped, and that it is the newest key for this account: if recovery was set up again, only the newer key works.`
    case 'no-recovery':
      return t`The server holds no recovery for this account, so there is nothing a key could open. Set recovery up again from a device that can still read your messages.`
    case 'unlock-failed':
      return t`The key is right, but this device could not fetch what it opens. Try again, and if it keeps failing, tell whoever runs the server.`
    case 'storage-failed':
      return t`The key store could not be created on the server. Your account may now trust this device even though recovery is not set up — try again, and if it keeps failing, tell whoever runs the server.`
    case 'failed':
      return t`This did not work. Try again, and if it keeps failing, tell whoever runs the server.`
  }
}

/** What came of setting recovery up. */
export type RecoverySetUp =
  | {
      /** The key to show once. There is no second copy anywhere. */
      key: string
      /**
       * Whether the message-history backup was created too.
       *
       * False means the key is real and recovery works, but the messages this
       * device can read will not follow it to the next one.
       */
      historyBackedUp: boolean
    }
  | { problem: RecoveryProblem }

/**
 * Sets recovery up for this account, and hands back the key to show once.
 *
 * Three things at once, because they are useless apart: cross-signing, so
 * this account can vouch for its own devices; secret storage, so the keys
 * have somewhere to live that the server cannot read; and a key backup, so
 * the messages this device can read stay readable from the next one.
 *
 * The password is asked for because uploading signing keys is an action the
 * homeserver makes you prove yourself for — it changes who the account
 * trusts. It is used for that one request and not kept.
 *
 * The returned key is the only copy. It is not stored anywhere by us and
 * cannot be fetched again; losing it means losing the history that only
 * encrypted devices could read.
 */
export async function setUpRecovery(
  client: MatrixClient,
  password: string,
): Promise<RecoverySetUp> {
  const crypto = client.getCrypto()
  const userId = client.getUserId()
  if (!crypto || !userId) return { problem: 'no-crypto' }

  try {
    await crypto.bootstrapCrossSigning({
      authUploadDeviceSigningKeys: async (makeRequest) => {
        await makeRequest({
          type: 'm.login.password',
          identifier: { type: 'm.id.user', user: userId },
          password,
        })
      },
    })
  } catch (cause) {
    const status = (cause as { httpStatus?: number })?.httpStatus
    if (status === 401 || status === 403) return { problem: 'wrong-password' }
    console.warn('[recovery] cross-signing could not be set up:', String(cause), cause)
    return { problem: 'failed' }
  }

  let generated
  try {
    generated = await crypto.createRecoveryKeyFromPassphrase()
  } catch (cause) {
    console.warn('[recovery] no key could be generated', cause)
    return { problem: 'failed' }
  }

  const key = generated.encodedPrivateKey
  if (!key) return { problem: 'failed' }

  try {
    await crypto.bootstrapSecretStorage({
      createSecretStorageKey: async () => generated,
    })
  } catch (cause) {
    console.warn('[recovery] secret storage could not be set up:', String(cause), cause)
    return { problem: 'storage-failed' }
  }

  // The backup is asked for on its own, after storage exists, and its failure
  // is reported rather than thrown away. It can fail where the rest succeeded —
  // and if it does, the recovery key in hand is real and still worth writing
  // down, so swallowing it into a general "that did not work" would be both
  // wrong and dangerous: the account would have recovery set up and nobody
  // would have the key.
  try {
    await crypto.resetKeyBackup()
    return { key, historyBackedUp: true }
  } catch (cause) {
    console.warn('[recovery] the key backup could not be created:', String(cause), cause)
    return { key, historyBackedUp: false }
  }
}

/**
 * Lets this device in with a recovery key somebody typed.
 *
 * The key is checked before anything else happens, so a typo costs a message
 * rather than a half-finished state on the account. Checked twice, in fact:
 * once that it is a recovery key at all (the key carries its own parity, so a
 * typo shows here), and once against the check value the account keeps next
 * to its key store. Only a key that passes both is handed to the engine, so a
 * failure after that is not the key's fault and is not reported as if it were.
 */
export async function unlockRecovery(
  client: MatrixClient,
  typed: string,
  holder: KeyHolder,
): Promise<RecoveryProblem | null> {
  const crypto = client.getCrypto()
  if (!crypto) return 'no-crypto'

  const bytes = recoveryKeyBytes(typed)
  if (!bytes) return 'not-a-key'

  const checked = await checkAgainstAccount(client, bytes)
  if (checked !== null) return checked

  holder.remember(bytes)
  try {
    // Pulls this account's signing keys out of secret storage and caches them
    // here, which is what turns this device from locked into ready.
    await crypto.bootstrapCrossSigning({})
    // The engine signs this device only when it had to fetch the signing keys
    // just now. If they were here already, nobody has, and a device the
    // account does not vouch for stays locked however often its key is typed.
    if (!(await vouchForThisDevice(client))) throw new Error('this device is still not signed')
    await crypto.loadSessionBackupPrivateKeyFromSecretStorage()
    await crypto.restoreKeyBackup()
    return null
  } catch (cause) {
    // The key passed the account's own check, so this is the server or the
    // engine. Not kept: a later request answered with it would fail somewhere
    // that looks unrelated, and nothing is lost by asking for it again.
    holder.forget()
    console.warn('[recovery] the key is right, but this device could not be unlocked', cause)
    return 'unlock-failed'
  }
}

/**
 * Whether these bytes are the key the account's recovery opens with.
 *
 * Reads the key description from the server, the same one the engine is about
 * to read, so the answer is about the account as it stands now — not as it
 * stood when this page loaded, which matters when recovery was set up again
 * on another device in between.
 */
async function checkAgainstAccount(
  client: MatrixClient,
  bytes: StoredKeyBytes,
): Promise<RecoveryProblem | null> {
  try {
    const stored = await client.secretStorage.getKey()
    if (!stored) return 'no-recovery'
    const [, info] = stored
    return (await client.secretStorage.checkKey(bytes, info)) ? null : 'wrong-key'
  } catch (cause) {
    console.warn('[recovery] could not read the key store to check the key against', cause)
    return 'failed'
  }
}
