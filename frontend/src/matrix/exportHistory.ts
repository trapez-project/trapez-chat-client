import type { MatrixClient, Room } from 'matrix-js-sdk'
import type { MatrixMessage } from '../types/matrix'
import { sanitizeHtml } from '../utils/markdown'
import { buildMessages, buildThreadMessages, hasOlderMessages } from './timeline'

/**
 * A conversation's history as a file: a page to read, or data for another
 * program.
 *
 * What goes in is exactly what the person exporting can read on screen, from
 * the first message the server will give them — in an encrypted room, in
 * plain text. That is a choice made with open eyes: anything a browser shows
 * can be copied or photographed, and an export adds no way of reading that
 * the person did not already have. What the file does is make the copy
 * honest: it says who made it, when, and whether it reaches back to the
 * beginning.
 *
 * Pictures and files are listed by name and not included. They sit behind
 * the homeserver's authentication, so a link would not open from the file,
 * and embedding them would turn a text export into an archive of everything
 * anybody ever attached.
 */

export type ExportFormat = 'html' | 'json'

export interface ExportedMessage {
  id: string
  sender: string
  senderName: string
  /** ISO 8601, in UTC. */
  sentAt: string
  /** The Matrix message type: `m.text`, `m.emote`, `m.image` … */
  type: string
  text: string
  /** The message's own formatting, sanitised again on the way out. */
  html?: string
  /**
   * `encrypted`: the file at `url` is ciphertext, and its key stays in the
   * conversation. The export does not carry keys.
   */
  file?: { name: string; mimeType?: string; size?: number; url?: string; encrypted?: true }
  /** The message reached this device encrypted and could not be read. */
  unreadable?: true
  /**
   * Not a message but a call's ring: the sender started a call here. Only
   * the fact, not what the person exporting did with it — an export is a
   * record of the channel, not of one reader's afternoon.
   */
  call?: { video: boolean }
  /**
   * A poll: its answers, and how the voting stood when the export was made.
   * The counts are left out of a poll that shows its results only once it
   * has ended, and has not: an export is no way round what the poll's
   * author chose to keep back.
   */
  poll?: {
    question: string
    answers: { text: string; votes?: number }[]
    voters: number
    ended: boolean
  }
  /** Answers in the message's thread, oldest first. */
  replies?: ExportedMessage[]
}

export interface HistoryExport {
  format: 'chat.trapez.export'
  version: 1
  exportedAt: string
  exportedBy: string
  room: { id: string; name: string; topic?: string; encrypted: boolean }
  /** Whether the history reaches back to the room's first message. */
  complete: boolean
  messages: ExportedMessage[]
}

export interface RoomFacts {
  id: string
  name: string
  topic?: string
  encrypted: boolean
}

function exported(message: MatrixMessage, replies?: MatrixMessage[]): ExportedMessage {
  const out: ExportedMessage = {
    id: message.eventId,
    sender: message.sender,
    senderName: message.senderDisplayName,
    sentAt: new Date(message.timestamp).toISOString(),
    type: message.msgtype,
    text: message.unreadable ? '' : message.body,
  }
  if (message.formattedBody && !message.unreadable) out.html = sanitizeHtml(message.formattedBody)
  if (message.fileName || message.fileUrl) {
    out.file = {
      name: message.fileName ?? message.body,
      ...(message.mimeType ? { mimeType: message.mimeType } : {}),
      ...(message.fileSize !== undefined ? { size: message.fileSize } : {}),
      ...(message.fileUrl ? { url: message.fileUrl } : {}),
      ...(message.fileEncryption ? { encrypted: true as const } : {}),
    }
  }
  if (message.unreadable) out.unreadable = true
  if (message.call) out.call = { video: message.call.video }
  if (message.poll) {
    const { poll } = message
    const counted = poll.disclosed || poll.ended
    out.poll = {
      question: poll.question,
      answers: poll.answers.map((answer) => (counted ? { text: answer.text, votes: answer.votes } : { text: answer.text })),
      voters: poll.voters,
      ended: poll.ended,
    }
  }
  if (replies && replies.length > 0) out.replies = replies.map((reply) => exported(reply))
  return out
}

/**
 * The export as data. `threads` holds each thread's replies by the id of the
 * message that started it; a message without an entry has none.
 */
