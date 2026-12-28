import { decryptAttachment } from '@trapez-project/matrix-core'
import type { MatrixMessage } from '../types/matrix'
import { authedFetch } from './sessionWorker'
import type { ThumbnailMethod } from './media'

type MxcToHttp = (mxc: string, width?: number, height?: number, method?: ThumbnailMethod) => string | null

type FileOf = Pick<MatrixMessage, 'fileUrl' | 'fileEncryption' | 'mimeType' | 'fileSize'>

/**
 * Up to this size a picture is fetched as it is, in every room: what was
 * sent is what is shown, an animated GIF moves, and the server's smaller
 * copy would save little or nothing — for a small screenshot it is often
 * larger than the file. Above it, in a room the server can read, its scaled
 * copy is shown instead, and the file itself only when somebody opens it.
 */
export const WHOLE_UP_TO = 1024 * 1024

/** Whether `attachmentData` fetches the file itself rather than a smaller copy. */
export function fetchedWhole(file: FileOf, size?: number): boolean {
  if (file.fileEncryption || !size) return true
  return file.fileSize !== undefined && file.fileSize <= WHOLE_UP_TO
}

/**
 * An attachment's contents, ready to show or save.
 *
 * A file from an encrypted room is fetched whole and opened here: the server
 * holds ciphertext, so it can neither make a thumbnail of it nor tell what it
 * is. Anything else comes through the server, as a smaller copy when `size`
 * asks for one and the file is larger than `WHOLE_UP_TO`: scaled to fit a
 * `size` square, whole and in its own shape, never cropped to it.
 *
 * The type is the one the sender gave, which is fine for an image, a video or
 * a sound — an element showing them runs nothing — and is not trusted
 * further than that: see `typeToOpen`.
 */
export async function attachmentData(
  message: FileOf,
  mxcToHttp: MxcToHttp,
  size?: number,
): Promise<Blob> {
  if (!message.fileUrl) throw new Error('This message has no file.')
  const encrypted = message.fileEncryption
  const whole = fetchedWhole(message, size)
  const url = whole ? mxcToHttp(message.fileUrl) : mxcToHttp(message.fileUrl, size, size, 'scale')
  if (!url) throw new Error('This file has no address the browser can fetch.')

  let response = await authedFetch(url)
  // The size in the message is the sender's word, and any app can write any
  // number there. The server's answer says how large the file really is:
  // larger than a picture fetched whole may be, and the body is left unread
  // and the scaled copy asked for instead.
  if (whole && !encrypted && size && Number(response.headers.get('Content-Length')) > WHOLE_UP_TO) {
    const copy = mxcToHttp(message.fileUrl, size, size, 'scale')
    if (copy) {
      void response.body?.cancel()
      response = await authedFetch(copy)
    }
  }
  if (!response.ok) throw new Error(`The server answered ${response.status}.`)
  if (!encrypted) return response.blob()

  const plain = await decryptAttachment(await response.arrayBuffer(), encrypted)
  return new Blob([plain], { type: message.mimeType ?? '' })
}

/**
 * Whether a file may open in a tab, and as what — `null` means save it.
 *
 * A tab opened on a blob address belongs to this page's origin, so what is
 * opened there must not be able to run anything. A PDF goes to the browser's
 * viewer, and any text is shown as plain text, whatever kind of text the
 * sender called it: an HTML file opened as HTML would be a page of the
 * sender's making inside this application.
 */
export function typeToOpen(mimeType: string | undefined): string | null {
  if (mimeType === 'application/pdf') return 'application/pdf'
  if (mimeType?.startsWith('text/')) return 'text/plain;charset=utf-8'
  return null
}
