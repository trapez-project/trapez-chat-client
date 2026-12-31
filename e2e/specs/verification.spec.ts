import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { createChannel, sendMessage, signIn } from '../fixtures/app'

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

  test('a device let in by comparing pictures sends its keys to the backup',
    async ({ browser }) => {
      // The road nobody tested: a second device that never sees the recovery
      // key, and gets the account's keys from the first one after the two
      // have compared pictures. On the test instance such a phone showed no
      // unlock prompt and never sent a single key to the backup, so the only
      // key to two scheduled messages went when its browser was signed out.
      const user = await registerUser('vouched')
      const first = await browser.newContext()
      const second = await browser.newContext()
      const deviceA = await first.newPage()
      const deviceB = await second.newPage()

      try {
        await signIn(deviceA, user)
        await deviceA.getByRole('button', { name: 'Set up recovery', exact: true }).click()
        await deviceA.getByLabel('Your password').fill(user.password)
        await deviceA.getByRole('button', { name: 'Create a recovery key' }).click()
        await expect(deviceA.getByRole('region', { name: 'Recovery' }).locator('code'))
          .toBeVisible({ timeout: 60_000 })
        await deviceA.getByRole('button', { name: 'I have written it down' }).click()

        await signIn(deviceB, user)
        await expect(deviceB.getByRole('button', { name: 'Unlock this device', exact: true }))
          .toBeVisible({ timeout: 60_000 })
        await deviceB.getByRole('button', { name: 'Verify this device' }).click()
        await expect(deviceA.getByRole('region', { name: 'Device verification' }))
          .toBeVisible({ timeout: 60_000 })
        await deviceA.getByRole('button', { name: 'Verify it' }).click()
        await Promise.all([picturesOn(deviceA), picturesOn(deviceB)])
        await deviceA.getByRole('button', { name: 'They match' }).click()
        await deviceB.getByRole('button', { name: 'They match' }).click()
        await expect(deviceB.getByText(/vouch for each other/)).toBeVisible({ timeout: 60_000 })

        // The account's keys come over from the first device; the unlock
        // prompt goes, with no key typed.
        await expect(deviceB.getByRole('button', { name: 'Recovery is set up' }))
          .toBeVisible({ timeout: 60_000 })
        // Trusted now, so there is nothing left on it to verify — and never
        // was on the first device, which held the keys from the start.
        await expect(deviceB.getByRole('button', { name: 'Verify this device' })).toHaveCount(0)
        await expect(deviceA.getByRole('button', { name: 'Verify this device' })).toHaveCount(0)

        // And what this device says from now on reaches the backup.
        const channel = `vouched-${Date.now().toString(36)}`
        await createChannel(deviceB, channel)
        const backedUp = deviceB.waitForResponse(
          (r) => r.request().method() === 'PUT' && /\/room_keys\/keys/.test(r.url()) && r.ok(),
          { timeout: 60_000 },
        )
        await sendMessage(deviceB, channel, 'Said on the second device')
        await backedUp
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