export function buildExport(
  room: RoomFacts,
  messages: MatrixMessage[],
  threads: Map<string, MatrixMessage[]>,
  { exportedBy, now, complete }: { exportedBy: string; now: Date; complete: boolean },
): HistoryExport {
  return {
    format: 'chat.trapez.export',
    version: 1,
    exportedAt: now.toISOString(),
    exportedBy,
    room: { id: room.id, name: room.name, ...(room.topic ? { topic: room.topic } : {}), encrypted: room.encrypted },
    complete,
    messages: messages.map((message) => exported(message, threads.get(message.eventId))),
  }
}

export function exportToJson(data: HistoryExport): string {
  return JSON.stringify(data, null, 2)
}

function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const FILE_KINDS: Record<string, string> = {
  'm.image': 'Picture',
  'm.video': 'Video',
  'm.audio': 'Audio',
  'm.file': 'File',
}

function bodyHtml(message: ExportedMessage): string {
  if (message.unreadable) {
    return '<p class="unreadable">This message could not be read on the device that made this export.</p>'
  }
  if (message.call) {
    return `<p class="file">${message.call.video ? 'Started a video call' : 'Started a call'}</p>`
  }
  if (message.poll) {
    const { poll } = message
    const votes = (n: number) => `${n} ${n === 1 ? 'vote' : 'votes'}`
    const answers = poll.answers
      .map((answer) => `<li>${escape(answer.text)}${answer.votes !== undefined ? `: ${votes(answer.votes)}` : ''}</li>`)
      .join('')
    const state = poll.ended
      ? `Ended. ${votes(poll.voters)}.`
      : `Still open when this export was made. ${votes(poll.voters)} so far.`
    return `<p class="file">Poll: ${escape(poll.question)}</p><ul>${answers}</ul><p class="file">${state}</p>`
  }
  if (message.file && FILE_KINDS[message.type]) {
    const size = message.file.size !== undefined ? `, ${sizeOf(message.file.size)}` : ''
    return `<p class="file">${FILE_KINDS[message.type]}: ${escape(message.file.name)}${size}</p>`
  }
  const content = message.html ?? `<p>${escape(message.text).replace(/\n/g, '<br>')}</p>`
  return message.type === 'm.emote' ? `<div class="emote">${escape(message.senderName)} ${content}</div>` : content
}

/** How dates and times are written. Fixed in tests; the device's own otherwise. */
export interface Clock {
  locale?: string
  timeZone?: string
}

function messageHtml(message: ExportedMessage, clock: Clock): string {
  const sent = new Date(message.sentAt)
  const time = new Intl.DateTimeFormat(clock.locale, { hour: '2-digit', minute: '2-digit', timeZone: clock.timeZone }).format(sent)
  const replies = message.replies
    ? `<section class="thread" aria-label="Thread: ${message.replies.length} ${message.replies.length === 1 ? 'reply' : 'replies'}">${message.replies
        .map((reply) => messageHtml(reply, clock))
        .join('')}</section>`
    : ''
  return (
    `<article id="${escape(message.id)}">` +
    `<p class="meta"><strong>${escape(message.senderName)}</strong> <span class="who">${escape(message.sender)}</span> ` +
    `<time datetime="${escape(message.sentAt)}">${escape(time)}</time></p>` +
    `<div class="body">${bodyHtml(message)}</div>${replies}</article>`
  )
}

const STYLE = `
body{font:16px/1.5 system-ui,sans-serif;color:#111;background:#fff;max-width:48rem;margin:0 auto;padding:1.5rem}
header{border-bottom:2px solid #111;margin-bottom:1rem}
h1{font-size:1.5rem;margin:0 0 .25rem}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.1rem 1rem;margin:.75rem 0}
dt{color:#444}dd{margin:0}
.note{background:#f4f4f5;border-left:4px solid #6d28d9;padding:.5rem .75rem}
h2{font-size:.95rem;color:#444;border-bottom:1px solid #ccc;margin:1.5rem 0 .5rem}
article{margin:.75rem 0}
.meta{margin:0}.who,time{color:#555;font-size:.85rem}
.body p{margin:.1rem 0}
.thread{margin:.5rem 0 0 1.25rem;padding-left:.75rem;border-left:3px solid #ccc}
.unreadable,.file{color:#444;font-style:italic}
pre,code{font-family:ui-monospace,monospace;font-size:.9em}
pre{background:#f6f8fa;padding:.5rem;overflow-x:auto}
blockquote{border-left:3px solid #ccc;margin:.25rem 0;padding-left:.6rem;color:#444}
`

