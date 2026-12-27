import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { SYNAPSE, matrixApi, publicRoom, registerUser, sayAs, uniqueName } from '../fixtures/synapse'
import { openChannel, signIn } from '../fixtures/app'

/**
 * Exporting a conversation.
 *
 * Seventy messages, more than the client loads when it opens a channel, so a
 * file that starts at the first one proves the export went back for the rest.
 * One of them has a thread, which the file has to keep under its message.
 */

async function exportAs(page: Page, format: 'A page to read' | 'Data for other programs'): Promise<string> {
  await page.getByRole('button', { name: 'Export history' }).click()
  const dialog = page.getByRole('dialog', { name: /Export the history of/ })
  await dialog.getByRole('radio', { name: new RegExp(format) }).check()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export' }).click()
  const file = await download
  await expect(dialog.getByRole('status')).toContainText(`Saved 70 messages as ${file.suggestedFilename()}`)
  await dialog.getByRole('button', { name: 'Close' }).click()
  return readFile((await file.path())!, 'utf8')
}

test('a conversation is exported from its first message, threads included', async ({ page }) => {
  test.setTimeout(90_000)
  const reader = await registerUser('export')
  const writer = await registerUser('exportw')
  const channel = uniqueName('export')
  const roomId = await publicRoom(writer, channel, reader)

  for (let i = 1; i <= 70; i++) await sayAs(writer, roomId, `line ${String(i).padStart(3, '0')}`)
  // A thread on the last line.
  const { chunk } = (await (
    await fetch(
      `${SYNAPSE}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
      { headers: { Authorization: `Bearer ${writer.accessToken}` } },
    )
  ).json()) as { chunk: { event_id: string }[] }
  const rootId = chunk[0].event_id
  await matrixApi(writer, 'PUT', `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/thread-${Date.now()}`, {
    msgtype: 'm.text',
    body: 'an answer in the thread',
    // As Trapez sends one: in the thread only, not also in the channel.
    'm.relates_to': { rel_type: 'm.thread', event_id: rootId, is_falling_back: false },
  })

  await signIn(page, reader)
  await openChannel(page, channel)
  await expect(page.getByRole('paragraph').filter({ hasText: 'line 070' })).toBeVisible()

  const html = await exportAs(page, 'A page to read')
  expect(html).toContain(`<h1>${channel}</h1>`)
  expect(html).toContain('line 001')
  expect(html).toContain('line 070')
  expect(html).toContain('It reaches back to the first message of the conversation.')
  expect(html).toMatch(/<section class="thread"[^>]*>.*an answer in the thread/s)

  const data = JSON.parse(await exportAs(page, 'Data for other programs')) as {
    complete: boolean
    exportedBy: string
    messages: { text: string; replies?: { text: string }[] }[]
  }
  expect(data.complete).toBe(true)
  expect(data.exportedBy).toContain(reader.userId)
  const texts = data.messages.map((m) => m.text).filter((t) => t.startsWith('line '))
  expect(texts[0]).toBe('line 001')
  expect(texts).toHaveLength(70)
  expect(data.messages.find((m) => m.text === 'line 070')?.replies?.map((r) => r.text)).toEqual(['an answer in the thread'])
})
