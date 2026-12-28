import { decryptAttachment } from '@trapez-project/matrix-core'
import type { MatrixMessage } from '../types/matrix'
import { authedFetch } from './sessionWorker'

type MxcToHttp = (mxc: string, width?: number, height?: number) => string | null

/**
 * An attachment's contents, ready to show or save.
 *
 * A file from an encrypted room is fetched whole and opened here: the server
 * holds ciphertext, so it can neither make a thumbnail of it nor tell what it
 * is. Anything else comes through the server as before, as a thumbnail when
 * `size` asks for one.
 *
 * The type is the one the sender gave, which is fine for an image, a video or
 * a sound — an element showing them runs nothing — and is not trusted
 * further than that: see `typeToOpen`.
 */
export async function attachmentData(
  message: Pick<MatrixMessage, 'fileUrl' | 'fileEncryption' | 'mimeType'>,
  mxcToHttp: MxcToHttp,
  size?: number,
): Promise<Blob> {
  if (!message.fileUrl) throw new Error('This message has no file.')
  const encrypted = message.fileEncryption
  const url = encrypted || !size ? mxcToHttp(message.fileUrl) : mxcToHttp(message.fileUrl, size, size)
  if (!url) throw new Error('This file has no address the browser can fetch.')

  const response = await authedFetch(url)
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