/**
 * The export as a page that opens in any browser, on its own.
 *
 * Self-contained, and locked down by its own content security policy: no
 * script runs and nothing is fetched when it is opened, so a message that
 * slipped some markup past two sanitisers still could not do anything, and
 * opening the file does not tell any server that somebody is reading it.
 */
export function exportToHtml(data: HistoryExport, clock: Clock = {}): string {
  const day = new Intl.DateTimeFormat(clock.locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: clock.timeZone,
  })
  const when = new Intl.DateTimeFormat(clock.locale, { dateStyle: 'long', timeStyle: 'short', timeZone: clock.timeZone })

  let lastDay = ''
  const body = data.messages
    .map((message) => {
      const thisDay = day.format(new Date(message.sentAt))
      const heading = thisDay !== lastDay ? `<h2>${escape(thisDay)}</h2>` : ''
      lastDay = thisDay
      return heading + messageHtml(message, clock)
    })
    .join('\n')

  const count = data.messages.length
  const completeness = data.complete
    ? 'It reaches back to the first message of the conversation.'
    : 'It does not reach back to the first message: the server gave no older messages than the first one below.'
  const encrypted = data.room.encrypted
    ? '<p class="note">The conversation is encrypted. This file holds it in plain text: keep it as carefully as the conversation itself.</p>'
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(data.room.name)}: exported from Trapez</title>
<style>${STYLE}</style>
</head>
<body>
<header>
<h1>${escape(data.room.name)}</h1>
${data.room.topic ? `<p>${escape(data.room.topic)}</p>` : ''}
<dl>
<dt>Exported by</dt><dd>${escape(data.exportedBy)}</dd>
<dt>Exported on</dt><dd><time datetime="${escape(data.exportedAt)}">${escape(when.format(new Date(data.exportedAt)))}</time></dd>
<dt>Messages</dt><dd>${count}</dd>
</dl>
<p>This is a copy of what ${escape(data.exportedBy)} could read in this conversation. ${completeness} Pictures and files are listed by name and are not part of this file.</p>
${encrypted}
</header>
<main>
${body || '<p>There are no messages in this conversation.</p>'}
</main>
</body>
</html>
`
}

/** `trapez-release-planning-2026-12-27.html`, or `trapez-conversation-…` for a name with no letters. */
export function exportFileName(roomName: string, now: Date, format: ExportFormat): string {
  const slug =
    roomName
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'conversation'
  return `trapez-${slug}-${now.toISOString().slice(0, 10)}.${format}`
}

/**
 * Fetches the room's history back to its first message, one page at a time,
 * saying after each page how many messages there are so far.
 *
 * Returns whether the start was reached. It may not be: the server can stop
 * handing out older events (history visibility, a retention policy), and a
 * page that brings nothing new ends the loop instead of asking for ever.
 */
export async function loadWholeHistory(
  client: MatrixClient,
  room: Room,
  onProgress: (messages: number) => void,
  { limit = 100, maxPages = 1000 }: { limit?: number; maxPages?: number } = {},
): Promise<boolean> {
  for (let page = 0; page < maxPages && hasOlderMessages(room); page++) {
    const before = room.getLiveTimeline().getEvents().length
    await client.scrollback(room, limit)
    onProgress(buildMessages(room).length)
    if (room.getLiveTimeline().getEvents().length === before) break
  }
  return !hasOlderMessages(room)
}

/** The room's messages and every thread's replies, as they stand now. */
export function collectMessages(room: Room): { messages: MatrixMessage[]; threads: Map<string, MatrixMessage[]> } {
  const messages = buildMessages(room)
  const threads = new Map<string, MatrixMessage[]>()
  for (const message of messages) {
    if (message.replyCount > 0) threads.set(message.eventId, buildThreadMessages(room, message.eventId))
  }
  return { messages, threads }
}
