import { Trans } from '@lingui/react/macro'
import BellIcon from '../ui/BellIcon'

/**
 * A struck-through bell after a conversation's name in the list, once it is
 * muted: the same picture as on the bell in its header that muted it.
 *
 * Muting is set from inside the conversation, so without this the list gave
 * no sign of it, and a channel that never notifies looked like a quiet one.
 * A screen reader hears it as a word in the conversation's name, after a
 * pause, as the unread count is: "general, muted, 3 unread messages".
 */
export default function MutedMark({ muted, selected }: { muted: boolean; selected: boolean }) {
  if (!muted) return null
  return (
    <>
      <span className="sr-only">
        {', '}
        <Trans comment="After a conversation's name in the channel list: it does not notify">muted</Trans>
      </span>
      {/* The selected row is a lighter grey, so a grey that clears 3:1
          against the sidebar does not clear it there (WCAG 1.4.11). */}
      <BellIcon off className={`h-3.5 w-3.5 shrink-0 ${selected ? 'text-gray-200' : 'text-gray-400'}`} />
    </>
  )
}
