import { expect, test } from '@playwright/test'
import { matrixApi, publicRoom, registerUser, uniqueName } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * Commands typed into the message box, between two people.
 *
 * What a component test cannot show: that `/me` arrives at the other side as
 * an action, that the server takes or refuses a topic, and that `/join`
 * finds a channel by the name alone.
 */
test('slash commands act on the channel, and say when they cannot', async ({ browser }) => {
  const channel = uniqueName('slash')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  // Alice made it, so Alice may change its topic; Bob may not.
  await publicRoom(alice, channel, bob)

  const aliceContext = await browser.newContext()
  const bobContext = await browser.newContext()
  const alicePage = await aliceContext.newPage()
  const bobPage = await bobContext.newPage()
  try {
    await signIn(alicePage, alice)
    await openChannel(alicePage, channel)
    await signIn(bobPage, bob)
    await openChannel(bobPage, channel)
    const aliceBox = alicePage.getByPlaceholder(`Message #${channel}`)
    const bobBox = bobPage.getByPlaceholder(`Message #${channel}`)

    // The list offers what a slash can start, and Tab fills one in.
    await aliceBox.pressSequentially('/to')
    await expect(alicePage.getByRole('listbox', { name: 'Commands' })).toBeVisible()
    await aliceBox.press('Tab')
    await expect(aliceBox).toHaveValue('/topic ')

    // A topic Alice may set: the header changes for Bob, and Alice is told.
    await aliceBox.pressSequentially('Release on Friday')
    await aliceBox.press('Enter')
    await expect(alicePage.getByRole('status').filter({ hasText: 'The topic is now “Release on Friday”.' })).toBeVisible({
      timeout: 20_000,
    })
    await expect(aliceBox).toHaveValue('')
    await expect(bobPage.getByText('Release on Friday').first()).toBeVisible({ timeout: 20_000 })

    // One Bob may not: refused in words, and the text stays to be fixed.
    await bobBox.fill('/topic Mine now')
    await bobBox.press('Enter')
    await expect(bobPage.getByRole('alert').filter({ hasText: 'You are not allowed to change the topic of this channel.' })).toBeVisible({
      timeout: 20_000,
    })
    await expect(bobBox).toHaveValue('/topic Mine now')

    // An action arrives as one, name first.
    await aliceBox.fill('/me waves at the team')
    await aliceBox.press('Enter')
    await expect(timeline(bobPage).getByText(`${alice.username} waves at the team`)).toBeVisible({ timeout: 20_000 })

    // A name the box does not know is not sent as a message by mistake.
    await aliceBox.fill('/frobnicate now')
    await aliceBox.press('Enter')
    await expect(alicePage.getByRole('alert').filter({ hasText: 'There is no command /frobnicate.' })).toBeVisible()
    await expect(timeline(bobPage).getByText('/frobnicate now')).toHaveCount(0)

    // /invite opens the invitation with the name in it; it is the dialog
    // that sends, after the question about the past.
    const carol = await registerUser('carol')
    await aliceBox.fill(`/invite ${carol.username}`)
    await aliceBox.press('Enter')
    const dialog = alicePage.getByRole('dialog')
    await expect(dialog.getByLabel('Who to invite')).toHaveValue(carol.username)
    await dialog.getByRole('button', { name: 'Send invite' }).click()
    await expect(dialog.getByText('Invitation sent!')).toBeVisible({ timeout: 20_000 })
  } finally {
    await aliceContext.close()
    await bobContext.close()
  }
})

test('/join finds a channel on this server by its name alone', async ({ browser }) => {
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  const home = uniqueName('home')
  const target = uniqueName('ops')
  await publicRoom(alice, home)
  // Bob's channel, with an address, which Alice is not in.
  await matrixApi(bob, 'POST', '/createRoom', { name: target, preset: 'public_chat', room_alias_name: target })

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, home)
    const box = page.getByPlaceholder(`Message #${home}`)
    await box.fill(`/join ${target}`)
    await box.press('Enter')
    // Joined and opened: the box is now the other channel's.
    await expect(page.getByPlaceholder(`Message #${target}`)).toBeVisible({ timeout: 20_000 })
  } finally {
    await context.close()
  }
})

test('/dm opens a conversation with the person, and /call starts the call in it', async ({ browser }) => {
  test.setTimeout(120_000)
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  const home = uniqueName('home')
  await publicRoom(alice, home)

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, home)
    const box = page.getByPlaceholder(`Message #${home}`)
    await box.fill(`/dm ${bob.username}`)
    await box.press('Enter')

    // The conversation is open: the box now writes to Bob. A conversation is
    // named after the other person, spelled as the server has it.
    const dmBox = page.getByPlaceholder(new RegExp(`^Message #.*${bob.username}`))
    await expect(dmBox).toBeVisible({ timeout: 20_000 })

    await dmBox.fill('/call')
    await dmBox.press('Enter')
    const bar = page.getByRole('region', { name: 'Call', exact: true })
    await expect(bar.getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

    // A second /call does not hang up and join again.
    await dmBox.fill('/call')
    await dmBox.press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'You are already in the call here.' })).toBeVisible()
    await expect(bar.getByRole('status')).toHaveText('Connected')
  } finally {
    await context.close()
  }
})
