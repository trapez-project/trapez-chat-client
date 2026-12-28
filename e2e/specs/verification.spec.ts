import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { signIn } from '../fixtures/app'

/** The seven pictures as one screen shows them, in order. */
async function picturesOn(page: Page): Promise<string[]> {
  const list = page.getByRole('list', { name: 'Pictures to compare' })
  await expect(list).toBeVisible({ timeout: 60_000 })
  return list.locator('li').allInnerTexts()
}

test.describe('Verifying one device from another', () => {
  // Two encryption engines, each opening its own database for the first time,
  // plus a round of cross-signing. The suite's usual thirty seconds is not in
  // the right order of magnitude.
  test.describe.configure({ timeout: 240_000 })

  test('two devices compare seven pictures and end up vouching for each other',
    async ({ browser }) => {
      const user = await registerUser('verifier')

      const first = await browser.newContext()
      const second = await browser.newContext()
      const deviceA = await first.newPage()
      const deviceB = await second.newPage()

      try {
        // --- The device that holds the keys ------------------------------
        await signIn(deviceA, user)
        await deviceA.getByRole('button', { name: 'Set up recovery', exact: true }).click()
        await deviceA.getByLabel('Your password').fill(user.password)
        await deviceA.getByRole('button', { name: 'Create a recovery key' }).click()
        await expect(deviceA.getByRole('region', { name: 'Recovery' }).locator('code'))
          .toBeVisible({ timeout: 60_000 })
        await deviceA.getByRole('button', { name: 'I have written it down' }).click()

        // --- A second device, which it has never met ----------------------
        await signIn(deviceB, user)
        await expect(deviceB.getByRole('button', { name: 'Unlock this device', exact: true }))
          .toBeVisible({ timeout: 60_000 })

        await deviceB.getByRole('button', { name: 'Verify this device' }).click()

        // The first device says so by itself. Nobody went looking for it.
        await expect(deviceA.getByRole('region', { name: 'Device verification' }))
          .toBeVisible({ timeout: 60_000 })
        await deviceA.getByRole('button', { name: 'Verify it' }).click()

        // --- The part that is actually worth anything ---------------------
        const [onA, onB] = await Promise.all([picturesOn(deviceA), picturesOn(deviceB)])
        expect(onA).toHaveLength(7)
        expect(onA).toEqual(onB)

        await deviceA.getByRole('button', { name: 'They match' }).click()
        await deviceB.getByRole('button', { name: 'They match' }).click()

        await expect(deviceA.getByText(/vouch for each other/))
          .toBeVisible({ timeout: 60_000 })
        await expect(deviceB.getByText(/vouch for each other/))
          .toBeVisible({ timeout: 60_000 })
      } finally {
        await first.close()
        await second.close()
      }
    })

  test('a lone device says there is nobody to ask', async ({ page }) => {
    // Otherwise the request goes to nobody and the screen waits for an answer
    // that cannot come.
    const user = await registerUser('alone')
    await signIn(page, user)

    await page.getByRole('button', { name: 'Verify this device' }).click({ timeout: 60_000 })

    await expect(page.getByRole('alert')).toContainText(/not signed in anywhere else/i)
  })
})
