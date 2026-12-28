import type { MatrixClient } from 'matrix-js-sdk'
import { mxcToHttp } from '@trapez-project/matrix-core'

/**
 * How a smaller copy of a picture is cut to size.
 *
 * `crop` fills the box and cuts off what sticks out: right for an avatar or a
 * square preview picture. `scale` fits the whole picture into the box and
 * keeps its shape: right for a picture somebody sent, which is meant to be
 * seen whole.
 */
export type ThumbnailMethod = 'crop' | 'scale'

/**
 * The address of a file on the homeserver, or of a smaller copy of it when
 * both sizes are given. Through the authenticated media endpoints, like
 * every file this client fetches.
 *
 * Synapse ships with a fixed set of copies (`dynamic_thumbnails: false`):
 * two crops, 32 and 96 pixels square, and scaled copies up to 800×600. A
 * crop larger than 96 does not exist, so asking for one returns the 96-pixel
 * square — which is what a picture in a message used to be shown as.
 */
export function mediaUrl(
  client: MatrixClient,
  mxcUrl: string,
  width?: number,
  height?: number,
  method: ThumbnailMethod = 'crop',
): string | null {
  if (method === 'crop' || !width || !height) return mxcToHttp(client, mxcUrl, width, height)
  return client.mxcUrlToHttp(mxcUrl, width, height, 'scale', false, undefined, true) ?? null
}
