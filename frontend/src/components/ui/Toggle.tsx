/**
 * A switch.
 *
 * `role="switch"` with `aria-checked` rather than a styled checkbox, so that
 * it is announced as what it is and can be addressed by name.
 */
export default function Toggle({ on, onChange, label, describedBy }: {
  on: boolean
  onChange: () => void
  /** What this switch controls, in words. It has no visible text of its own. */
  label: string
  /** The id of the line of text under the heading that says what it is doing now. */
  describedBy?: string
}) {
  return (
    <button
      type="button"
      // A switch, not a button: without the role and the state, a screen
      // reader announces an unnamed button and never says whether it is on.
      // The visible text sits beside the control, not inside it, so the name
      // has to be given here.
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-describedby={describedBy}
      onClick={onChange}
      // `focus:outline-hidden` used to be the whole focus story, which meant
      // this control had no focus indicator at all — WCAG 2.4.11. The outline
      // is still removed, because a rounded 2px outline sits badly on a pill,
      // and a ring in the brand colour replaces it. 24×44px clears the 24×24
      // minimum of WCAG 2.5.8 on its own.
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-400 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800 ${
        on ? 'bg-purple-600' : 'bg-gray-600'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          on ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  )
}
