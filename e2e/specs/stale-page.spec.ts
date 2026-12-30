import { expect, test } from '@playwright/test'

// A page restored from a browser's own cache names the build it came from,
// and every new version deletes the old build's files. Found on the test
// instance: an iPhone reopened such a page, its bundle answered 404, and the
// browser's loading bar never finished. See frontend/public/stale-page.js.
//
// The session worker is kept out of these tests: it is not what they are
// about, and a page it controls loads its files where Playwright's routing
// cannot see them.
test.use({ serviceWorkers: 'block' })

const BUNDLE = /\/assets\/index-[^/]+\.js$/

test.describe('A page whose build has gone from the server', () => {
  test('reloads once and comes up with the current build', async ({ page }) => {
    let asked = 0
    await page.route(BUNDLE, async (route) => {
      asked += 1
      if (asked === 1) {
        await route.fulfill({ status: 404, body: 'gone' })
        return
      }
      await route.continue()
    })

    await page.goto('/')

    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible({ timeout: 30_000 })
    // Refused once, asked again by the page the reload brought. (Counting
    // load events would not show it: the reload comes before the first page
    // has finished loading, so that page never fires one.)
    expect(asked).toBe(2)
  })

  test('says so, rather than reloading for ever, when the reload does not help', async ({ page }) => {
    let refused = 0
    await page.route(BUNDLE, async (route) => {
      refused += 1
      await route.fulfill({ status: 404, body: 'gone' })
    })

    await page.goto('/')

    const alert = page.getByRole('alert')
    await expect(alert).toContainText('could not load all of its parts', { timeout: 30_000 })
    await expect(alert.getByRole('button', { name: 'Reload' })).toBeVisible()
    // Once at first, once after the one reload, and no more.
    await page.waitForTimeout(2_000)
    expect(refused).toBe(2)
  })
})
