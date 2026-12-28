import { expect, test, type Locator, type Page } from '@playwright/test'
import { SYNAPSE, registerUser, uniqueName } from '../fixtures/synapse'
import { createChannel, joinChannel, openChannel, sendMessage, signIn } from '../fixtures/app'
import { LOCAL, withSpeechStandIn } from '../fixtures/speech'

/**
 * Operating the client without a mouse.
 *
 * This is the layer the axe gate cannot reach. axe reads a snapshot of the
 * page: it can see that a control has a name and a role, and it cannot see
 * whether Tab ever arrives there, whether the focus comes back from a dialog,
 * or whether a control that only appears on hover is reachable at all. Every
 * test here failed against the client as it stood before this change.
 *
 * WCAG 2.1.1 (keyboard), 2.1.2 (no keyboard trap), 2.4.1 (bypass blocks),
 * 2.4.3 (focus order), 2.4.11 (focus not obscured).
 */

/** Presses Tab until `target` has the focus, at most `limit` times. */
async function tabTo(page: Page, target: Locator, limit = 25): Promise<void> {
  for (let presses = 0; presses < limit; presses++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
    await page.keyboard.press('Tab')
  }
  await expect(target, `not reached in ${limit} presses of Tab`).toBeFocused()
}

/** The call bar, exact because the ringing panel is "Incoming call". */
function callBar(page: Page) {
  return page.getByRole('region', { name: 'Call', exact: true })
}

