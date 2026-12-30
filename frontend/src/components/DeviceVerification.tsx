import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { describeStage, explainVerificationProblem } from '../matrix/verification'
import { HEADER_PANEL } from './ui/headerPanel'
import PanelHeader from './ui/PanelHeader'

/**
 * Verifying one of your devices from another, by comparing seven pictures.
 *
 * The pictures are the only part that matters. Two devices can agree on
 * anything between themselves; what they cannot do is prove that nobody is
 * relaying their conversation. A person looking at both screens can, which is
 * why this asks for an answer rather than reporting a result.
 *
 * The panel opens by itself when a request arrives from another device —
 * waiting for somebody to go looking for it would mean the other device sits
 * there asking, with nothing on this screen to say so.
 */
export default function DeviceVerification(): React.JSX.Element | null {
  const {
    cryptoProblem,
    recoveryState,
    verification,
    verificationProblem,
    startVerification,
    acceptVerification,
    confirmEmoji,
    rejectEmoji,
    dismissVerification,
  } = useMatrix()
  const { t } = useLingui()

  // No engine, nothing to verify. A button here would be a promise we cannot keep.
  if (cryptoProblem) return null

  const open = Boolean(verification ?? verificationProblem)
  const stage = verification?.stage ?? 'none'
  // A device the account has signed, holding the keys to sign others, has
  // nothing left to verify: it is the one a new device asks. Offered there,
  // the button stood beside "Recovery is set up" and read as if something
  // were still missing. The panel stays, for the request that arrives.
  const offer = recoveryState !== 'ready'

  if (!offer && !open) return null

  return (
    // Not positioned: the panel hangs from the header's group of settings.
    <div>
      {offer && (
        <button
          type="button"
          onClick={() => void startVerification()}
          aria-expanded={open}
          className="rounded-md px-2 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
        >
          <Trans>Verify this device</Trans>
        </button>
      )}

      {open && (
        <section
          aria-label={t`Device verification`}
          className={`${HEADER_PANEL} z-30 rounded-xl bg-gray-800 p-3 text-sm text-gray-100 shadow-2xl ring-1 ring-gray-700`}
        >
          {/* Escape does not close this one. The panel opens by itself when
              another device asks, and an Escape meant for a panel beside it
              would turn that request down. */}
          <PanelHeader title={<Trans>Device verification</Trans>} onClose={dismissVerification} escape={false} />
          {verification && (
            <p className="mt-1 text-xs text-gray-300">
              {describeStage(stage, verification.initiatedByMe)}
            </p>
          )}

          {stage === 'comparing' && (
            <>
              <ul className="mt-3 flex flex-wrap gap-2" aria-label={t`Pictures to compare`}>
                {verification?.emoji.map(({ symbol, name }, index) => (
                  <li
                    key={`${symbol}-${String(index)}`}
                    className="w-16 rounded bg-black/40 p-2 text-center"
                  >
                    <span className="block text-2xl" aria-hidden="true">
                      {symbol}
                    </span>
                    <span className="block text-[0.625rem] text-gray-300">{name}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => void confirmEmoji()}
                  className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
                >
                  <Trans>They match</Trans>
                </button>
                <button
                  type="button"
                  onClick={rejectEmoji}
                  className="rounded bg-red-700 px-3 py-1.5 text-xs font-medium text-white"
                >
                  <Trans>They do not match</Trans>
                </button>
              </div>
            </>
          )}

          {stage === 'asked' && !verification?.initiatedByMe && (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void acceptVerification()}
                className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                <Trans>Verify it</Trans>
              </button>
              <button
                type="button"
                onClick={dismissVerification}
                className="rounded bg-gray-700 px-3 py-1.5 text-xs font-medium text-white"
              >
                <Trans>Not now</Trans>
              </button>
            </div>
          )}

          {(stage === 'asked' || stage === 'accepted' || stage === 'comparing') &&
            verification?.initiatedByMe !== false && (
              <button
                type="button"
                onClick={dismissVerification}
                className="mt-3 block rounded bg-gray-700 px-3 py-1.5 text-xs font-medium text-white"
              >
                <Trans comment="Stops a device verification that is under way">Stop</Trans>
              </button>
            )}

          {verificationProblem && (
            <p role="alert" className="mt-2 text-xs text-red-300">
              {explainVerificationProblem(verificationProblem)}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
