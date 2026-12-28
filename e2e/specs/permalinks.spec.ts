import { expect, test } from '@playwright/test'
import { matrixApi, publicRoom, registerUser, sayAs, uniqueName } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * Links to a message.
 *
 * The link is this client's own address with the room and the event after
 * the `#`. Opening it has to work for a message far back in the history,
 * which the page has not loaded, and has to say something sensible to
 * somebody who is not in the room.
 */
test.describe('Links to a message', () => {
  test('a link opens the room at a message from far back, and a link in a message opens in the same tab',
    async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      const alice = await registerUser('linker')
      const roomId = await publicRoom(alice, uniqueName('linked'))
      const { event_id: oldId } = (await matrixApi(
        alice,
        'PUT',
        `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e-old-${Date.now()}`,
        { msgtype: 'm.text', body: 'the decision from March' },
      )) as { event_id: string }
      // More than a first sync brings, so the message has to be fetched.
      for (let i = 0; i < 60; i++) await sayAs(alice, roomId, `later message ${i}`)

      await signIn(page, alice)
      await page.goto(`/#/room/${encodeURIComponent(roomId)}/${encodeURIComponent(oldId)}`)

      const old = timeline(page).getByText('the decision from March')
      await expect(old).toBeInViewport({ timeout: 30_000 })
      // Followed, and taken out of the address: a reload is not a second click.
      await expect.poll(() => new URL(page.url()).hash).toBe('')

      // Copied from the message, it is the same link.
      await old.hover()
      await page.locator(`[id="message-${oldId}"]`).getByRole('button', { name: 'Copy a link to this message' }).click()
      const copied = await page.evaluate(() => navigator.clipboard.readText())
      expect(new URL(copied).hash).toBe(`#/room/${encodeURIComponent(roomId)}/${encodeURIComponent(oldId)}`)

      // Sent in a message and clicked, it opens here, not in a second tab.
      const box = page.getByPlaceholder(/^Message #/)
      await box.fill(`see ${copied}`)
      await box.press('Enter')
      const link = timeline(page).getByRole('link', { name: copied })
      await expect(link).toBeVisible({ timeout: 20_000 })
      await page.mouse.wheel(0, 10_000)
      await expect(old).not.toBeInViewport()
      await link.click()
      await expect(old).toBeInViewport({ timeout: 20_000 })
      expect(context.pages()).toHaveLength(1)
    })

  test('somebody not in the room is told so, and nothing else', async ({ page }) => {
    const [alice, carol] = await Promise.all([registerUser('linkowner'), registerUser('linkstranger')])
    const roomId = await publicRoom(alice, uniqueName('private-ish'))
    const { event_id: eventId } = (await matrixApi(
      alice,
      'PUT',
      `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e-secret-${Date.now()}`,
      { msgtype: 'm.text', body: 'only for members' },
    )) as { event_id: string }

    await signIn(page, carol)
    await page.goto(`/#/room/${encodeURIComponent(roomId)}/${encodeURIComponent(eventId)}`)

    await expect(page.getByText('This link is to a conversation you are not in. Somebody in it can invite you.'))
      .toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('only for members')).toHaveCount(0)
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByText(/conversation you are not in/)).toHaveCount(0)
  })

  /**
   * A link copied on another company's Trapez, posted in a room shared with
   * it. A room's ID and its messages' IDs are the same on every server in
   * it, so the link opens here when the reader is in the conversation. The
   * other company's page is never visited: it is a made-up address here.
   */
  test("a link from another company's Trapez opens here, or says where it is from", async ({ page, context }) => {
    const [alice, carol] = await Promise.all([registerUser('partnerlink'), registerUser('partnerother')])
    const shared = uniqueName('shared')
    const sharedId = await publicRoom(alice, shared)
    const { event_id: decisionId } = (await matrixApi(
      alice,
      'PUT',
      `/rooms/${encodeURIComponent(sharedId)}/send/m.room.message/e2e-decision-${Date.now()}`,
      { msgtype: 'm.text', body: 'the decision we share' },
    )) as { event_id: string }
    const notMineId = await publicRoom(carol, uniqueName('theirs'))
    const lobby = uniqueName('lobby')
    const lobbyId = await publicRoom(alice, lobby)
    const partner = 'https://chat.partner.example/'
    const toShared = `${partner}#/room/${encodeURIComponent(sharedId)}/${encodeURIComponent(decisionId)}`
    const toNotMine = `${partner}#/room/${encodeURIComponent(notMineId)}`
    await sayAs(alice, lobbyId, `see ${toShared}`)
    await sayAs(alice, lobbyId, `and ${toNotMine}`)

    const partnerRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().startsWith(partner)) partnerRequests.push(request.url())
    })
    await signIn(page, alice)
    await openChannel(page, lobby)

    await timeline(page).getByRole('link', { name: toShared }).click()
    await expect(page.getByPlaceholder(`Message #${shared}`)).toBeVisible({ timeout: 20_000 })
    await expect(timeline(page).getByText('the decision we share')).toBeInViewport({ timeout: 20_000 })

    await openChannel(page, lobby)
    await timeline(page).getByRole('link', { name: toNotMine }).click()
    await expect(page.getByText(
      'This link, from chat.partner.example, is to a conversation you are not in. Somebody in it can invite you.',
    )).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open it on chat.partner.example' })).toHaveAttribute('href', toNotMine)

    expect(context.pages()).toHaveLength(1)
    expect(new URL(page.url()).host).not.toBe('chat.partner.example')
    expect(partnerRequests).toEqual([])
  })
})
