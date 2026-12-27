import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { directRoomWith, rawEvents, registerUser } from '../fixtures/synapse'
import { createChannel, sendMessage, signIn, timeline } from '../fixtures/app'

/**
 * What the homeserver is left holding.
 *
 * Every other test in this suite asks what the screen shows. These ask the
 * homeserver instead, with a real access token, because the claim being made
 * is about the server and cannot be checked from the client's own window:
 * the client renders what it decrypted either way.
 */
test.describe('Encrypted rooms', () => {
  // The engine migrates its database the first time it opens one, and two
  // browsers do it twice. The suite's usual thirty seconds is not short here,
  // it is the wrong order of magnitude.
  test.describe.configure({ timeout: 180_000 })

  /** Starts a conversation from the sidebar and waits until it is open. */
  async function startConversation(page: Page, username: string): Promise<string> {
    await page.getByRole('button', { name: 'New direct message' }).click()
    await page.getByPlaceholder('alice  or  alice, karl').fill(username)
    await page.getByRole('button', { name: 'Start conversation' }).click()

    const box = page.getByPlaceholder(/^Message #/)
    await expect(box).toBeVisible({ timeout: 20_000 })
    return (await box.getAttribute('placeholder'))!.replace('Message #', '')
  }

  test('a conversation reaches the other person, and the server holds only ciphertext',
    async ({ browser }) => {
      const [alice, bob] = await Promise.all([
        registerUser('encfrom'),
        registerUser('encto'),
      ])

      const aliceContext = await browser.newContext()
      const bobContext = await browser.newContext()
      const alicePage = await aliceContext.newPage()
      const bobPage = await bobContext.newPage()

      try {
        await signIn(alicePage, alice)
        await signIn(bobPage, bob)

        const roomName = await startConversation(alicePage, bob.username)

        // The badge beside the name, which is the whole of what a person is
        // told about this.
        await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' }))
          .toBeVisible({ timeout: 30_000 })

        const secret = 'the cellar key is under the third flowerpot'
        await sendMessage(alicePage, roomName, secret)

        // --- The other person can read it ---------------------------------
        const row = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
        await expect(row).toBeVisible({ timeout: 30_000 })
        await row.click()
        await expect(timeline(bobPage)).toContainText(secret, { timeout: 60_000 })

        // --- The server cannot ---------------------------------------------
        // Alice's own token, so this is not a question of permissions: this
        // is everything the homeserver has about the room, handed to somebody
        // who is in it.
        const roomId = await directRoomWith(alice, bob.userId)
        const events = await rawEvents(alice, roomId)

        const messages = events.filter((e) => e.type === 'm.room.message')
        expect(messages).toEqual([])
        expect(events.some((e) => e.type === 'm.room.encrypted')).toBe(true)
        expect(JSON.stringify(events)).not.toContain('flowerpot')
      } finally {
        await aliceContext.close()
        await bobContext.close()
      }
    })

  test('a private channel is encrypted, an open one says it is not', async ({ page }) => {
    const user = await registerUser('modeteller')
    await signIn(page, user)

    await createChannel(page, 'cellar')
    await expect(page.getByRole('button', { name: 'Encryption: Encrypted' }))
      .toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Encryption: Encrypted' }).click()
    await expect(page.getByLabel('Encryption', { exact: true }))
      .toContainText('Only the people in this conversation can read it')

    await createChannel(page, 'market-square', { isPublic: true })
    const open = page.getByRole('button', { name: 'Encryption: Not encrypted' })
    await expect(open).toBeVisible({ timeout: 30_000 })

    await open.click()
    await expect(page.getByLabel('Encryption', { exact: true })).toContainText('Anybody on this server')
  })

  test('turning the switch off really does leave the channel readable', async ({ page }) => {
    // The counterpart to the first test. Without it, a client that wrote the
    // encryption event into every room would pass that one and this suite
    // would never notice that the switch does nothing.
    const user = await registerUser('plainspoken')
    await signIn(page, user)

    await createChannel(page, 'minutes', { encrypted: false })
    await expect(page.getByRole('button', { name: 'Encryption: Not encrypted' }))
      .toBeVisible({ timeout: 30_000 })

    await sendMessage(page, 'minutes', 'nothing confidential here')

    const rooms = await (await fetch(
      `${process.env.TRAPEZ_E2E_SYNAPSE ?? 'http://synapse-e2e:8008'}/_matrix/client/v3/joined_rooms`,
      { headers: { Authorization: `Bearer ${user.accessToken}` } },
    )).json() as { joined_rooms: string[] }

    const bodies: string[] = []
    for (const roomId of rooms.joined_rooms) {
      for (const event of await rawEvents(user, roomId)) {
        if (event.type === 'm.room.message') bodies.push(String(event.content.body ?? ''))
      }
    }
    expect(bodies).toContain('nothing confidential here')
  })
})
