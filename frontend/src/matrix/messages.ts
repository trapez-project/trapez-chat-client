import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import {
  BUNDLED_PREVIEWS,
  bundledPreviewsContent,
  encryptAttachment,
  isRoomEncrypted,
  type BundledPreview,
} from '@trapez-project/matrix-core'
import { authedFetch } from './sessionWorker'
import type { MatrixMessage, UrlPreviewResult } from '../types/matrix'
import { toHtml } from '../utils/markdown'

/**
 * What a person can do to a message: send it, change it, answer it, react to
 * it, pin it, delete it.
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

type Relation = {
  rel_type?: string
  event_id?: string
  key?: string
  'm.in_reply_to'?: { event_id?: string }
}

/** The `m.relates_to` of an event, whatever shape it turned out to be. */
function relationOf(event: MatrixEvent): Relation | undefined {
  return event.getContent()?.['m.relates_to'] as Relation | undefined
}

export interface ThreadOptions {
  /** The message this is a reply to, if it is one. */
  threadRootId?: string
  /** Whether the reply should also appear in the channel. Default: it should. */
  alsoInChannel?: boolean
}

/**
 * What the message box decided about a link's preview: this one goes with
 * the message, or none does. Nothing decided — nobody asked for one — is no
 * value at all, and readers may still ask for their own.
 */
export type OutgoingPreview =
  | { url: string; result: UrlPreviewResult }
  | { url: string; removed: true }

export interface TextOptions extends ThreadOptions {
  /** The preview chosen in the message box, if anything was chosen. */
  preview?: OutgoingPreview
  /**
   * Said as something the sender does: `/me waves` arrives as "Anna waves".
   * The same message otherwise, as `m.emote`.
   */
  emote?: boolean
}

/**
 * Whether a file sent to this room must be encrypted. A room this client
 * cannot find counts as encrypted: a file encrypted for an open room costs a
 * server-side thumbnail, and the other mistake cannot be taken back.
 */
function filesEncryptedIn(client: MatrixClient, roomId: string): boolean {
  const room = client.getRoom(roomId)
  return !room || isRoomEncrypted(room)
}

/** The largest preview picture that goes along; anything bigger goes without. */
const MAX_PREVIEW_PICTURE = 1024 * 1024

/**
 * A preview's picture, made a file of the room.
 *
 * The homeserver keeps the picture it fetched with the preview in its URL
 * cache, which it clears out, and as a plain file even when the room is
 * encrypted. So a scaled copy is fetched from it and uploaded again like an
 * attachment: encrypted where attachments are, and kept like them.
 */
async function previewPicture(
  client: MatrixClient,
  roomId: string,
  mxc: string,
): Promise<Pick<BundledPreview, 'imageUrl' | 'imageEncryption' | 'imageType' | 'imageSize'>> {
  const url = client.mxcUrlToHttp(mxc, 800, 600, 'scale', false, undefined, true)
  if (!url) throw new Error('The picture has no address the browser can fetch.')
  const response = await authedFetch(url)
  if (!response.ok) throw new Error(`The server answered ${response.status}.`)
  const picture = await response.blob()
  if (picture.size > MAX_PREVIEW_PICTURE) throw new Error('The picture is too large to send along.')
  const described = { ...(picture.type ? { imageType: picture.type } : {}), imageSize: picture.size }

  if (filesEncryptedIn(client, roomId)) {
    const { data, file } = await encryptAttachment(await picture.arrayBuffer())
    const { content_uri } = (await client.uploadContent(
      new Blob([data], { type: 'application/octet-stream' }),
      { type: 'application/octet-stream', includeFilename: false },
    )) as { content_uri: string }
    return { imageEncryption: { ...file, url: content_uri }, ...described }
  }
  const { content_uri } = (await client.uploadContent(picture, {
    type: picture.type || 'application/octet-stream',
    includeFilename: false,
  })) as { content_uri: string }
  return { imageUrl: content_uri, ...described }
}

/**
 * The preview as it goes into the message. Without its picture if the
 * picture could not be had: the words are most of a preview, and a message
 * should not fail to send over a thumbnail.
 */
