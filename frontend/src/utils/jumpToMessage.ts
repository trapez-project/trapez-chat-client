/**
 * Taking the eye to a message somewhere else in the conversation.
 *
 * In its own file rather than beside the bubble it scrolls to, because a
 * module that exports anything but components cannot be hot-reloaded with
 * its state intact: Vite cannot know who else holds the exported function,
 * so it reloads the whole page instead — and editing a message bubble would
 * cost you the conversation you were looking at.
 */

/**
 * The marks a jumped-to message wears for a moment.
 *
 * Both utilities are used elsewhere in the client as literal class names, so
 * Tailwind generates them; adding one here that appears nowhere else would
 * silently do nothing.
 */
const FLASH = ['ring-2', 'ring-purple-500']

/** Scrolls to a message and marks it briefly, so the eye can find it again. */
export function jumpToMessage(eventId: string) {
  const element = document.getElementById(`message-${eventId}`)
  if (!element) return
  element.scrollIntoView({ behavior: 'smooth', block: 'center' })
  element.classList.add(...FLASH)
  window.setTimeout(() => element.classList.remove(...FLASH), 1500)
}
