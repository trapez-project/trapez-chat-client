import { expect, test } from '@playwright/test'
import { SYNAPSE, matrixApi, publicRoom, registerUser, sayAs, uniqueName } from '../fixtures/synapse'
import {
  createChannel,
  openChannel,
  sendMessage,
  signIn,
  timeline,
} from '../fixtures/app'

/**
 * Threads.
 *
 * A thread reply is an ordinary message carrying an `m.thread` relation. Where
 * it is shown is entirely the client's decision, taken in `buildMessages`: a
 * reply sent with "also post to channel" carries an `m.in_reply_to` fallback
 * and appears in the channel as well, drawn with a rule down its left side and
 * a line naming the message it answers; a reply sent without it is filtered
 * out of the channel and lives only in the thread.
 *
 * Both halves of that rule are invisible to the server, and the code holding
 * them is exactly what the refactor moves. The first two tests below pin down
 * one half each — a single test could pass while the switch did nothing at
 * all. The third is the same rule met by another client's reply.
 */

/** Opens the thread belonging to a message already on screen. */
async function openThreadOn(
  page: import('@playwright/test').Page,
  text: string,
): Promise<void> {
  const root = timeline(page).getByText(text)
  await expect(root).toBeVisible({ timeout: 30_000 })
  await root.hover()
  // The control used to be a text button reading "↩ Thread". It is now one of
  // several icon buttons on a message, named "Reply in thread" — a name that
  // has to say which of the two kinds of answer it sends, now that the other
  // kind exists.
  await page.getByRole('button', { name: 'Reply in thread' }).first().click()
  await expect(page.getByPlaceholder('Reply in thread…')).toBeVisible()
}

/** Sends a thread reply and waits for the server to take it. */
async function replyInThread(
  page: import('@playwright/test').Page,
  text: string,
): Promise<void> {
  await page.getByPlaceholder('Reply in thread…').fill(text)
  const sent = page.waitForResponse(
    (r) => /\/_matrix\/client\/v3\/rooms\/.*\/send\//.test(r.url()) && r.ok(),
    { timeout: 20_000 },
  )
  await page.getByPlaceholder('Reply in thread…').press('Enter')
  await sent
}

test.describe('Threads', () => {
  test('a reply lands in the thread and stays legible in the channel', async ({ page }) => {
    const channel = uniqueName('thread')
    const user = await registerUser('threader')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'the opening message')

    // A relation needs the real event id, and the SDK still holds a local echo
    // for a moment after the send returns. Reloading rebuilds the timeline
    // from the server, where every id is final.
    await page.reload()
    await openChannel(page, channel)

    await openThreadOn(page, 'the opening message')
    await replyInThread(page, 'a reply of substance')

    // The thread pane shows the reply and counts it. `.first()` because the
    // same count also appears under the root message in the channel.
    await expect(page.getByText('a reply of substance').first())
      .toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('1 reply').first()).toBeVisible({ timeout: 20_000 })

    // Closing the pane is what makes the rest mean anything: with the thread
    // open the reply is on screen either way.
    await page.getByRole('button', { name: 'Close thread' }).click()
    await expect(page.getByPlaceholder('Reply in thread…')).toHaveCount(0)

    // In the channel the reply is still there — this client does not hide it —
    // and it carries a control that leads back to the message it answers.
    const inChannel = timeline(page).getByText('a reply of substance')
    await expect(inChannel).toBeVisible()
    await expect(timeline(page).getByText('the opening message').first()).toBeVisible()

    // Clicking that back-reference reopens the thread, which is what makes the
    // inline form usable rather than merely dense.
    await timeline(page).getByRole('button', { name: /the opening message/ })
      .first().click()
    await expect(page.getByPlaceholder('Reply in thread…')).toBeVisible()
  })

  test('a reply sent with the channel switch off stays in the thread', async ({ page }) => {
    const channel = uniqueName('alsoch')
    const user = await registerUser('alsoposter')

    await signIn(page, user)
    await createChannel(page, channel)
    await sendMessage(page, channel, 'worth a wider audience')

    await page.reload()
    await openChannel(page, channel)

    await openThreadOn(page, 'worth a wider audience')

    // On by default, so a reply reaches the channel unless the sender says
    // otherwise. Turning it off is the case this test is about.
    const alsoPost = page.getByRole('checkbox', {
      name: new RegExp(`Also post to #${channel}`),
    })
    await alsoPost.uncheck()
    await expect(alsoPost).not.toBeChecked()

    await replyInThread(page, 'between us in the thread')
    await expect(page.getByText('between us in the thread').first())
      .toBeVisible({ timeout: 20_000 })

    await page.getByRole('button', { name: 'Close thread' }).click()
    await expect(page.getByPlaceholder('Reply in thread…')).toHaveCount(0)

    // Gone from the channel — and the root is still there, so this is not
    // simply an empty timeline passing the assertion by accident.
    await expect(timeline(page).getByText('between us in the thread')).toHaveCount(0)
    await expect(timeline(page).getByText('worth a wider audience').first()).toBeVisible()

    // The reply did not vanish, it moved: reopening the thread finds it.
    await openThreadOn(page, 'worth a wider audience')
    await expect(page.getByText('between us in the thread').first()).toBeVisible()
  })
  test('a reply written in Element stays in its thread', async ({ page }) => {
    // Element puts an `m.in_reply_to` on every thread reply, marked as a
    // fallback for clients without threads. Taken for "also post to channel",
    // every answer from Element appeared twice.
    const reader = await registerUser('elemreader')
    const writer = await registerUser('elemwriter')
    const channel = uniqueName('element')
    const roomId = await publicRoom(writer, channel, reader)
    await sayAs(writer, roomId, 'asked in the channel')
    const { chunk } = (await (
      await fetch(`${SYNAPSE}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`, {
        headers: { Authorization: `Bearer ${writer.accessToken}` },
      })
    ).json()) as { chunk: { event_id: string }[] }
    const rootId = chunk[0].event_id
    await matrixApi(writer, 'PUT', `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/element-${Date.now()}`, {
      msgtype: 'm.text',
      body: 'answered from Element',
      'm.relates_to': { rel_type: 'm.thread', event_id: rootId, is_falling_back: true, 'm.in_reply_to': { event_id: rootId } },
    })

    await signIn(page, reader)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('1 reply').first()).toBeVisible({ timeout: 20_000 })
    await expect(timeline(page).getByText('answered from Element')).toHaveCount(0)

    await openThreadOn(page, 'asked in the channel')
    await expect(page.getByText('answered from Element').first()).toBeVisible()
  })
})