/** Whatever has the focus, if it is more than the page itself. */
async function focusedElement(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return 'body'
    return `${el.tagName.toLowerCase()} "${el.getAttribute('aria-label') ?? el.textContent?.trim() ?? ''}"`
  })
}
test.describe('Keyboard operation', () => {
  test('the sign-in form can be filled in and submitted without a mouse', async ({ page }) => {
    const user = await registerUser('kbd')
    await page.goto('/')
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible()

    // The first tab stop is the "Sign in" tab, which is where someone
    // arriving on this page would expect to land.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeFocused()

    await page.keyboard.press('Tab')
    await expect(page.getByRole('tab', { name: 'Register' })).toBeFocused()

    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Server', { exact: true })).toBeFocused()
    await page.keyboard.press('Control+a')
    await page.keyboard.type(SYNAPSE)

    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Username')).toBeFocused()
    await page.keyboard.type(user.username)

    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
    await page.keyboard.type(user.password)

    // Enter in a text field submits the form it is in. No reaching for the
    // button, which is the whole point.
    await page.keyboard.press('Enter')

    await expect(page.getByText('Channels', { exact: true })).toBeVisible({
      timeout: 20_000,
    })
  })

  test('the skip link is the first tab stop and lands in the conversation', async ({ page }) => {
    const user = await registerUser('kbdskip')
    await signIn(page, user)

    await page.keyboard.press('Tab')

    const skip = page.getByRole('link', { name: 'Skip to the conversation' })
    await expect(skip).toBeFocused()
    // Hidden until it is reached, and genuinely on screen once it is — a skip
    // link that stays clipped off-screen while focused is the usual way this
    // is got wrong, and it is useless to a sighted keyboard user.
    await expect(skip).toBeVisible()

    await page.keyboard.press('Enter')

    // The focus has to move, not just the scroll position. Without
    // `tabIndex={-1}` on the target the browser scrolls and leaves the focus
    // at the top of the document, so the next Tab goes straight back into the
    // sidebar the link was meant to skip.
    await expect(page.locator('#main-content')).toBeFocused()
  })

  test('the channel dialog holds the focus and hands it back on Escape', async ({ page }) => {
    const user = await registerUser('kbddlg')
    await signIn(page, user)

    const opener = page.getByRole('button', { name: 'New channel' })
    await opener.focus()
    await page.keyboard.press('Enter')

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute('aria-modal', 'true')

    // Ten presses is more stops than the dialog has, so a leak would show.
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab')
      await expect(
        dialog.locator(':focus'),
        'Tab left the dialog and went into the page behind it',
      ).toHaveCount(1)
    }

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // Back where it came from. Dropping the focus on `<body>` here means the
    // next Tab starts again from the top of the page.
    await expect(opener).toBeFocused()
  })

  test('the leave control on a channel row can be reached without hovering', async ({ page }) => {
    const channel = uniqueName('kbdleave')
    const user = await registerUser('kbdleave')

    await signIn(page, user)
    await createChannel(page, channel)

    const row = page.getByRole('button', { name: new RegExp(channel) }).first()
    await row.focus()
    await page.keyboard.press('Tab')

    const leave = page.getByRole('button', { name: `Leave channel ${channel}` })
    await expect(leave).toBeFocused()

    // Visible, not merely focused. The control is `opacity-0` until the
    // pointer arrives, so before `group-focus-within` was added a keyboard
    // user could focus a button and see nothing at all happen.
    await expect(leave).toHaveCSS('opacity', '1')
  })

  test('the formatting toolbar is reachable, and is one tab stop', async ({ page }) => {
    const channel = uniqueName('kbdfmt')
    const user = await registerUser('kbdfmt')

    await signIn(page, user)
    await createChannel(page, channel)

    const box = page.getByPlaceholder(`Message #${channel}`)
    await box.focus()

    // Backwards out of the message box: the poll and attachment buttons, then
    // the formatting row. Until the row became an ARIA toolbar every one of its
    // eight buttons carried `tabIndex={-1}`, so this walk went straight past
    // them and they could not be reached from a keyboard at all.
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('button', { name: 'Start a poll' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('button', { name: 'Attach file' })).toBeFocused()

    await page.keyboard.press('Shift+Tab')
    const bold = page.getByRole('button', { name: 'B Bold (Ctrl+B)' })
    await expect(bold).toBeFocused()

    // Inside the row the arrow keys move, which is what buys back the seven
    // tab stops the row used to be worth.
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('button', { name: 'I Italic (Ctrl+I)' })).toBeFocused()

    // And Tab leaves the row rather than walking it.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'S Strikethrough' })).not.toBeFocused()

    // The button still does its job when it is pressed this way: with nothing
    // selected it drops in a placeholder and selects it.
    await bold.focus()
    await page.keyboard.press('Enter')
    await expect(box).toHaveValue('**bold text**')
  })
  test('a thread can be opened, answered and closed without a mouse', async ({ page }) => {
    const channel = uniqueName('kbdthread')
    const user = await registerUser('kbdthread')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'worth a thread')

    // From where the skip link lands (the test above shows it gets there),
    // Tab until the control arrives. The controls on a message used to be
    // `hidden group-hover:flex`, absent from the page until a pointer came,
    // and Tab went straight past them.
    await page.locator('#main-content').focus()

    const open = page.getByRole('button', { name: 'Reply in thread' })
    let presses = 0
    while (!(await open.evaluate((el) => el === document.activeElement)) && presses < 25) {
      await page.keyboard.press('Tab')
      presses += 1
    }
    await expect(open).toBeFocused()
    // Seen, not merely focused: the row is `opacity-0` until something in it
    // has the focus.
    await expect(open).toHaveCSS('opacity', '1')

    await page.keyboard.press('Enter')
    const thread = page.getByRole('complementary', { name: 'Thread' })
    await expect(thread).toBeVisible()

    // The thread's own message box takes a reply from the keyboard as well.
    const box = thread.getByRole('textbox')
    await box.focus()
    await page.keyboard.type('answered from the keyboard')
    await page.keyboard.press('Enter')
    await expect(thread.getByRole('log', { name: 'Thread replies' }).getByText('answered from the keyboard')).toBeVisible({
      timeout: 20_000,
    })

    const close = thread.getByRole('button', { name: 'Close thread' })
    await close.focus()
    await page.keyboard.press('Enter')
    await expect(thread).toBeHidden()
  })

  test('the settings panels in the header are opened, used and closed without a mouse', async ({ browser }) => {
    const user = await registerUser('kbdpanels')
    const context = await browser.newContext()
    // Without a voice on the device there is no read-aloud panel to test.
    await withSpeechStandIn(context, [LOCAL])
    const page = await context.newPage()
    try {
      await signIn(page, user)
      // A channel open, so that there is a conversation after the header for
      // Tab to go on to.
      await createChannel(page, uniqueName('kbdpanels'))

      for (const name of ['Display settings', 'Read-aloud settings', 'Privacy settings']) {
        const opener = page.getByRole('button', { name, exact: true })
        await opener.focus()
        await page.keyboard.press('Enter')
        const dialog = page.getByRole('dialog', { name })
        await expect(dialog, name).toBeVisible()
        // The focus goes into the panel, as it would after a click.
        await expect
          .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)), { message: name })
          .toBe(true)

        // Tab arrives at a switch in it, and Space turns it over and back.
        const toggle = dialog.getByRole('switch').first()
        await tabTo(page, toggle)
        const before = (await toggle.getAttribute('aria-checked')) ?? 'false'
        const after = before === 'true' ? 'false' : 'true'
        await page.keyboard.press('Space')
        await expect(toggle, name).toHaveAttribute('aria-checked', after)
        await page.keyboard.press('Space')
        await expect(toggle, name).toHaveAttribute('aria-checked', before)

        // Past its last control, Tab goes on to the page, and lands on
        // something the open panel does not cover.
        for (let presses = 0; presses < 30; presses++) {
          if (!(await dialog.evaluate((el) => el.contains(document.activeElement)))) break
          await page.keyboard.press('Tab')
        }
        const covered = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null
          if (!el || el === document.body) return 'the focus went to the page itself'
          const r = el.getBoundingClientRect()
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return hit && (hit === el || el.contains(hit)) ? null : `covered by ${hit?.outerHTML.slice(0, 80)}`
        })
        expect(covered, `${name}: after the panel`).toBeNull()

        await page.keyboard.press('Escape')
        await expect(dialog, name).toHaveCount(0)
        await expect(opener, name).toBeFocused()
      }

      // Recovery opens below its button and leaves the focus there; the
      // next Tab goes into it.
      const recovery = page.getByRole('button', { name: 'Set up recovery', exact: true })
      await recovery.focus()
      await page.keyboard.press('Enter')
      const panel = page.getByRole('region', { name: 'Recovery' })
      await expect(panel).toBeVisible()
      await expect(recovery).toHaveAttribute('aria-expanded', 'true')
      await page.keyboard.press('Tab')
      await expect
        .poll(() => panel.evaluate((el) => el.contains(document.activeElement)))
        .toBe(true)
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
      await expect(recovery).toBeFocused()
    } finally {
      await context.close()
    }
  })

  test('a call is started, muted and left without a mouse, and the focus is not lost', async ({ page }) => {
    test.setTimeout(120_000)
    const channel = uniqueName('kbdcall')
    const user = await registerUser('kbdcall')
    await signIn(page, user)
    await createChannel(page, channel)

    const start = page.getByRole('button', { name: 'Start call' })
    await start.focus()
    await page.keyboard.press('Enter')
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
    // The button the call was started from now ends it, and kept the focus.
    await expect(page.getByRole('button', { name: 'Leave call' })).toBeFocused()

    // The bar comes straight after the skip link, so it is near the top of
    // the page for the keyboard as well as for the eye.
    await page.getByRole('link', { name: 'Skip to the conversation' }).focus()
    const mute = callBar(page).getByRole('button', { name: 'Mute', exact: true })
    await tabTo(page, mute, 10)
    await page.keyboard.press('Enter')
    const unmute = callBar(page).getByRole('button', { name: 'Unmute' })
    await expect(unmute).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(mute).toBeFocused()

    const leave = callBar(page).getByRole('button', { name: 'Leave', exact: true })
    await tabTo(page, leave, 10)
    await page.keyboard.press('Enter')
    await expect(callBar(page)).toHaveCount(0)
    // The bar and the button in it are gone. Left on nothing, the focus
    // would start again from the top of the page on the next Tab.
    expect(await focusedElement(page)).not.toBe('body')
  })

  test('a ringing call is answered without a mouse', async ({ browser }) => {
    test.setTimeout(180_000)
    const [alice, bob] = await Promise.all([registerUser('kbdringer'), registerUser('kbdringee')])
    const channel = uniqueName('kbdring')
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()
    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      const ring = bobPage.getByRole('region', { name: 'Incoming call' })
      await expect(ring).toBeVisible({ timeout: 30_000 })

      // It does not take the focus from whatever Bob is typing; it is right
      // after the skip link, where Tab finds it.
      await bobPage.getByRole('link', { name: 'Skip to the conversation' }).focus()
      await tabTo(bobPage, ring.getByRole('button', { name: 'Answer' }), 10)
      await bobPage.keyboard.press('Enter')

      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
      await expect(ring).toHaveCount(0)
      // The panel and its button are gone; the focus goes on into the call.
      expect(await focusedElement(bobPage)).not.toBe('body')
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })
})
