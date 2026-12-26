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
 * Two cases, both through the real client against the real server.
 *
 * **A channel created now** by somebody the server will not let list it is
 * made invite-only on the spot: a public channel nobody can find would only be
 * a hidden one. This homeserver refuses users named "nolist…" exactly as one
 * told to deny everybody would (e2e/synapse-test.yaml), so the refusal is
 * Synapse's own: the 403 with M_UNKNOWN that the client has to recognise.
 *
 * **A channel left behind** by a refusal before that rule: public, and not in
 * the directory. Its creator should see that it is not listed and be able to
 * list it, and the next person should then find it. It is made the way Synapse
 * made it, straight through the API.
 */

function auth(user: TestUser): Record<string, string> {
  return { Authorization: `Bearer ${user.accessToken}`, 'Content-Type': 'application/json' }
}

/** The one room a freshly registered user is in. */
async function onlyRoomOf(user: TestUser): Promise<string> {
  const response = await fetch(`${SYNAPSE}/_matrix/client/v3/joined_rooms`, { headers: auth(user) })
  const { joined_rooms: rooms } = (await response.json()) as { joined_rooms: string[] }
  expect(rooms).toHaveLength(1)
  return rooms[0]
}

async function joinRuleOf(user: TestUser, roomId: string): Promise<string> {
  const response = await fetch(
    `${SYNAPSE}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.join_rules/`,
    { headers: auth(user) },
  )
  return ((await response.json()) as { join_rule: string }).join_rule
}

/** A public channel created straight through the API, kept out of the directory. */
async function unlistedPublicChannel(owner: TestUser, name: string): Promise<string> {
  const response = await fetch(`${SYNAPSE}/_matrix/client/v3/createRoom`, {
    method: 'POST',
    headers: auth(owner),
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

test.describe('A public channel the server will not list', () => {
  test('is made invite-only as it is created, and says so', async ({ browser }) => {
    const channel = uniqueName('closed')
    const [alice, bob] = await Promise.all([
      registerUser('nolist'),
      registerUser('closedguest'),
    ])
    const context = await browser.newContext()
    const page = await context.newPage()

    try {
      await signIn(page, alice)
      await page.getByRole('button', { name: 'New channel' }).click()
      await page.getByRole('tab', { name: 'Create Channel' }).click()
      await page.getByPlaceholder('general').fill(channel)
      await page.getByRole('switch', { name: 'Public channel' }).click()
      await page.getByRole('button', { name: 'Create Channel', exact: true })
        .and(page.locator('button:not([role="tab"])'))
        .click()

      // The dialog stays and says what the channel is now.
      await expect(page.getByText(`#${channel} is invite-only`)).toBeVisible({ timeout: 20_000 })
      await expect(page.getByText(/It is not encrypted/)).toBeVisible()

      // And the server agrees: invitations only, so the next person cannot
      // walk in by its address either.
      const roomId = await onlyRoomOf(alice)
      expect(await joinRuleOf(alice, roomId)).toBe('invite')
      const walkIn = await fetch(
        `${SYNAPSE}/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
        { method: 'POST', headers: auth(bob), body: '{}' },
      )
      expect(walkIn.status).toBe(403)

      // Done leaves the person in their new channel, ready to invite.
      await page.getByRole('button', { name: 'Done' }).click()
      await expect(page.getByPlaceholder(`Message #${channel}`)).toBeVisible()
    } finally {
      await context.close()
    }
  })
})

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
