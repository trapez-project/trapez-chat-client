import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SYNAPSE, publicRoom, rawEvents, registerUser, uniqueName } from '../fixtures/synapse'
import type { TestUser } from '../fixtures/synapse'
import { createChannel, openChannel, signIn, timeline } from '../fixtures/app'

/**
 * "Send later": the message is handed to the homeserver, which sends it at
 * the time chosen (MSC4140, delayed events), whether or not a browser is
 * open then.
 *
 * What only a real Synapse can show: that it accepts the message and lists
 * it back, in the format it actually answers with; that in an encrypted
 * room it holds ciphertext only, and the text shown comes from this
 * browser's copy; that "Send now" delivers it to the others; and that a time
 * past the server's limit (31 days, `e2e/synapse-test.yaml`) is refused in
 * words that name the limit.
 */

interface Waiting {
  delay_id: string
  room_id: string
  type: string
  content: Record<string, unknown>
}

/**
 * What the homeserver holds for this account, read with its own token.
 *
 * The page lists the same account's delayed events, and Synapse allows about
 * one such request a second (`rc_delayed_event_mgmt`). Asked too often, this
 * waits as told, as the client does.
 */
async function waitingOnServer(user: TestUser): Promise<Waiting[]> {
  let response: Response
  for (let attempt = 0; ; attempt++) {
    response = await fetch(`${SYNAPSE}/_matrix/client/unstable/org.matrix.msc4140/delayed_events`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
    })
    if (response.status !== 429 || attempt >= 5) break
    const { retry_after_ms: wait } = (await response.json()) as { retry_after_ms?: number }
    await new Promise((resolve) => setTimeout(resolve, (wait ?? 1_000) + 50))
  }
  if (!response.ok) throw new Error(`delayed_events: ${response.status} ${await response.text()}`)
  const body = (await response.json()) as { scheduled?: Waiting[]; delayed_events?: Waiting[] }
  return (body.scheduled ?? body.delayed_events ?? []).filter((item) => item.type.startsWith('m.room.'))
}

async function scheduleForTomorrow(page: Page, box: ReturnType<Page['getByPlaceholder']>, text: string) {
  await box.fill(text)
  await page.getByRole('button', { name: 'Send later' }).click()
  const dialog = page.getByRole('dialog', { name: 'Send later' })
  await expect(dialog.getByRole('radio', { name: /Tomorrow morning/ })).toBeChecked()
  await dialog.getByRole('button', { name: 'Schedule' }).click()
  await expect(dialog).toBeHidden({ timeout: 20_000 })
  await expect(page.getByRole('status').filter({ hasText: 'Scheduled for' })).toBeVisible()
  await expect(box).toHaveValue('')
}

function two(n: number): string {
  return String(n).padStart(2, '0')
}

test.describe('Send later', () => {
  test('in an open channel: held by the server, listed, and sent at once on request', async ({ page }) => {
    const [anna, bob] = await Promise.all([registerUser('later'), registerUser('laterbob')])
    const channel = uniqueName('later')
    const roomId = await publicRoom(anna, channel, bob)
    await signIn(page, anna)
    await openChannel(page, channel)

    const text = uniqueName('See you on Monday')
    const box = page.getByPlaceholder(`Message #${channel}`)
    await scheduleForTomorrow(page, box, text)

    const list = page.getByRole('region', { name: 'Scheduled messages' })
    await expect(list).toContainText(text)
    await expect(timeline(page)).not.toContainText(text)

    // The server holds it, as a message, and has not sent it.
    const held = await waitingOnServer(anna)
    expect(held).toHaveLength(1)
    expect(held[0]).toMatchObject({ room_id: roomId, type: 'm.room.message', content: { body: text } })
    expect((await rawEvents(bob, roomId)).some((e) => e.content.body === text)).toBe(false)

    // Still there after a reload: the list comes from the server.
    await page.reload()
    await openChannel(page, channel)
    await expect(list).toContainText(text, { timeout: 20_000 })

    await list.getByRole('button', { name: `Send now: ${text}` }).click()
    await expect(list).toBeHidden({ timeout: 20_000 })
    await expect(timeline(page)).toContainText(text, { timeout: 20_000 })
    await expect.poll(async () => (await rawEvents(bob, roomId)).some((e) => e.content.body === text)).toBe(true)
    expect(await waitingOnServer(anna)).toEqual([])
  })

  test('in an encrypted channel: the server holds ciphertext, the text is this browser’s copy', async ({ page }) => {
    const anna = await registerUser('latersecret')
    const channel = uniqueName('secret')
    await signIn(page, anna)
    await createChannel(page, channel)

    const text = uniqueName('Quarterly figures')
    const box = page.getByPlaceholder(`Message #${channel}`)
    await box.fill(text)
    await page.getByRole('button', { name: 'Send later' }).click()
    await expect(page.getByRole('dialog', { name: 'Send later' })).toContainText('Somebody who joins before it is sent cannot read it')
    await page.getByRole('dialog', { name: 'Send later' }).getByRole('button', { name: 'Schedule' }).click()

    const list = page.getByRole('region', { name: 'Scheduled messages' })
    await expect(list).toContainText(text, { timeout: 20_000 })

    // On the server: encrypted, and nothing of the text.
    const held = await waitingOnServer(anna)
    expect(held).toHaveLength(1)
    expect(held[0].type).toBe('m.room.encrypted')
    expect(JSON.stringify(held[0].content)).not.toContain(text)

    // A reload reads the list from the server and the text from the copy.
    await page.reload()
    await openChannel(page, channel)
    await expect(list).toContainText(text, { timeout: 20_000 })

    // Taken back to change: out of the server, into the box.
    await list.getByRole('button', { name: `Edit: ${text}` }).click()
    await expect(box).toHaveValue(text)
    await expect(list).toBeHidden()
    expect(await waitingOnServer(anna)).toEqual([])
  })

  test('deleted after asking, and a time past the server’s limit refused with the limit named', async ({ page }) => {
    const anna = await registerUser('laterlimit')
    const channel = uniqueName('limit')
    await publicRoom(anna, channel)
    await signIn(page, anna)
    await openChannel(page, channel)
    const box = page.getByPlaceholder(`Message #${channel}`)

    // 33 days ahead, where the server allows 31: a day to spare, so the hour
    // the clocks change cannot bring it back inside.
    await box.fill('Far too early to say')
    await page.getByRole('button', { name: 'Send later' }).click()
    const dialog = page.getByRole('dialog', { name: 'Send later' })
    await dialog.getByRole('radio', { name: 'Another time' }).check()
    const far = new Date(Date.now() + 33 * 24 * 60 * 60 * 1000)
    await dialog.getByLabel(/Date and time/).fill(
      `${String(far.getFullYear())}-${two(far.getMonth() + 1)}-${two(far.getDate())}T08:00`,
    )
    await dialog.getByRole('button', { name: 'Schedule' }).click()
    await expect(dialog.getByRole('alert')).toHaveText(
      'This server holds a message for at most 31 days. Choose an earlier time.',
    )
    await page.keyboard.press('Escape')
    await expect(box).toHaveValue('Far too early to say')

    const text = uniqueName('Never mind')
    await scheduleForTomorrow(page, box, text)
    const list = page.getByRole('region', { name: 'Scheduled messages' })
    await list.getByRole('button', { name: `Delete: ${text}` }).click()
    await expect(list).toContainText('Delete it? It will not be sent.')
    await list.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(list).toBeHidden({ timeout: 20_000 })
    expect(await waitingOnServer(anna)).toEqual([])
  })
})
