import type { ReactNode } from 'react'
import { useLingui } from '@lingui/react/macro'

/**
 * The cross that closes a panel, in its top right-hand corner.
 *
 * One way to close every panel opened from the bars at the top. Before, the
 * search and the display settings had a word at the foot, the privacy
 * settings one you had to scroll down to, device verification one at the
 * left, and the notifications and the recovery panel none at all. Escape
 * still closes each of them; the cross is for everybody who does not know
 * that, and the title says so.
 *
 * The glyph is hidden and the button named, or a screen reader announces it
 * as "multiplication x". 24×24 is the minimum target size of WCAG 2.5.8.
 */
export function CloseButton({ onClose, escape = true }: {
  onClose: () => void
  /** Whether Escape closes it too, which the title then says. */
  escape?: boolean
}) {
  const { t } = useLingui()
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={t`Close`}
      title={escape ? t`Close (Esc)` : t`Close`}
      className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-lg leading-none text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
    >
      <span aria-hidden="true">✕</span>
    </button>
  )
}

/** A panel's title on the left, and the cross that closes it on the right. */
export default function PanelHeader({ title, onClose, escape }: {
  title: ReactNode
  onClose: () => void
  escape?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-2">
      <h2 className="min-w-0 pt-0.5 text-sm font-semibold text-white">{title}</h2>
      <CloseButton onClose={onClose} escape={escape} />
    </div>
  )
}
