/**
 * Which elements inside a region can be reached with Tab.
 *
 * Deliberately a small list rather than a dependency. The dialogs in this
 * client contain buttons, inputs, a textarea and the occasional link, and a
 * library that also understands `contenteditable`, shadow roots and radio
 * groups would be answering questions nobody here is asking.
 *
 * Two things the selector alone gets wrong, both corrected below:
 *
 * - `display: none` and `visibility: hidden` elements match the selector but
 *   cannot take focus. The avatar picker's file input is one — it is hidden
 *   and clicked from a button — and a focus trap that counted it would wrap
 *   Tab onto something the browser then refuses to focus.
 * - `offsetParent` is the usual visibility test and is useless here: jsdom
 *   returns `null` for every element, so a component test would see an empty
 *   list and prove nothing. `getComputedStyle` works in both.
 */
const TABBABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function isVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('hidden')) return false
  if (element.getAttribute('aria-hidden') === 'true') return false
  const style = window.getComputedStyle(element)
  return style.display !== 'none' && style.visibility !== 'hidden'
}

/** Every element inside `root` that Tab can reach, in document order. */
export function tabbableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(isVisible)
}
