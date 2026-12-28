import { Trans } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { explainCryptoProblem } from '../matrix/crypto'

/**
 * A message that arrived encrypted and stayed that way.
 *
 * Shown rather than hidden. Until now such a message was dropped from the
 * timeline, so being invited into an encrypted room produced an empty channel
 * with no explanation — which reads as a broken client rather than as a
 * message meant for somebody else's device.
 *
 * What it says depends on why. If encryption never started here, that is the
 * reason and the person can do something about it. If it did, the honest
 * answer is that this device was not among those the message was sent to,
 * which is how end-to-end encryption is supposed to behave.
 */
export default function UnreadableMessage(): React.JSX.Element {
  const { cryptoProblem } = useMatrix()

  return (
    <p className="text-sm italic text-gray-500 wrap-break-word">
      {cryptoProblem
        ? explainCryptoProblem(cryptoProblem)
        : <Trans>This message cannot be read on this device — it was sent to a set of devices this one is not in.</Trans>}
    </p>
  )
}
