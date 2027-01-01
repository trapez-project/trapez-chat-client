import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { matrixApi, publicRoom, registerUser, uniqueName } from '../fixtures/synapse'
import { createChannel, openChannel, sendMessage, signIn } from '../fixtures/app'

/**
 * Desktop notifications, and muting a channel.
 *
 * The notifications are a section of the profile dialog; muting is the bell
 * beside the name in a conversation's header. Both used to share one panel
 * behind a bell at the top of the channel list.
 *
 * The browser's own notification API is replaced before the page loads. Two
 * reasons, both deliberate:
 *
 * 1. Chromium only exposes it in a secure context, and the test stack runs
 *    over plain HTTP between containers. Without a stand-in, the feature
 *    would report itself unsupported and nothing here would be tested.
 * 2. A real notification cannot be read back from the page. The stand-in
 *    records every request for permission and every notification raised,
 *    which is exactly the two things worth asserting: that permission is
 *    asked for **only** when somebody asks for notifications, and that a
 *    message in a room nobody is looking at produces one.
 */
interface NotificationProbe {
  __permissionAsks: number
  __notificationsShown: { title: string; body?: string }[]
}

async function stubTheNotificationApi(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shown: { title: string; body?: string }[] = []
    const window_ = window as unknown as NotificationProbe
    window_.__permissionAsks = 0
    window_.__notificationsShown = shown

    class Stand_in {
      static permission: string = 'default'
      static async requestPermission(): Promise<string> {
        window_.__permissionAsks += 1
        Stand_in.permission = 'granted'
        return 'granted'
      }
      onclick: (() => void) | null = null
      constructor(title: string, options?: { body?: string }) {
        shown.push({ title, body: options?.body })
      }
      close(): void {}
    }

    Object.defineProperty(window, 'Notification', {
      value: Stand_in,
      configurable: true,
      writable: true,
    })
  })
}

const asks = (page: Page) =>
  page.evaluate(() => (window as unknown as NotificationProbe).__permissionAsks)

const shown = (page: Page) =>
  page.evaluate(() => (window as unknown as NotificationProbe).__notificationsShown)

/** The desktop notifications, in the profile dialog. */
async function openNotificationSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Profile Settings' }).click()
  await expect(page.getByRole('dialog', { name: 'Profile Settings' })
    .getByRole('heading', { name: 'Desktop notifications' })).toBeVisible()
}

