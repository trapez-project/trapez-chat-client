import { expect, test } from '@playwright/test'
import { SYNAPSE, registerUser, uniqueName, type TestUser } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * Reaching the messages that are not on screen.
 *
 * The client starts a room at its last thirty events, and until now that was
 * also where the room ended: everything older was unreachable, which the
 * roadmap called the most serious gap in the project. These tests are the
 * proof that it is not, and they are the only layer that can give it — a unit
 * test can say `scrollback` was called, but only a browser can say the
 * sentence somebody wrote last week is now on the screen.
 *
 * The history is seeded straight into Synapse rather than typed. Forty
 * messages through the message box would take minutes and would fail for
 * reasons that have nothing to do with pagination.
 */

async function synapse(
  user: TestUser,
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
): Promise<Record<string, unknown>> {
  const response = await fetch(`${SYNAPSE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${user.accessToken}`,
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(`${method} ${path} failed: ${response.status} ${await response.text()}`)
  }
  return (await response.json()) as Record<string, unknown>
}

/** A public channel, created the way the client creates one. */
async function createPublicRoom(user: TestUser, name: string): Promise<string> {
  const created = await synapse(user, 'POST', '/_matrix/client/v3/createRoom', {
    name,
    preset: 'public_chat',
    visibility: 'public',
  })
  return created.room_id as string
}

async function joinRoom(user: TestUser, roomId: string): Promise<void> {
  await synapse(user, 'POST', `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`, {})
}

async function postMessage(user: TestUser, roomId: string, body: string): Promise<void> {
  await synapse(
    user,
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/` +
      `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    { msgtype: 'm.text', body },
  )
}

/** `line 001` … `line 0NN`, zero-padded so `line 001` is not inside `line 010`. */
function lines(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `line ${String(i + 1).padStart(3, '0')}`)
}

test.describe('Older messages', () => {
  test('a message older than the first sync can be brought back', async ({ page }) => {
    test.setTimeout(60_000)
    const alice = await registerUser('hist')
    const channel = uniqueName('history')
    const roomId = await createPublicRoom(alice, channel)
    // More than the first sync (30 events) and more than a page (50), so that
    // the page the client may fetch on its own to fill the screen cannot
    // reach the beginning before the test does. With 40 it sometimes did, and
    // the button the test was about to press went away under it.
    for (const line of lines(120)) await postMessage(alice, roomId, line)

    await signIn(page, alice)
    await openChannel(page, channel)

    // The newest is there, because the first sync brings the end of the room.
    await expect(timeline(page).getByText('line 120')).toBeVisible({ timeout: 20_000 })
    // The oldest is not. This is the gap: without pagination it never would be.
    await expect(timeline(page).getByText('line 001')).toHaveCount(0)

    // Disabled while a page is already on its way, which it may be.
    const earlier = page.getByRole('button', { name: 'Load earlier messages' })
    await expect(earlier).toBeEnabled({ timeout: 20_000 })
    const shown = timeline(page).getByText(/^line \d{3}$/)
    const before = await shown.count()

    await earlier.click()

    await expect.poll(() => shown.count(), { timeout: 20_000 }).toBeGreaterThan(before)
    // Still the same conversation, not a replaced one.
    await expect(timeline(page).getByText('line 120')).toBeVisible()
  })

  test('the beginning of a channel can be reached in one step', async ({ page }) => {
    test.setTimeout(60_000)
    const alice = await registerUser('hist')
    const channel = uniqueName('beginning')
    const roomId = await createPublicRoom(alice, channel)
    // As above: enough that a page fetched on its own does not get there first.
    for (const line of lines(120)) await postMessage(alice, roomId, line)

    await signIn(page, alice)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('line 120')).toBeVisible({ timeout: 20_000 })

    await page.getByRole('button', { name: 'Go to the beginning' }).click()

    await expect(timeline(page).getByText('line 001')).toBeInViewport({ timeout: 20_000 })
    // And the client says so, rather than leaving a button that fetches nothing.
    await expect(
      timeline(page).getByText('This is the beginning of the conversation.'),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Load earlier messages' })).toHaveCount(0)
  })

  test('pressed while scrolling has a page on its way, the button still takes you to the beginning', async ({ page, context }) => {
    test.setTimeout(90_000)
    const alice = await registerUser('hist')
    const channel = uniqueName('pressed')
    const roomId = await createPublicRoom(alice, channel)
    for (const line of lines(120)) await postMessage(alice, roomId, line)

    // Through the service worker, so on the context rather than on the page.
    let release = () => {}
    const held = new Promise<void>((resolve) => { release = resolve })
    await context.route(/\/rooms\/[^/]+\/messages\?/, async (route) => {
      await held
      await route.continue()
    })

    await signIn(page, alice)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('line 120')).toBeVisible({ timeout: 20_000 })

    // What reaching for the button does: it scrolls up, and that fetches.
    const beginning = page.getByRole('button', { name: 'Go to the beginning' })
    await beginning.scrollIntoViewIfNeeded()
    await expect(page.getByText('Loading earlier messages…')).toBeVisible()
    await expect(beginning).toBeEnabled()
    await beginning.click()
    release()

    // On the screen, not merely loaded somewhere above it.
    await expect(timeline(page).getByText('line 001')).toBeInViewport({ timeout: 20_000 })
  })
})

