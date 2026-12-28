import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { publicRoom, registerUser, uniqueName } from '../fixtures/synapse'
import { openChannel, signIn } from '../fixtures/app'

/**
 * Quick access (Ctrl+K): going somewhere, or opening something, by typing a
 * few letters of its name. The component tests cover the list; this covers
 * that it reaches the real rooms and the real panels.
 */
test.describe('Quick access', () => {
  test('goes to a conversation by a few letters of its name', async ({ page }) => {
    const user = await registerUser('quick')
    const here = uniqueName('here')
    const there = uniqueName('elsewhere')
    await publicRoom(user, here)
    await publicRoom(user, there)

    await signIn(page, user)
    await openChannel(page, here)

    await page.keyboard.press('Control+k')
    // The middle of the name, past the prefix both share with nothing.
    await page.keyboard.type(`#${there.slice(0, 9)}`)
    await page.keyboard.press('Enter')

    await expect(page.getByPlaceholder(`Message #${there}`)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('dialog', { name: 'Quick access' })).toHaveCount(0)
  })

  test('opens a panel with the focus in it', async ({ page }) => {
    const user = await registerUser('quick')
    const channel = uniqueName('panel')
    await publicRoom(user, channel)

    await signIn(page, user)
    await openChannel(page, channel)

    await page.keyboard.press('Control+k')
    await page.keyboard.type('contrast')
    await page.keyboard.press('Enter')

    const panel = page.getByRole('dialog', { name: 'Display settings' })
    await expect(panel).toBeVisible()
    await expect(panel).toBeFocused()
  })

  test('passes the accessibility gate', async ({ page }) => {
    const user = await registerUser('quick')
    const channel = uniqueName('gate')
    await publicRoom(user, channel)
    await publicRoom(user, uniqueName('other'))

    await signIn(page, user)
    await openChannel(page, channel)
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('dialog', { name: 'Quick access' })).toBeVisible()
    await expect(page.getByRole('option').first()).toBeVisible()

    const { violations } = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })
})
