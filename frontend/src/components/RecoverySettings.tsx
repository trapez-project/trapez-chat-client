import { useEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { explainRecoveryProblem, formatRecoveryKey } from '../matrix/recovery'
import type { RecoveryProblem } from '../matrix/recovery'
import { HEADER_PANEL } from './ui/headerPanel'
import PanelHeader from './ui/PanelHeader'
import { usePaletteAction } from '../palette/paletteContext'

/**
 * Setting up a recovery key, and letting a new device in with one.
 *
 * The one place a person meets the thing that decides whether their encrypted
 * history survives a new laptop. It sits beside the privacy switches rather
 * than in a settings tree, for the same reason those do: a setting nobody can
 * find is not a choice.
 *
 * Three states, and each shows exactly one thing to do. Nothing set up: make a
 * key. Locked: type the key. Ready: a line saying so and nothing to press,
 * because there is nothing left to do and an inviting button would only tempt
 * somebody into resetting what already works.
 */
export default function RecoverySettings(): React.JSX.Element | null {
  const { recoveryState, setUpRecovery, unlockRecovery, cryptoProblem } = useMatrix()
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [typedKey, setTypedKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<RecoveryProblem | null>(null)
  const [newKey, setNewKey] = useState<string | null>(null)
  const [historyBackedUp, setHistoryBackedUp] = useState(true)
  const openerRef = useRef<HTMLButtonElement>(null)

  usePaletteAction(cryptoProblem ? null : {
    id: 'recovery',
    label: t`Recovery settings`,
    keywords: t`recovery key encryption backup`,
    scope: 'workspace',
    run: () => {
      // The panel does not take the focus itself; its button is next to it.
      openerRef.current?.focus()
      setOpen(true)
    },
  })

  // The focus goes back to its button rather than to the page.
  // A key that is on screen stays in `newKey`: closing the panel before
  // "I have written it down" shows it again the next time it opens.
  function close(): void {
    setOpen(false)
    openerRef.current?.focus()
  }

  // Escape closes it like the panels beside it.
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      setOpen(false)
      openerRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Encryption never started here, so there is nothing to set up and saying
  // otherwise would be a button that cannot work.
  if (cryptoProblem) return null

  const label =
    recoveryState === 'ready'
      ? t`Recovery is set up`
      : recoveryState === 'locked'
        ? t`Unlock this device`
        : t`Set up recovery`

  const create = async (): Promise<void> => {
    setBusy(true)
    setProblem(null)
    const result = await setUpRecovery(password)
    setBusy(false)
    setPassword('')
    if ('key' in result) {
      setNewKey(result.key)
      setHistoryBackedUp(result.historyBackedUp)
    } else setProblem(result.problem)
  }

  const unlock = async (): Promise<void> => {
    setBusy(true)
    setProblem(null)
    const failed = await unlockRecovery(typedKey)
    setBusy(false)
    if (failed) setProblem(failed)
    else {
      setTypedKey('')
      setOpen(false)
    }
  }

  return (
    // The panel below floats over the page instead of growing the toolbar —
    // in the flow it pushed the header apart and ended up underneath the
    // conversation, visible and not clickable. It hangs from the header's
    // group of settings, which is positioned, rather than from this button.
    <div>
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-expanded={open}
        // The same treatment as the privacy trigger beside it. The first
        // attempt used a light grey meant for a dark panel, on a light header:
        // the contrast guard in the browser suite caught it, which is what it
        // is there for.
        className="rounded-md px-2 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
      >
        {label}
      </button>

      {open && (
        <section
          aria-label={t`Recovery`}
          className={`${HEADER_PANEL} z-30 rounded-xl bg-gray-800 p-3 text-sm text-gray-100 shadow-2xl ring-1 ring-gray-700`}
        >
          <div className="mb-2">
            <PanelHeader title={<Trans>Recovery</Trans>} onClose={close} />
          </div>
          {newKey ? (
            <>
              <p className="font-medium"><Trans>Write this down now.</Trans></p>
              <p className="mt-1 text-xs text-gray-300">
                <Trans>This is the only copy. Nobody can fetch it again, not even whoever runs
                the server. Without it, a new device cannot read anything that was
                encrypted.</Trans>
              </p>
              <code className="mt-2 block rounded bg-black/40 p-2 font-mono text-xs break-all">
                {formatRecoveryKey(newKey)}
              </code>
              {!historyBackedUp && (
                <p role="alert" className="mt-2 text-xs text-amber-300">
                  <Trans>The key works, but the backup of your message history could not be
                  created. Messages you can read here will not follow you to your next
                  device until that is fixed.</Trans>
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setNewKey(null)
                  setOpen(false)
                }}
                className="mt-3 rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                <Trans>I have written it down</Trans>
              </button>
            </>
          ) : recoveryState === 'ready' ? (
            <p className="text-xs text-gray-300">
              <Trans>This device can read the stored keys. Messages encrypted here stay readable
              on your next device, as long as you still have your recovery key.</Trans>
            </p>
          ) : recoveryState === 'locked' ? (
            <>
              <p className="text-xs text-gray-300">
                <Trans>This device does not have the stored keys yet. Type your recovery key to
                let it in.</Trans>
              </p>
              <label className="mt-2 block text-xs" htmlFor="recovery-key">
                <Trans>Recovery key</Trans>
              </label>
              <input
                id="recovery-key"
                value={typedKey}
                onChange={(event) => setTypedKey(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="mt-1 w-full rounded bg-black/40 p-2 font-mono text-xs"
              />
              <button
                type="button"
                disabled={busy || typedKey.trim() === ''}
                onClick={() => void unlock()}
                className="mt-3 rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                {busy ? t`Checking…` : t`Unlock`}
              </button>
            </>
          ) : (
            <>
              <p className="text-xs text-gray-300">
                <Trans>A recovery key keeps your encrypted messages readable on your next device.
                The server stores it locked and cannot open it.</Trans>
              </p>
              <label className="mt-2 block text-xs" htmlFor="recovery-password">
                <Trans>Your password</Trans>
              </label>
              <input
                id="recovery-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded bg-black/40 p-2 text-xs"
              />
              <p className="mt-1 text-xs text-gray-400">
                <Trans>Asked for because this changes which devices your account trusts.</Trans>
              </p>
              <button
                type="button"
                disabled={busy || password === ''}
                onClick={() => void create()}
                className="mt-3 rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                {busy ? t`Setting up…` : t`Create a recovery key`}
              </button>
            </>
          )}

          {problem && (
            <p role="alert" className="mt-2 text-xs text-red-300">
              {explainRecoveryProblem(problem)}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
