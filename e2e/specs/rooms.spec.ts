import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import {
  createChannel,
  openChannel,
  sendMessage,
  signIn,
  timeline,
} from '../fixtures/app'

/**
 * Getting into a channel, and back out of it.
 *
 * `messaging.spec.ts` covers a *public* channel found through the directory.
 * The paths here are the other two ways a channel changes hands — being
 * invited into a private one, and leaving — and they live in the same part of
 * `MatrixContext.tsx` that the refactor is about to move.
 */
test.describe('Channel membership', () => {
  test('an invitation puts a private channel in the other person\'s sidebar', async ({ browser }) => {
    const channel = uniqueName('private')
    const [alice, bob] = await Promise.all([
      registerUser('invhost'),
      registerUser('invguest'),
    ])

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      // Invite-only: the default, and the point of the test. Bob cannot find
      // this channel by browsing, so if it reaches him it got there by invite.
      await createChannel(alicePage, channel)

      await signIn(bobPage, bob)
      await expect(bobPage.getByRole('button', { name: new RegExp(channel) }))
        .toHaveCount(0)

      await alicePage.getByRole('button', { name: 'Invite user to channel' }).click()
      await alicePage.getByPlaceholder('alice  or  @alice:example.org').fill(bob.username)
      await alicePage.getByRole('button', { name: 'Send invite' }).click()
      await expect(alicePage.getByText('Invitation sent!')).toBeVisible({ timeout: 20_000 })

      // Both users are on the same homeserver, so the client joins for Bob
      // rather than asking him — the behaviour the invite dialog promises in
      // words ("People on this server are added straight away"). The federated
      // path, where an Accept/Decline banner appears instead, needs a second
      // homeserver and is not covered here.
      await expect(bobPage.getByRole('button', { name: new RegExp(channel) }).first())
        .toBeVisible({ timeout: 30_000 })

      await openChannel(bobPage, channel)
      await sendMessage(bobPage, channel, 'thanks for the invite')
      await expect(timeline(alicePage).getByText('thanks for the invite'))
        .toBeVisible({ timeout: 20_000 })
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('an invitation sent while you were away is there when you sign in', async ({ browser }) => {
    // The case the event-driven handler cannot cover. Being invited while
    // signed out means the invitation is already waiting in the very first
    // sync, and a listener for a membership change on a room the client has
    // never seen is not a reliable way to hear about it. Nothing else would
    // tell the invited person either: the banner is only for invitations from
    // other servers.
    test.setTimeout(120_000)

    const channel = uniqueName('awaited')
    const [alice, bob] = await Promise.all([
      registerUser('awayhost'),
      registerUser('awayguest'),
    ])

    const aliceContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()

    try {
      await signIn(alicePage, alice)
      await createChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Invite user to channel' }).click()
      await alicePage.getByPlaceholder('alice  or  @alice:example.org').fill(bob.username)
      await alicePage.getByRole('button', { name: 'Send invite' }).click()
      await expect(alicePage.getByText('Invitation sent!')).toBeVisible({ timeout: 20_000 })

      // Only now does Bob arrive, with the invitation already waiting.
      const bobContext = await browser.newContext()
      const bobPage = await bobContext.newPage()
      try {
        await signIn(bobPage, bob)
        await expect(bobPage.getByRole('button', { name: new RegExp(channel) }).first())
          .toBeVisible({ timeout: 60_000 })
      } finally {
        await bobContext.close()
      }
    } finally {
      await aliceContext.close()
    }
  })

  test('leaving a channel removes it, and a reload agrees', async ({ page }) => {
    const stay = uniqueName('stay')
    const go = uniqueName('go')
    const user = await registerUser('leaver')

    await signIn(page, user)
    await createChannel(page, stay)
    await createChannel(page, go)

    await expect(page.getByRole('button', { name: new RegExp(go) }).first())
      .toBeVisible()

    // The leave button only appears on hover, and it sits next to the channel
    // it belongs to rather than in a menu.
    const row = page.getByRole('button', { name: new RegExp(go) }).first()
      .locator('xpath=..')
    await row.hover()
    await row.getByRole('button', { name: 'Leave channel' }).click()

    // Leaving asks first. Worth having: for the last member of a private
    // channel it cannot be undone without a server admin, and the dialog says
    // so.
    await page.getByRole('button', { name: 'Leave', exact: true }).click()

    await expect(page.getByRole('button', { name: new RegExp(go) }))
      .toHaveCount(0, { timeout: 20_000 })

    // The reload is the real assertion. Removing a row from React state is
    // easy and proves nothing; this asks the server what Bob is a member of.
    await page.reload()
    await expect(page.getByRole('button', { name: new RegExp(stay) }).first())
      .toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: new RegExp(go) })).toHaveCount(0)
  })
})
