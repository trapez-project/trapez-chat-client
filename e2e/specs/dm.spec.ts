import { expect, test } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { sendInto, sendMessage, signIn, timeline } from '../fixtures/app'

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
  await page.getByRole('button', { name: 'New direct message', exact: true }).click()
  await page.getByPlaceholder('alice  or  alice, karl').fill(usernames.join(', '))

  const label = usernames.length > 1 ? 'Start group conversation' : 'Start conversation'
  await page.getByRole('button', { name: label }).click()
}

test.describe('Direct messages', () => {
  test('a direct message reaches the other person and is listed as one', async ({ browser }) => {
    // Two browsers, two first syncs, an invitation to be accepted and a
    // reload. The default thirty seconds is a budget for a test with one
    // browser in it, and every wait inside here has to fit within whatever
    // this says — which is how this test came to fail intermittently once the
    // waits inside it were made more patient.
    test.setTimeout(120_000)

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
      // Polled, because the room reaches Bob before it is a conversation to
      // him. The invitation auto-joins him, and only then does his client
      // write `m.direct` — so for a moment the room sits under Channels with
      // the name the server gave it. Worth knowing; worth fixing one day,
      // since what the sidebar shows first is wrong.
      await expect(row.locator('span[title="Online"], span[title="Away"], span[title="Offline"]'))
        .toHaveCount(1, { timeout: 30_000 })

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
    // Three sign-ins, three first syncs and three invitations to settle, and
    // every wait inside this test has to fit within this budget.
    test.setTimeout(180_000)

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

      await alicePage.getByRole('button', { name: 'New direct message', exact: true }).click()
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
      await sendInto(alicePage, box, 'all three of us')

      for (const page of [bobPage, carolPage]) {
        // Generous, and deliberately so. Three clients are each accepting an
        // invitation, and only once a client has joined does the room appear
        // in its sidebar. Under load that has taken over thirty seconds here.
        await expect(page.getByRole('button', { name: new RegExp(alice.username) }).first())
          .toBeVisible({ timeout: 60_000 })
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

  test('a hidden conversation comes back when the other person writes', async ({ browser }) => {
    // The claim under test is "archiving a conversation", and archiving in
    // Matrix is not leaving: the room keeps both members, and a tag says the
    // client should stop showing it. Nothing on the server enforces that, so
    // if the client stopped reading the tag, or stopped clearing it, the only
    // symptom would be a conversation that will not go away — or one that
    // never comes back. Both are silent.
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([
      registerUser('hidea'),
      registerUser('hideb'),
    ])

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await startConversation(alicePage, [bob.username])

      const box = alicePage.getByPlaceholder(/^Message #/)
      await expect(box).toBeVisible({ timeout: 20_000 })
      const roomName = (await box.getAttribute('placeholder'))!.replace('Message #', '')

      await sendMessage(alicePage, roomName, 'before it goes away')

      // Bob has to have joined before Alice hides it, or he cannot write back.
      const bobRow = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
      await expect(bobRow).toBeVisible({ timeout: 30_000 })
      await bobRow.click()
      await expect(timeline(bobPage).getByText('before it goes away'))
        .toBeVisible({ timeout: 20_000 })

      // Hide it. The control is named for what it does — the conversation is
      // not left, and the other person is not told.
      const aliceRow = alicePage.getByRole('button', { name: new RegExp(bob.username) }).first()
      await aliceRow.hover()
      await alicePage.getByRole('button', { name: `Hide conversation ${roomName}` }).click()
      await alicePage.getByRole('button', { name: 'Hide', exact: true }).click()

      await expect(alicePage.getByRole('button', { name: new RegExp(bob.username) }))
        .toHaveCount(0, { timeout: 20_000 })

      // Bob never saw any of that: hiding is one person's view of the room.
      await expect(bobPage.getByRole('button', { name: new RegExp(alice.username) }).first())
        .toBeVisible()

      await sendInto(bobPage, bobPage.getByPlaceholder(/^Message #/), 'and here I am again')

      // Back, without Alice doing anything. This is the half that an ordinary
      // "it disappeared" test would miss.
      await expect(alicePage.getByRole('button', { name: new RegExp(bob.username) }).first())
        .toBeVisible({ timeout: 30_000 })
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })
})
