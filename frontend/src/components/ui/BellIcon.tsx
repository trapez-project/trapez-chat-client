/**
 * A bell, or a bell struck through: whether a conversation may interrupt you.
 *
 * Drawn in two places that have to agree — on the button in a conversation's
 * header that mutes it, and beside its name in the channel list once it is
 * muted. A different picture in each would be two symbols for one fact.
 *
 * Decoration only: whoever draws it says the same thing in words.
 */
export default function BellIcon({ off = false, className = 'h-4 w-4' }: {
  /** Struck through: the conversation is muted. */
  off?: boolean
  className?: string
}) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9" />
      {off && <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18" />}
    </svg>
  )
}
