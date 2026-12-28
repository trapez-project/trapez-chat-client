import { expect, test, type Page } from '@playwright/test'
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
 * What a person can do to a message, end to end.
 *
 * Every one of these reloads the page before touching a message, and the
 * reason is the same in each case: until the sent event comes back through a
 * sync the SDK holds a local echo whose id begins with "~", and any event
 * referring to it — a reaction, an edit, a redaction, a reply — is refused
 * with "refers to unsent local echo". A reload rebuilds the timeline from the
 * server, so every message has a real id. The note in `fixtures/app.ts` says
 * the same thing at more length.
 *
 * The controls are addressed by their accessible names, as everything here
 * is. An icon button without one could not be driven from this file at all,
 * which is the second line of defence behind the axe gate.
 */

/**
 * Waits until Synapse has accepted what a click sent.
 *
 * The screen is no proof: an edit, a reply or a deletion shows at once as a
 * local echo, and a reload before the server has it throws it away. A test
 * that waited for the screen and then reloaded failed about once in a
 * hundred runs, when the run was busy enough.
 */
async function acceptedAfter(page: Page, endpoint: 'send' | 'redact', click: () => Promise<void>) {
  const accepted = page.waitForResponse(
    (r) => new RegExp(`/_matrix/client/v3/rooms/[^/]+/${endpoint}/`).test(r.url()) && r.ok(),
    { timeout: 20_000 },
  )
  await click()
  await accepted
}

test.describe('Reactions', () => {
  test('two people react to the same message, and one takes it back',
    async ({ browser }) => {
      const channel = uniqueName('react')
      const [alice, bob] = await Promise.all([
        registerUser('alice'),
        registerUser('bob'),
      ])

      const aliceContext = await browser.newContext()
      const bobContext = await browser.newContext()
      const alicePage = await aliceContext.newPage()
      const bobPage = await bobContext.newPage()

      try {
        await signIn(alicePage, alice)
        await createChannel(alicePage, channel, { isPublic: true })

        await signIn(bobPage, bob)
        await joinChannel(bobPage, channel)

        await sendMessage(alicePage, channel, 'the release is out')
        await expect(timeline(bobPage).getByText('the release is out')).toBeVisible({
          timeout: 20_000,
        })

        await alicePage.reload()
        await openChannel(alicePage, channel)

        await timeline(alicePage).getByRole('button', { name: 'Add a reaction' })
          .first().click()
        await alicePage.getByRole('button', { name: 'thumbs up' }).click()

        // Hers, so it is drawn as pressed and offers to be taken back.
        const hers = timeline(alicePage).getByRole('button', { name: /👍/ })
        await expect(hers).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 })

        // Bob never reloads: this only passes if the reaction arrived live.
        const his = timeline(bobPage).getByRole('button', { name: /👍/ })
        await expect(his).toBeVisible({ timeout: 20_000 })
        await expect(his).toHaveAttribute('aria-pressed', 'false')

        // Two people, one emoji, one chip — the count is of people, not events.
        await his.click()
        await expect(his).toContainText('2', { timeout: 20_000 })
        await expect(hers).toContainText('2', { timeout: 20_000 })

        // Taking yours back is a redaction of your own reaction event, and it
        // reaches the other person like anything else.
        await hers.click()
        await expect(hers).toContainText('1', { timeout: 20_000 })
        await expect(his).toContainText('1', { timeout: 20_000 })
      } finally {
        await aliceContext.close()
        await bobContext.close()
      }
    })
})

test.describe('Editing a message from the interface', () => {
  test('the message changes for good, not just on this screen', async ({ page }) => {
    const channel = uniqueName('edit')
    const user = await registerUser('editor')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'the meeting is at four')

    await page.reload()
    await openChannel(page, channel)

    await timeline(page).getByRole('button', { name: 'Edit this message' }).first().click()
    const box = page.getByRole('textbox', { name: 'Edit message' })
    await expect(box).toHaveValue('the meeting is at four')
    await box.fill('the meeting is at five')
    await acceptedAfter(page, 'send', () => page.getByRole('button', { name: 'Save' }).click())

    await expect(timeline(page).getByText('the meeting is at five')).toBeVisible({
      timeout: 20_000,
    })
    await expect(timeline(page).getByText('the meeting is at four')).toHaveCount(0)

    // A Matrix edit, so it survives a reload rather than living in this tab.
    await page.reload()
    await openChannel(page, channel)
    await expect(timeline(page).getByText('the meeting is at five')).toBeVisible({
      timeout: 20_000,
    })
  })

  test('offers no edit on somebody else’s message', async ({ browser }) => {
    const channel = uniqueName('noedit')
    const [alice, bob] = await Promise.all([
      registerUser('alice'),
      registerUser('bob'),
    ])

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await createChannel(alicePage, channel, { isPublic: true })
      await signIn(bobPage, bob)
      await joinChannel(bobPage, channel)

      await sendMessage(alicePage, channel, 'mine, not yours')
      await expect(timeline(bobPage).getByText('mine, not yours')).toBeVisible({
        timeout: 20_000,
      })

      // Bob can react to it and reply to it, but the server would refuse his
      // edit — so the control is not there to be pressed.
      await expect(timeline(bobPage).getByRole('button', { name: 'Add a reaction' }))
        .toHaveCount(1)
      await expect(timeline(bobPage).getByRole('button', { name: 'Edit this message' }))
        .toHaveCount(0)
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })
})

