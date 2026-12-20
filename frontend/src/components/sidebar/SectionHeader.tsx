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
      <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</span>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          title={addLabel}
          // The button's text is "+", and text content beats `title` when a
          // browser works out an accessible name — so without this it is
          // announced as "plus button". The title alone is not enough.
          aria-label={addLabel}
          className="flex h-4 w-4 items-center justify-center rounded-sm text-gray-500 hover:bg-gray-700 hover:text-gray-300 transition-colors text-sm leading-none"
        >
          +
        </button>
      )}
    </div>
  )
}
