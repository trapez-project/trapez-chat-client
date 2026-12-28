import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SYNAPSE, directRoomWith, rawEvents, registerUser } from '../fixtures/synapse'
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
    await page.getByRole('button', { name: 'New direct message', exact: true }).click()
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

  test('a picture reaches the other person, and the server holds only ciphertext of it too',
    async ({ browser }) => {
      // The room encrypts its events, but a file is uploaded before there is
      // an event. Until this was built, the picture went up as it was and lay
      // readable on the server, next to a message nobody else could read.
      const [alice, bob] = await Promise.all([
        registerUser('picfrom'),
        registerUser('picto'),
      ])

      const aliceContext = await browser.newContext()
      const bobContext = await browser.newContext()
      const alicePage = await aliceContext.newPage()
      const bobPage = await bobContext.newPage()

      try {
        await signIn(alicePage, alice)
        await signIn(bobPage, bob)

        await startConversation(alicePage, bob.username)
        await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' }))
          .toBeVisible({ timeout: 30_000 })

        const png = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64',
        )
        const uploaded = alicePage.waitForResponse(
          (response) => response.url().includes('/upload') && response.request().method() === 'POST',
        )
        await alicePage.locator('input[type="file"]').setInputFiles({
          name: 'floor-plan.png',
          mimeType: 'image/png',
          buffer: png,
        })
        const upload = await uploaded

        // Under no name: the name is part of the message, and the message is
        // encrypted.
        expect(upload.request().url()).not.toContain('floor-plan')

        // --- The server holds ciphertext ------------------------------------
        const { content_uri: mxc } = (await upload.json()) as { content_uri: string }
        const stored = await fetch(
          `${SYNAPSE}/_matrix/client/v1/media/download/${mxc.slice('mxc://'.length)}`,
          { headers: { Authorization: `Bearer ${alice.accessToken}` } },
        )
        expect(stored.ok).toBe(true)
        const bytes = Buffer.from(await stored.arrayBuffer())
        expect(bytes).toHaveLength(png.length)
        expect(bytes.equals(png)).toBe(false)
        expect(bytes.subarray(1, 4).toString('latin1')).not.toBe('PNG')

        // --- Both of them see the picture -----------------------------------
        await expect(alicePage.getByRole('img', { name: 'floor-plan.png' }))
          .toBeVisible({ timeout: 30_000 })
        const row = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
        await expect(row).toBeVisible({ timeout: 30_000 })
        await row.click()
        await expect(bobPage.getByRole('img', { name: 'floor-plan.png' }))
          .toBeVisible({ timeout: 60_000 })
        await expect(bobPage.getByText('This file was stored unencrypted')).toHaveCount(0)
      } finally {
        await aliceContext.close()
        await bobContext.close()
      }
    })

  test('a preview added in the message box travels inside the encrypted message, picture and all',
    async ({ browser }) => {
      // Alice's server fetches the preview once, as she asks it to; it then
      // goes inside her message, encrypted with it. Bob sees the card without
      // his own server visiting the site or learning the link.
      const [alice, bob] = await Promise.all([
        registerUser('pvfrom'),
        registerUser('pvto'),
      ])

      // The picture the site's preview points at, as the homeserver would
      // have stored it when fetching the page.
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      )
      const stored = await fetch(`${SYNAPSE}/_matrix/media/v3/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.accessToken}`, 'Content-Type': 'image/png' },
        body: png,
      })
      const { content_uri: sitePicture } = (await stored.json()) as { content_uri: string }

      const aliceContext = await browser.newContext()
      const bobContext = await browser.newContext()
      // The test homeserver fetches no previews; what it would have answered
      // is staged here. The request still has to leave Alice's page for it.
      await aliceContext.route('**/preview_url**', (route) => route.fulfill({
        json: {
          'og:title': 'Quarterly agenda',
          'og:description': 'Room 4, ten o’clock.',
          'og:image': sitePicture,
          'og:image:type': 'image/png',
        },
      }))
      const alicePage = await aliceContext.newPage()
      const bobPage = await bobContext.newPage()
      const bobAsked: string[] = []
      bobPage.on('request', (request) => {
        if (request.url().includes('preview_url')) bobAsked.push(request.url())
      })

      try {
        await signIn(alicePage, alice)
        await signIn(bobPage, bob)

        await startConversation(alicePage, bob.username)
        await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' }))
          .toBeVisible({ timeout: 30_000 })

        const box = alicePage.getByPlaceholder(/^Message #/)
        await box.fill('The agenda: https://agenda.example.org/q1')
        await expect(alicePage.getByText('It is encrypted with the message.')).toBeVisible()
        await alicePage.getByRole('button', { name: 'Add a preview of agenda.example.org' }).click()
        await expect(alicePage.getByText('Goes along with the message.')).toBeVisible()

        const pictureUploaded = alicePage.waitForResponse(
          (response) => response.url().includes('/upload') && response.request().method() === 'POST',
        )
        await box.press('Enter')
        const upload = await pictureUploaded

        // --- The picture went up as ciphertext -------------------------------
        const { content_uri: copy } = (await upload.json()) as { content_uri: string }
        const held = await fetch(
          `${SYNAPSE}/_matrix/client/v1/media/download/${copy.slice('mxc://'.length)}`,
          { headers: { Authorization: `Bearer ${alice.accessToken}` } },
        )
        const bytes = Buffer.from(await held.arrayBuffer())
        expect(bytes.subarray(1, 4).toString('latin1')).not.toBe('PNG')

        // --- Bob sees the card, and asked nobody for it ----------------------
        const row = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
        await expect(row).toBeVisible({ timeout: 30_000 })
        await row.click()
        const bobTimeline = timeline(bobPage)
        await expect(bobTimeline.getByRole('link', { name: 'Quarterly agenda' })).toBeVisible({ timeout: 60_000 })
        await expect(bobTimeline).toContainText('Room 4, ten o’clock.')
        await expect(bobTimeline).toContainText(/Preview sent by/)
        await expect(bobTimeline.locator('img[src^="blob:"]')).toBeVisible({ timeout: 30_000 })
        expect(bobAsked).toEqual([])

        // --- The server holds none of it in the clear -------------------------
        const roomId = await directRoomWith(alice, bob.userId)
        const events = await rawEvents(alice, roomId)
        expect(events.filter((e) => e.type === 'm.room.message')).toEqual([])
        expect(JSON.stringify(events)).not.toContain('Quarterly agenda')
        expect(JSON.stringify(events)).not.toContain('agenda.example.org')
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
