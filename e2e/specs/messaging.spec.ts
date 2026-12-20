import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import {
  createChannel,
  joinChannel,
  openChannel,
  sendMessage,
  signIn,
  timeline,
} from '../fixtures/app'

/**
 * Two people, two browsers, one channel.
 *
 * These are the tests that secure the refactor of `MatrixContext.tsx`: the
 * timeline, room mapping and message sending they exercise are precisely the
 * code that moves. A pure unit test cannot see a message cross between two
 * clients, which is the one property that has to survive.
 */
test.describe('A conversation between two people', () => {
  test('a message sent by one appears for the other', async ({ browser }) => {
    const channel = uniqueName('talk')
    const [alice, bob] = await Promise.all([
      registerUser('alice'),
      registerUser('bob'),
    ])

    // Separate contexts, not separate pages: two people, each with their own
    // storage and their own session. Two pages in one context would share a
    // login and prove nothing.
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await createChannel(alicePage, channel, { isPublic: true })

      await signIn(bobPage, bob)
      await joinChannel(bobPage, channel)

      await sendMessage(alicePage, channel, 'the eagle lands at noon')

      // Bob never reloads. This only passes if the live timeline delivered it.
      await expect(timeline(bobPage).getByText('the eagle lands at noon')).toBeVisible({
        timeout: 20_000,
      })

      // And back the other way, so the test is not accidentally passing
      // because one direction happens to work.
      await sendMessage(bobPage, channel, 'understood, bringing the sandwiches')
      await expect(
        timeline(alicePage).getByText('understood, bringing the sandwiches'),
      ).toBeVisible({ timeout: 20_000 })

      // Straight on to the next message, without clicking back into the box.
      // While a send is in flight the box disables itself, and a browser blurs
      // an element it disables — so if nothing puts the focus back, every
      // message would have to be followed by a click. A component test under
      // jsdom cannot show this: jsdom does not blur on disable.
      await bobPage.keyboard.type('and the coffee')
      await expect(bobPage.getByPlaceholder(`Message #${channel}`))
        .toHaveValue('and the coffee')
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('markdown is rendered, and a script tag in a message is not', async ({ page }) => {
    const channel = uniqueName('markdown')
    const user = await registerUser('writer')

    await signIn(page, user)
    await createChannel(page, channel)

    await sendMessage(page, channel, '**bold words** and `some code`')
    await expect(timeline(page).locator('strong', { hasText: 'bold words' })).toBeVisible()
    await expect(timeline(page).locator('code', { hasText: 'some code' })).toBeVisible()

    // The unit tests cover the sanitiser directly; this checks that nothing
    // between the input box and the rendered page undoes its work.
    await sendMessage(page, channel, 'look: <script>window.pwned = 1</script>')
    await expect(timeline(page).getByText('look:', { exact: false }).first()).toBeVisible()
    expect(await page.evaluate(() => 'pwned' in window)).toBe(false)
  })

  test('ticking a task-list checkbox rewrites the message, and the right one',
    async ({ page }) => {
      const channel = uniqueName('tasks')
      const user = await registerUser('tasker')

      await signIn(page, user)
      await createChannel(page, channel)

      // Three boxes, so a mistake in which one is meant is visible. The unit
      // tests cover `toggleCheckbox` on its own; this covers the whole path —
      // render, click, work out the index, rewrite the Markdown, send the
      // edit, render again — which is where the three bugs actually lived.
      await sendMessage(page, channel, '- [ ] buy milk\n- [ ] call Anna\n- [ ] book the room')

      // Reload before touching anything. Until the sent event comes back from
      // the server the SDK holds a local echo whose id is provisional, and an
      // edit referring to it is refused. A reload rebuilds the timeline from
      // the server, so every message has a real id. See the note in
      // `sendMessage`, and the silent-failure entry in TODO.md.
      await page.reload()
      await openChannel(page, channel)

      const boxes = timeline(page).locator('input[type="checkbox"]')
      await expect(boxes).toHaveCount(3, { timeout: 20_000 })
      await expect(boxes.nth(0)).not.toBeChecked()
      await expect(boxes.nth(1)).not.toBeChecked()
      await expect(boxes.nth(2)).not.toBeChecked()

      await boxes.nth(1).click()

      // The middle one, and only the middle one. An off-by-one would tick a
      // neighbour and this is what would catch it.
      await expect(boxes.nth(1)).toBeChecked({ timeout: 20_000 })
      await expect(boxes.nth(0)).not.toBeChecked()
      await expect(boxes.nth(2)).not.toBeChecked()

      // It is a real edit, so it survives a reload rather than living only in
      // the browser's own state.
      await page.reload()
      await openChannel(page, channel)
      const afterReload = timeline(page).locator('input[type="checkbox"]')
      await expect(afterReload.nth(1)).toBeChecked({ timeout: 20_000 })
      await expect(afterReload.nth(0)).not.toBeChecked()
    })
})
