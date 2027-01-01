// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { forgetCopies, readCopies, withCopies, writeCopies } from './scheduledCopies'
import type { ScheduledMessage } from './scheduled'

const ME = '@anna:example.org'
const ROOM = '!room:example.org'

function waiting(overrides: Partial<ScheduledMessage>): ScheduledMessage {
  return { delayId: 'a', roomId: ROOM, sendAt: 100, body: null, encrypted: true, ...overrides }
}

/** A Storage of its own, as the browser's would be. */
function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() { return items.size },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => { items.delete(key) },
    setItem: (key, value) => { items.set(key, String(value)) },
  }
}

let storage: Storage
beforeEach(() => {
  storage = memoryStorage()
})

describe('the copies kept in this browser', () => {
  it('are kept per account, and deleted on signing out', () => {
    writeCopies(ME, { a: { roomId: ROOM, body: 'Monday', sendAt: 100 } }, storage)
    expect(readCopies(ME, storage)).toEqual({ a: { roomId: ROOM, body: 'Monday', sendAt: 100 } })
    expect(readCopies('@bob:example.org', storage)).toEqual({})

    forgetCopies(ME, storage)
    expect(readCopies(ME, storage)).toEqual({})
    expect(storage.length).toBe(0)
  })

  it('leave nothing behind when there are none', () => {
    writeCopies(ME, { a: { roomId: ROOM, body: 'x', sendAt: 1 } }, storage)
    writeCopies(ME, {}, storage)
    expect(storage.length).toBe(0)
  })

  it('survive a damaged entry by ignoring it', () => {
    storage.setItem(`trapez.scheduled.v1:${ME}`, JSON.stringify({ a: { roomId: ROOM }, b: { roomId: ROOM, body: 'ok', sendAt: 1 } }))
    expect(Object.keys(readCopies(ME, storage))).toEqual(['b'])
    storage.setItem(`trapez.scheduled.v1:${ME}`, 'not json')
    expect(readCopies(ME, storage)).toEqual({})
  })
})

describe('withCopies', () => {
  it('puts the kept text on an encrypted message, and leaves out one without a copy', () => {
    const { list, keep } = withCopies(
      [waiting({ delayId: 'mine' }), waiting({ delayId: 'a call, or another device' })],
      { mine: { roomId: ROOM, body: 'Monday at eight', sendAt: 100 } },
    )
    expect(list).toEqual([waiting({ delayId: 'mine', body: 'Monday at eight' })])
    expect(Object.keys(keep)).toEqual(['mine'])
  })

  it('shows an open room’s message from the server, copy or not', () => {
    const { list } = withCopies([waiting({ encrypted: false, body: 'from the server' })], {})
    expect(list[0].body).toBe('from the server')
  })

  it('drops the copy of a message the server no longer lists', () => {
    const { keep } = withCopies([], { gone: { roomId: ROOM, body: 'sent already', sendAt: 1 } })
    expect(keep).toEqual({})
  })

  it('keeps a copy written a moment ago, which a list read just before could not show', () => {
    const now = 1_000_000
    const { list, keep } = withCopies([], { fresh: { roomId: ROOM, body: 'just now', sendAt: 9e9, savedAt: now - 5_000 } }, now)
    expect(Object.keys(keep)).toEqual(['fresh'])
    expect(list.map((m) => m.body)).toEqual(['just now'])
    expect(withCopies([], { stale: { roomId: ROOM, body: 'x', sendAt: 9e9, savedAt: now - 10 * 60_000 } }, now).keep).toEqual({})
  })

  it('drops a new copy once its time has come and the server no longer lists it: it was sent', () => {
    const now = 1_000_000
    const sent = { roomId: ROOM, body: 'in a minute', sendAt: now - 2_000, savedAt: now - 62_000 }
    expect(withCopies([], { sent }, now)).toEqual({ list: [], keep: {} })
  })

  it('lists the soonest first', () => {
    const { list } = withCopies(
      [waiting({ delayId: 'late', sendAt: 300, body: 'b', encrypted: false }), waiting({ delayId: 'soon', sendAt: 100, body: 'a', encrypted: false })],
      {},
    )
    expect(list.map((m) => m.delayId)).toEqual(['soon', 'late'])
  })
})
