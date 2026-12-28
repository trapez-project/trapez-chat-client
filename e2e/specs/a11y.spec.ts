import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import { createChannel, sendMessage, signIn, timeline } from '../fixtures/app'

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
 * Every violation fails the build outright, colour contrast included. Contrast
 * was on a ratchet until the debt from before this check was paid off: a
 * budget file recorded how many elements per screen might still fail it, and
 * the suite failed when a number went up or quietly came down. The last six —
 * date divider, timestamp, header placeholder, empty state — were fixed in
 * M4, and the file went with them, as it said it should.
 *
 * What axe does not measure is placeholder text. That is held to 4.5:1 by
 * hand: `placeholder-gray-300` on the dark fields, `placeholder-gray-500` on
 * the white message box. See doc/accessibility.md.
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

/** Every screen the gate scans. The names are the test's own. */
type A11yScreen =
  | 'login'
  | 'register'
  | 'welcome'
  | 'channel'
  | 'channelDialog'
  | 'channelCreate'
  | 'profile'
  | 'leaveChannel'
  | 'thread'
  | 'channelHighContrast'
  | 'displaySettings'
  | 'exportHistory'
  | 'encryptedLink'
  | 'privacySettings'
  | 'codeBlock'
  | 'messageSource'

/** Asserts on one screen: no violation of any kind. */
async function check(page: Page, screen: A11yScreen) {
  const found = await scan(page)
  expect(describe(found), `accessibility violations on "${screen}"`).toBe('')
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

  test('the first screen after a first sign-in', async ({ page }) => {
    await signIn(page, await registerUser('a11ywelcome'))
    await expect(page.getByRole('heading', { name: 'Where would you like to start?' })).toBeVisible()
    await check(page, 'welcome')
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

  test('a code block with its Copy button, and the message source', async ({ page }) => {
    const channel = uniqueName('a11ycode')
    const user = await registerUser('a11ycode')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, '```js\nconst answer = 42\n```')

    const block = timeline(page).locator('pre').first()
    await expect(block).toContainText('const answer = 42', { timeout: 30_000 })
    // Hovered, so that the button is drawn and its contrast measured.
    await block.hover()
    await check(page, 'codeBlock')

    await timeline(page).getByRole('button', { name: 'View the message source' }).first().click()
    await expect(page.getByRole('dialog', { name: 'Message source' })).toBeVisible()
    await check(page, 'messageSource')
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
  // High contrast re-colours every screen from one stylesheet, so it gets a
  // scan of its own: a grey that reads well in the normal palette and badly
  // in this one would otherwise never be seen by the gate.
  test('a channel in high contrast, with the Display settings open', async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('trapez.display', JSON.stringify({ contrast: 'high', controls: 'large', text_scale: 150 })),
    )
    const channel = uniqueName('a11yhc')
    const user = await registerUser('a11yhc')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'A message with **bold** text and `code`.')
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high')
    await check(page, 'channelHighContrast')

    await page.getByRole('button', { name: 'Display settings' }).click()
    await expect(page.getByRole('dialog', { name: 'Display settings' })).toBeVisible()
    await check(page, 'displaySettings')
  })
  test('the export dialog', async ({ page }) => {
    const channel = uniqueName('a11yexport')
    const user = await registerUser('a11yexport')

    await signIn(page, user)
    await createChannel(page, channel)
    await page.getByRole('button', { name: 'Export history' }).click()
    await expect(page.getByRole('dialog', { name: /Export the history of/ })).toBeVisible()

    await check(page, 'exportHistory')
  })

  // The card under a link in an encrypted room has two buttons and a sentence
  // in a dashed box; the Privacy panel has a list, a field and the
  // administrator's domains. Both are new enough to be worth a scan of their
  // own.
  test('a link in an encrypted channel, and the Privacy settings with domains listed', async ({ page }) => {
    await page.route('**/config.json', async (route) => {
      const response = await route.fetch()
      const config = await response.json()
      config.urlPreview = { ...config.urlPreview, domains: ['example.net'] }
      await route.fulfill({ response, json: config })
    })
    const channel = uniqueName('a11ypreview')
    const user = await registerUser('a11ypreview')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'See https://example.org/page')
    const always = page.getByRole('button', { name: 'Always show previews from example.org' })
    await expect(always).toBeVisible()
    await check(page, 'encryptedLink')

    await always.click()
    await page.getByRole('button', { name: 'Privacy settings' }).click()
    await expect(page.getByRole('list', { name: 'Your domains' })).toHaveText('example.orgRemove')
    await check(page, 'privacySettings')
  })
})
