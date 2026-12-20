import { expect, test } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { sendMessage, signIn, timeline } from '../fixtures/app'

/**
 * Direct messages, which are not a room type in Matrix.
 *
 * A DM is an ordinary room that both sides have listed in their `m.direct`
 * account data. That bookkeeping is entirely the client's, which is why it is
 * worth a browser test: nothing on the server will notice if the client stops
 * writing `m.direct`, and the room would simply turn into a nameless channel
 * in the wrong part of the sidebar.
 */

/** Starts a conversation from the sidebar and waits until it is open. */
async function startConversation(
  page: import('@playwright/test').Page,
  usernames: string[],
): Promise<void> {
  await page.getByRole('button', { name: 'New direct message' }).click()
  await page.getByPlaceholder('alice  or  alice, karl').fill(usernames.join(', '))

  const label = usernames.length > 1 ? 'Start group conversation' : 'Start conversation'
  await page.getByRole('button', { name: label }).click()
}

test.describe('Direct messages', () => {
  test('a direct message reaches the other person and is listed as one', async ({ browser }) => {
    const [alice, bob] = await Promise.all([
      registerUser('dmfrom'),
      registerUser('dmto'),
    ])

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await startConversation(alicePage, [bob.username])

      // A DM takes its name from the other person. The exact string is the
      // SDK's room name, which for someone who has set no display name is
      // their Matrix id — so the test asserts that the name contains Bob,
      // not that it is spelled a particular way.
      const box = alicePage.getByPlaceholder(/^Message #/)
      await expect(box).toBeVisible({ timeout: 20_000 })
      const roomName = (await box.getAttribute('placeholder'))!.replace('Message #', '')
      expect(roomName).toContain(bob.username)

      await sendMessage(alicePage, roomName, 'just between us')

      const row = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
      await expect(row).toBeVisible({ timeout: 20_000 })

      // It has to arrive as a conversation, not as a channel. Checking only
      // that the text showed up would pass even if `m.direct` were never
      // written — the room would simply sit in the wrong list under a name
      // nobody chose. A conversation row carries the other person's presence
      // dot; a channel row carries a `#` or a padlock instead.
      await expect(row.locator('span[title="Online"], span[title="Away"], span[title="Offline"]'))
        .toHaveCount(1)

      await row.click()
      await expect(timeline(bobPage).getByText('just between us'))
        .toBeVisible({ timeout: 20_000 })

      // A reload proves the classification came from the server rather than
      // from what this tab happened to remember.
      await bobPage.reload()
      const afterReload = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
      await expect(afterReload).toBeVisible({ timeout: 30_000 })
      await expect(afterReload.locator('span[title="Online"], span[title="Away"], span[title="Offline"]'))
        .toHaveCount(1)
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('a group conversation reaches everybody in it', async ({ browser }) => {
    // Three sign-ins, three first syncs and three invitations to settle. The
    // default 30-second budget is for a test with one browser in it.
    test.setTimeout(90_000)

    const [alice, bob, carol] = await Promise.all([
      registerUser('grpa'),
      registerUser('grpb'),
      registerUser('grpc'),
    ])

    const contexts = await Promise.all([
      browser.newContext(),
      browser.newContext(),
      browser.newContext(),
    ])
    const [alicePage, bobPage, carolPage] = await Promise.all(
      contexts.map((c) => c.newPage()),
    )

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await signIn(carolPage, carol)

      await alicePage.getByRole('button', { name: 'New direct message' }).click()
      await alicePage.getByPlaceholder('alice  or  alice, karl')
        .fill(`${bob.username}, ${carol.username}`)

      // The form says what it understood before anything is created. Two
      // names typed as one string have to come out as two people.
      await expect(alicePage.getByText('Group conversation with 2 people'))
        .toBeVisible()

      await alicePage.getByRole('button', { name: 'Start group conversation' }).click()

      // A group DM has no name of its own; the client builds one from the
      // members. Send first and check the name afterwards: by the time both
      // other people have the message, both have certainly joined, so a name
      // that is still missing one of them is a real defect rather than a race.
      const box = alicePage.getByPlaceholder(/^Message #/)
      await expect(box).toBeVisible({ timeout: 20_000 })
      const roomName = (await box.getAttribute('placeholder'))!.replace('Message #', '')
      await sendMessage(alicePage, roomName, 'all three of us')

      for (const page of [bobPage, carolPage]) {
        await expect(page.getByRole('button', { name: new RegExp(alice.username) }).first())
          .toBeVisible({ timeout: 30_000 })
        await page.getByRole('button', { name: new RegExp(alice.username) }).first().click()
        await expect(timeline(page).getByText('all three of us'))
          .toBeVisible({ timeout: 20_000 })
      }

      await expect
        .poll(
          async () => (await box.getAttribute('placeholder')) ?? '',
          { timeout: 20_000 },
        )
        .toContain(carol.username)
      expect(await box.getAttribute('placeholder')).toContain(bob.username)
    } finally {
      await Promise.all(contexts.map((c) => c.close()))
    }
  })
})
