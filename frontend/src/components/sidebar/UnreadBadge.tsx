import { Plural } from '@lingui/react/macro'

/**
 * How many messages in a conversation this person has not read, beside its
 * name in the list.
 *
 * Counted the way the "new messages" line is, from how far the person has read
 * in this browser: see `useReadState`. The number is for the eye; a screen
 * reader hears it as words in the conversation's name, after a pause, so that
 * "general, 3 unread messages" is what arrives rather than "general3".
 */
export default function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <>
      <span className="sr-only">
        {', '}
        <Plural value={count} one="# unread message" other="# unread messages" />
      </span>
      <span
        aria-hidden="true"
        className="ml-auto shrink-0 rounded-full bg-purple-600 px-1.5 text-xs font-semibold leading-5 text-white"
      >
        {count > 99 ? '99+' : count}
      </span>
    </>
  )
}
