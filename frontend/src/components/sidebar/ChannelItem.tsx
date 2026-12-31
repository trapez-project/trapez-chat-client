import { Trans, useLingui } from '@lingui/react/macro'
import type { MatrixRoom } from '../../types/matrix'
import UnreadBadge from './UnreadBadge'
import MutedMark from './MutedMark'

/**
 * One channel in the sidebar, with the control that leaves it.
 */
export default function ChannelItem({ room, selected, unread = 0, muted = false, onLeave, onClick }: {
  room: MatrixRoom
  selected: boolean
  /** Messages not yet read here; 0 shows nothing. */
  unread?: number
  /** Muted with the bell in its header. */
  muted?: boolean
  onLeave?: () => void
  onClick: () => void
}) {
  const { t } = useLingui()
  const name = room.name
  return (
    <div className={`group flex w-full items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors ${
      selected
        ? 'bg-gray-600 text-white font-medium'
        : unread > 0
          ? 'text-white font-semibold hover:bg-gray-700'
          : 'text-gray-400 hover:bg-gray-700 hover:text-gray-200'
    }`}>
      <button
        onClick={onClick}
        aria-current={selected ? 'true' : undefined}
        className="flex min-h-6 min-w-0 flex-1 items-center gap-2 text-left"
      >
        {room.isPrivate ? (
          <svg aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        ) : (
          // The selected row is a lighter grey, so a `#` that clears AA
          // against the sidebar's background does not clear it there.
          <span aria-hidden="true" className={`shrink-0 ${selected ? 'text-gray-200' : 'text-gray-400'}`}>#</span>
        )}
        {/* The padlock and the `#` are decoration for the eye. What a screen
            reader needs is the word, and only when the channel is private. */}
        {room.isPrivate && <span className="sr-only"><Trans>Private channel</Trans></span>}
        <span className="truncate">{room.name}</span>
        <MutedMark muted={muted} selected={selected} />
        <UnreadBadge count={unread} />
      </button>
      <button
        onClick={onLeave}
        title={t`Leave channel`}
        // One "Leave channel" per row says nothing about which row. The words
        // of the tooltip stay at the front, so that the visible label is part
        // of the accessible name (WCAG 2.5.3).
        aria-label={t`Leave channel ${name}`}
        // `opacity-0` until the pointer arrives hid this from the keyboard
        // completely: it could be focused, and there was nothing to see. The
        // focus-within rule brings it back. 24×24 for WCAG 2.5.8.
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-gray-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-gray-600 hover:text-gray-200 focus-visible:opacity-100"
      >
        <svg aria-hidden="true" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}
