import { expect, type Page } from '@playwright/test'
import { SYNAPSE, type TestUser } from './synapse'

/**
 * Driving the client's own screens.
 *
 * These helpers use the same accessible names a screen reader would announce —
 * `getByLabel('Username')`, `getByRole('button', { name: 'Sign in' })` — rather
 * than CSS classes. That is deliberate twice over: a Tailwind class changes
 * whenever someone restyles the page and would make the tests brittle, and a
 * control with no accessible name cannot be addressed here at all. When a
 * helper cannot find its control, that is usually an accessibility bug and not
 * a test bug.
 */

/** Fills in the login form and signs the user in. */
export async function signIn(page: Page, user: TestUser): Promise<void> {
  await page.goto('/')
  await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible()

  await page.getByLabel('Homeserver').fill(SYNAPSE)
  await page.getByLabel('Username').fill(user.username)
  await page.getByLabel('Password', { exact: true }).fill(user.password)
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expectSignedIn(page)
}

/** Creates an account through the form, the way a new user would. */
export async function registerThroughTheForm(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Register' }).click()

  await page.getByLabel('Homeserver').fill(SYNAPSE)
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expectSignedIn(page)
}

/**
 * Waits until the client is past the login screen and showing the workspace.
 *
 * The channel list is the right thing to wait for rather than the mere absence
 * of the login form: it only renders once the first sync has come back, so a
 * test that continues from here is looking at a client that is actually
 * connected, not one that is still starting up.
 */
export async function expectSignedIn(page: Page): Promise<void> {
  await expect(page.getByText('Channels', { exact: true })).toBeVisible({
    timeout: 20_000,
  })
}

export async function expectSignedOut(page: Page): Promise<void> {
  await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible()
}
