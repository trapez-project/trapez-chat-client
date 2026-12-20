/**
 * The line that says "this is where you stopped reading".
 *
 * It is drawn once, above the first message that arrived since the room was
 * last open, and it does not move while the room is open — see
 * `useReadState`, which freezes the marker for the length of the visit.
 *
 * The line is not decoration, so it is not left to colour alone: a screen
 * reader gets a separator with the same words a sighted reader sees, because
 * "where did I get to" is exactly the question somebody listening to a long
 * channel is asking.
 */
export default function UnreadDivider({ count }: { count: number }) {
  const label = count === 1 ? '1 new message' : `${count} new messages`

  return (
    <div
      role="separator"
      aria-label={`New messages start here — ${label}`}
      className="my-2 flex items-center gap-3 px-4"
    >
      <div className="h-px flex-1 bg-red-400" />
      {/* red-600 rather than red-500: white on red-500 is about 3.8:1, which
          the accessibility gate would rightly record as new contrast debt. */}
      <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
        New
      </span>
      <div className="h-px flex-1 bg-red-400" />
    </div>
  )
}
