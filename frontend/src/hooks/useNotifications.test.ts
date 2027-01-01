import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeEvent, fakeMessage } from '@trapez-project/matrix-core/test'
import { ASKED_ON_CALL_KEY, askOnFirstCall, isAnnounced, whenReadable } from './useNotifications'

/**
 * The first call asks whether Trapez may raise notifications.
 *
 * A call ringing in a tab nobody is looking at is only heard through one, and
 * until now the only place that asked was the menu for message
 * notifications — which somebody who only wants to be rung never opens.
 */

function store(entries: Record<string, string> = {}) {
  const items = new Map(Object.entries(entries))
  return {
    get: (key: string) => items.get(key) ?? null,
    set: (key: string, value: string) => { items.set(key, value) },
    items,
  }
}

function browser(permission: NotificationPermission, answer: NotificationPermission = 'granted') {
  return { permission, requestPermission: vi.fn(() => Promise.resolve(answer)) }
}

describe('isAnnounced', () => {
  const me = { userId: '@alice:example.org' }
  const note = { type: 'm.room.message', roomId: '!note:example.org', sender: me.userId, content: { body: 'milk' } }
  const reminder = {
    ...note,
    content: { body: 'Reminder', 'chat.trapez.reminder': { room_id: '!r:example.org', event_id: '$e' } },
  }

  it('announces a reminder, though it comes in one’s own name', () => {
    expect(isAnnounced(note, { me, openRoomId: null, mode: 'all' })).toBe(false)
    expect(isAnnounced(reminder, { me, openRoomId: null, mode: 'all' })).toBe(true)
    expect(isAnnounced(reminder, { me, openRoomId: null, mode: 'mentions' })).toBe(true)
  })

  it('does not where notifications are off, or it is already being looked at', () => {
    expect(isAnnounced(reminder, { me, openRoomId: null, mode: 'none' })).toBe(false)
    expect(isAnnounced(reminder, { me, openRoomId: note.roomId, focused: true, mode: 'all' })).toBe(false)
    expect(isAnnounced(reminder, { me, openRoomId: note.roomId, focused: false, mode: 'all' })).toBe(true)
  })

  it('gives nobody else’s message the exception', () => {
    const theirs = { ...reminder, sender: '@bob:example.org' }
    expect(isAnnounced(theirs, { me, openRoomId: null, mode: 'mentions' })).toBe(false)
  })
})

describe('askOnFirstCall', () => {
  it('asks the first time, and hands back the answer', async () => {
    const notification = browser('default', 'granted')
    const asked = askOnFirstCall(store(), notification)

    expect(notification.requestPermission).toHaveBeenCalledOnce()
    expect(await asked).toBe('granted')
  })

  it('asks once per browser, whatever the answer was', () => {
    // Somebody who closed the question without choosing has answered too.
    // Browsers start refusing on a site's behalf when it keeps asking.
    const remembered = store()
    const notification = browser('default', 'default')

    askOnFirstCall(remembered, notification)
    askOnFirstCall(remembered, notification)

    expect(notification.requestPermission).toHaveBeenCalledOnce()
    expect(remembered.items.get(ASKED_ON_CALL_KEY)).toBe('yes')
  })

  it('does not ask a browser that already said yes', () => {
    const notification = browser('granted')
    expect(askOnFirstCall(store(), notification)).toBeNull()
    expect(notification.requestPermission).not.toHaveBeenCalled()
  })

  it('does not ask a browser that already said no', () => {
    // Asking again does nothing anyway: once refused, only the browser's own
    // settings can change it.
    const notification = browser('denied')
    expect(askOnFirstCall(store(), notification)).toBeNull()
    expect(notification.requestPermission).not.toHaveBeenCalled()
  })

  it('does not ask on a browser where an earlier call already did', () => {
    const notification = browser('default')
    expect(askOnFirstCall(store({ [ASKED_ON_CALL_KEY]: 'yes' }), notification)).toBeNull()
    expect(notification.requestPermission).not.toHaveBeenCalled()
  })

  it('has nothing to ask where the browser offers no notifications', () => {
    // An iPhone outside a home-screen app, for one.
    expect(askOnFirstCall(store(), undefined)).toBeNull()
  })
})

/**
 * A message is announced once it can be read, or once it is clear it cannot.
 *
 * A room key travels apart from the message it opens and sometimes arrives a
 * moment after it. Announced at the first failed attempt, the message would
 * say "New message from Anna" — and the readable version a moment later would
 * be a second offer of something already announced.
 */
describe('whenReadable', () => {
  const room = 'the room'

  function undecryptable(id: string) {
    return fakeEvent({
      id,
      type: 'm.room.message',
      content: { msgtype: 'm.bad.encrypted', body: '** Unable to decrypt: no key **' },
    })
  }

  function setup() {
    vi.useFakeTimers()
    const announced: { id: string | undefined; body: unknown; room: string }[] = []
    const readable = whenReadable<string>((event, inRoom) => {
      announced.push({ id: event.getId(), body: event.getContent().body, room: inRoom })
    }, 5_000)
    return { announced, readable }
  }

  afterEach(() => {
    vi.useRealTimers()
  })

  it('passes a readable message on at once', () => {
    const { announced, readable } = setup()
    readable.offer(fakeMessage('hello', { id: '$1' }), room)
    expect(announced).toEqual([{ id: '$1', body: 'hello', room }])
  })

  it('waits for the engine, rather than announcing ciphertext', () => {
    const { announced, readable } = setup()
    readable.offer(fakeEvent({ id: '$1', type: 'm.room.encrypted', content: { ciphertext: 'AwgA' } }), room)
    vi.advanceTimersByTime(60_000)
    expect(announced).toEqual([])
  })

  it('announces the readable message when its key arrives in time', () => {
    const { announced, readable } = setup()
    readable.offer(undecryptable('$1'), room)
    vi.advanceTimersByTime(2_000)
    expect(announced).toEqual([])

    readable.offer(fakeMessage('the cellar key', { id: '$1' }), room)
    vi.advanceTimersByTime(60_000)
    expect(announced).toEqual([{ id: '$1', body: 'the cellar key', room }])
  })

  it('announces a message that stays unreadable, once, when the wait is over', () => {
    const { announced, readable } = setup()
    readable.offer(undecryptable('$1'), room)
    // The SDK may report the same failure more than once.
    readable.offer(undecryptable('$1'), room)
    vi.advanceTimersByTime(4_999)
    expect(announced).toEqual([])

    vi.advanceTimersByTime(1)
    expect(announced.map((a) => a.id)).toEqual(['$1'])
  })

  it('announces nothing after signing out', () => {
    const { announced, readable } = setup()
    readable.offer(undecryptable('$1'), room)
    readable.dispose()
    vi.advanceTimersByTime(60_000)
    expect(announced).toEqual([])
  })
})
