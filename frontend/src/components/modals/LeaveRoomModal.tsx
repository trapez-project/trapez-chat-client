import { useEffect, useState } from 'react'
import type { MatrixRoom } from '../../types/matrix'

/**
 * Asking before leaving.
 *
 * Worth the interruption: for the last member of a private channel, leaving
 * cannot be undone without a server administrator, and the dialog says so.
 */
export default function LeaveRoomModal({ room, memberCount, onClose, onConfirm }: {
  room: MatrixRoom
  memberCount: number
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleLeave() {
    setLoading(true)
    try { await onConfirm() } finally { setLoading(false) }
  }

  const isLastMember = memberCount <= 1
  const isGroupDm = room.isGroupDm
  const isDm = !!room.dmPeerUserId && !isGroupDm
  const isAnyDm = isDm || isGroupDm

  let hint: string
  if (isGroupDm) {
    hint = 'This conversation is hidden from your sidebar — history is preserved. Starting a new group chat with the same people will bring it straight back.'
  } else if (isDm) {
    hint = 'This conversation is hidden from your sidebar — history is preserved. Starting a new direct message with this person will bring it straight back.'
  } else if (room.isPrivate) {
    hint = isLastMember
      ? 'You are the last member. The channel will become inaccessible — nobody will be able to invite others back without server admin access.'
      : 'You\'ll need to be re-invited by a channel member to return.'
  } else {
    hint = 'You can rejoin anytime from Browse Channels.'
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 text-sm font-semibold text-white">
          {isAnyDm ? 'Hide' : 'Leave'} {isGroupDm ? 'conversation' : isDm ? 'direct message' : room.isPrivate ? 'private channel' : 'channel'}?
        </h3>
        <p className="mb-1 text-sm text-gray-300 font-medium truncate">
          {isGroupDm ? room.name : `#${room.name}`}
        </p>
        <p className="mb-4 text-xs text-gray-400">{hint}</p>
        {isLastMember && room.isPrivate && !isAnyDm && (
          <p className="mb-3 rounded-md bg-red-900/40 px-3 py-2 text-xs text-red-300">
            Warning: this action cannot be undone without server admin access.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={loading}
            className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleLeave}
            disabled={loading}
            className="rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-40 transition-colors"
          >
            {loading ? (isAnyDm ? 'Hiding…' : 'Leaving…') : (isAnyDm ? 'Hide' : 'Leave')}
          </button>
        </div>
      </div>
    </div>
  )
}
