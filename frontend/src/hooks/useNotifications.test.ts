import { describe, expect, it, vi } from 'vitest'
import { ASKED_ON_CALL_KEY, askOnFirstCall } from './useNotifications'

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
