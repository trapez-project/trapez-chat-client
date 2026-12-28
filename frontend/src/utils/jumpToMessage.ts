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

/**
 * Scrolls to a message and marks it briefly, so the eye can find it again.
 * Smoothly by default; `instant` where the view has just been rebuilt and a
 * glide down the whole history would only show how far it went.
 */
export function jumpToMessage(
  eventId: string,
  behavior: ScrollBehavior = 'smooth',
  { focus = false }: { focus?: boolean } = {},
): boolean {
  const element = document.getElementById(`message-${eventId}`)
  if (!element) return false
  element.scrollIntoView({ behavior, block: 'center' })
  element.classList.add(...FLASH)
  window.setTimeout(() => element.classList.remove(...FLASH), 1500)
  if (focus) focusMessage(element)
  return true
}

/**
 * Puts the focus on a message, so that a screen reader reads it and goes on
 * from there. Focusable only for as long as it holds the focus: a message
 * that stayed focusable would take the focus on every click, and its
 * controls, which show while the focus is inside, would stay up after the
 * pointer has gone.
 */
function focusMessage(element: HTMLElement) {
  element.setAttribute('tabindex', '-1')
  element.addEventListener('blur', () => element.removeAttribute('tabindex'), { once: true })
  element.focus({ preventScroll: true })
}

/**
 * The same, for a message that is about to be drawn: tries on each frame
 * until the message is on the page, and gives up quietly after a while. A
 * link opens its room, the room fetches, and only then is there anything to
 * scroll to.
 */
export function jumpWhenShown(eventId: string, timeoutMs = 3000) {
  const started = performance.now()
  const attempt = () => {
    if (document.getElementById(`message-${eventId}`)) jumpToMessage(eventId)
    else if (performance.now() - started < timeoutMs) requestAnimationFrame(attempt)
  }
  attempt()
}
