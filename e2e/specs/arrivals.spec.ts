import { expect, test, type Page } from '@playwright/test'
import { publicRoom, registerUser, sayAs, uniqueName } from '../fixtures/synapse'
import { openChannel, sendMessage, signIn, timeline } from '../fixtures/app'

/**
 * What a screen reader hears when messages arrive.
 *
 * The timeline itself is silent; one polite status line says what came in.
 * Only Alice has a browser. Bob writes straight to the homeserver, which is
 * the only way to make three messages arrive close enough together to be one
 * burst, and the reason the test can say exactly what Alice should hear.
 */

/** The status line for the channel, not the one an open thread would add. */
function announcement(page: Page) {
  return page.locator('p.sr-only[role="status"]').first()
}

test('a screen reader hears one sentence for a message, and one for a burst', async ({ browser }) => {
  const channel = uniqueName('arrivals')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])

  const roomId = await publicRoom(bob, channel, alice)
  await sayAs(bob, roomId, 'written before Alice signed in')
  await sayAs(bob, roomId, 'also from before')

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

    await sayAs(bob, roomId, 'lunch at noon?')
    await expect(announcement(page)).toHaveText(`${bob.username}: lunch at noon?`, {
      timeout: 20_000,
    })

    // Three at once are one sentence, not three.
    await sayAs(bob, roomId, 'first line')
    await sayAs(bob, roomId, 'second line')
    await sayAs(bob, roomId, 'third line')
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

test('Ctrl+K and Enter put the focus on the first of the messages just announced', async ({ browser }) => {
  const channel = uniqueName('arrivals-go')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])

  const roomId = await publicRoom(bob, channel, alice)
  await sayAs(bob, roomId, 'from before')

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('from before')).toBeVisible({ timeout: 20_000 })
    await page.waitForTimeout(1_500)

    await sayAs(bob, roomId, 'the first of two')
    await sayAs(bob, roomId, 'the second of two')
    await expect(announcement(page)).toHaveText(`2 new messages from ${bob.username}`, {
      timeout: 20_000,
    })

    // The summary says they came; this goes to where they start.
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('option').first()).toHaveText('Go to the first of the 2 new messages')
    await page.keyboard.press('Enter')

    await expect(page.getByRole('dialog', { name: 'Quick access' })).toBeHidden()
    const focused = page.locator(':focus')
    await expect(focused).toHaveAttribute('id', /^message-/)
    await expect(focused).toContainText('the first of two')
  } finally {
    await context.close()
  }
})
