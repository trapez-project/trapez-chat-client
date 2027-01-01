// @vitest-environment jsdom
// A DOM, because the content is built by `textContent`, which renders
// Markdown to HTML through DOMPurify (see messages.test.ts).
import { describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  canSchedule,
  cancelScheduled,
  delayLimit,
  listScheduled,
  rateLimitWait,
  scheduleContent,
  sendScheduledNow,
} from './scheduled'
import { textContent } from './messages'

const ROOM = '!room:example.org'

function aClient(overrides: Record<string, unknown> = {}) {
  return {
    _unstable_sendDelayedEvent: vi.fn().mockResolvedValue({ delay_id: 'syd_1' }),
    _unstable_getDelayedEvents: vi.fn().mockResolvedValue({ scheduled: [] }),
    _unstable_cancelScheduledDelayedEvent: vi.fn().mockResolvedValue({}),
    _unstable_sendScheduledDelayedEvent: vi.fn().mockResolvedValue({}),
    doesServerSupportUnstableFeature: vi.fn().mockResolvedValue(true),
    getRoom: vi.fn().mockReturnValue(null),
    ...overrides,
  } as unknown as MatrixClient
}

describe('canSchedule', () => {
  it('asks the server for delayed events', async () => {
    const client = aClient()
    expect(await canSchedule(client)).toBe(true)
    expect(client.doesServerSupportUnstableFeature).toHaveBeenCalledWith('org.matrix.msc4140')
  })

  it('says no when the server cannot be asked', async () => {
    const client = aClient({ doesServerSupportUnstableFeature: vi.fn().mockRejectedValue(new Error('offline')) })
    expect(await canSchedule(client)).toBe(false)
  })
})

describe('scheduleContent', () => {
  it('hands the server the same message as sending it now, and the wait until its time', async () => {
    const client = aClient()
    const now = Date.UTC(2026, 11, 27, 18, 0)
    const sendAt = Date.UTC(2026, 11, 28, 7, 0)
    const id = await scheduleContent(client, ROOM, await textContent(client, ROOM, 'a **bold** plan'), sendAt, now)

    expect(id).toBe('syd_1')
    const [roomId, delay, threadId, type, content] = vi.mocked(client._unstable_sendDelayedEvent).mock.calls[0]
    expect(roomId).toBe(ROOM)
    expect(delay).toBe(13 * 60 * 60 * 1000)
    expect(threadId).toBeNull()
    expect(type).toBe('m.room.message')
    expect(content).toMatchObject({ msgtype: 'm.text', body: 'a **bold** plan' })
    expect((content as { formatted_body: string }).formatted_body).toContain('<strong>bold</strong>')
  })

  it('never asks for a wait below zero', async () => {
    const client = aClient()
    await scheduleContent(client, ROOM, { body: 'late' }, 1_000, 5_000)
    expect(vi.mocked(client._unstable_sendDelayedEvent).mock.calls[0][1]).toBe(0)
  })
})

