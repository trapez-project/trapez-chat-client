import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import { createChannel, sendMessage, signIn, timeline } from '../fixtures/app'
import { contrastBudget, type A11yScreen } from '../fixtures/a11y-budget'

/**
 * Automated accessibility checks.
 *
 * What this can and cannot do, stated plainly because the figure is easy to
 * misread: axe finds roughly a third of WCAG problems — the mechanical ones,
 * such as a control with no name, a contrast ratio below the threshold, a role
 * used wrongly. It cannot tell whether a label makes sense, whether the reading
 * order is sane, or whether the thing can actually be operated from a keyboard.
 * A green run here is a floor, not a pass. M4 adds the keyboard walkthrough and
 * the screen-reader session, and neither of those can be replaced by this.
 *
 * Everything except colour contrast fails the build outright.
 *
 * Colour contrast is on a ratchet instead: `fixtures/a11y-budget.ts` records
 * how many elements on each screen are allowed to fail it, and the suite fails
 * both when the count goes up and when it drops without the budget being
 * lowered. Each entry there says which element it stands for.
 */

const STANDARD = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

type Page = import('@playwright/test').Page
type Violation = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'][number]

async function scan(page: Page): Promise<Violation[]> {
  const result = await new AxeBuilder({ page }).withTags(STANDARD).analyze()
  return result.violations
}

/** Readable in the test output: what is wrong, where, and where to read up. */
function describe(found: Violation[]): string {
  return found
    .map((v) => {
      const where = v.nodes.map((n) => `      ${n.target.join(' ')}`).join('\n')
      return `  [${v.impact}] ${v.id}: ${v.help}\n    ${v.helpUrl}\n${where}`
    })
    .join('\n\n')
}

/**
 * Asserts on one screen: nothing but contrast, and contrast within budget.
 */
async function check(page: Page, screen: A11yScreen) {
  const found = await scan(page)

  const contrast = found.filter((v) => v.id === 'color-contrast')
  const rest = found.filter((v) => v.id !== 'color-contrast')

  // Anything that is not contrast is a hard failure.
  expect(describe(rest), `accessibility violations on "${screen}"`).toBe('')

  const elements = contrast.reduce((n, v) => n + v.nodes.length, 0)
  // No entry means no debt. That is what a screen looks like once it has been
  // cleared, and it keeps the budget file from filling up with zeroes.
  const budget = contrastBudget[screen] ?? 0

  expect(
    elements,
    elements > budget
      ? `"${screen}" has ${elements} elements failing colour contrast, up from ` +
        `${budget}. Fix the new one, or if this is a deliberate change, raise ` +
        `the budget in fixtures/a11y-budget.ts and say why.\n\n${describe(contrast)}`
      : `"${screen}" is below its contrast budget (${elements} of ${budget}). ` +
        `Lower the budget in fixtures/a11y-budget.ts so the gain cannot be lost again.`,
  ).toBe(budget)
}

test.describe('Accessibility', () => {
  test('the login screen', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible()
    await check(page, 'login')
  })

  test('the registration form', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('tab', { name: 'Register' }).click()
    await expect(page.getByLabel('Confirm password')).toBeVisible()
    await check(page, 'register')
  })

  test('a channel with a conversation in it', async ({ page }) => {
    const channel = uniqueName('a11y')
    const user = await registerUser('a11y')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'A message with **bold** text and `code`.')

    await check(page, 'channel')
  })

  test('the channel dialog, browsing', async ({ page }) => {
    const user = await registerUser('a11ydlg')
    await signIn(page, user)

    await page.getByRole('button', { name: 'New channel' }).click()
    await expect(page.getByRole('tab', { name: 'Create Channel' })).toBeVisible()

    await check(page, 'channelDialog')
  })

  test('the channel dialog, creating', async ({ page }) => {
    const user = await registerUser('a11ycreate')
    await signIn(page, user)

    await page.getByRole('button', { name: 'New channel' }).click()
    await page.getByRole('tab', { name: 'Create Channel' }).click()

    // A separate test rather than a second scan in the one above, because a
    // tab that is not showing is not in the page: the first version of this
    // file only ever scanned the browse tab, so the switches on this one — at
    // the time two unnamed buttons — were never looked at. A screen that is
    // reachable but never scanned is a gap the report does not mention.
    await expect(page.getByRole('switch', { name: 'Public channel' })).toBeVisible()

    await check(page, 'channelCreate')
  })

  // The three screens below were added with the M4 groundwork. Each one is
  // here for the reason the note above gives: a screen that is reachable but
  // never scanned is a gap nothing reports. All three are dialogs or panels
  // that only exist after somebody has done something, so none of them would
  // ever appear in a scan of the screens the suite already visited.

  test('the profile dialog', async ({ page }) => {
    const user = await registerUser('a11yprofile')
    await signIn(page, user)

    await page.getByRole('button', { name: 'Profile Settings' }).click()
    await expect(page.getByRole('dialog', { name: 'Profile Settings' })).toBeVisible()

    await check(page, 'profile')
  })

  test('the leave-channel dialog', async ({ page }) => {
    const channel = uniqueName('a11yleave')
    const user = await registerUser('a11yleave')

    await signIn(page, user)
    await createChannel(page, channel)

    const row = page.getByRole('button', { name: new RegExp(channel) }).first()
    await row.focus()
    await page.getByRole('button', { name: `Leave channel ${channel}` }).click()
    await expect(page.getByRole('dialog')).toBeVisible()

    await check(page, 'leaveChannel')
  })

  test('an open thread', async ({ page }) => {
    const channel = uniqueName('a11ythread')
    const user = await registerUser('a11ythread')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'the message a thread hangs from')

    const root = timeline(page).getByText('the message a thread hangs from')
    await expect(root).toBeVisible({ timeout: 30_000 })
    await root.hover()
    // The control used to be a text button reading "Thread"; it is now one icon
    // button among several and says which kind of answer it sends. Only the name
    // here changed — the screen this scans, and the scan itself, are untouched.
    await page.getByRole('button', { name: 'Reply in thread' }).first().click()
    await expect(page.getByPlaceholder('Reply in thread…')).toBeVisible()

    await check(page, 'thread')
  })
})
