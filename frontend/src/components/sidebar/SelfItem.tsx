import { useLingui } from '@lingui/react/macro'
import NoteIcon from '../NoteIcon'
import UnreadBadge from './UnreadBadge'

/**
 * The note to oneself, above the conversations with other people.
 *
 * Listed before it exists: the room is made when it is first opened, so that
 * nobody has one on the server they never asked for. Always listed, which is
 * why it has no control that hides it, and with no presence dot, which would
 * only say that the person looking at it is there. What one writes oneself is
 * never unread, so a number here counts reminders that have come.
 */
export default function SelfItem({ selected, unread, problem, onClick }: {
  selected: boolean
  unread: number
  /** Why it could not be opened, or nothing. */
  problem: string
  onClick: () => void
}) {
  const { t } = useLingui()
  return (
    <div className={`flex w-full flex-col rounded-md px-3 py-1 text-sm transition-colors ${
      selected
        ? 'bg-gray-600 text-white font-medium'
        : 'text-gray-400 hover:bg-gray-700 hover:text-gray-200'
    }`}>
      <button
        type="button"
        onClick={onClick}
        aria-current={selected ? 'true' : undefined}
        className="flex min-h-6 min-w-0 items-center gap-2 text-left"
      >
        <NoteIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{t`Note to self`}</span>
        <UnreadBadge count={unread} />
      </button>
      {problem && <p role="alert" className="mt-1 text-xs text-red-300">{problem}</p>}
    </div>
  )
}
