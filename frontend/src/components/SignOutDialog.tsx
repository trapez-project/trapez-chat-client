import { useCallback, useEffect, useState } from 'react'
import { Trans } from '@lingui/react/macro'
import Dialog from '../a11y/Dialog'
import { useMatrix } from '../hooks/useMatrix'
import type { KeysAtSignOut } from '../matrix/signOutKeys'

/** Below this, the check is done before anybody could read the sentence. */
const SHOW_AFTER_MS = 400

/**
 * Signing out, once this device's keys are safe — or once the person has
 * been told they are not.
 *
 * Signing out deletes the device's encryption keys. What the key backup does
 * not hold by then cannot be read again, not by the person who wrote it
 * either. So the dialog first has the backup brought up to date
 * (`keepKeys`), and signs out by itself when it is. It only asks when
 * something would be lost: when this device keeps no backup at all, because
 * it was never unlocked or the account has no recovery, or when the upload
 * did not finish in time.
 */
export default function SignOutDialog({ onClose }: { onClose: () => void }) {
  const { keepKeys, logout, recoveryState } = useMatrix()
  const [result, setResult] = useState<KeysAtSignOut | 'checking'>('checking')
  const [slow, setSlow] = useState(false)

  // The answer is set only when it comes back, never straight away: the
  // dialog starts out checking, and "Try again" says so itself.
  const check = useCallback(() => {
    let cancelled = false
    keepKeys().then((answer) => {
      if (cancelled) return
      if (answer === 'backed-up' || answer === 'nothing-to-keep') logout()
      else setResult(answer)
    })
    return () => { cancelled = true }
  }, [keepKeys, logout])

  useEffect(() => check(), [check])

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SHOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  if (result === 'checking' && !slow) return null

  return (
    <Dialog
      onClose={onClose}
      labelledBy="sign-out-title"
      panelClassName="w-96 max-w-full rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      {result === 'checking' && (
        <>
          <h2 id="sign-out-title" className="mb-2 text-sm font-semibold text-white">
            <Trans>Saving your keys</Trans>
          </h2>
          <p role="status" className="mb-4 text-sm text-gray-300">
            <Trans>
              Before signing out, this device saves its encryption keys to your recovery, so
              that your encrypted messages can be read again on your next device. This takes
              a few seconds.
            </Trans>
          </p>
          <div className="flex justify-end">
            <button
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-sm text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
            >
              <Trans>Cancel</Trans>
            </button>
          </div>
        </>
      )}

      {result === 'not-backed-up' && (
        <>
          <h2 id="sign-out-title" className="mb-2 text-sm font-semibold text-white">
            <Trans>This device does not save its keys</Trans>
          </h2>
          <p className="mb-2 text-sm text-gray-300">
            {recoveryState === 'not-set-up' ? (
              <Trans>
                Your account has no recovery yet. Signing out takes this device's encryption
                keys with it: what was written or received here in encrypted conversations
                cannot be read again afterwards, not by you either.
              </Trans>
            ) : (
              <Trans>
                This device has not been unlocked, so it does not save its encryption keys to
                your recovery. Signing out takes them with it: what was written or received
                here in encrypted conversations cannot be read again afterwards, not by you
                either.
              </Trans>
            )}
          </p>
          <p className="mb-4 text-sm text-gray-300">
            {recoveryState === 'not-set-up' ? (
              <Trans>To keep it, cancel and choose “Set up recovery” at the top of a conversation.</Trans>
            ) : (
              <Trans>To keep it, cancel and choose “Unlock this device” at the top of a conversation.</Trans>
            )}
          </p>
          <SignOutChoices onClose={onClose} onSignOut={logout} />
        </>
      )}

      {result === 'unfinished' && (
        <>
          <h2 id="sign-out-title" className="mb-2 text-sm font-semibold text-white">
            <Trans>Your keys could not be saved</Trans>
          </h2>
          <p className="mb-4 text-sm text-gray-300">
            <Trans>
              Saving this device's encryption keys did not finish in time; the server may be
              out of reach. If you sign out now, encrypted messages from this device may not
              be readable again, not by you either.
            </Trans>
          </p>
          <SignOutChoices
            onClose={onClose}
            onSignOut={logout}
            onRetry={() => { setResult('checking'); check() }}
          />
        </>
      )}
    </Dialog>
  )
}

function SignOutChoices({ onClose, onSignOut, onRetry }: {
  onClose: () => void
  onSignOut: () => void
  onRetry?: () => void
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <button
        onClick={onClose}
        className="rounded-md px-3 py-1.5 text-sm text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
      >
        <Trans>Cancel</Trans>
      </button>
      {onRetry && (
        <button
          onClick={onRetry}
          className="rounded-md bg-gray-700 px-3 py-1.5 text-sm text-white transition-colors hover:bg-gray-600"
        >
          <Trans>Try again</Trans>
        </button>
      )}
      <button
        onClick={onSignOut}
        className="rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-red-500"
      >
        <Trans>Log out anyway</Trans>
      </button>
    </div>
  )
}
