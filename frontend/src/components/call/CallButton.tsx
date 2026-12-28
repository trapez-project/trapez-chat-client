import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../../hooks/useMatrix'
import { usePaletteAction } from '../../palette/paletteContext'

/**
 * The one control that starts, joins or leaves a call in the open channel.
 *
 * It is a single button rather than three, because at any moment exactly one
 * of the three is the thing to do: there is no call, there is a call you are
 * not in, or you are in it. Three buttons would mean two of them are always
 * wrong.
 */
export default function CallButton({ roomId }: { roomId: string }) {
  const { roomCallPeople, inRoomCall, callJoining, joinCall, leaveCall } = useMatrix()
  const { t } = useLingui()

  usePaletteAction(callJoining ? null : inRoomCall ? {
    id: 'call',
    label: t`Leave call`,
    scope: 'conversation',
    run: () => void leaveCall(),
  } : {
    id: 'call',
    label: roomCallPeople > 0 ? t`Join call` : t`Start call`,
    keywords: t`phone video talk`,
    scope: 'conversation',
    run: () => void joinCall(roomId),
  })

  if (inRoomCall) {
    return (
      <button
        type="button"
        onClick={() => void leaveCall()}
        className="flex min-h-6 items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-100"
      >
        <PhoneIcon down />
        <Trans>Leave call</Trans>
      </button>
    )
  }

  const running = roomCallPeople > 0
  const people = roomCallPeople

  return (
    <button
      type="button"
      // `aria-disabled` rather than `disabled` while joining. A button that
      // is disabled loses the focus, and the keyboard user who just pressed
      // Enter on it would find it on the page itself, back at the top.
      onClick={() => {
        if (!callJoining) void joinCall(roomId)
      }}
      aria-disabled={callJoining || undefined}
      className={`flex min-h-6 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors aria-disabled:opacity-60 ${
        running
          ? 'bg-green-50 text-green-800 hover:bg-green-100'
          : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
      }`}
    >
      <PhoneIcon />
      {callJoining ? t`Joining…` : running ? t`Join call · ${people}` : t`Start call`}
    </button>
  )
}

function PhoneIcon({ down = false }: { down?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`h-4 w-4 ${down ? 'rotate-[135deg]' : ''}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 5a2 2 0 012-2h3.3a1 1 0 01.95.68l1.2 3.6a1 1 0 01-.24 1.02l-1.9 1.9a15 15 0 006.5 6.5l1.9-1.9a1 1 0 011.02-.24l3.6 1.2a1 1 0 01.68.95V19a2 2 0 01-2 2h-1C9.8 21 3 14.2 3 6V5z"
      />
    </svg>
  )
}
