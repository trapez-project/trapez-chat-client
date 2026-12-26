import { expect, test, type Page } from '@playwright/test'
import { registerUser, SYNAPSE, uniqueName, type TestUser } from '../fixtures/synapse'
import { joinChannel, signIn } from '../fixtures/app'

/**
 * A public channel that the directory does not have.
 *
 * Found on the test instance: a channel made public on a laptop was missing
 * from Browse Channels on the next person's phone. The homeserver had been
 * told to let nobody list a channel, so Synapse created the room public and
 * unlisted, and said nothing. Its creator still saw it, because Browse
 * Channels also lists channels you are in. Nothing on either screen said why.
 *
 * The refusal itself cannot be shown here: this homeserver allows listing,
 * as the installation guide now tells every homeserver to. What can be shown,
 * through the real client against the real server, is the state the refusal
 * left behind and the way out of it. The channel is made the way Synapse makes
 * it when listing is refused: public, and not in the directory. Its creator
 * should see that it is not listed and be able to list it, and the next
 * person should then find it.
 */

/** A public channel created straight through the API, kept out of the directory. */
async function unlistedPublicChannel(owner: TestUser, name: string): Promise<string> {
  const response = await fetch(`${SYNAPSE}/_matrix/client/v3/createRoom`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${owner.accessToken}`,
      'Content-Type': 'application/json',
    },
    // `public_chat` makes it joinable by anybody; `visibility: private`
    // keeps it out of the directory — exactly what Synapse does on its own
    // when the publication rules say no.
    body: JSON.stringify({ name, preset: 'public_chat', visibility: 'private' }),
  })
  if (!response.ok) throw new Error(`createRoom: ${response.status} ${await response.text()}`)
  return ((await response.json()) as { room_id: string }).room_id
}

async function openBrowse(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New channel' }).click()
  await page.getByRole('tab', { name: 'Browse Channels' }).click()
  await expect(page.getByText('Loading channels…')).toHaveCount(0, { timeout: 20_000 })
}

test.describe('A public channel the directory does not list', () => {
  test('its creator is told and can list it, and then the next person finds it', async ({ browser }) => {
    const channel = uniqueName('unlisted')
    const [alice, bob] = await Promise.all([
      registerUser('unlistedowner'),
      registerUser('unlistedguest'),
    ])
    await unlistedPublicChannel(alice, channel)

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      // Bob's side first: the phone on the test instance.
      await signIn(bobPage, bob)
      await openBrowse(bobPage)
      await expect(bobPage.getByRole('listitem').filter({ hasText: channel })).toHaveCount(0)
      await bobPage.getByRole('button', { name: 'Close' }).click()

      // Alice's side: the laptop. The channel is hers, so it is in her list —
      // and now it says what that list cannot otherwise show.
      await signIn(alicePage, alice)
      await expect(alicePage.getByRole('button', { name: new RegExp(channel) }).first())
        .toBeVisible({ timeout: 20_000 })
      await openBrowse(alicePage)
      const row = alicePage.getByRole('listitem').filter({ hasText: channel })
      await expect(row).toContainText('not listed, so others cannot find it here')

      await row.getByRole('button', { name: `List ${channel} in Browse Channels` }).click()

      // Listed: the list is fetched again and the channel now comes from the
      // directory, unmarked, with no button left to press.
      await expect(row).not.toContainText('not listed', { timeout: 20_000 })
      await expect(row.getByRole('button', { name: /^List / })).toHaveCount(0)

      // And Bob can find it and join it.
      await joinChannel(bobPage, channel)
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })
})
