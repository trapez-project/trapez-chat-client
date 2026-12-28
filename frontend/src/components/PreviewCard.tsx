import type { ReactNode } from 'react'
import { webAddress } from '../utils/links'

/**
 * The card itself, wherever the preview came from: a picture on the left if
 * there is one, the title as the link, a line of description, and the site's
 * name, which is always the link's own.
 */
export default function PreviewCard({ url, title, description, domain, image, note }: {
  url: string
  title: string
  description?: string
  domain: string
  image: ReactNode
  note?: string | null
}) {
  const href = webAddress(url)
  const titleClass = 'block truncate text-sm font-semibold'
  return (
    <div className="mt-2 flex max-w-md gap-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
      {image && (
        <div className="relative h-20 w-20 shrink-0 overflow-hidden bg-gray-200">
          {image}
        </div>
      )}
      <div className="min-w-0 flex-1 py-2 pr-3" style={{ paddingLeft: image ? 0 : '0.75rem' }}>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${titleClass} text-purple-700 hover:underline`}
          >
            {title}
          </a>
        ) : (
          <span className={`${titleClass} text-gray-800`}>{title}</span>
        )}
        {description && (
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-gray-600">
            {description}
          </p>
        )}
        {/* `text-gray-400` on this card is about 2.5:1 against a required
            4.5:1. Grey-600 keeps the hierarchy and clears AA. */}
        <p className="mt-1 text-xs text-gray-600">{domain}</p>
        {note && <p className="mt-0.5 text-xs text-gray-600">{note}</p>}
      </div>
    </div>
  )
}
