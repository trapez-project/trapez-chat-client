/**
 * A switch.
 *
 * `role="switch"` with `aria-checked` rather than a styled checkbox, so that
 * it is announced as what it is and can be addressed by name.
 */
export default function Toggle({ on, onChange, label }: {
  on: boolean
  onChange: () => void
  /** What this switch controls, in words. It has no visible text of its own. */
  label: string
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
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-hidden ${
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
