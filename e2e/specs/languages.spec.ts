import { expect, test } from '@playwright/test'
import { SYNAPSE, registerUser, type TestUser } from '../fixtures/synapse'
import { signIn } from '../fixtures/app'

/**
 * Which language Trapez speaks, and where the choice is kept.
 *
 * The device decides until somebody chooses; a choice made before signing in
 * is kept in this browser, and one made after it in the account, as a plain
 * language code that a second device follows.
 */

async function accountLanguage(user: TestUser): Promise<unknown> {
  const response = await fetch(
    `${SYNAPSE}/_matrix/client/v3/user/${encodeURIComponent(user.userId)}/account_data/chat.trapez.language`,
    { headers: { Authorization: `Bearer ${user.accessToken}` } },
  )
  return response.ok ? response.json() : null
}

test.describe('Languages', () => {
  test('a browser that reads German gets German, and the menu on the sign-in screen changes it', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-AT' })
    const page = await context.newPage()
    await page.goto('/')

    await expect(page.getByRole('tab', { name: 'Anmelden' })).toBeVisible()
    await expect(page.getByLabel('Benutzername')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')

    await page.getByLabel('Sprache').selectOption('en')
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    // Kept in this browser: the next visit opens in English, although the
    // browser still asks for German.
    await page.reload()
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible()
    await context.close()
  })

  test('a choice made in the Display panel is kept in the account, and another device follows it', async ({ page, browser }) => {
    const user = await registerUser('language')
    await signIn(page, user)

    await page.getByRole('button', { name: 'Display settings' }).click()
    await page.getByRole('dialog', { name: 'Display settings' }).getByLabel('Language').selectOption('de')
    await expect(page.getByRole('dialog', { name: 'Anzeigeeinstellungen' })).toBeVisible()

    // The choice and nothing else: no browser language, no region.
    await expect.poll(() => accountLanguage(user)).toEqual({ language: 'de' })
    const panel = page.getByRole('dialog', { name: 'Anzeigeeinstellungen' })
    await expect(panel).toContainText('In Ihrem Konto gespeichert')

    // The channel list behind it follows, and says "Sie".
    await expect(page.getByRole('heading', { name: 'Kanäle' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Direktnachrichten' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ihr Konto' })).toBeVisible()

    // The informal German says "du" where the formal one says "Sie".
    await panel.getByLabel('Sprache').selectOption('de-x-informal')
    await expect(panel).toContainText('In deinem Konto gespeichert')
    await expect(page.getByRole('button', { name: 'Dein Konto' })).toBeVisible()
    await expect.poll(() => accountLanguage(user)).toEqual({ language: 'de-x-informal' })
    await panel.getByLabel('Sprache').selectOption('de')
    await expect.poll(() => accountLanguage(user)).toEqual({ language: 'de' })

    // A second device whose browser reads English takes the account's choice
    // once it is signed in.
    const laptop = await browser.newContext({ locale: 'en-US' })
    const second = await laptop.newPage()
    await signIn(second, user)
    await expect(second.locator('html')).toHaveAttribute('lang', 'de')
    await expect(second.getByRole('button', { name: 'Anzeigeeinstellungen' })).toBeVisible()
    await laptop.close()
  })
})
