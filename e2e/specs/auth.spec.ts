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
    await page.getByLabel('Server', { exact: true }).fill(SYNAPSE)
    await page.getByLabel('Username').fill(user.username)
    await page.getByLabel('Password', { exact: true }).fill('not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()

    // Still on the login screen, saying what is wrong in words. What the
    // SDK puts around the server's answer — "MatrixError: [403] … (https://…)"
    // — reached the screen as it stood until plain errors came in.
    await expectSignedOut(page)
    const error = page.getByRole('alert')
    await expect(error).toHaveText('The username or password is wrong.')
    await expect(error).not.toContainText('MatrixError')
    await expect(error).not.toContainText('_matrix')
  })

  test('registering refuses a mistyped confirmation', async ({ page }) => {
    const username = uniqueName('mismatch')

    await page.goto('/')
    await page.getByRole('tab', { name: 'Register' }).click()
    await page.getByLabel('Server', { exact: true }).fill(SYNAPSE)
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

  test('what was synced is kept: the next page load opens it instead of syncing from scratch', async ({ page }) => {
    // Found in a console log from the test instance. The store was opened
    // before the client that owns it was built. That worked on the first
    // load, when the database was empty, and threw on every load after it:
    // the client caught the throw, warned, and synced everything again,
    // which is the one thing the store is there to avoid.
    const user = await registerUser('keeper')
    await signIn(page, user)

    // Wait until the first sync has been written down, presence included:
    // a database with somebody's presence in it is the one that could not be
    // opened.
    const name = `matrix-js-sdk:trapez-${encodeURIComponent(user.userId)}`
    const saved = (): Promise<number> =>
      page.evaluate(
        (dbName) =>
          new Promise<number>((resolve) => {
            const request = indexedDB.open(dbName)
            request.onerror = () => resolve(0)
            request.onsuccess = () => {
              const db = request.result
              if (!db.objectStoreNames.contains('users')) {
                db.close()
                resolve(0)
                return
              }
              const count = db.transaction('users').objectStore('users').count()
              count.onsuccess = () => {
                db.close()
                resolve(count.result)
              }
              count.onerror = () => {
                db.close()
                resolve(0)
              }
            }
          }),
        name,
      )
    await expect.poll(saved, { timeout: 30_000 }).toBeGreaterThan(0)

    const warnings: string[] = []
    page.on('console', (message) => {
      if (message.text().includes('[store]')) warnings.push(message.text())
    })
    await page.reload()
    await expectSignedIn(page)
    // Long enough for the store to have been opened: it is opened before the
    // first sync, and the account is visible only after that sync.
    await expect(page.getByRole('button', { name: 'Your account' })).toBeVisible()
    expect(warnings).toEqual([])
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

  test('what this account stored is on the disk, and logging out takes it away',
    async ({ page }) => {
      const user = await registerUser('forgetful')
      await signIn(page, user)

      const databases = async (): Promise<string[]> =>
        page.evaluate(async () =>
          (await indexedDB.databases()).map((db) => db.name ?? ''),
        )

      // Signed in, two databases appear, each named after this account: the
      // rooms and messages it has seen, and the one the encryption engine
      // keeps this device's keys in.
      const encoded = encodeURIComponent(user.userId)
      const mine = [
        `matrix-js-sdk:trapez-${encoded}`,
        `trapez-crypto-${encoded}::matrix-sdk-crypto`,
      ]
      // Not `…-crypto-meta`: the encryption engine opens that one only when
      // the key store is itself encrypted with a passphrase, which is the next
      // package. It stays on the list of things a sign-out deletes, because
      // deleting a database that is not there costs nothing and forgetting to
      // add it later would cost a great deal.
      for (const name of mine) {
        await expect.poll(databases, { timeout: 20_000 }).toContain(name)
      }

      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)

      // And signing out has to mean they are gone — the keys above all. Left
      // behind, every room this person read and every key their device held
      // would still be on the machine for whoever opens the developer tools.
      for (const name of mine) {
        await expect.poll(databases, { timeout: 20_000 }).not.toContain(name)
      }
    })
})
