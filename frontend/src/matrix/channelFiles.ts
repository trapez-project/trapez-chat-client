import type { MatrixClient, Room } from 'matrix-js-sdk'
import type { MatrixMessage } from '../types/matrix'
import { collectMessages } from './exportHistory'
import { buildMessages, buildThreadMessages, hasOlderMessages, type OlderMessages } from './timeline'

/** What a file is, as far as choosing among them goes. */
export type FileKind = 'image' | 'video' | 'audio' | 'file'

const KINDS: Record<string, FileKind> = {
  'm.image': 'image',
  'm.video': 'video',
  'm.audio': 'audio',
  'm.file': 'file',
}

export interface ChannelFile {
  message: MatrixMessage
  kind: FileKind
  /** The first message of the thread it was posted in; absent in the channel itself. */
  threadRootId?: string
}

export interface ChannelFiles {
  /** Newest first. */
  files: ChannelFile[]
  /**
   * Messages this device could not decrypt. Any of them may be a file, and a
   * file among them cannot be listed: the list says so rather than looking
   * complete.
   */
  unreadable: number
}

/**
 * Every file in a conversation, as far as it is loaded: the channel and its
 * threads, newest first.
 *
 * A deleted file has lost its content with the deletion and is not listed. A
 * message that is in a thread and also in the channel is listed once.
 */
export function channelFiles(
  messages: readonly MatrixMessage[],
  threads: ReadonlyMap<string, readonly MatrixMessage[]>,
): ChannelFiles {
  const seen = new Set<string>()
  const files: ChannelFile[] = []
  let unreadable = 0
  const take = (message: MatrixMessage, threadRootId?: string): void => {
    if (seen.has(message.eventId)) return
    seen.add(message.eventId)
    if (message.unreadable) {
      unreadable += 1
      return
    }
    const kind = KINDS[message.msgtype]
    if (!kind || !message.fileUrl) return
    files.push(threadRootId ? { message, kind, threadRootId } : { message, kind })
  }
  for (const message of messages) take(message)
  for (const [rootId, replies] of threads) for (const reply of replies) take(reply, rootId)
  files.sort((a, b) => b.message.timestamp - a.message.timestamp)
  return { files, unreadable }
}

/** The files of a room as it is loaded now. */
export function roomFiles(room: Room): ChannelFiles {
  const { messages, threads } = collectMessages(room)
  return channelFiles(messages, threads)
}

/** The files of the channel's messages as built, and of the threads under them. */
export function filesWithThreads(room: Room, channel: readonly MatrixMessage[]): ChannelFiles {
  const threads = new Map<string, MatrixMessage[]>()
  for (const message of channel) {
    if (message.replyCount > 0) threads.set(message.eventId, buildThreadMessages(room, message.eventId))
  }
  return channelFiles(channel, threads)
}

/**
 * Fetches older history until it holds at least one file more than now.
 *
 * Stops at the start of the conversation, when a page brings nothing new (the
 * server can stop handing out older events), or after `maxPages` pages, so
 * that a long conversation with few files is searched a stretch at a time
 * rather than all at once behind one press.
 */
export async function loadHistoryUntilMoreFiles(
  client: MatrixClient,
  room: Room,
  { limit = 100, maxPages = 10 }: { limit?: number; maxPages?: number } = {},
): Promise<OlderMessages> {
  const before = roomFiles(room).files.length
  for (let page = 0; page < maxPages && hasOlderMessages(room); page++) {
    const events = room.getLiveTimeline().getEvents().length
    await client.scrollback(room, limit)
    if (roomFiles(room).files.length > before) break
    if (room.getLiveTimeline().getEvents().length === events) break
  }
  return { messages: buildMessages(room), reachedStart: !hasOlderMessages(room) }
}

/** Only the files of one kind, or all of them. */
export function filesOfKind(files: readonly ChannelFile[], kind: FileKind | 'all'): ChannelFile[] {
  return kind === 'all' ? [...files] : files.filter((file) => file.kind === kind)
}
