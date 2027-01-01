import { expect, test } from '@playwright/test'
import { directRoomWith, matrixApi, rawEvents, registerUser } from '../fixtures/synapse'
import { sendInto, signIn, timeline } from '../fixtures/app'

/**
 * The conversation with nobody but oneself.
 *
 * What only a real Synapse can show: that the room can be made at all (it
 * refuses an invitation to oneself, which is how a direct message is
 * started), that it holds ciphertext and one member, that the same room is
 * found again after a reload and from a second browser, and that it stops
 * being called a note to oneself once somebody else is invited.
 */
test.describe('Note to self', () => {
  test.describe.configure({ timeout: 120_000 })

  test('is made on first opening, encrypted, and found again', async ({ page, browser }) => {
    const anna = await registerUser('noteself')
    await signIn(page, anna)
    const entry = page.getByRole('button', { name: 'Note to self', exact: true })
    const joined = async () =>
      ((await matrixApi(anna, 'GET', '/joined_rooms')) as { joined_rooms: string[] }).joined_rooms

    // Listed, and nothing on the server until it is wanted.
    await expect(entry).toBeVisible()
    expect(await joined()).toEqual([])

    await entry.click()
    const box = page.getByPlaceholder('Write yourself a note…')
    await expect(box).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('button', { name: 'Encryption: Encrypted' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start call' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Invite user to channel' })).toHaveCount(0)
    await box.fill('/')
    await expect(page.getByRole('option', { name: /^\/me/ })).toBeVisible()
    await expect(page.getByRole('option', { name: /^\/call/ })).toHaveCount(0)

    await sendInto(page, box, 'buy more flowerpots')
    await expect(timeline(page)).toContainText('buy more flowerpots')

    const roomId = await directRoomWith(anna, anna.userId)
    const events = await rawEvents(anna, roomId)
    expect(events.filter((e) => e.type === 'm.room.message')).toEqual([])
    expect(events.filter((e) => e.type === 'm.room.encrypted')).toHaveLength(1)
    expect(JSON.stringify(events)).not.toContain('flowerpots')

    await page.reload()
    await expect(entry).toBeVisible({ timeout: 30_000 })
    await entry.click()
    await expect(timeline(page)).toContainText('buy more flowerpots', { timeout: 30_000 })

    // A second browser opens the same one rather than making another. So
    // does a direct message to one's own name.
    const other = await browser.newContext()
    try {
      const second = await other.newPage()
      await signIn(second, anna)
      await second.getByRole('button', { name: 'New direct message', exact: true }).click()
      await second.getByPlaceholder('alice  or  alice, karl').fill(anna.username)
      await second.getByRole('button', { name: 'Start conversation' }).click()
      await expect(second.getByPlaceholder('Write yourself a note…')).toBeVisible({ timeout: 20_000 })
    } finally {
      await other.close()
    }
    expect(await joined()).toEqual([roomId])
  })

  test('is no longer one once somebody else is invited', async ({ page }) => {
    const [anna, bob] = await Promise.all([registerUser('noteshared'), registerUser('noteguest')])
    await signIn(page, anna)
    await page.getByRole('button', { name: 'Note to self', exact: true }).click()
    await expect(page.getByPlaceholder('Write yourself a note…')).toBeVisible({ timeout: 20_000 })

    // Trapez offers no way to; another Matrix app may.
    const roomId = await directRoomWith(anna, anna.userId)
    await matrixApi(anna, 'POST', `/rooms/${encodeURIComponent(roomId)}/invite`, { user_id: bob.userId })

    await expect(page.getByPlaceholder('Write yourself a note…')).toHaveCount(0, { timeout: 20_000 })
    await expect(page.getByRole('button', { name: 'Start call' })).toBeVisible()
  })
})
