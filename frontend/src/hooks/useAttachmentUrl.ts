import { useEffect, useRef, useState } from 'react'
import { useMatrix } from './useMatrix'
import { attachmentData } from '../matrix/attachmentData'
import type { MatrixMessage } from '../types/matrix'

/**
 * A file as an address the page can show — fetched with the session's
 * credentials, and opened first if it came encrypted. `failed` once it could
 * not be had, so that a picture that will never arrive does not say it is
 * loading forever.
 *
 * Used for attachments and for the pictures of previews that came with a
 * message, which are files of the same kind.
 */
export function useAttachmentUrl(
  file: Pick<MatrixMessage, 'fileUrl' | 'fileEncryption' | 'mimeType' | 'fileSize'>,
  size?: number,
): { url: string | null; failed: boolean } {
  const { mxcToHttp } = useMatrix()
  const [loaded, setLoaded] = useState<{ url: string } | 'failed' | null>(null)
  const ref = useRef<string | null>(null)
  const { fileUrl, fileEncryption, mimeType, fileSize } = file

  useEffect(() => {
    if (!fileUrl) return
    let cancelled = false
    attachmentData({ fileUrl, fileEncryption, mimeType, fileSize }, mxcToHttp, size)
      .then((blob) => {
        if (cancelled) return
        if (ref.current) URL.revokeObjectURL(ref.current)
        const u = URL.createObjectURL(blob)
        ref.current = u
        setLoaded({ url: u })
      })
      .catch(() => { if (!cancelled) setLoaded('failed') })
    return () => { cancelled = true }
  }, [fileUrl, fileEncryption, mimeType, fileSize, size, mxcToHttp])

  useEffect(() => () => { if (ref.current) URL.revokeObjectURL(ref.current) }, [])
  return {
    url: loaded && loaded !== 'failed' ? loaded.url : null,
    failed: loaded === 'failed',
  }
}
