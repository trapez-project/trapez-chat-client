/** The pencil on a page that stands for the note to oneself. */
export default function NoteIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5M17.6 3.6a2 2 0 112.8 2.8L11.8 15H9v-2.8l8.6-8.6z" />
    </svg>
  )
}
