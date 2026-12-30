import { Trans } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'

/**
 * A slim bar that says the screen is not being kept current.
 *
 * Not an alert: nobody did anything wrong, and nothing needs doing — Trapez
 * keeps trying by itself. It is there so that what is on the screen is not
 * taken for the present. The live region is always there and only its content
 * changes, so that the change is read out.
 */
export default function ConnectionNotice() {
  const { connectionLost } = useMatrix()

  return (
    <div role="status" aria-live="polite">
      {connectionLost && (
        <p className="border-b border-amber-800 bg-amber-950 px-4 py-2 text-sm text-amber-100">
          <Trans>Not connected to the server. Trapez keeps trying; until then, what you see may not be current.</Trans>
        </p>
      )}
    </div>
  )
}