async function previewToSend(
  client: MatrixClient,
  roomId: string,
  { url, result }: { url: string; result: UrlPreviewResult },
): Promise<BundledPreview> {
  const preview: BundledPreview = {
    matchedUrl: url,
    ...(result.title ? { title: result.title } : {}),
    ...(result.description ? { description: result.description } : {}),
  }
  if (!result.imageUrl) return preview
  try {
    return { ...preview, ...(await previewPicture(client, roomId, result.imageUrl)) }
  } catch {
    return preview
  }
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

/**
 * Sends a text message, optionally into a thread, optionally with the link
 * preview chosen in the message box.
 *
 * A preview goes inside the message, where an encrypted room encrypts it
 * with the rest: fetched once, by the sender's server, and nobody else's
 * server needs to visit the page. A preview the sender removed goes as an
 * empty list, so that readers do not go and fetch one anyway.
 */
export async function sendText(
  client: MatrixClient,
  roomId: string,
  body: string,
  options: TextOptions = {},
): Promise<void> {
  const content = await textContent(client, roomId, body, options)
  await client.sendEvent(roomId, 'm.room.message' as never, content as never)
}

/**
 * What a text message carries: the Markdown, the HTML it renders to, the
 * preview if one was chosen, the thread if it goes into one. Shared by the
 * message sent now and the one sent later (see `scheduled.ts`).
 */
export async function textContent(
  client: MatrixClient,
  roomId: string,
  body: string,
  { threadRootId, alsoInChannel = true, preview, emote = false }: TextOptions = {},
): Promise<Record<string, unknown>> {
  const content: Record<string, unknown> = {
    msgtype: emote ? 'm.emote' : 'm.text',
    body,
    format: 'org.matrix.custom.html',
    formatted_body: toHtml(body),
  }
  if (preview) {
    content[BUNDLED_PREVIEWS] = 'removed' in preview
      ? []
      : bundledPreviewsContent([await previewToSend(client, roomId, preview)])
  }
  if (threadRootId) content['m.relates_to'] = threadRelation(threadRootId, alsoInChannel)
  return content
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

/**
 * Uploads a file and sends it as a message.
 *
 * In an encrypted room the file is encrypted before it leaves the browser.
 * The room encrypts the event, but the file is uploaded before there is an
 * event, to a media repository that serves it to anyone the server lets in —
 * including every server in the federation that fetches it for one of its
 * users. So it goes up as ciphertext, under no name, and the key travels in
 * the event, where the room's encryption covers it. Until this was done, a
 * picture sent to an encrypted conversation lay readable on the server next
 * to a message nobody else could read.
 *
 * A room this client cannot find counts as encrypted: a file encrypted for an
 * open room costs nothing but a server-side thumbnail, and the other mistake
 * cannot be taken back.
 */
export async function sendFile(
  client: MatrixClient,
  roomId: string,
  file: File,
  { threadRootId, alsoInChannel = true }: ThreadOptions = {},
): Promise<void> {
  const encrypt = filesEncryptedIn(client, roomId)
  const msgtype = msgtypeFor(file.type)
  const dimensions = msgtype === 'm.image' ? await imageDimensions(file) : undefined
  const content: Record<string, unknown> = {
    msgtype,
    body: file.name,
    info: { mimetype: file.type, size: file.size, ...dimensions },
  }
  if (encrypt) {
    const { data, file: keys } = await encryptAttachment(await file.arrayBuffer())
    const { content_uri: mxcUrl } = (await client.uploadContent(
      new Blob([data], { type: 'application/octet-stream' }),
      { type: 'application/octet-stream', includeFilename: false },
    )) as { content_uri: string }
    content.file = { ...keys, url: mxcUrl }
  } else {
    const { content_uri: mxcUrl } = (await client.uploadContent(file)) as {
      content_uri: string
    }
    content.url = mxcUrl
  }
  // Only a generic file needs its name repeated: an image, a video or a sound
  // is shown rather than listed, and the body already holds the name.
  if (msgtype === 'm.file') content.filename = file.name
  if (threadRootId) content['m.relates_to'] = threadRelation(threadRootId, alsoInChannel)
  await client.sendEvent(roomId, 'm.room.message' as never, content as never)
}

/**
 * How many pixels wide and high a picture is, for `info.w` and `info.h`: what
 * lets every reader's app draw the picture's frame at its final size before
 * the picture itself has arrived. Nothing, if the browser cannot tell — a
 * picture it cannot decode is still sent, only without them. In an encrypted
 * room they are encrypted with the rest of the message.
 */
async function imageDimensions(file: File): Promise<{ w: number; h: number } | undefined> {
  if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined
  let url: string | undefined
  try {
    url = URL.createObjectURL(file)
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      // A browser that neither loads nor refuses must not hold the message up.
      const timer = setTimeout(() => reject(new Error('The picture took too long to read.')), 2000)
      img.onload = () => {
        clearTimeout(timer)
        resolve()
      }
      img.onerror = () => {
        clearTimeout(timer)
        reject(new Error('The picture could not be read.'))
      }
      img.src = url!
    })
    return img.naturalWidth && img.naturalHeight ? { w: img.naturalWidth, h: img.naturalHeight } : undefined
  } catch {
    return undefined
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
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

// ── Reactions ────────────────────────────────────────────────────────────────

/** One emoji on one message, and everyone who sent it. */
export interface ReactionGroup {
  /** The emoji itself — a Unicode character, never a shortcode. */
  key: string
  /** How many distinct people sent it. */
  count: number
  /** Their user ids, in the order they first reacted. */
  senders: string[]
  /**
   * The id of your own reaction event, when one of these is yours.
   *
   * Taking a reaction back is redacting the event you sent, so this is the
   * whole of what the interface needs in order to offer a toggle.
   */
  mineEventId?: string
}

/**
 * Sends an `m.reaction`.
 *
 * The key is the emoji as a Unicode character. Trapez renders emoji with the
 * operating system's own font and fetches nothing from anywhere — see
 * `doc/admin-configuration.md` — and a shortcode on the wire would show up as
 * literal text in every other client.
 */
export async function sendReaction(
  client: MatrixClient,
  roomId: string,
  eventId: string,
  key: string,
): Promise<void> {
  await client.sendEvent(roomId, 'm.reaction' as never, {
    'm.relates_to': { rel_type: 'm.annotation', event_id: eventId, key },
  } as never)
}

/**
 * A vote in a poll: the answers chosen, as a reference to the poll's start.
 *
 * Sent under the unstable names Element uses, so a poll started there can be
 * voted on here and the other way round. An empty list takes the vote back:
 * the MSC counts a latest response that names no answer as no vote.
 */
export async function sendPollVote(
  client: MatrixClient,
  roomId: string,
  pollId: string,
  answers: string[],
): Promise<void> {
  await client.sendEvent(roomId, 'org.matrix.msc3381.poll.response' as never, {
    'm.relates_to': { rel_type: 'm.reference', event_id: pollId },
    'org.matrix.msc3381.poll.response': { answers },
  } as never)
}

/** Starts a poll: `content` is what `pollStartContent` writes. */
export async function sendPollStart(
  client: MatrixClient,
  roomId: string,
  content: Record<string, unknown>,
  { threadRootId, alsoInChannel = true }: { threadRootId?: string; alsoInChannel?: boolean } = {},
): Promise<void> {
  const sent = threadRootId ? { ...content, 'm.relates_to': threadRelation(threadRootId, alsoInChannel) } : content
  await client.sendEvent(roomId, 'org.matrix.msc3381.poll.start' as never, sent as never)
}

/**
 * Ends a poll. Nobody's vote counts after this.
 *
 * `text` is what a client without polls shows instead, so it says the result
 * in words.
 */
export async function sendPollEnd(
  client: MatrixClient,
  roomId: string,
  pollId: string,
  text: string,
): Promise<void> {
  await client.sendEvent(roomId, 'org.matrix.msc3381.poll.end' as never, {
    'm.relates_to': { rel_type: 'm.reference', event_id: pollId },
    'org.matrix.msc3381.poll.end': {},
    'org.matrix.msc1767.text': text,
    body: text,
  } as never)
}

/**
 * The reactions on each message of a timeline.
 *
 * Read from the events directly rather than from the SDK's aggregation, for
 * the same reason `latestEdits` does: whether the SDK has aggregated a
 * relation yet depends on timing, and the reactions are already in the array
 * being walked.
 *
 * A redacted reaction needs no special handling and gets none. The SDK strips
 * the content of a redacted event in place, so the annotation relation is
 * simply gone and the reaction stops being counted — which is exactly what
 * taking one back has to look like.
 */
export function aggregateReactions(
  events: MatrixEvent[],
  userId?: string | null,
): Record<string, ReactionGroup[]> {
  const byMessage: Record<string, ReactionGroup[]> = {}

  for (const event of events) {
    if (event.getType() !== 'm.reaction') continue
    const rel = relationOf(event)
    if (rel?.rel_type !== 'm.annotation') continue

    const target = rel.event_id
    const key = rel.key
    if (!target || !key) continue

    const groups = (byMessage[target] ??= [])
    let group = groups.find((g) => g.key === key)
    if (!group) {
      group = { key, count: 0, senders: [] }
      groups.push(group)
    }

    // One person, one reaction. Two devices — or two clicks — must not read
    // as two people agreeing.
    const sender = event.getSender() ?? ''
    if (group.senders.includes(sender)) continue
    group.senders.push(sender)
    group.count = group.senders.length
    if (userId && sender === userId) group.mineEventId = event.getId() ?? undefined
  }

  return byMessage
}

// ── Replies ──────────────────────────────────────────────────────────────────

/**
 * Sends a reply: a message that quotes the one it answers.
 *
 * A reply is **not** a thread, and the difference is the relation. A thread
 * reply carries `rel_type: 'm.thread'` and lives in the thread pane; a reply
 * carries nothing but `m.in_reply_to` and stays inline in the channel.
 * `buildMessages` tells them apart by exactly that, so a reply must not
 * acquire a `rel_type`.
 *
 * No reply fallback is sent. Matrix v1.13 deprecated the quoted `> <@user>`
 * prefix and the `<mx-reply>` block: clients are asked to stop sending them
 * and to stop rendering them. Sending one would also mean sending markup this
 * client's own sanitiser strips again on the way back in.
 */
export async function sendReply(
  client: MatrixClient,
  roomId: string,
  body: string,
  replyToEventId: string,
): Promise<void> {
  await client.sendEvent(roomId, 'm.room.message' as never, {
    msgtype: 'm.text',
    body,
    format: 'org.matrix.custom.html',
    formatted_body: toHtml(body),
    'm.relates_to': { 'm.in_reply_to': { event_id: replyToEventId } },
  } as never)
}

/**
 * Which message each reply answers: reply event id → the message it quotes.
 *
 * Thread replies are deliberately left out. One posted to the channel as well
 * carries `m.in_reply_to` as a fallback — that is the whole of how
 * `buildMessages` decides it belongs in the channel — so reading it as a
 * quote-reply would draw every such reply twice over.
 */
export function replyTargets(events: MatrixEvent[]): Record<string, string> {
  const targets: Record<string, string> = {}

  for (const event of events) {
    if (event.getType() !== 'm.room.message') continue
    const rel = relationOf(event)
    if (!rel) continue
    if (rel.rel_type === 'm.thread' || rel.rel_type === 'm.replace') continue

    const target = rel['m.in_reply_to']?.event_id
    if (target) targets[event.getId() ?? ''] = target
  }

  return targets
}

// ── Deleting ─────────────────────────────────────────────────────────────────

/**
 * Deletes a message, by redacting the event.
 *
 * This is all a client can honestly do. `agents.md` also asks that deleting a
 * file attachment remove the file itself from the media repository, and that
 * is a Synapse **Admin API** call which needs server-admin rights an ordinary
 * user does not have — so the client does not pretend to make it. Redaction
 * removes the message and the link to the file for everyone; the stored file
 * goes when an administrator or a retention rule removes it. Said plainly in
 * `doc/message-actions.md`, because a deletion that is believed to be complete
 * and is not is worse than one nobody trusts.
 */
export async function redactEvent(
  client: MatrixClient,
  roomId: string,
  eventId: string,
  reason?: string,
): Promise<void> {
  await client.redactEvent(roomId, eventId, undefined, reason ? { reason } : undefined)
}

/**
 * Whether what is left of a message is what a redaction leaves behind.
 *
 * A redacted event stays in the timeline with its content stripped, so the
 * message built from it has no body, no HTML and no file — and without this
 * it draws as an empty bubble with somebody's name and a time above it.
 *
 * A message this device cannot decrypt is empty in exactly the same way, and
 * it is not the same thing at all. Saying "message deleted" over somebody's
 * encrypted message is not a cosmetic slip: it reports an act nobody
 * performed, in a product whose case for itself is that the record can be
 * trusted. So the unreadable ones are excluded here, by name.
 */
export function isRemoved(
  message: Pick<MatrixMessage, 'body'> &
    Partial<Pick<MatrixMessage, 'formattedBody' | 'fileUrl' | 'unreadable'>>,
): boolean {
  if (message.unreadable) return false
  return !message.body && !message.formattedBody && !message.fileUrl
}

// ── What the room allows ─────────────────────────────────────────────────────

/**
 * Reading `m.room.power_levels` moved to `powerLevels.ts`, which needs no DOM
 * and is therefore usable from the call code as well. Re-exported here so
 * that everything already importing it from this module still can.
 */
import { powerLevelOf } from './powerLevels'
import type { PowerLevels } from './powerLevels'

export { powerLevelOf, roomCreators } from './powerLevels'
export type { PowerLevels } from './powerLevels'

/**
 * Whether this person may delete that message.
 *
 * Two conditions, and both matter. Sending a redaction is sending an event,
 * so a room that will not take events from you will not take your redaction
 * either — an announcement room is exactly that. And redacting somebody
 * else's message needs the room's `redact` level, where your own needs only
 * that you sent it.
 *
 * The interface asks before it draws the control. A button that is offered
 * and then refused by the server is worse than no button.
 */
export function canRedact(
  levels: PowerLevels | undefined,
  userId: string | null | undefined,
  senderId: string,
  creators: string[] = [],
): boolean {
  const mine = powerLevelOf(levels, userId, creators)
  const toSend = levels?.events?.['m.room.redaction'] ?? levels?.events_default ?? 0
  if (mine < toSend) return false
  if (userId && userId === senderId) return true
  return mine >= (levels?.redact ?? 50)
}

// ── Pinning ──────────────────────────────────────────────────────────────────

/** Whether this person may change what the room has pinned. */
export function canPin(
  levels: PowerLevels | undefined,
  userId: string | null | undefined,
  creators: string[] = [],
): boolean {
  const required =
    levels?.events?.['m.room.pinned_events'] ?? levels?.state_default ?? 50
  return powerLevelOf(levels, userId, creators) >= required
}

/**
 * The pinned messages a room's state names.
 *
 * The state event arrives from a server nobody here controls and the list is
 * handed straight to a lookup, so anything in it that is not an event id is
 * dropped rather than trusted.
 */
export function pinnedEventIds(content: Record<string, unknown> | undefined): string[] {
  const pinned = content?.pinned
  if (!Array.isArray(pinned)) return []
  return pinned.filter((id): id is string => typeof id === 'string')
}

/** The list with this message added, or taken away if it was already there. */
export function togglePinned(pinned: string[], eventId: string): string[] {
  return pinned.includes(eventId)
    ? pinned.filter((id) => id !== eventId)
    : [...pinned, eventId]
}

/**
 * Writes the pinned list back.
 *
 * `m.room.pinned_events` is one state event holding the whole list, so pinning
 * a single message is always a read-modify-write of all of them.
 */
export async function setPinnedEvents(
  client: MatrixClient,
  roomId: string,
  eventIds: string[],
): Promise<void> {
  await client.sendStateEvent(
    roomId,
    'm.room.pinned_events' as never,
    { pinned: eventIds } as never,
    '',
  )
}
