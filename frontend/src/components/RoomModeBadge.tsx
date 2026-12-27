import { useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { describeRoomMode } from '../matrix/roomMode'
import type { MatrixRoom } from '../types/matrix'

/**
 * What this room is, said where somebody is already looking.
 *
 * Next to the room's name rather than behind a settings tab, because the one
 * thing nobody should have to work out for themselves is whether the server
 * can read what they are about to type. Two words are visible at all times;
 * the sentence behind them, and what follows from it, is one press away.
 *
 * A padlock on its own would not do. It is the question everybody answers
 * differently — some clients use one for "invitation only" — and here the two
 * are deliberately not the same thing.
 */
export default function RoomModeBadge({ room }: { room: MatrixRoom }): React.JSX.Element {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const words = describeRoomMode(room)
  const label = words.label
  const encrypted = words.mode === 'confidential'

  return (
    <div
      className="relative"
      onKeyDown={(e) => { if (e.key === 'Escape' && open) setOpen(false) }}
    >
      <button
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-expanded={open}
        className={`flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium transition-colors hover:bg-gray-100 ${
          encrypted ? 'text-emerald-700' : 'text-gray-600'
        }`}
      >
        <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          {encrypted ? (
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          ) : (
            // The same padlock, open: the shackle swung clear of the body.
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0" />
          )}
        </svg>
        {/* The visible text is two words; what a screen reader announces says
            what they are two words about. Written twice rather than as a
            prefix span, because the space between them is collapsed away and
            the button ends up named "Encryption:Encrypted". "Room mode" was
            Matrix's word and the plan's; what the badge answers is whether
            what is said here is encrypted. */}
        <span className="sr-only"><Trans>Encryption: {label}</Trans></span>
        <span aria-hidden="true">{words.label}</span>
      </button>

      {open && (
        <div
          aria-label={t`Encryption`}
          className="absolute left-0 top-full z-30 mt-1 w-80 rounded-xl bg-gray-800 p-3 text-xs text-gray-200 shadow-2xl ring-1 ring-gray-700"
        >
          <p className="font-medium text-white">{words.sentence}</p>
          <ul className="mt-2 space-y-1.5">
            {words.consequences.map((line) => (
              <li key={line} className="text-gray-300">{line}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
