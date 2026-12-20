import type { MatrixClient } from 'matrix-js-sdk'
import type { UrlPreviewResult } from '../types/matrix'
import { toHtml } from '../utils/markdown'

/**
 * Sending things.
 *
 * Every message this client sends carries both the Markdown the person typed
 * and the HTML it renders to, because a Matrix client that does not speak this
 * client's Markdown should still show something sensible.
 *
 * **Why this is still in the client.** Formatting a message goes through
 * DOMPurify, which needs a DOM, so this module cannot run in Node yet. It
 * belongs in `@trapez-project/matrix-core` with the rest, once sanitising
 * works headless.
 */

export interface ThreadOptions {
  /** The message this is a reply to, if it is one. */
  threadRootId?: string
  /** Whether the reply should also appear in the channel. Default: it should. */
  alsoInChannel?: boolean
}

/**
 * The relation that makes a message a thread reply.
 *
 * `m.in_reply_to` is a fallback for clients that do not know about threads,
 * and this client reads it as the sender's answer to "also post to channel" —
 * the only thing that decides whether `buildMessages` lets the reply through.
 * Three copies of this used to sit side by side; they agreed, but nothing made
 * them.
 */
function threadRelation(
  threadRootId: string,
  alsoInChannel: boolean,
): Record<string, unknown> {
  return {
    rel_type: 'm.thread',
    event_id: threadRootId,
    is_falling_back: false,
    ...(alsoInChannel ? { 'm.in_reply_to': { event_id: threadRootId } } : {}),
  }
}

/** Sends a text message, optionally into a thread. */
export async function sendText(
  client: MatrixClient,
  roomId: string,
  body: string,
  { threadRootId, alsoInChannel = true }: ThreadOptions = {},
): Promise<void> {
  const content: Record<string, unknown> = {
    msgtype: 'm.text',
    body,
    format: 'org.matrix.custom.html',
    formatted_body: toHtml(body),
  }
  if (threadRootId) content['m.relates_to'] = threadRelation(threadRootId, alsoInChannel)
  await client.sendEvent(roomId, 'm.room.message' as never, content as never)
}

/**
 * Replaces an earlier message.
 *
 * The event carries the new text twice: once in `m.new_content`, which clients
 * that understand edits use, and once in the plain body prefixed with `*`,
 * which is what everyone else shows. Leaving the second out would make edited
 * messages read as `* ` in older clients.
 */
export async function sendEdit(
  client: MatrixClient,
  roomId: string,
  eventId: string,
  newBody: string,
): Promise<void> {
  const newHtml = toHtml(newBody)
  await client.sendEvent(roomId, 'm.room.message' as never, {
    msgtype: 'm.text',
    body: `* ${newBody}`,
    format: 'org.matrix.custom.html',
    formatted_body: `* ${newHtml}`,
    'm.new_content': {
      msgtype: 'm.text',
      body: newBody,
      format: 'org.matrix.custom.html',
      formatted_body: newHtml,
    },
    'm.relates_to': { rel_type: 'm.replace', event_id: eventId },
  } as never)
}

/** Which kind of message a file should be sent as. */
export function msgtypeFor(mimeType: string): string {
  if (mimeType.startsWith('image/')) return 'm.image'
  if (mimeType.startsWith('video/')) return 'm.video'
  if (mimeType.startsWith('audio/')) return 'm.audio'
  return 'm.file'
}

/** Uploads a file and sends it as a message. */
export async function sendFile(
  client: MatrixClient,
  roomId: string,
  file: File,
  { threadRootId, alsoInChannel = true }: ThreadOptions = {},
): Promise<void> {
  const { content_uri: mxcUrl } = (await client.uploadContent(file)) as {
    content_uri: string
  }
  const msgtype = msgtypeFor(file.type)
  const content: Record<string, unknown> = {
    msgtype,
    body: file.name,
    url: mxcUrl,
    info: { mimetype: file.type, size: file.size },
  }
  // Only a generic file needs its name repeated: an image, a video or a sound
  // is shown rather than listed, and the body already holds the name.
  if (msgtype === 'm.file') content.filename = file.name
  if (threadRootId) content['m.relates_to'] = threadRelation(threadRootId, alsoInChannel)
  await client.sendEvent(roomId, 'm.room.message' as never, content as never)
}

/**
 * A link preview, fetched by the homeserver rather than by the browser.
 *
 * That is the point of doing it here at all: the user's address never reaches
 * the site being linked to. See doc/admin-configuration.md.
 */
export async function fetchUrlPreview(
  client: MatrixClient,
  url: string,
): Promise<UrlPreviewResult | null> {
  try {
    const preview = (await client.getUrlPreview(url, Date.now())) as Record<string, unknown>
    const title = preview['og:title'] as string | undefined
    // No title, nothing worth showing: a card with an empty heading looks
    // like a failure, and an unadorned link does not.
    if (!title) return null
    return {
      title,
      description: preview['og:description'] as string | undefined,
      imageUrl: preview['og:image'] as string | undefined,
      canonicalUrl: (preview['og:url'] as string | undefined) ?? url,
    }
  } catch {
    // The server could not reach the site, or refuses to try. Not an error
    // the person who pasted a link needs to hear about.
    return null
  }
}
