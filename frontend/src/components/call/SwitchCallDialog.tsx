import { Trans, useLingui } from '@lingui/react/macro'
import Dialog from '../../a11y/Dialog'
import { useMatrix } from '../../hooks/useMatrix'

/** Asks whether to leave the call one is in for one somewhere else. See `useSwitchCall`. */
export default function SwitchCallDialog() {
  const { callRoomId, switchCallTo, confirmSwitchCall, cancelSwitchCall, rooms, dmRooms } = useMatrix()
  const { t } = useLingui()

  if (switchCallTo === null || callRoomId === null) return null

  const nameOf = (roomId: string) =>
    [...rooms, ...dmRooms].find((room) => room.roomId === roomId)?.name
  const current = nameOf(callRoomId) ?? t`another channel`
  const next = nameOf(switchCallTo) ?? t`this channel`

  return (
    <Dialog
      onClose={cancelSwitchCall}
      labelledBy="switch-call-title"
      panelClassName="w-96 max-w-full rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      <h2 id="switch-call-title" className="mb-2 text-sm font-semibold text-white">
        <Trans>You are already in a call</Trans>
      </h2>
      <p className="mb-4 text-sm text-gray-300">
        <Trans>
          You are in the call in “{current}”. If you go to the call in “{next}”, you leave it.
        </Trans>
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={cancelSwitchCall}
          className="rounded-md px-3 py-1.5 text-sm text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
        >
          <Trans>Stay in this call</Trans>
        </button>
        <button
          type="button"
          onClick={() => void confirmSwitchCall()}
          className="rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-red-500"
        >
          <Trans>Leave and switch</Trans>
        </button>
      </div>
    </Dialog>
  )
}
