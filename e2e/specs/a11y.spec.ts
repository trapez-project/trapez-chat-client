import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import { createChannel, sendMessage, signIn } from '../fixtures/app'
import { contrastBudget } from '../fixtures/a11y-budget'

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
 * Colour contrast is on a ratchet instead. The palette breaks WCAG AA in a
 * number of places today — `text-gray-400` on white is about 2.8:1 against a
 * requirement of 4.5:1 — and fixing it properly is a design pass that belongs
 * to M4, not something to bolt on while writing tests. So the current count is
 * recorded per screen and the suite fails if it goes up. Existing debt stays
 * visible, new debt cannot be added, and nobody has to pretend the problem is
 * solved. Lower the numbers in `fixtures/a11y-budget.ts` as the palette is
 * fixed; when they reach zero, delete the budget and let contrast fail like
 * everything else.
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
async function check(page: Page, screen: keyof typeof contrastBudget) {
  const found = await scan(page)

  const contrast = found.filter((v) => v.id === 'color-contrast')
  const rest = found.filter((v) => v.id !== 'color-contrast')

  // Anything that is not contrast is a hard failure.
  expect(describe(rest), `accessibility violations on "${screen}"`).toBe('')

  const elements = contrast.reduce((n, v) => n + v.nodes.length, 0)
  const budget = contrastBudget[screen]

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
})
