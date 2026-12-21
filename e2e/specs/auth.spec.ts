import { expect, test } from '@playwright/test'
import { registerUser, uniqueName, SYNAPSE } from '../fixtures/synapse'
import {
  expectSignedIn,
  expectSignedOut,
  registerThroughTheForm,
  signIn,
} from '../fixtures/app'

test.describe('Getting in and out', () => {
  test('a new account can be created through the form', async ({ page }) => {
    const username = uniqueName('newcomer')
    await registerThroughTheForm(page, username, `pw-${username}`)

    // The account menu shows who you are. Checking it rather than merely
    // "the login form is gone" proves the session belongs to the right user.
    await page.getByRole('button', { name: 'Your account' }).click()
    await expect(page.getByText(`@${username}:`, { exact: false })).toBeVisible()
  })

  test('an existing account can sign in', async ({ page }) => {
    const user = await registerUser('returning')
    await signIn(page, user)

    await page.getByRole('button', { name: 'Your account' }).click()
    await expect(page.getByText(user.userId, { exact: false })).toBeVisible()
  })

  test('a wrong password is refused, and says so in words', async ({ page }) => {
    const user = await registerUser('typo')

    await page.goto('/')
    await page.getByLabel('Homeserver').fill(SYNAPSE)
    await page.getByLabel('Username').fill(user.username)
    await page.getByLabel('Password', { exact: true }).fill('not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()

    // Still on the login screen, with something readable on it. The exact
    // wording is not asserted — that is M4's job and will change — but a
    // raw Matrix error code reaching the user would be a bug.
    await expectSignedOut(page)
    const error = page.locator('p.text-red-300')
    await expect(error).toBeVisible()
    await expect(error).not.toContainText('M_FORBIDDEN')
  })

  test('registering refuses a mistyped confirmation', async ({ page }) => {
    const username = uniqueName('mismatch')

    await page.goto('/')
    await page.getByRole('tab', { name: 'Register' }).click()
    await page.getByLabel('Homeserver').fill(SYNAPSE)
    await page.getByLabel('Username').fill(username)
    await page.getByLabel('Password', { exact: true }).fill('one-password')
    await page.getByLabel('Confirm password').fill('a-different-one')
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page.locator('p.text-red-300')).toBeVisible()
    await expectSignedOut(page)
  })

  test('the session survives a reload', async ({ page }) => {
    const user = await registerUser('reloader')
    await signIn(page, user)

    await page.reload()

    // No second sign-in: the client picks the session back up on its own.
    await expectSignedIn(page)
  })

  test('logging out ends the session, and a reload does not bring it back',
    async ({ page }) => {
      const user = await registerUser('leaver')
      await signIn(page, user)

      await page.getByRole('button', { name: 'Your account' }).click()
      // A menu item, not a button: the popup behind the avatar is now an ARIA
      // menu, so that it is announced as one and the arrow keys move in it.
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)

      // The point of the test. A logout that only hides the UI while leaving
      // the token behind would pass the line above and fail here.
      await page.reload()
      await expectSignedOut(page)
    })

  test('what was synced is on the disk, and logging out takes it away',
    async ({ page }) => {
      const user = await registerUser('forgetful')
      await signIn(page, user)

      const databases = async (): Promise<string[]> =>
        page.evaluate(async () =>
          (await indexedDB.databases()).map((db) => db.name ?? ''),
        )

      // Signed in, the rooms and messages this account has seen are kept in a
      // database named after it, so that the next visit does not start by
      // asking the homeserver for everything again.
      const mine = `matrix-js-sdk:trapez-${encodeURIComponent(user.userId)}`
      await expect.poll(databases, { timeout: 15_000 }).toContain(mine)

      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)

      // And signing out has to mean it is gone. Left behind, every room, every
      // member list and every message this person read would still be on the
      // machine for whoever opens the developer tools next.
      await expect.poll(databases, { timeout: 15_000 }).not.toContain(mine)
    })
})
