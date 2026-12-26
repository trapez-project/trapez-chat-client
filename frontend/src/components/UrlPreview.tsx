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
 * In an encrypted room it is not fetched by itself. Asking the server for a
 * preview hands it the link out of a conversation it cannot read — the
 * client giving away by the side door what the encryption was for. So there
 * the card starts as a button that says what pressing it does, and the
 * server is asked only when somebody presses it: their decision, about this
 * one link. A preview already in memory is shown at once, because showing it
 * asks nobody anything.
 */
export default function UrlPreview({ url }: { url: string }) {
  const { fetchUrlPreview } = useMatrix()
  const encryptedRoom = useCurrentRoom()?.encrypted === true
  const [preview, setPreview] = useState<UrlPreviewResult | null | 'loading'>('loading')
  const [enabled, setEnabled] = useState<boolean | null>(null)
  // Somebody pressed "Show a preview" on this link, in this bubble.
  const [asked, setAsked] = useState(false)

  useEffect(() => {
    getAppConfig().then((cfg) => setEnabled(cfg.urlPreview.enabled))
  }, [])

  const mayAsk = enabled === true && (!encryptedRoom || asked)

  useEffect(() => {
    if (!mayAsk || cache.has(url)) return
    fetchUrlPreview(url).then((result) => {
      cache.set(url, result)
      setPreview(result)
    })
  }, [url, fetchUrlPreview, mayAsk])

  // A preview fetched before, by this bubble or another, is read straight
  // from the cache instead of being copied into state by an effect.
  const shown = cache.has(url) ? (cache.get(url) ?? null) : preview

  if (enabled !== true) return null

  if (encryptedRoom && !asked && !cache.has(url)) {
    return <AskForPreview url={url} onAsk={() => setAsked(true)} />
  }

  if (shown === 'loading') {
    return asked ? <p className="mt-2 text-xs text-gray-600">Loading the preview…</p> : null
  }
  if (!shown?.title) {
    // Said only to somebody who asked; a link in an open room that has no
    // preview simply has none.
    return asked ? <p className="mt-2 text-xs text-gray-600">There is no preview for this link.</p> : null
  }

  const domain = hostOf(url)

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

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/**
 * What an encrypted room shows under a link instead of a preview.
 *
 * Plain about the cost, because the cost is the point: the server fetches
 * the page, and to do that it has to be told the link.
 */
function AskForPreview({ url, onAsk }: { url: string; onAsk: () => void }) {
  return (
    <div className="mt-2 flex max-w-md flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-gray-300 px-3 py-2">
      <button
        type="button"
        onClick={onAsk}
        className="rounded-md px-2 py-1 text-xs font-semibold text-purple-700 ring-1 ring-purple-300 hover:bg-purple-50"
      >
        Show a preview of {hostOf(url)}
      </button>
      <p className="text-xs text-gray-600">Your server fetches it, and sees the link to do so.</p>
    </div>
  )
}
