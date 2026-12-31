import { useLingui } from '@lingui/react/macro'
import type { MatrixRoom, PresenceStatus } from '../../types/matrix'
import UnreadBadge from './UnreadBadge'
import MutedMark from './MutedMark'

/**
 * One conversation in the sidebar.
 *
 * Distinguished from a channel by the other person's presence dot rather than
 * a `#` or a padlock — which is also how the browser tests tell the two lists
 * apart. A group conversation shows a people icon and gains two more controls.
 */
export default function DmItem({ room, selected, unread = 0, muted = false, presenceStatus, onAddUser, onConvert, onLeave, onClick }: {
  room: MatrixRoom
  selected: boolean
  /** Messages not yet read here; 0 shows nothing. */
  unread?: number
  /** Muted with the bell in its header. */
  muted?: boolean
  presenceStatus: PresenceStatus | undefined
  onAddUser?: () => void
  onConvert?: () => void
  onLeave?: () => void
  onClick: () => void
}) {
  const { t } = useLingui()
  const name = room.name
  const dotColor =
    presenceStatus === 'online' ? 'bg-green-500' :
    presenceStatus === 'unavailable' ? 'bg-red-400' :
    'bg-gray-500'
  const dotTitle =
    presenceStatus === 'online' ? t`Online` :
    presenceStatus === 'unavailable' ? t`Away` :
    t`Offline`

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
        {room.isGroupDm ? (
          <svg aria-hidden="true" className="h-3 w-3 shrink-0 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
            <path d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v1h8v-1zM6 8a2 2 0 11-4 0 2 2 0 014 0zM16 18v-1a4 4 0 00-.777-2.338A5.985 5.985 0 0118 15v1h-2zM4.777 14.662A4 4 0 004 17v1H2v-1a5.985 5.985 0 012.777-2.338z" />
          </svg>
        ) : (
          <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${dotColor}`} title={dotTitle} />
        )}
        <span className="truncate">{room.name}</span>
        {/* The coloured dot is the only thing that said whether the other
            person is there. A colour is not information on its own — WCAG
            1.4.1 — and a screen reader never saw it at all. */}
        {/* After a comma: without it the name and the word ran together,
            "BobOffline", which is how a screen reader then said it. */}
        {!room.isGroupDm && <span className="sr-only">{`, ${dotTitle}`}</span>}
        <MutedMark muted={muted} selected={selected} />
        <UnreadBadge count={unread} />
      </button>
      {/* `focus-within` as well as `hover`: these three were invisible to
          anyone arriving by keyboard, while still taking three tab stops. */}
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        {room.isGroupDm && (
          <>
            <button
              onClick={onAddUser}
              title={t`Add user (creates a new conversation to preserve history)`}
              aria-label={t`Add user to ${name} (creates a new conversation to preserve history)`}
              className="flex h-6 w-6 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-600 hover:text-gray-200"
            >
              <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
            </button>
            <button
              onClick={onConvert}
              title={t`Convert to named channel`}
              aria-label={t`Convert to named channel — ${name}`}
              className="flex h-6 w-6 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-600 hover:text-gray-200"
            >
              <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 20l4-16m2 16l4-16M6 9h14M4 15h14" />
              </svg>
            </button>
          </>
        )}
        <button
          onClick={onLeave}
          title={t`Hide conversation`}
          aria-label={t`Hide conversation ${name}`}
          className="flex h-6 w-6 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-600 hover:text-gray-200"
        >
          <svg aria-hidden="true" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  )
}
