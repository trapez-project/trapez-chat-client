/**
 * The arithmetic of a conversation that grows at both ends.
 *
 * A chat timeline is the awkward case for scrolling: new messages arrive at
 * the bottom while older ones are fetched in at the top, and both change the
 * height of the thing the reader is looking at. Left alone, the browser keeps
 * `scrollTop` and therefore moves the content — prepending eight hundred
 * pixels of history throws the reader eight hundred pixels forward, into text
 * they have already read.
 *
 * These three functions are the whole of the fix, and they are plain numbers
 * on purpose: they can be tested, which the same logic inlined in a component
 * cannot be. Nothing here touches an element — the caller measures, decides,
 * and sets.
 */

/** What a scroll container looks like to the functions below. */
export interface ScrollMetrics {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

/**
 * Where to put `scrollTop` after older messages were prepended.
 *
 * The content the reader was looking at has moved down by exactly as much as
 * the list grew, so the scroll position moves down by the same amount. The
 * result is clamped at zero: a list that shrank between the two measurements
 * would otherwise ask for a negative position, which browsers quietly clamp
 * themselves — hiding the mistake instead of showing it.
 */
export function anchoredScrollTop(
  before: Pick<ScrollMetrics, 'scrollTop' | 'scrollHeight'>,
  afterScrollHeight: number,
): number {
  return Math.max(0, afterScrollHeight - before.scrollHeight + before.scrollTop)
}

/**
 * Is the reader close enough to the top that the next page should be fetched?
 *
 * Close enough rather than at it, so the request is in flight before they
 * arrive and the history is usually there by the time they look.
 */
export function isNearTop(view: Pick<ScrollMetrics, 'scrollTop'>, threshold: number): boolean {
  return view.scrollTop <= threshold
}

/**
 * Is the newest message on screen?
 *
 * This decides whether an arriving message scrolls the view. Before this
 * existed the client scrolled to the bottom on every change of the message
 * list, which is fine until there is history to read: then every message
 * anybody sends pulls the page away from whoever is reading. `slack` is how
 * far from the bottom still counts as being at it — about a line of text, so
 * that a stray wheel click does not switch the behaviour off.
 */
export function isAtBottom(view: ScrollMetrics, slack: number): boolean {
  return view.scrollHeight - view.scrollTop - view.clientHeight <= slack
}
