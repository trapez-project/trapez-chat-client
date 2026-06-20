import { useEffect, useRef, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'

interface Props {
  mxcUrl: string | undefined
  size?: number
  className?: string
  alt?: string
}

export default function AuthImg({ mxcUrl, size = 64, className, alt = '' }: Props) {
  const { mxcToHttp, getAccessToken } = useMatrix()
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const activeBlobRef = useRef<string | null>(null)

  useEffect(() => {
    if (!mxcUrl) { setBlobUrl(null); return }
    const httpUrl = mxcToHttp(mxcUrl, size, size)
    if (!httpUrl) return

    const token = getAccessToken()
    let cancelled = false

    fetch(httpUrl, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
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
  }, [mxcUrl, size, mxcToHttp, getAccessToken])

  useEffect(() => () => {
    if (activeBlobRef.current) URL.revokeObjectURL(activeBlobRef.current)
  }, [])

  if (!blobUrl) return null
  return <img src={blobUrl} alt={alt} className={className} />
}
