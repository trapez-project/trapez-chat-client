/** How long to wait for the place the focus should go. */
const WAIT_MS = 1000
const STEP_MS = 50

/**
 * Moves the focus to the first of `ids` that is on the page, once one is,
 * unless the person has already moved it somewhere else.
 *
 * For a button that removes itself. Answer takes the ringing panel away,
 * Leave the call bar, Dismiss the reason a call failed. The focus was on that
 * button, the browser drops it on the page itself, and the next Tab starts
 * again from the top. Where it should go may not be there yet: the call bar
 * comes up once the join has begun. So this waits for it, a second at most.
 *
 * "Somewhere else" means anything but the page itself and the button that
 * was pressed. Whoever has already clicked or tabbed on keeps the focus
 * where they put it.
 */
export function focusWhenThere(ids: readonly string[], pressed: Element | null): void {
  const until = Date.now() + WAIT_MS
  const attempt = (): void => {
    // A page that has gone away while this waited: a test that has finished,
    // or a window being closed.
    if (typeof document === 'undefined') return
    const active = document.activeElement
    const lost = active === null || active === document.body || active === pressed
    if (!lost) return
    const target = ids.map((id) => document.getElementById(id)).find((el) => el !== null)
    if (target) {
      target.focus()
      return
    }
    if (Date.now() < until) setTimeout(attempt, STEP_MS)
  }
  attempt()
}
