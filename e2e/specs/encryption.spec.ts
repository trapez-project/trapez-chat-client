import { expect, test } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { expectSignedOut, signIn } from '../fixtures/app'

test.describe('Recovery', () => {
  // Far above the suite's usual limit, and it has to be. One run sets up
  // cross-signing, secret storage and a key backup, signs out, signs back in
  // and unlocks — and the encryption engine migrates its database through a
  // hundred schema versions the first time it opens one. The default thirty
  // seconds is not generosity short, it is an order of magnitude short.
  test.describe.configure({ timeout: 180_000 })

  test('a recovery key survives signing out, and lets the next session back in',
    async ({ page }) => {
      const user = await registerUser('recoverer')
      await signIn(page, user)

      // --- Set it up -------------------------------------------------------
      await page.getByRole('button', { name: 'Set up recovery' }).click()
      await page.getByLabel('Your password').fill(user.password)
      await page.getByRole('button', { name: 'Create a recovery key' }).click()

      const shown = page.getByRole('region', { name: 'Recovery' }).locator('code')
      await expect(shown).toBeVisible({ timeout: 60_000 })
      const recoveryKey = (await shown.innerText()).trim()
      expect(recoveryKey.length).toBeGreaterThan(40)

      await page.getByRole('button', { name: 'I have written it down' }).click()
      await expect(page.getByRole('button', { name: 'Recovery is set up' })).toBeVisible()

      // --- Lose the device -------------------------------------------------
      // Signing out deletes this device's keys, which is the whole reason a
      // recovery key has to exist before any room is encrypted.
      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)

      await signIn(page, user)

      // --- Back in ---------------------------------------------------------
      // The account knows it has recovery; this device does not have the keys.
      const unlock = page.getByRole('button', { name: 'Unlock this device' })
      await expect(unlock).toBeVisible({ timeout: 60_000 })

      await unlock.click()
      await page.getByLabel('Recovery key').fill(recoveryKey)
      await page.getByRole('button', { name: 'Unlock', exact: true }).click()

      await expect(page.getByRole('button', { name: 'Recovery is set up' }))
        .toBeVisible({ timeout: 60_000 })
    })

  test('a wrong recovery key is refused, and says so', async ({ page }) => {
    const user = await registerUser('mistyper')
    await signIn(page, user)

    await page.getByRole('button', { name: 'Set up recovery' }).click()
    await page.getByLabel('Your password').fill(user.password)
    await page.getByRole('button', { name: 'Create a recovery key' }).click()
    await expect(page.getByRole('region', { name: 'Recovery' }).locator('code'))
      .toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: 'I have written it down' }).click()

    await page.getByRole('button', { name: 'Your account' }).click()
    await page.getByRole('menuitem', { name: 'Log out' }).click()
    await expectSignedOut(page)
    await signIn(page, user)

    await page.getByRole('button', { name: 'Unlock this device' })
      .click({ timeout: 60_000 })
    await page.getByLabel('Recovery key').fill('EsTx not a real recovery key at all')
    await page.getByRole('button', { name: 'Unlock', exact: true }).click()

    // Refused in words, and the device stays locked rather than pretending.
    await expect(page.getByRole('alert')).toContainText(/not right/i)
    await expect(page.getByRole('button', { name: 'Unlock this device' })).toBeVisible()
  })
})
