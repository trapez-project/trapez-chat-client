import { expect, test, type Page } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { expectSignedIn, signIn } from '../fixtures/app'

/**
 * A tab running an old version of Trapez.
 *
 * Found on the test instance more than once: a fix was live, and the tab in
 * front of the person testing it, open since the day before, did not have
 * it. The tab now compares the `index.html` it was loaded from with the one
 * the server has, and says so when they differ.
 *
 * An update is played here by changing what the server answers for
 * `/index.html` — the request the check makes — and leaving the page itself
 * alone, which is exactly the position of a tab opened before an update.
 */

const NOTICE = 'A new version of Trapez is available.'

/** Makes the server answer the check as it would after an update. */
async function pretendUpdate(page: Page, change: (html: string) => string): Promise<void> {
  await page.route('**/index.html', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: change(await response.text()) })
  })
}

/** What the browser does when somebody comes back to the tab. */
async function comeBack(page: Page): Promise<void> {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

test.describe('a new version', () => {
  test('is announced in a tab running the old one, and loaded when asked', async ({ page }) => {
    const user = await registerUser('newversion')
    await signIn(page, user)

    // One built file renamed, as any change to the code renames it.
    await pretendUpdate(page, (html) => html.replace(/(\/assets\/index-[\w-]+)\.js/, '$1-new.js'))
    await comeBack(page)

    const notice = page.getByRole('status').filter({ hasText: NOTICE })
    await expect(notice).toBeVisible()
    // The session worker is the same in both, so nothing to warn about.
    await expect(notice).not.toContainText('signs you out')

    // From here the server has the "new" version for real: the route goes,
    // and the reload loads what is there.
    await page.unroute('**/index.html')
    await Promise.all([
      page.waitForEvent('load'),
      notice.getByRole('button', { name: 'Reload' }).click(),
    ])

    // An update that leaves the session worker alone keeps the session, in
    // the default mode as well.
    await expectSignedIn(page)
    await expect(page.getByText(NOTICE)).toHaveCount(0)
  })

  test('says before the reload that it signs you out, when the update changes the session worker', async ({ page }) => {
    // The default mode keeps the session only in the worker's memory, and a
    // new worker replaces the old one on the next load. Saying so first is
    // the least the notice can do.
    const user = await registerUser('newworker')
    await signIn(page, user)

    await pretendUpdate(page, (html) =>
      html.replace(/(name="trapez-session-worker" content=")[^"]+/, '$10000000000000000'),
    )
    await comeBack(page)

    await expect(page.getByRole('status').filter({ hasText: NOTICE })).toContainText(
      'Reloading signs you out',
    )
  })
})
