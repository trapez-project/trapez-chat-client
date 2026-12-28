import { useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import type { MatrixRoom } from '../../types/matrix'
import Dialog from '../../a11y/Dialog'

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
  const { t } = useLingui()
  const [loading, setLoading] = useState(false)

  async function handleLeave() {
    setLoading(true)
    try { await onConfirm() } finally { setLoading(false) }
  }

  const isLastMember = memberCount <= 1
  const isGroupDm = room.isGroupDm
  const isDm = !!room.dmPeerUserId && !isGroupDm
  const isAnyDm = isDm || isGroupDm

  // Whole sentences for each case, not "Leave" + "private channel" + "?":
  // another language puts the verb elsewhere, or inflects the noun.
  let title: string
  let hint: string
  if (isGroupDm) {
    title = t`Hide conversation?`
    hint = t`This conversation is hidden from your sidebar — history is preserved. Starting a new group chat with the same people will bring it straight back.`
  } else if (isDm) {
    title = t`Hide direct message?`
    hint = t`This conversation is hidden from your sidebar — history is preserved. Starting a new direct message with this person will bring it straight back.`
  } else if (room.isPrivate) {
    title = t`Leave private channel?`
    hint = isLastMember
      ? t`You are the last member. The channel will become inaccessible — nobody will be able to invite others back without server admin access.`
      : t`You will need to be invited again by a channel member to return.`
  } else {
    title = t`Leave channel?`
    hint = t`You can rejoin anytime from Browse Channels.`
  }

  return (
    <Dialog
      onClose={onClose}
      labelledBy="leave-room-title"
      panelClassName="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      <h2 id="leave-room-title" className="mb-1 text-sm font-semibold text-white">
        {title}
      </h2>
      <p className="mb-1 text-sm text-gray-300 font-medium truncate">
        {isGroupDm ? room.name : `#${room.name}`}
      </p>
      <p className="mb-4 text-xs text-gray-400">{hint}</p>
      {isLastMember && room.isPrivate && !isAnyDm && (
        <p className="mb-3 rounded-md bg-red-900/40 px-3 py-2 text-xs text-red-300">
          <Trans>Warning: this action cannot be undone without server admin access.</Trans>
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          onClick={onClose}
          disabled={loading}
          className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors disabled:opacity-50"
        >
          <Trans>Cancel</Trans>
        </button>
        <button
          onClick={handleLeave}
          disabled={loading}
          className="rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-40 transition-colors"
        >
          {loading
            ? (isAnyDm ? <Trans>Hiding…</Trans> : <Trans>Leaving…</Trans>)
            : (isAnyDm ? <Trans>Hide</Trans> : <Trans>Leave</Trans>)}
        </button>
      </div>
    </Dialog>
  )
}
