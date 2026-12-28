import type { MatrixMessage } from '../types/matrix'
import { attachmentData, typeToOpen } from '../matrix/attachmentData'

/** A file's size the way people read it: `512 B`, `3.4 KB`, `1.2 MB`. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Saves an attachment, or opens it in a tab when that is safe: see `typeToOpen`. */
export async function saveAttachment(
  message: MatrixMessage,
  filename: string,
  mxcToHttp: (u: string, width?: number, height?: number) => string | null,
): Promise<void> {
  const data = await attachmentData(message, mxcToHttp)
  const openAs = typeToOpen(message.mimeType)
  const objectUrl = URL.createObjectURL(openAs ? new Blob([data], { type: openAs }) : data)

  if (openAs) {
    window.open(objectUrl, '_blank')
  } else {
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = filename
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000)
}
