/**
 * Where an announcement is spoken: a polite live region nobody sees.
 *
 * Always in the page, with only its text changing, because a region that
 * appears together with its first sentence is often not read out at all.
 */
export default function LiveAnnouncement({ text }: { text: string }) {
  return (
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {text}
    </p>
  )
}
