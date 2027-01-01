import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SYNAPSE, directRoomWith, publicRoom, rawEvents, registerUser, sayAs, uniqueName } from '../fixtures/synapse'
import type { TestUser } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * "Remind me about this message": a message to one's own note to self, held
 * by the homeserver until its time.
 *
 * What only a real Synapse can show: that a reminder can be set when there is
 * no note to self yet, that the server holds ciphertext, and that when it
 * sends it the person is told, though it comes in their own name: an unread
 * mark and a desktop notification. The server is asked to send it early, by
 * the request a second device would make; waiting an hour tests Synapse.
 */

const DELAYED = `${SYNAPSE}/_matrix/client/unstable/org.matrix.msc4140/delayed_events`

interface Held { delay_id: string; room_id: string; type: string; content: unknown }

/** Synapse allows about one such request a second; asked too often, this waits as told. */
async function delayed(user: TestUser, path = '', body?: unknown): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${DELAYED}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${user.accessToken}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (response.ok) return response.json()
    if (response.status !== 429 || attempt >= 8) throw new Error(`delayed_events: ${response.status} ${await response.text()}`)
    const { retry_after_ms: wait } = (await response.json()) as { retry_after_ms?: number }
    await new Promise((resolve) => setTimeout(resolve, (wait ?? 1_000) + 50))
  }
}

async function held(user: TestUser): Promise<Held[]> {
  const answer = (await delayed(user)) as { scheduled?: Held[]; delayed_events?: Held[] }
  return (answer.scheduled ?? answer.delayed_events ?? []).filter((item) => item.type.startsWith('m.room.'))
}

/** Notifications switched on, and recorded instead of raised (see `notifications.spec.ts`). */
async function recordNotifications(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('trapez.notifications.mode', 'mentions')
    const shown: { title: string; body?: string }[] = []
    Object.assign(window, { __shown: shown })
    class StandIn {
      static permission = 'granted'
      static requestPermission = async () => 'granted'
      onclick: (() => void) | null = null
      constructor(title: string, options?: { body?: string }) { shown.push({ title, body: options?.body }) }
      close(): void {}
    }
    Object.defineProperty(window, 'Notification', { value: StandIn, configurable: true, writable: true })
  })
}

test.describe('Reminders', () => {
  test.describe.configure({ timeout: 120_000 })

  test('set from a message, held encrypted, noticed when it comes, and leads back', async ({ page }) => {
    const [anna, bob] = await Promise.all([registerUser('remind'), registerUser('remindbob')])
    const channel = uniqueName('remind')
    const roomId = await publicRoom(anna, channel, bob)
    await recordNotifications(page)
    await signIn(page, anna)
    await openChannel(page, channel)
    const text = uniqueName('The contract needs an answer')
    await sayAs(bob, roomId, text)

    const message = timeline(page).locator('[id^="message-"]').filter({ hasText: text })
    await message.hover()
    await message.getByRole('button', { name: 'Remind me about this message' }).click()
    const dialog = page.getByRole('dialog', { name: 'Remind me' })
    await dialog.getByRole('radio', { name: /In an hour/ }).check()
    await dialog.getByRole('button', { name: 'Set reminder' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })
    await expect(page.getByRole('status').filter({ hasText: 'Reminder set for' })).toBeVisible()

    // Made for it, encrypted, and nothing in it yet. The channel has no trace.
    const note = await directRoomWith(anna, anna.userId)
    const waiting = await held(anna)
    expect(waiting).toHaveLength(1)
    expect(waiting[0]).toMatchObject({ room_id: note, type: 'm.room.encrypted' })
    expect(JSON.stringify(waiting)).not.toContain('contract')
    expect(JSON.stringify(waiting)).not.toContain('chat.trapez.reminder')
    expect((await rawEvents(bob, roomId)).filter((e) => e.type === 'm.room.message').map((e) => e.content.body)).toEqual([text])

    // Listed where it will arrive, without a way to edit it.
    await page.getByRole('button', { name: 'Note to self', exact: true }).click()
    const list = page.getByRole('region', { name: 'Scheduled messages' })
    await expect(list).toContainText(text, { timeout: 20_000 })
    await expect(list.getByRole('button', { name: /^Edit/ })).toHaveCount(0)

    // It comes while the channel is open.
    await openChannel(page, channel)
    await delayed(anna, `/${encodeURIComponent(waiting[0].delay_id)}`, { action: 'send' })
    const entry = page.getByRole('button', { name: /^Note to self ?, 1 unread message$/ })
    await expect(entry).toBeVisible({ timeout: 30_000 })
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shown: unknown[] }).__shown))
      .toEqual([{ title: 'Note to self', body: expect.stringContaining(text) }])

    await entry.click()
    await expect(timeline(page)).toContainText(text)
    await timeline(page).getByRole('link', { name: 'Go to the message' }).click()
    await expect(page.getByPlaceholder(`Message #${channel}`)).toBeVisible({ timeout: 20_000 })
    await expect(message).toBeVisible()
    await expect(page.getByRole('button', { name: 'Note to self', exact: true })).toBeVisible()
  })
})