test.describe('What arrived while you were elsewhere', () => {
  test('a channel you come back to says what is new and takes you to it', async ({ page }) => {
    const alice = await registerUser('unread_a')
    const bob = await registerUser('unread_b')

    const watched = uniqueName('watched')
    const elsewhere = uniqueName('elsewhere')
    const watchedId = await createPublicRoom(alice, watched)
    const elsewhereId = await createPublicRoom(alice, elsewhere)
    await joinRoom(bob, watchedId)
    await joinRoom(bob, elsewhereId)
    await postMessage(alice, watchedId, 'something bob has read')

    await signIn(page, bob)
    await openChannel(page, watched)
    await expect(timeline(page).getByText('something bob has read')).toBeVisible({
      timeout: 20_000,
    })

    // Bob goes to look at something else, which is when a channel starts
    // collecting messages he has not seen.
    await openChannel(page, elsewhere)
    await postMessage(alice, watchedId, 'something bob has not read')

    // The list says so before he goes back: beside the name for the eye, in
    // the name for a screen reader.
    // Chrome puts a space between the row's parts, the test DOM does not:
    // the comma, and the pause it makes, is what matters.
    const unreadRow = page.getByRole('button', { name: new RegExp(`^${watched}\\s*, 1 unread message$`) })
    await expect(unreadRow).toBeVisible({ timeout: 20_000 })
    // The conversation that is open counts nothing: it is being read.
    await expect(page.getByRole('button', { name: new RegExp(`^${elsewhere}\\s*, \\d+ unread`) })).toHaveCount(0)

    await openChannel(page, watched)

    await expect(page.getByText('1 new message')).toBeVisible({ timeout: 20_000 })
    await expect(
      page.getByRole('separator', { name: /New messages start here/ }),
    ).toBeVisible()

    // The line is above the new message and below the old one, which is the
    // whole point of it being there.
    await page.getByRole('button', { name: 'Jump to the first unread message' }).click()
    await expect(timeline(page).getByText('something bob has not read')).toBeVisible()

    // Read, and the count does not come back when he leaves again.
    await openChannel(page, elsewhere)
    await expect(page.getByRole('button', { name: watched, exact: true })).toBeVisible()
  })

  test('a channel that was read through has no line in it', async ({ page }) => {
    const alice = await registerUser('read_a')
    const channel = uniqueName('allread')
    const roomId = await createPublicRoom(alice, channel)
    await postMessage(alice, roomId, 'the only message')

    await signIn(page, alice)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('the only message')).toBeVisible({ timeout: 20_000 })

    // Nothing arrived while away, so nothing is announced as new. A divider
    // that is always there is a divider nobody reads.
    await expect(page.getByRole('separator', { name: /New messages start here/ })).toHaveCount(0)
  })
})
