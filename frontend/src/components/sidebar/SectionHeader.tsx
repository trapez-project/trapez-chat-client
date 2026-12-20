/**
 * The small grey heading over a list, with the `+` that adds to it.
 */
export default function SectionHeader({ label, onAdd, addLabel }: {
  label: string
  onAdd?: () => void
  /** What the add button does, in words. Required whenever onAdd is given. */
  addLabel?: string
}) {
  return (
    <div className="mt-4 mb-1 flex items-center justify-between px-3">
      {/* A heading, not a styled span: this is how someone using a screen
          reader skips from one list to the next instead of arrowing through
          every channel in between. Level two, under the workspace name. */}
      <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-400">{label}</h2>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          title={addLabel}
          // The button's text is "+", and text content beats `title` when a
          // browser works out an accessible name — so without this it is
          // announced as "plus button". The title alone is not enough.
          aria-label={addLabel}
          // 24×24, the minimum of WCAG 2.5.8. It used to be 16×16, which is
          // small enough to be a real problem for anyone with a tremor.
          className="flex h-6 w-6 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors text-sm leading-none"
        >
          +
        </button>
      )}
    </div>
  )
}