test.describe('Desktop notifications', () => {
  test('the browser is asked only when somebody asks for notifications', async ({ page }) => {
    const user = await registerUser('notify')
    await stubTheNotificationApi(page)

    await signIn(page, user)

    // The rule that matters. A prompt on load is the reason browsers now bury
    // this feature, and the answer to a question nobody asked is "block".
    expect(await asks(page)).toBe(0)

    await openNotificationSettings(page)
    expect(await asks(page)).toBe(0)

    await page.getByRole('button', { name: 'Notify me about every message' }).click()

    expect(await asks(page)).toBe(1)
    await expect(page.getByText('You are notified about every message.')).toBeVisible()
  })

  test('a message in a channel nobody is looking at raises one', async ({ browser }) => {
    const [anna, bob] = await Promise.all([registerUser('anna'), registerUser('bob')])
    const elsewhere = uniqueName('quiet')
    const busy = uniqueName('busy')

    const annaContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const annaPage = await annaContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await stubTheNotificationApi(bobPage)
      await signIn(bobPage, bob)

      // Bob is reading something else entirely.
      await createChannel(bobPage, elsewhere)
      await openNotificationSettings(bobPage)
      await bobPage.getByRole('button', { name: 'Notify me about every message' }).click()
      await expect(bobPage.getByText('You are notified about every message.')).toBeVisible()
      await bobPage.keyboard.press('Escape')

      await signIn(annaPage, anna)
      await createChannel(annaPage, busy)
      await annaPage.getByRole('button', { name: 'Invite user to channel' }).click()
      await annaPage.getByPlaceholder('alice  or  @alice:example.org').fill(bob.username)
      await annaPage.getByRole('button', { name: 'Send invite' }).click()
      await expect(annaPage.getByText('Invitation sent!')).toBeVisible({ timeout: 20_000 })

      // Bob is joined, but has not opened it — the channel is in his sidebar
      // and not on his screen.
      await expect(bobPage.getByRole('button', { name: new RegExp(busy) }).first())
        .toBeVisible({ timeout: 30_000 })

      await sendMessage(annaPage, busy, 'the lift is stuck again')

      await expect
        .poll(async () => (await shown(bobPage)).map((n) => n.title), { timeout: 20_000 })
        .toContain(busy)

      const notification = (await shown(bobPage)).find((n) => n.title === busy)
      expect(notification?.body).toContain('the lift is stuck again')
    } finally {
      await annaContext.close()
      await bobContext.close()
    }
  })

  test('a message in an encrypted conversation is announced with its text', async ({ browser }) => {
    // The notification is raised by this browser from the message it
    // decrypted, so encryption costs it nothing. Two encryption engines start
    // here, which is what the time is for.
    test.setTimeout(180_000)

    const [anna, bob] = await Promise.all([registerUser('encanna'), registerUser('encbob')])
    const elsewhere = uniqueName('quiet')

    const annaContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const annaPage = await annaContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await stubTheNotificationApi(bobPage)
      await signIn(bobPage, bob)
      await createChannel(bobPage, elsewhere)
      await openNotificationSettings(bobPage)
      await bobPage.getByRole('button', { name: 'Notify me about every message' }).click()
      await expect(bobPage.getByText('You are notified about every message.')).toBeVisible()
      await bobPage.keyboard.press('Escape')

      await signIn(annaPage, anna)
      await annaPage.getByRole('button', { name: 'New direct message', exact: true }).click()
      await annaPage.getByPlaceholder('alice  or  alice, karl').fill(bob.username)
      await annaPage.getByRole('button', { name: 'Start conversation' }).click()
      const box = annaPage.getByPlaceholder(/^Message #/)
      await expect(box).toBeVisible({ timeout: 20_000 })
      const roomName = (await box.getAttribute('placeholder'))!.replace('Message #', '')
      await expect(annaPage.getByRole('button', { name: 'Encryption: Encrypted' }))
        .toBeVisible({ timeout: 30_000 })

      // Bob is in the conversation, and still reading his own channel.
      await expect(bobPage.getByRole('button', { name: new RegExp(anna.username) }).first())
        .toBeVisible({ timeout: 30_000 })

      const secret = 'the cellar key is under the third flowerpot'
      await sendMessage(annaPage, roomName, secret)

      await expect
        .poll(async () => (await shown(bobPage)).map((n) => n.body), { timeout: 60_000 })
        .toContain(secret)
    } finally {
      await annaContext.close()
      await bobContext.close()
    }
  })

  test('muting a channel holds after a reload', async ({ page }) => {
    const user = await registerUser('muter')
    const channel = uniqueName('mute')
    await stubTheNotificationApi(page)

    await signIn(page, user)
    await createChannel(page, channel)

    // The bell beside the channel's name, which can only be about this one.
    await page.getByRole('button', { name: 'Mute this channel' }).click()
    await expect(page.getByRole('button', { name: 'Unmute this channel' })).toBeVisible()
    // The channel list says so too, in words as well as with the bell.
    // Chromium puts a space before the comma: the word is in a span of its
    // own, positioned off screen, and it counts as a separate block.
    await expect(page.getByRole('button', { name: new RegExp(`${channel}\\s*, muted`) })).toBeVisible()

    // Muting is a push rule on the account, not a note in this browser, so it
    // has to survive a reload — and would hold on another device too.
    await page.reload()
    await openChannel(page, channel)

    await expect(page.getByRole('button', { name: 'Unmute this channel' }))
      .toBeVisible({ timeout: 20_000 })
  })

  test('a channel muted on another device goes quiet here without a reload', async ({ page }) => {
    const user = await registerUser('muteelse')
    const channel = uniqueName('elsewhere')
    const roomId = await publicRoom(user, channel)
    await signIn(page, user)
    await openChannel(page, channel)
    await expect(page.getByRole('button', { name: 'Mute this channel' })).toBeVisible()

    const rule = `/pushrules/global/room/${encodeURIComponent(roomId)}`
    await matrixApi(user, 'PUT', rule, { actions: [] })
    await expect(page.getByRole('button', { name: 'Unmute this channel' })).toBeVisible({ timeout: 20_000 })

    await matrixApi(user, 'DELETE', rule)
    await expect(page.getByRole('button', { name: 'Mute this channel' })).toBeVisible({ timeout: 20_000 })
  })

  for (const device of [
    { name: 'a phone', width: 390, height: 844 },
    { name: 'a laptop', width: 1280, height: 800 },
  ]) {
    test(`a mute the server refuses is taken back and said, on ${device.name}`, async ({ page, context }) => {
      await page.setViewportSize({ width: device.width, height: device.height })
      const user = await registerUser('mutefail')
      const channel = uniqueName('refused')
      await publicRoom(user, channel)

      // On the context, because the request leaves through the service worker.
      let refused = 0
      await context.route(/\/pushrules\/global\/room\//, async (route) => {
        if (route.request().method() !== 'PUT') return route.fallback()
        refused += 1
        await route.fulfill({ status: 500, json: { errcode: 'M_UNKNOWN', error: 'refused' } })
      })

      await signIn(page, user)
      await openChannel(page, channel)
      await page.getByRole('button', { name: 'Mute this channel' }).click()

      const message = page.getByRole('alert').filter({ hasText: 'Could not mute.' })
      await expect(message).toBeVisible({ timeout: 20_000 })
      await expect(page.getByRole('button', { name: 'Mute this channel' })).toBeVisible()
      expect(refused).toBeGreaterThan(0)

      // All of it on screen, and nothing drawn over any corner of it.
      const covered = await message.evaluate((element) => {
        const box = element.getBoundingClientRect()
        return [
          [box.left + 8, box.top + 4], [box.right - 8, box.top + 4],
          [box.left + 8, box.bottom - 4], [box.right - 8, box.bottom - 4],
        ].filter(([x, y]) => document.elementFromPoint(x, y) !== element)
      })
      expect(covered).toEqual([])
    })
  }
})
