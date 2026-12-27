import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import { createChannel, openChannel, signIn, timeline } from '../fixtures/app'

/**
 * Naming somebody, and seeing that they are writing.
 *
 * Both need two people and a live connection, which is why they are here
 * rather than in a component test: the member list the autocomplete offers
 * comes from the room, and `m.typing` only exists while a sync is running.
 */
test.describe('Mentions and typing', () => {
  test('the autocomplete offers the people in the room, and completes one', async ({
    browser,
  }) => {
    const [anna, bob] = await Promise.all([registerUser('anna'), registerUser('bob')])
    const channel = uniqueName('mention')

    const annaContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const annaPage = await annaContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(annaPage, anna)
      await createChannel(annaPage, channel)

      await signIn(bobPage, bob)
      await annaPage.getByRole('button', { name: 'Invite user to channel' }).click()
      await annaPage.getByPlaceholder('alice  or  @alice:example.org').fill(bob.username)
      await annaPage.getByRole('button', { name: 'Send invite' }).click()
      await expect(annaPage.getByText('Invitation sent!')).toBeVisible({ timeout: 20_000 })
      // The invite dialog stays open until it is dismissed, and it covers the
      // whole window. Anything that clicks on the room underneath it — the
      // message box, for one — waits for a click that can never land.
      await annaPage.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(annaPage.getByText('Invitation sent!')).toHaveCount(0)
      await expect(bobPage.getByRole('button', { name: new RegExp(channel) }).first())
        .toBeVisible({ timeout: 30_000 })
      await openChannel(bobPage, channel)

      const box = annaPage.getByPlaceholder(`Message #${channel}`)
      await box.click()
      // The first three letters of Bob's generated username. Nobody has set a
      // display name, so the member list knows both of them by their ids.
      await box.pressSequentially(`@${bob.username.slice(0, 3)}`)

      const list = annaPage.getByRole('listbox', { name: 'People you can mention' })
      await expect(list).toBeVisible({ timeout: 20_000 })
      const option = list.getByRole('option', { name: new RegExp(bob.username) })
      await expect(option).toBeVisible()

      // Enter picks the name rather than sending the half-written message.
      await annaPage.keyboard.press('Enter')
      await expect(list).toHaveCount(0)
      await expect(box).toHaveValue(new RegExp(`^@${bob.username}`))
      await expect(timeline(bobPage).getByText(bob.username)).toHaveCount(0)

      // And now it sends, mention and all.
      await box.pressSequentially('the lift is stuck')
      const sent = annaPage.waitForResponse(
        (r) => /\/_matrix\/client\/v3\/rooms\/.*\/send\//.test(r.url()) && r.ok(),
        { timeout: 20_000 },
      )
      await annaPage.keyboard.press('Enter')
      await sent

      await expect(timeline(bobPage).getByText(/the lift is stuck/)).toBeVisible({
        timeout: 20_000,
      })
    } finally {
      await annaContext.close()
      await bobContext.close()
    }
  })

  test('the other person sees that somebody is writing', async ({ browser }) => {
    const [anna, bob] = await Promise.all([registerUser('anna'), registerUser('bob')])
    const channel = uniqueName('typing')

    const annaContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const annaPage = await annaContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(annaPage, anna)
      await createChannel(annaPage, channel)

      await signIn(bobPage, bob)
      await annaPage.getByRole('button', { name: 'Invite user to channel' }).click()
      await annaPage.getByPlaceholder('alice  or  @alice:example.org').fill(bob.username)
      await annaPage.getByRole('button', { name: 'Send invite' }).click()
      await expect(annaPage.getByText('Invitation sent!')).toBeVisible({ timeout: 20_000 })
      // The invite dialog stays open until it is dismissed, and it covers the
      // whole window. Anything that clicks on the room underneath it — the
      // message box, for one — waits for a click that can never land.
      await annaPage.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(annaPage.getByText('Invitation sent!')).toHaveCount(0)
      await expect(bobPage.getByRole('button', { name: new RegExp(channel) }).first())
        .toBeVisible({ timeout: 30_000 })
      await openChannel(bobPage, channel)

      const box = annaPage.getByPlaceholder(`Message #${channel}`)

      // `m.typing` expires. The client stops announcing a few seconds after
      // the last keystroke, which is the right behaviour and makes a single
      // "type once, then look" assertion a race. Typing again on every poll
      // is what a person doing this for real would look like.
      await expect
        .poll(
          async () => {
            await box.fill(`still writing ${Date.now()}`)
            return bobPage.getByText(/ is typing…$/).count()
          },
          { timeout: 20_000 },
        )
        .toBeGreaterThan(0)

      // And it goes away again once the message is on its way.
      await box.fill('done')
      const sent = annaPage.waitForResponse(
        (r) => /\/_matrix\/client\/v3\/rooms\/.*\/send\//.test(r.url()) && r.ok(),
        { timeout: 20_000 },
      )
      await annaPage.keyboard.press('Enter')
      await sent

      await expect(bobPage.getByText(/ is typing…$/)).toHaveCount(0, { timeout: 20_000 })
    } finally {
      await annaContext.close()
      await bobContext.close()
    }
  })
})
