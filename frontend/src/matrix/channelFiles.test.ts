import { describe, expect, it } from 'vitest'
import type { MatrixClient, Room } from 'matrix-js-sdk'
import { fakeEvent, fakeMessage, fakeRoom } from '@trapez-project/matrix-core/test'
import type { MatrixMessage } from '../types/matrix'
import { channelFiles, filesOfKind, filesWithThreads, loadHistoryUntilMoreFiles } from './channelFiles'

const message = (overrides: Partial<MatrixMessage>): MatrixMessage => ({
  eventId: '$text',
  roomId: '!room:example.org',
  sender: '@anna:example.org',
  senderDisplayName: 'Anna',
  body: 'hello',
  msgtype: 'm.text',
  timestamp: 1,
  replyCount: 0,
  ...overrides,
})

const file = (eventId: string, msgtype: string, timestamp: number, extra: Partial<MatrixMessage> = {}) =>
  message({ eventId, msgtype, timestamp, body: `${eventId}.bin`, fileName: `${eventId}.bin`, fileUrl: `mxc://example.org/${eventId}`, ...extra })

describe('channelFiles', () => {
  it('lists the files of the channel and its threads, newest first, and nothing else', () => {
    const { files } = channelFiles(
      [message({ eventId: '$hello' }), file('$plan', 'm.file', 10), file('$photo', 'm.image', 30)],
      new Map([['$plan', [file('$clip', 'm.video', 20, { threadRootEventId: '$plan' }), message({ eventId: '$ok' })]]]),
    )
    expect(files.map((f) => [f.message.eventId, f.kind, f.threadRootId])).toEqual([
      ['$photo', 'image', undefined],
      ['$clip', 'video', '$plan'],
      ['$plan', 'file', undefined],
    ])
  })

  it('lists a message that is in a thread and in the channel once', () => {
    const both = file('$both', 'm.audio', 5, { threadRootEventId: '$root' })
    const { files } = channelFiles([both], new Map([['$root', [both]]]))
    expect(files).toHaveLength(1)
    expect(files[0].threadRootId).toBeUndefined()
  })

  it('leaves out a deleted file, which has nothing left to open', () => {
    const { files } = channelFiles([file('$gone', 'm.file', 5, { fileUrl: undefined })], new Map())
    expect(files).toEqual([])
  })

  it('counts the messages it could not open, any of which may be a file', () => {
    const { files, unreadable } = channelFiles(
      [message({ eventId: '$sealed', msgtype: 'm.bad.encrypted', unreadable: 'no-key' }), file('$open', 'm.file', 5)],
      new Map(),
    )
    expect(files).toHaveLength(1)
    expect(unreadable).toBe(1)
  })
})

describe('filesWithThreads', () => {
  it('looks into the thread under a message that has replies', () => {
    const reply = fakeEvent({
      id: '$scan',
      type: 'm.room.message',
      content: {
        msgtype: 'm.image',
        body: 'scan.png',
        url: 'mxc://example.org/scan',
        'm.relates_to': { rel_type: 'm.thread', event_id: '$root' },
      },
    })
    const room = fakeRoom({ events: [fakeMessage('the root', { id: '$root' }), reply] })
    const { files } = filesWithThreads(room, [message({ eventId: '$root', replyCount: 1 })])
    expect(files.map((f) => [f.message.eventId, f.threadRootId])).toEqual([['$scan', '$root']])
  })
})

describe('filesOfKind', () => {
  const { files } = channelFiles([file('$a', 'm.image', 3), file('$b', 'm.file', 2), file('$c', 'm.image', 1)], new Map())

  it('keeps only the kind asked for', () => {
    expect(filesOfKind(files, 'image').map((f) => f.message.eventId)).toEqual(['$a', '$c'])
  })

  it('keeps everything for all', () => {
    expect(filesOfKind(files, 'all')).toHaveLength(3)
  })
})

/** A room whose server hands out `pages`, newest page first, as scrollback does. */
function paginatingRoom(pages: ReturnType<typeof fakeMessage>[][], live: ReturnType<typeof fakeMessage>[] = []) {
  const left = [...pages]
  let events = [...live]
  const room = {
    ...fakeRoom(),
    oldState: { paginationToken: 'first-token' as string | null },
    getLiveTimeline: () => ({ getEvents: () => events }),
  } as unknown as Room
  let asked = 0
  const client = {
    scrollback: () => {
      asked += 1
      const page = left.shift()
      if (page) events = [...page, ...events]
      if (!left.length) (room as unknown as { oldState: { paginationToken: string | null } }).oldState.paginationToken = null
      return Promise.resolve(room)
    },
  } as unknown as MatrixClient
  return { room, client, pages: () => asked }
}

const fileEvent = (name: string) =>
  fakeMessage(name, { content: { msgtype: 'm.file', body: name, url: `mxc://example.org/${name}` } })

describe('loadHistoryUntilMoreFiles', () => {
  it('goes back page by page until a file more turns up, and no further', async () => {
    const { room, client, pages } = paginatingRoom([
      [fakeMessage('just talk')],
      [fileEvent('plan.pdf')],
      [fileEvent('older.pdf')],
    ])
    const { reachedStart } = await loadHistoryUntilMoreFiles(client, room)
    expect(pages()).toBe(2)
    expect(reachedStart).toBe(false)
  })

  it('says so when it reached the start without finding one', async () => {
    const { room, client } = paginatingRoom([[fakeMessage('only talk')]])
    expect((await loadHistoryUntilMoreFiles(client, room)).reachedStart).toBe(true)
  })

  it('gives up after so many pages, to be asked again', async () => {
    const { room, client, pages } = paginatingRoom(Array.from({ length: 5 }, (_, i) => [fakeMessage(`talk ${i}`)]))
    const { reachedStart } = await loadHistoryUntilMoreFiles(client, room, { maxPages: 3 })
    expect(pages()).toBe(3)
    expect(reachedStart).toBe(false)
  })
})
