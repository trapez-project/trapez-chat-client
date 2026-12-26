import { useEffect, useRef, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import { authedFetch } from '../matrix/sessionWorker'

interface Props {
  mxcUrl: string | undefined
  size?: number
  className?: string
  alt?: string
}

export default function AuthImg({ mxcUrl, size = 64, className, alt = '' }: Props) {
  const { mxcToHttp } = useMatrix()
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const activeBlobRef = useRef<string | null>(null)

  useEffect(() => {
    if (!mxcUrl) { setBlobUrl(null); return }
    const httpUrl = mxcToHttp(mxcUrl, size, size)
    if (!httpUrl) return

    let cancelled = false

    // No token here, and none to be had: `authedFetch` marks the request and
    // the service worker puts the real one on it.
    authedFetch(httpUrl)
      .then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.blob() })
      .then((blob) => {
        if (cancelled) return
        if (activeBlobRef.current) URL.revokeObjectURL(activeBlobRef.current)
        const url = URL.createObjectURL(blob)
        activeBlobRef.current = url
        setBlobUrl(url)
      })
      .catch(() => { if (!cancelled) setBlobUrl(null) })

    return () => { cancelled = true }
  }, [mxcUrl, size, mxcToHttp])

  useEffect(() => () => {
    if (activeBlobRef.current) URL.revokeObjectURL(activeBlobRef.current)
  }, [])

  if (!blobUrl) return null
  return <img src={blobUrl} alt={alt} className={className} />
}
