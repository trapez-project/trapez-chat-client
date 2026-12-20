import { useEffect, type ReactNode } from 'react'
import { useFocusTrap } from './useFocusTrap'

/**
 * The shell every dialog in the client sits in.
 *
 * Before this existed each of the five was a `<div>` over a dimmed backdrop:
 * drawn like a dialog, announced like nothing at all. A screen reader read
 * straight past it into the page behind, and Tab went with it.
 *
 * What the shell is responsible for, so that no dialog has to remember:
 *
 * - `role="dialog"` with `aria-modal="true"`, and a name — either the id of
 *   its own visible heading (`labelledBy`, preferred) or `label` where it has
 *   none.
 * - Escape closes it. That was already true of every dialog here and is kept;
 *   the listener is on the window, so it works wherever the focus happens to
 *   be.
 * - The focus is trapped while it is open and handed back to whatever opened
 *   it when it closes. See `useFocusTrap`.
 *
 * What it is *not* responsible for: `aria-modal` tells assistive technology to
 * ignore the rest of the page, but it does not stop a sighted person's pointer
 * from reaching it. That is what the backdrop is for.
 */
export default function Dialog({
  labelledBy,
  label,
  onClose,
  panelClassName = '',
  children,
}: {
  /** The id of the dialog's own visible heading. */
  labelledBy?: string
  /** A name for a dialog with no visible heading. Use one or the other. */
  label?: string
  onClose: () => void
  panelClassName?: string
  children: ReactNode
}) {
  const panelRef = useFocusTrap<HTMLDivElement>()

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      // `mousedown` rather than `click`: a click is only delivered once the
      // button comes back up, so selecting text inside the dialog and letting
      // go outside it counted as a click on the backdrop and threw the dialog
      // away mid-sentence.
      onMouseDown={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
        // So the panel itself can hold the focus for the moment before
        // anything inside it is ready to.
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        className={panelClassName}
      >
        {children}
      </div>
    </div>
  )
}
