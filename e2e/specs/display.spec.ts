import { expect, test, type Locator, type Page } from '@playwright/test'
import { SYNAPSE, publicRoom, registerUser, sayAs, uniqueName, type TestUser } from '../fixtures/synapse'
import { openChannel, sendMessage, signIn } from '../fixtures/app'

/**
 * Contrast, controls and text size.
 *
 * The settings are kept in the account so that every device looks the same,
 * and what is kept there must say what the screen looks like and nothing
 * about the person — the first test reads the account data back to prove it.
 * The second follows the device's own contrast setting, and the last make
 * sure the largest settings still leave a usable client, on a phone as well
 * as on a laptop.
 */

async function accountDisplay(user: TestUser): Promise<unknown> {
  const response = await fetch(
    `${SYNAPSE}/_matrix/client/v3/user/${encodeURIComponent(user.userId)}/account_data/chat.trapez.display`,
    { headers: { Authorization: `Bearer ${user.accessToken}` } },
  )
  return response.ok ? response.json() : null
}

async function openDisplaySettings(page: Page) {
  await page.getByRole('button', { name: 'Display settings' }).click()
  return page.getByRole('dialog', { name: 'Display settings' })
}

function root(page: Page) {
  return page.locator('html')
}

/**
 * Whether the element is there to be seen and touched along all four of its
 * edges: inside the window, not clipped by a parent, not covered by something
 * else. The middle of each edge rather than the corners, because a rounded
 * corner is not part of the element as far as the browser's hit test goes.
 */
async function wholeOnScreen(element: Locator): Promise<boolean> {
  return element.evaluate((el) => {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return false
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const edges = [
      [x, r.top + 2],
      [x, r.bottom - 2],
      [r.left + 2, y],
      [r.right - 2, y],
    ]
    return edges.every(([x, y]) => {
      const hit = document.elementFromPoint(x, y)
      return hit !== null && (hit === el || el.contains(hit))
    })
  })
}

test.describe('Display settings', () => {
  test('are kept in the account as plain values, and a second device follows them', async ({ page, browser }) => {
    const user = await registerUser('display')
    await signIn(page, user)

    const dialog = await openDisplaySettings(page)
    await dialog.getByRole('button', { name: 'High contrast, large text' }).click()

    await expect(root(page)).toHaveAttribute('data-contrast', 'high')
    await expect(root(page)).toHaveAttribute('data-controls', 'large')
    // 150% of the browser's 16px.
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('24px')
    await expect(dialog.getByRole('button', { name: 'High contrast, large text' })).toHaveAttribute('aria-pressed', 'true')

    // The values, and no word about why they were chosen.
    await expect.poll(() => accountDisplay(user)).toEqual({ contrast: 'high', controls: 'large', text_scale: 150 })

    // A second device starts plain — it has never seen this account — and
    // takes the account's look as soon as it is signed in.
    const laptop = await browser.newContext()
    const second = await laptop.newPage()
    await second.goto('/')
    await expect(root(second)).not.toHaveAttribute('data-contrast', 'high')
    await signIn(second, user)
    await expect(root(second)).toHaveAttribute('data-contrast', 'high')

    // A change there shows here, without a reload.
    const secondDialog = await openDisplaySettings(second)
    await secondDialog.getByRole('combobox', { name: 'Text size' }).selectOption('200')
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('32px')
    await expect(dialog.getByRole('button', { name: 'High contrast, large text' })).toHaveAttribute('aria-pressed', 'false')

    // And this browser remembers it for the next load, before any sign-in.
    await page.reload()
    await expect(root(page)).toHaveAttribute('data-contrast', 'high')
    await laptop.close()
  })

  test("follow the device's contrast until somebody chooses", async ({ page }) => {
    const user = await registerUser('contrast')
    // A phone or computer with "Increase contrast" switched on in its own
    // settings. The sign-in screen already follows it: there is no session
    // yet, so nothing but the device can have asked.
    await page.emulateMedia({ contrast: 'more' })
    await page.goto('/')
    await expect(root(page)).toHaveAttribute('data-contrast', 'high')
    await signIn(page, user)
    await expect(root(page)).toHaveAttribute('data-contrast', 'high')

    const dialog = await openDisplaySettings(page)
    const contrast = dialog.getByRole('combobox', { name: 'Contrast' })
    await expect(contrast).toHaveValue('device')
    await expect(dialog.getByText('This device asks for more contrast, so it is on.')).toBeVisible()

    // Switched off on the device while the page is open: the page follows
    // without a reload.
    await page.emulateMedia({ contrast: 'no-preference' })
    await expect(root(page)).not.toHaveAttribute('data-contrast', 'high')
    await expect(dialog.getByText('This device does not ask for more contrast, so it is off.')).toBeVisible()
    await page.emulateMedia({ contrast: 'more' })
    await expect(root(page)).toHaveAttribute('data-contrast', 'high')

    // Following the device is not a choice, so nothing went to the account.
    expect(await accountDisplay(user)).toBeNull()

    // A choice made here wins over the device, and it is the choice that is
    // kept — never what the device said.
    await contrast.selectOption('standard')
    await expect(root(page)).not.toHaveAttribute('data-contrast', 'high')
    await expect.poll(() => accountDisplay(user)).toEqual({ contrast: 'standard', controls: 'standard', text_scale: 100 })

    // And the way back.
    await contrast.selectOption('device')
    await expect(root(page)).toHaveAttribute('data-contrast', 'high')
    await expect.poll(() => accountDisplay(user)).toEqual({ contrast: 'device', controls: 'standard', text_scale: 100 })
  })

  for (const device of [
    { name: 'a phone', width: 390, height: 844 },
    { name: 'a laptop', width: 1280, height: 800 },
  ]) {
    test(`at the largest settings, nothing is cut off on ${device.name}`, async ({ page }) => {
      await page.setViewportSize({ width: device.width, height: device.height })
      // Straight into this browser's copy, as a returning user would have it.
      await page.addInitScript(() =>
        localStorage.setItem('trapez.display', JSON.stringify({ contrast: 'high', controls: 'large', text_scale: 200 })),
      )
      const user = await registerUser('displaybig')
      const other = await registerUser('displaybig2')
      const channel = uniqueName('big')
      const roomId = await publicRoom(other, channel, user)
      await sayAs(other, roomId, 'A message long enough to have to wrap onto a second line at this size of text.')

      await signIn(page, user)
      await openChannel(page, channel)
      await sendMessage(page, channel, 'Still possible to write at 200%.')

      // No sideways scrolling, and every control in the channel header can be
      // reached — a button pushed off the edge is a button that is gone.
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(device.width)
      const header = page.getByRole('heading', { name: channel }).locator('xpath=ancestor::div[contains(@class,"border-b")][1]')
      for (const button of await header.getByRole('button').all()) {
        const name = (await button.getAttribute('aria-label')) ?? (await button.textContent()) ?? ''
        expect(await wholeOnScreen(button), name).toBe(true)
      }

      // The panel it opens is not cut off by the side of the conversation.
      // Being inside the window is not enough: the conversation clips what
      // sticks out of it, so each edge has to be the panel itself.
      const dialog = await openDisplaySettings(page)
      expect(await wholeOnScreen(dialog), 'the Display settings panel').toBe(true)

      // And there is still room to read: the newest message is on screen.
      await expect(page.getByText('Still possible to write at 200%.')).toBeInViewport()
    })
  }
})
