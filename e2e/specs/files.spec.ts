import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { SYNAPSE, matrixApi, publicRoom, registerUser, sayAs, uniqueName, type TestUser } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * The files of a channel in one list: what is loaded first, then further back
 * on request, with a way to the message each one came with.
 *
 * Bob writes straight to the server, which is how the oldest file ends up
 * behind more messages than a fresh sign-in loads.
 */

let sent = 0

async function share(
  user: TestUser,
  roomId: string,
  name: string,
  mimetype: string,
  msgtype: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const bytes = Buffer.from(`the contents of ${name}`)
  const stored = await fetch(`${SYNAPSE}/_matrix/media/v3/upload?filename=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${user.accessToken}`, 'Content-Type': mimetype },
    body: bytes,
  })
  const { content_uri: url } = (await stored.json()) as { content_uri: string }
  sent += 1
  const { event_id: eventId } = (await matrixApi(
    user,
    'PUT',
    `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/files-${Date.now()}-${sent}`,
    { msgtype, body: name, filename: name, url, info: { mimetype, size: bytes.length }, ...extra },
  )) as { event_id: string }
  return eventId
}

test('every file of a channel in one list, further back on request, and the way to each', async ({ browser }) => {
  test.setTimeout(180_000)
  const channel = uniqueName('files')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  const roomId = await publicRoom(bob, channel, alice)

  // The oldest file, then more talk than a fresh sign-in loads.
  await share(bob, roomId, 'contract.pdf', 'application/pdf', 'm.file')
  for (let i = 1; i <= 40; i++) await sayAs(bob, roomId, `Message number ${i}`)
  await share(bob, roomId, 'whiteboard.png', 'image/png', 'm.image')
  await sayAs(bob, roomId, 'The logs from last night')
  const { chunk } = (await matrixApi(bob, 'GET', `/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`)) as {
    chunk: { event_id: string }[]
  }
  const root = chunk[0].event_id
  await share(bob, roomId, 'logs.zip', 'application/zip', 'm.file', {
    'm.relates_to': { rel_type: 'm.thread', event_id: root, is_falling_back: true, 'm.in_reply_to': { event_id: root } },
  })

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('The logs from last night')).toBeVisible({ timeout: 20_000 })

    await page.getByRole('button', { name: 'Files in this conversation' }).click()
    const dialog = page.getByRole('dialog', { name: `Files in ${channel}` })
    const files = dialog.getByRole('list')
    await expect(files.getByRole('listitem')).toHaveCount(2)
    await expect(files.getByRole('listitem').first()).toContainText('logs.zip')
    await expect(files.getByRole('listitem').first()).toContainText('in a thread')
    await expect(files.getByRole('listitem').nth(1)).toContainText('whiteboard.png')

    const { violations } = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])

    // One kind at a time.
    await dialog.getByText('Pictures (1)').click()
    await expect(files.getByRole('listitem')).toHaveCount(1)
    await dialog.getByText('All (2)').click()

    // Further back, until the next file.
    await dialog.getByRole('button', { name: 'Look further back' }).click()
    await expect(dialog.getByRole('status')).toHaveText('1 more file found.', { timeout: 30_000 })
    await expect(files.getByRole('listitem').last()).toContainText('contract.pdf')

    // A file is saved from the list as it is from the message.
    const download = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Download logs.zip' }).click()
    expect((await download).suggestedFilename()).toBe('logs.zip')

    // And the list leads to the message it came with.
    await dialog.getByRole('button', { name: 'Show in the conversation: contract.pdf' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(timeline(page).getByRole('button', { name: /contract\.pdf/ })).toBeInViewport()

    await page.getByRole('button', { name: 'Files in this conversation' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Show in the thread: logs.zip' }).click()
    await expect(page.getByRole('complementary', { name: 'Thread' }).getByText('logs.zip')).toBeVisible()
  } finally {
    await context.close()
  }
})
