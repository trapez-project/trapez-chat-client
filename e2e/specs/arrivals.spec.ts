import { expect, test, type Page } from '@playwright/test'
import { SYNAPSE, registerUser, uniqueName, type TestUser } from '../fixtures/synapse'
import { openChannel, sendMessage, signIn, timeline } from '../fixtures/app'

/**
 * What a screen reader hears when messages arrive.
 *
 * The timeline itself is silent; one polite status line says what came in.
 * Only Alice has a browser. Bob writes straight to the homeserver, which is
 * the only way to make three messages arrive close enough together to be one
 * burst, and the reason the test can say exactly what Alice should hear.
 */

async function api(user: TestUser, method: string, path: string, body: unknown) {
  const response = await fetch(`${SYNAPSE}/_matrix/client/v3${path}`, {
    method,
    headers: { Authorization: `Bearer ${user.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`)
  return (await response.json()) as Record<string, unknown>
}

let txn = 0
async function say(user: TestUser, roomId: string, body: string) {
  txn += 1
  await api(
    user,
    'PUT',
    `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/arrivals-${Date.now()}-${txn}`,
    { msgtype: 'm.text', body },
  )
}

/** The status line for the channel, not the one an open thread would add. */
function announcement(page: Page) {
  return page.locator('p.sr-only[role="status"]').first()
}

test('a screen reader hears one sentence for a message, and one for a burst', async ({ browser }) => {
  const channel = uniqueName('arrivals')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])

  const { room_id: roomId } = (await api(bob, 'POST', '/createRoom', {
    name: channel,
    preset: 'public_chat',
  })) as { room_id: string }
  await say(bob, roomId, 'written before Alice came')
  await say(bob, roomId, 'also from before')
  await api(alice, 'POST', `/join/${encodeURIComponent(roomId)}`, {})

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('also from before')).toBeVisible({ timeout: 20_000 })

    // The timeline is not a live region any more: it would read out each
    // message added to it.
    await expect(timeline(page)).toHaveAttribute('aria-live', 'off')

    // What the room opened with is history, not news.
    await page.waitForTimeout(1_500)
    await expect(announcement(page)).toHaveText('')

    await say(bob, roomId, 'lunch at noon?')
    await expect(announcement(page)).toHaveText(`${bob.username}: lunch at noon?`, {
      timeout: 20_000,
    })

    // Three at once are one sentence, not three.
    await say(bob, roomId, 'first line')
    await say(bob, roomId, 'second line')
    await say(bob, roomId, 'third line')
    await expect(timeline(page).getByText('third line')).toBeVisible({ timeout: 20_000 })
    await expect(announcement(page)).toHaveText(`3 new messages from ${bob.username}`, {
      timeout: 5_000,
    })

    // Your own message is not news to you.
    await sendMessage(page, channel, 'on my way')
    await page.waitForTimeout(1_500)
    await expect(announcement(page)).toHaveText(`3 new messages from ${bob.username}`)
  } finally {
    await context.close()
  }
})
