import { useEffect, useRef, useState } from 'react'
import { tabbableWithin } from './focus'

/**
 * Keeps Tab inside a region while it is open, and gives the focus back when
 * it closes.
 *
 * WCAG 2.4.3 and 2.1.2. A dialog drawn over the page is still *in* the page as
 * far as the keyboard is concerned: without a trap, Tab walks out of the
 * dialog and into the channel list behind it, where a sighted mouse user sees
 * a dimmed backdrop and a keyboard user sees nothing at all. The way back is
 * worse — there is none, short of Shift+Tab counted blindly.
 *
 * Two details that are easy to get wrong, and are why this is a shared hook
 * rather than four copies:
 *
 * **Where the focus came from is captured during render, not in the effect.**
 * React applies `autoFocus` while it commits the DOM, which is before any
 * effect runs. An effect asking for `document.activeElement` therefore finds
 * the dialog's own first field and would "restore" the focus to an element
 * that is about to be removed — leaving it on `<body>`, which is exactly the
 * bug this is meant to prevent. A `useState` initialiser runs during the first
 * render, while the button that opened the dialog is still the focused thing.
 *
 * **The handler listens on the document, in the capture phase.** A handler on
 * the panel only fires while the focus is already inside it. If anything puts
 * the focus elsewhere — the address bar, a click on the backdrop — the next
 * Tab has to be able to pull it back.
 */
export function useFocusTrap<T extends HTMLElement>(active = true) {
  const ref = useRef<T | null>(null)

  const [opener] = useState<HTMLElement | null>(() =>
    typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null),
  )

  useEffect(() => {
    if (!active) return
    const panel = ref.current
    if (!panel) return

    // Something inside may have claimed the focus with `autoFocus` already.
    // Taking it away again would move the caret out of the field the person
    // is about to type in.
    if (!panel.contains(document.activeElement)) {
      const first = tabbableWithin(panel)[0]
      ;(first ?? panel).focus()
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Tab') return
      const node = ref.current
      if (!node) return

      const stops = tabbableWithin(node)
      if (stops.length === 0) {
        // A dialog with nothing to focus still must not leak the focus out.
        event.preventDefault()
        node.focus()
        return
      }

      const first = stops[0]
      const last = stops[stops.length - 1]
      const focused = document.activeElement as HTMLElement | null

      if (!focused || !node.contains(focused)) {
        event.preventDefault()
        first.focus()
        return
      }
      if (event.shiftKey && focused === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && focused === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      // `isConnected` matters when the thing that opened the dialog was itself
      // removed by what the dialog did — leaving a channel takes its row out
      // of the sidebar. Focusing a detached node silently moves the focus to
      // `<body>`, so there is nothing to gain by trying.
      if (opener?.isConnected) opener.focus()
    }
  }, [active, opener])

  return ref
}
