import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { expectSignedIn, signIn } from '../fixtures/app'

/**
 * The two switches a works council asks about.
 *
 * `config.json` in the development and test stack sets neither, so both are
 * in their out-of-the-box state: the person decides, read receipts start off,
 * presence starts on. That is what these tests drive. The other two policy
 * modes — forced on, forced off — are decided by `resolvePolicy` in
 * `@trapez-project/matrix-core` and covered by its own tests, and by the
 * component tests for how they are drawn; running a browser against a file
 * this stack does not have would prove less and cost more.
 */

const STANDARD = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

test.describe('Privacy settings', () => {
  test('read receipts can be switched on, and the choice survives a reload', async ({ page }) => {
    const alice = await registerUser('privacy')
    await signIn(page, alice)

    await page.getByRole('button', { name: 'Privacy settings' }).click()

    const receipts = page.getByRole('switch', { name: 'Send read receipts' })
    // Off out of the box: the client has never sent one, and upgrading to
    // this version must not start sending them on anybody's behalf.
    await expect(receipts).toHaveAttribute('aria-checked', 'false')

    await receipts.click()
    await expect(receipts).toHaveAttribute('aria-checked', 'true')

    await page.reload()
    await expectSignedIn(page)
    await page.getByRole('button', { name: 'Privacy settings' }).click()

    await expect(page.getByRole('switch', { name: 'Send read receipts' }))
      .toHaveAttribute('aria-checked', 'true')
  })

  test('presence starts on, which is what the client already did', async ({ page }) => {
    const alice = await registerUser('privacy')
    await signIn(page, alice)

    await page.getByRole('button', { name: 'Privacy settings' }).click()

    await expect(page.getByRole('switch', { name: 'Show when I am online' }))
      .toHaveAttribute('aria-checked', 'true')
  })

  test('the dialog can be opened and closed from the keyboard alone', async ({ page }) => {
    const alice = await registerUser('privacy')
    await signIn(page, alice)

    await page.getByRole('button', { name: 'Privacy settings' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Privacy settings' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Privacy settings' })).toHaveCount(0)
    // And the focus comes back to where it was, so the next Tab does not
    // start again from the top of the page.
    await expect(page.getByRole('button', { name: 'Privacy settings' })).toBeFocused()
  })

  test('the dialog adds no accessibility violations, contrast included', async ({ page }) => {
    // A screen that is not scanned is not checked, and this one is new. It is
    // held to a stricter line than `a11y.spec.ts` does elsewhere: the
    // contrast ratchet there records debt that predates the check, and there
    // is no reason for a screen written today to add to it.
    const alice = await registerUser('privacy')
    await signIn(page, alice)
    await page.getByRole('button', { name: 'Privacy settings' }).click()
    await expect(page.getByRole('dialog', { name: 'Privacy settings' })).toBeVisible()

    const result = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(STANDARD)
      .analyze()

    const described = result.violations
      .map((v) => `[${v.impact}] ${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
      .join('\n')

    expect(described, 'accessibility violations in the privacy dialog').toBe('')
  })
})