describe('listScheduled', () => {
  it('reads the current format and works out when each one goes', async () => {
    const client = aClient({
      _unstable_getDelayedEvents: vi.fn().mockResolvedValue({
        scheduled: [
          { delay_id: 'a', room_id: ROOM, type: 'm.room.message', content: { body: 'Monday' }, delay: 60_000, running_since: 1_000 },
        ],
      }),
    })
    expect(await listScheduled(client)).toEqual([
      { delayId: 'a', roomId: ROOM, sendAt: 61_000, body: 'Monday', encrypted: false },
    ])
  })

  it('reads the older format Synapse 1.167 answers with', async () => {
    const client = aClient({
      _unstable_getDelayedEvents: vi.fn().mockResolvedValue({
        delayed_events: [
          { delay_id: 'a', room_id: ROOM, type: 'm.room.message', content: { body: 'Monday' }, delay_ms: 60_000, delayed_since_ts: 1_000 },
        ],
      }),
    })
    expect((await listScheduled(client))[0]).toMatchObject({ delayId: 'a', sendAt: 61_000, body: 'Monday' })
  })

  it('leaves out state, such as a call that will say it was left, and anything not a message', async () => {
    const client = aClient({
      _unstable_getDelayedEvents: vi.fn().mockResolvedValue({
        scheduled: [
          { delay_id: 'call', room_id: ROOM, type: 'org.matrix.msc3401.call.member', state_key: '_@a:b_DEV', content: {}, delay: 1, running_since: 1 },
          { delay_id: 'other', room_id: ROOM, type: 'm.reaction', content: {}, delay: 1, running_since: 1 },
          { delay_id: 'secret', room_id: ROOM, type: 'm.room.encrypted', content: { ciphertext: 'x' }, delay: 1, running_since: 1 },
        ],
      }),
    })
    expect(await listScheduled(client)).toEqual([
      { delayId: 'secret', roomId: ROOM, sendAt: 2, body: null, encrypted: true },
    ])
  })

  it('follows the pages to the end', async () => {
    const pages = vi.fn()
      .mockResolvedValueOnce({ scheduled: [{ delay_id: 'a', room_id: ROOM, type: 'm.room.message', content: { body: '1' }, delay: 1, running_since: 1 }], next_batch: 'p2' })
      .mockResolvedValueOnce({ scheduled: [{ delay_id: 'b', room_id: ROOM, type: 'm.room.message', content: { body: '2' }, delay: 1, running_since: 1 }] })
    const client = aClient({ _unstable_getDelayedEvents: pages })
    expect((await listScheduled(client)).map((m) => m.delayId)).toEqual(['a', 'b'])
    expect(pages).toHaveBeenLastCalledWith(undefined, undefined, 'p2')
  })
})

describe('cancelling and sending at once', () => {
  it('asks the server, by the id it gave', async () => {
    const client = aClient()
    await cancelScheduled(client, 'a')
    await sendScheduledNow(client, 'b')
    expect(client._unstable_cancelScheduledDelayedEvent).toHaveBeenCalledWith('a')
    expect(client._unstable_sendScheduledDelayedEvent).toHaveBeenCalledWith('b')
  })
})

describe('rateLimitWait', () => {
  it('waits as long as the server says', () => {
    expect(rateLimitWait({ httpStatus: 429, data: { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 607 } })).toBe(607)
  })

  it('waits a second when the server does not say, and never more than ten', () => {
    expect(rateLimitWait({ httpStatus: 429, data: {} })).toBe(1_000)
    expect(rateLimitWait({ httpStatus: 429, data: { retry_after_ms: 3_600_000 } })).toBe(10_000)
  })

  it('is not about any other failure', () => {
    expect(rateLimitWait({ httpStatus: 500 })).toBeNull()
    expect(rateLimitWait(new Error('offline'))).toBeNull()
    expect(rateLimitWait(null)).toBeNull()
  })
})

describe('delayLimit', () => {
  it('reads the limit out of Synapse 1.167’s sentence', () => {
    const error = {
      errcode: 'ORG.MATRIX.MSC4140_DELAY_TOO_LARGE',
      data: {
        errcode: 'ORG.MATRIX.MSC4140_DELAY_TOO_LARGE',
        error: 'The requested delay (691200000ms) exceeds the allowed maximum (86400000ms)',
      },
    }
    expect(delayLimit(error)).toBe(86_400_000)
  })

  it('reads the limit from the current proposal’s field', () => {
    expect(delayLimit({ errcode: 'M_MAX_DELAY_EXCEEDED', data: { max_delay: 604_800_000 } })).toBe(604_800_000)
  })

  it('says "too far" without a number when the server gave none', () => {
    expect(delayLimit({ errcode: 'M_MAX_DELAY_EXCEEDED', data: {} })).toBe(0)
  })

  it('is nothing to do with any other error', () => {
    expect(delayLimit({ errcode: 'M_FORBIDDEN' })).toBeNull()
    expect(delayLimit(new Error('offline'))).toBeNull()
    expect(delayLimit(null)).toBeNull()
  })
})
