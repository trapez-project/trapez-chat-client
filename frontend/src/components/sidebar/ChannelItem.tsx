import type { MatrixRoom } from '../../types/matrix'

/**
 * One channel in the sidebar, with the control that leaves it.
 */
export default function ChannelItem({ room, selected, onLeave, onClick }: {
  room: MatrixRoom
  selected: boolean
  onLeave?: () => void
  onClick: () => void
}) {
  return (
    <div className={`group flex w-full items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors ${
      selected
        ? 'bg-gray-600 text-white font-medium'
        : 'text-gray-400 hover:bg-gray-700 hover:text-gray-200'
    }`}>
      <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        {room.isPrivate ? (
          <svg className="h-3.5 w-3.5 shrink-0 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        ) : (
          <span className="shrink-0 text-gray-500">#</span>
        )}
        <span className="truncate">{room.name}</span>
      </button>
      <button
        onClick={onLeave}
        title="Leave channel"
        className="shrink-0 rounded-sm p-0.5 text-gray-600 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-gray-600 hover:text-gray-300"
      >
        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}
