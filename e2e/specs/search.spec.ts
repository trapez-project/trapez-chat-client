import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import { createChannel, openChannel, sendMessage, signIn } from '../fixtures/app'

/**
 * Finding something that was said.
 *
 * The search runs on the homeserver, which is the only way to reach a message
 * that is no longer in the client's memory. That makes this a test of two
 * things at once — the panel, and the fact that Synapse really does index
 * what Trapez sends it. A unit test can check neither.
 *
 * Every channel here is created unencrypted, deliberately and the way a
 * person would have to: a homeserver cannot index what it cannot read, so
 * this is a test of the half of the product where searching is possible at
 * all. What the other half does instead is `encrypted-rooms.spec.ts`.
 */
test.describe('Search', () => {
  test('finds a message, filters it, and opens where it was said', async ({ page }) => {
    const user = await registerUser('searcher')
    const channel = uniqueName('search')
    // A word that cannot appear anywhere else on the homeserver, so a hit is
    // this test's hit and not another worker's.
    const needle = uniqueName('xylophone').replace(/_/g, '')

    await signIn(page, user)
    await createChannel(page, channel, { encrypted: false })
    await sendMessage(page, channel, `the ${needle} arrives on Tuesday`)
    await sendMessage(page, channel, 'and nothing else of interest')

    await page.getByRole('button', { name: 'Search messages' }).click()
    const dialog = page.getByRole('dialog', { name: 'Message search' })
    await expect(dialog).toBeVisible()

    await dialog.getByLabel('Search messages').fill(needle)
    await dialog.getByRole('button', { name: 'Search' }).click()

    const hit = dialog.getByText(`the ${needle} arrives on Tuesday`)
    await expect(hit).toBeVisible({ timeout: 20_000 })
    // The other message is not a match, so it is not in the results.
    await expect(dialog.getByText('and nothing else of interest')).toHaveCount(0)

    // Clicking a result takes you to the conversation it came from.
    await hit.click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByPlaceholder(`Message #${channel}`)).toBeVisible()
  })

  test('says nothing matched rather than showing an empty box', async ({ page }) => {
    const user = await registerUser('searcher')
    const channel = uniqueName('search')

    await signIn(page, user)
    await createChannel(page, channel, { encrypted: false })
    await sendMessage(page, channel, 'hello')

    await page.getByRole('button', { name: 'Search messages' }).click()
    const dialog = page.getByRole('dialog', { name: 'Message search' })
    await dialog.getByLabel('Search messages').fill(uniqueName('nobodysaidthis'))
    await dialog.getByRole('button', { name: 'Search' }).click()

    await expect(dialog.getByText('Nothing matched.')).toBeVisible({ timeout: 20_000 })
  })

  test('opens with Ctrl+K and closes with Escape', async ({ page }) => {
    const user = await registerUser('searcher')

    await signIn(page, user)

    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog', { name: 'Message search' })
    await expect(dialog).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })

  /**
   * The search panel is a screen of its own, and a screen that is never
   * scanned is never checked — the lesson `doc/testing.md` records from the
   * channel dialog, whose create tab had two unnamed switches on it for
   * exactly that reason.
   *
   * It is held to zero rather than to a budget: the contrast debt in
   * `fixtures/a11y-budget.ts` predates the check, and nothing new should
   * join it.
   */
  test('the search panel passes the accessibility gate', async ({ page }) => {
    const user = await registerUser('searcher')
    const channel = uniqueName('search')

    await signIn(page, user)
    await createChannel(page, channel, { encrypted: false })
    await openChannel(page, channel)

    await page.getByRole('button', { name: 'Search messages' }).click()
    await expect(page.getByRole('dialog', { name: 'Message search' })).toBeVisible()

    const { violations } = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()

    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([])
  })
})
