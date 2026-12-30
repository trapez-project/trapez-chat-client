import { expect, test } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { signIn } from '../fixtures/app'

test.describe('A lost connection', () => {
  // The notice waits for the SDK to give up, or for a minute and a half of
  // silence, on purpose: a single dropped answer must not set it off.
  test.describe.configure({ timeout: 300_000 })

  test('is said on the screen while it lasts, and no longer once it is back',
    async ({ page, context }) => {
      // Found on the test instance: a phone showed yesterday's messages for a
      // day, looking current, while nothing reached the server.
      const user = await registerUser('offline')
      await signIn(page, user)
      const notice = page.getByRole('status').filter({ hasText: 'Not connected to the server' })
      await expect(page.getByRole('button', { name: 'Your account' })).toBeVisible()
      await expect(notice).toHaveCount(0)

      await context.setOffline(true)
      await expect(notice).toBeVisible({ timeout: 150_000 })

      await context.setOffline(false)
      await expect(notice).toHaveCount(0, { timeout: 90_000 })
    })
})
