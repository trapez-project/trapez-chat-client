import { Trans } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { useNewVersion } from '../hooks/useNewVersion'

/**
 * A slim bar that says a newer Trapez is on the server, with a button to load it.
 *
 * The live region is always there and only its content changes: a region
 * that appears together with its text is often not read out at all.
 */
export default function NewVersionNotice({ reload = () => window.location.reload() }: { reload?: () => void }) {
  const { available, reloadSignsOut, later } = useNewVersion()
  const { callRoomId } = useMatrix()

  return (
    <div role="status" aria-live="polite">
      {available && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-purple-800 bg-purple-950 px-4 py-2 text-sm text-purple-100">
          <p className="min-w-0 flex-1">
            <Trans>A new version of Trapez is available.</Trans>
            {reloadSignsOut && (
              <>
                {' '}
                <Trans>Reloading signs you out, because this version changes how Trapez holds your sign-in.</Trans>
              </>
            )}
            {callRoomId && (
              <>
                {' '}
                <Trans>Reloading ends your call.</Trans>
              </>
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={reload}
              className="rounded-md bg-purple-600 px-3 py-1 text-sm font-semibold text-white hover:bg-purple-500"
            >
              <Trans>Reload</Trans>
            </button>
            <button
              type="button"
              onClick={later}
              className="rounded-md px-3 py-1 text-sm text-purple-200 ring-1 ring-purple-700 hover:bg-purple-900"
            >
              <Trans>Later</Trans>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
