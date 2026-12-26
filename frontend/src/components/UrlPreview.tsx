import { useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import { useCurrentRoom } from '../hooks/useCurrentRoom'
import type { UrlPreviewResult } from '../types/matrix'
import AuthImg from './AuthImg'
import { getAppConfig } from '../appConfig'

// Module-level cache — persists for the session, avoids re-fetching
const cache = new Map<string, UrlPreviewResult | null>()

/**
 * The card under a link, fetched by the homeserver so that nobody's address
 * reaches the far site.
 *
 * Which is exactly why there is none in an encrypted room. Asking the server
 * for a preview would hand it the link out of a conversation it cannot read —
 * the client giving away by the side door what the encryption was for. A
 * whitelist and a tap-to-load are planned; until then an encrypted room shows
 * the link and nothing else, and the room's own badge says why.
 */
export default function UrlPreview({ url }: { url: string }) {
  const { fetchUrlPreview } = useMatrix()
  const encryptedRoom = useCurrentRoom()?.encrypted === true
  const [preview, setPreview] = useState<UrlPreviewResult | null | 'loading'>('loading')
  const [enabled, setEnabled] = useState<boolean | null>(null)

  useEffect(() => {
    getAppConfig().then((cfg) => setEnabled(cfg.urlPreview.enabled))
  }, [])

  useEffect(() => {
    if (enabled !== true || encryptedRoom || cache.has(url)) return
    fetchUrlPreview(url).then((result) => {
      cache.set(url, result)
      setPreview(result)
    })
  }, [url, fetchUrlPreview, enabled, encryptedRoom])

  // A preview fetched before, by this bubble or another, is read straight
  // from the cache instead of being copied into state by an effect.
  const shown = cache.has(url) ? (cache.get(url) ?? null) : preview

  if (enabled !== true || encryptedRoom || shown === 'loading' || !shown?.title) return null

  let domain = url
  try { domain = new URL(url).hostname } catch { /* keep full url */ }

  return (
    <div className="mt-2 flex max-w-md gap-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
      {shown.imageUrl && (
        <div className="relative h-20 w-20 shrink-0 overflow-hidden bg-gray-200">
          <AuthImg
            mxcUrl={shown.imageUrl}
            size={80}
            className="h-full w-full object-cover"
            alt=""
          />
        </div>
      )}
      <div className="min-w-0 flex-1 py-2 pr-3" style={{ paddingLeft: shown.imageUrl ? 0 : '0.75rem' }}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-sm font-semibold text-purple-700 hover:underline"
        >
          {shown.title}
        </a>
        {shown.description && (
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-gray-600">
            {shown.description}
          </p>
        )}
        {/* `text-gray-400` on this card is about 2.5:1 against a required
            4.5:1. Grey-600 keeps the hierarchy and clears AA. */}
        <p className="mt-1 text-xs text-gray-600">{domain}</p>
      </div>
    </div>
  )
}
