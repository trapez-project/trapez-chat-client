import { useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import type { UrlPreviewResult } from '../types/matrix'
import AuthImg from './AuthImg'
import { getAppConfig } from '../appConfig'

// Module-level cache — persists for the session, avoids re-fetching
const cache = new Map<string, UrlPreviewResult | null>()

export default function UrlPreview({ url }: { url: string }) {
  const { fetchUrlPreview } = useMatrix()
  const [preview, setPreview] = useState<UrlPreviewResult | null | 'loading'>('loading')
  const [enabled, setEnabled] = useState<boolean | null>(null)

  useEffect(() => {
    getAppConfig().then((cfg) => setEnabled(cfg.urlPreview.enabled))
  }, [])

  useEffect(() => {
    if (enabled !== true) return
    if (cache.has(url)) {
      setPreview(cache.get(url) ?? null)
      return
    }
    fetchUrlPreview(url).then((result) => {
      cache.set(url, result)
      setPreview(result)
    })
  }, [url, fetchUrlPreview, enabled])

  if (enabled !== true || preview === 'loading' || !preview?.title) return null

  let domain = url
  try { domain = new URL(url).hostname } catch { /* keep full url */ }

  return (
    <div className="mt-2 flex max-w-md gap-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
      {preview.imageUrl && (
        <div className="relative h-20 w-20 shrink-0 overflow-hidden bg-gray-200">
          <AuthImg
            mxcUrl={preview.imageUrl}
            size={80}
            className="h-full w-full object-cover"
            alt=""
          />
        </div>
      )}
      <div className="min-w-0 flex-1 py-2 pr-3" style={{ paddingLeft: preview.imageUrl ? 0 : '0.75rem' }}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-sm font-semibold text-purple-700 hover:underline"
        >
          {preview.title}
        </a>
        {preview.description && (
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-gray-600">
            {preview.description}
          </p>
        )}
        {/* `text-gray-400` on this card is about 2.5:1 against a required
            4.5:1. Grey-600 keeps the hierarchy and clears AA. */}
        <p className="mt-1 text-xs text-gray-600">{domain}</p>
      </div>
    </div>
  )
}