test.describe('Deleting a message', () => {
  test('asks first, then removes it for good', async ({ page }) => {
    const channel = uniqueName('delete')
    const user = await registerUser('deleter')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'keep this one')
    await sendMessage(page, channel, 'said in haste')

    await page.reload()
    await openChannel(page, channel)

    await timeline(page).getByRole('button', { name: 'Delete this message' }).nth(1).click()
    await expect(page.getByText('Delete this message for everyone?')).toBeVisible()
    await acceptedAfter(page, 'redact', () => page.getByRole('button', { name: 'Delete', exact: true }).click())

    await expect(timeline(page).getByText('said in haste')).toHaveCount(0, {
      timeout: 20_000,
    })
    // The right one, and only the right one.
    await expect(timeline(page).getByText('keep this one')).toBeVisible()
    // What is left says something was removed rather than nothing at all.
    await expect(timeline(page).getByText(/message deleted/)).toBeVisible()

    await page.reload()
    await openChannel(page, channel)
    await expect(timeline(page).getByText('said in haste')).toHaveCount(0, {
      timeout: 20_000,
    })
  })
})

test.describe('Replying to a message', () => {
  test('the reply quotes what it answers and stays in the channel', async ({ page }) => {
    const channel = uniqueName('reply')
    const user = await registerUser('replier')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'who is bringing the coffee?')

    await page.reload()
    await openChannel(page, channel)

    await timeline(page).getByRole('button', { name: 'Reply to this message' })
      .first().click()
    await page.getByRole('textbox', { name: /^Reply to / }).fill('I am')
    await acceptedAfter(page, 'send', () => page.getByRole('button', { name: 'Reply', exact: true }).click())

    await expect(timeline(page).getByText('I am')).toBeVisible({ timeout: 20_000 })

    // The quote is a control, and pressing it goes to what was answered.
    await page.reload()
    await openChannel(page, channel)
    const quote = timeline(page).getByRole('button', { name: /that this replies to/ })
    await expect(quote).toBeVisible({ timeout: 20_000 })
    await expect(quote).toContainText('who is bringing the coffee?')

    // A reply is not a thread: nothing opened the thread pane, and the
    // message carries no thread reply count.
    await expect(page.getByText('1 reply')).toHaveCount(0)
  })
})

test.describe('Pinned messages', () => {
  test('pinning shows the message in the channel’s pinned list', async ({ page }) => {
    const channel = uniqueName('pin')
    const user = await registerUser('pinner')

    await signIn(page, user)
    // Whoever creates a channel may change its state, so this person may pin
    // — though in a version 12 room the power levels event does not say so.
    // See `roomCreators` in `src/matrix/messages.ts`.
    await createChannel(page, channel)
    await sendMessage(page, channel, 'the door code is on the whiteboard')

    await page.reload()
    await openChannel(page, channel)

    await expect(page.getByRole('button', { name: /pinned message/ })).toHaveCount(0)

    await timeline(page).getByRole('button', { name: 'Pin this message' }).first().click()

    const strip = page.getByRole('button', { name: /1 pinned message/ })
    await expect(strip).toBeVisible({ timeout: 20_000 })

    await strip.click()
    const panel = page.getByRole('dialog', { name: 'Pinned messages' })
    await expect(panel.getByText('the door code is on the whiteboard')).toBeVisible()

    // Pinning is room state, so it is the channel's and survives a reload.
    await page.reload()
    await openChannel(page, channel)
    await expect(page.getByRole('button', { name: /1 pinned message/ })).toBeVisible({
      timeout: 20_000,
    })

    await page.getByRole('button', { name: /1 pinned message/ }).click()
    // From the list, not from the message. Both offer it once a message is
    // pinned, and either would do — but naming which one keeps the test
    // honest about what it is exercising.
    await page.getByRole('dialog', { name: 'Pinned messages' })
      .getByRole('button', { name: /^Unpin/ })
      .click()
    await expect(page.getByRole('button', { name: /pinned message/ })).toHaveCount(0, {
      timeout: 20_000,
    })
  })
})

test.describe('Code blocks and the message source', () => {
  test('a code block copies its code, and the source shows what the server holds', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const channel = uniqueName('code')
    const user = await registerUser('coder')

    await signIn(page, user)
    // Private, so encrypted: the source then has two halves to show.
    await createChannel(page, channel)
    await sendMessage(page, channel, '```js\nconst answer = 42\n```')
    await page.reload()
    await openChannel(page, channel)

    const block = timeline(page).locator('pre').first()
    await expect(block).toContainText('const answer = 42', { timeout: 30_000 })
    await block.hover()
    await timeline(page).getByRole('button', { name: 'Copy code' }).click()
    await expect(timeline(page).getByRole('button', { name: 'Copied' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('const answer = 42')

    await block.hover()
    await timeline(page).getByRole('button', { name: 'View the message source' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Message source' })
    await expect(dialog.getByRole('region', { name: 'As this device reads it, decrypted' }))
      .toContainText('const answer = 42')
    const stored = dialog.getByRole('region', { name: 'As the server holds it, encrypted' })
    await expect(stored).toContainText('"type": "m.room.encrypted"')
    await expect(stored).not.toContainText('answer')

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
})
