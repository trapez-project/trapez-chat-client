import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { matrixApi, publicRoom, registerUser, uniqueName, type TestUser } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * Polls, against a real homeserver and in the format Element uses.
 *
 * Bob is a script that writes straight to the server, in the shapes Element
 * sends: that is the point. A poll Element started has to be voted on here,
 * and a poll started here has to reach the server in the shape Element
 * reads.
 */

let sent = 0
async function send(user: TestUser, roomId: string, type: string, content: Record<string, unknown>): Promise<string> {
  sent += 1
  const { event_id: eventId } = (await matrixApi(
    user,
    'PUT',
    `/rooms/${encodeURIComponent(roomId)}/send/${type}/poll-${Date.now()}-${sent}`,
    content,
  )) as { event_id: string }
  return eventId
}

const reference = (pollId: string) => ({ 'm.relates_to': { rel_type: 'm.reference', event_id: pollId } })

test('a poll started in Element is voted on, counted and ended', async ({ browser }) => {
  const channel = uniqueName('poll')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  const roomId = await publicRoom(bob, channel, alice)
  const pollId = await send(bob, roomId, 'org.matrix.msc3381.poll.start', {
    'org.matrix.msc3381.poll.start': {
      question: { 'org.matrix.msc1767.text': 'Lunch where?' },
      kind: 'org.matrix.msc3381.poll.disclosed',
      max_selections: 1,
      answers: [
        { id: 'pizza', 'org.matrix.msc1767.text': 'Pizza' },
        { id: 'sushi', 'org.matrix.msc1767.text': 'Sushi' },
      ],
    },
    'org.matrix.msc1767.text': 'Lunch where?\n1. Pizza\n2. Sushi',
  })

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, channel)
    const poll = timeline(page).getByRole('group', { name: /Lunch where\?/ })
    await expect(poll).toBeVisible({ timeout: 20_000 })
    await expect(timeline(page).getByText(/Not anonymous: everyone in this conversation can see who chose what/)).toBeVisible()

    // Alice votes here; Bob votes as Element would.
    const sushi = poll.getByRole('button', { name: /Sushi/ })
    await sushi.click()
    await expect(sushi).toHaveAttribute('aria-pressed', 'true')
    await send(bob, roomId, 'org.matrix.msc3381.poll.response', {
      ...reference(pollId),
      'org.matrix.msc3381.poll.response': { answers: ['pizza'] },
    })
    await expect(timeline(page).getByText(/2 votes so far\./)).toBeVisible({ timeout: 20_000 })
    await expect(sushi).toHaveAccessibleDescription('1 vote, 50%')

    const { violations } = await new AxeBuilder({ page }).include('#main-content').analyze()
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])

    // Bob ends it; the result stands, and nothing is left to press.
    await send(bob, roomId, 'org.matrix.msc3381.poll.end', {
      ...reference(pollId),
      'org.matrix.msc3381.poll.end': {},
      'org.matrix.msc1767.text': 'The poll has ended.',
    })
    const result = timeline(page).getByRole('list', { name: /Lunch where\?/ })
    await expect(result).toBeVisible({ timeout: 20_000 })
    await expect(result.getByRole('listitem').filter({ hasText: 'Sushi' })).toContainText('(your vote)')
    await expect(timeline(page).getByText(/Ended\. 2 votes\./)).toBeVisible()
    await expect(poll).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('a poll started here reaches the server in the shape Element reads, and its author ends it', async ({ browser }) => {
  const channel = uniqueName('poll')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  const roomId = await publicRoom(alice, channel, bob)

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, channel)

    await page.getByRole('button', { name: 'Start a poll' }).click()
    const dialog = page.getByRole('dialog', { name: 'Start a poll' })
    await dialog.getByLabel('Question').fill('Release on Friday?')
    await dialog.getByLabel('Answer 1').fill('Yes')
    await dialog.getByLabel('Answer 2').fill('No')
    await dialog.getByRole('button', { name: 'Start poll' }).click()
    await expect(dialog).toHaveCount(0)

    const poll = timeline(page).getByRole('group', { name: /Release on Friday\?/ })
    await expect(poll).toBeVisible({ timeout: 20_000 })

    // What Bob's Element would get from the server.
    const { chunk } = (await matrixApi(bob, 'GET', `/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=20`)) as {
      chunk: { type: string; content: Record<string, Record<string, unknown>> }[]
    }
    const start = chunk.find((event) => event.type === 'org.matrix.msc3381.poll.start')
    expect(start?.content['org.matrix.msc3381.poll.start']).toMatchObject({
      question: { 'org.matrix.msc1767.text': 'Release on Friday?' },
      kind: 'org.matrix.msc3381.poll.disclosed',
      max_selections: 1,
    })

    // Pressed as soon as it can be: before the server has the poll, the card
    // holds the id the browser made up, and a vote sent then counted for
    // nothing.
    const yes = poll.getByRole('button', { name: /Yes/ })
    await expect(yes).toBeEnabled()
    await yes.click()
    await expect(yes).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'End poll' }).click()
    await page.getByRole('button', { name: 'End poll' }).click()
    await expect(timeline(page).getByText(/Ended\. 1 vote\./)).toBeVisible({ timeout: 20_000 })
  } finally {
    await context.close()
  }
})

test('a poll lives in the thread it was started in, from Element or from here', async ({ browser }) => {
  const channel = uniqueName('poll')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  const roomId = await publicRoom(bob, channel, alice)
  const rootId = await send(bob, roomId, 'm.room.message', { msgtype: 'm.text', body: 'Where shall we eat on Friday?' })
  // As Element sends a poll in a thread: the thread relation, with the reply
  // fallback marked as a fallback.
  await send(bob, roomId, 'org.matrix.msc3381.poll.start', {
    'm.relates_to': {
      rel_type: 'm.thread',
      event_id: rootId,
      is_falling_back: true,
      'm.in_reply_to': { event_id: rootId },
    },
    'org.matrix.msc3381.poll.start': {
      question: { 'org.matrix.msc1767.text': 'Pizza or sushi?' },
      kind: 'org.matrix.msc3381.poll.disclosed',
      max_selections: 1,
      answers: [
        { id: 'pizza', 'org.matrix.msc1767.text': 'Pizza' },
        { id: 'sushi', 'org.matrix.msc1767.text': 'Sushi' },
      ],
    },
    'org.matrix.msc1767.text': 'Pizza or sushi?\n1. Pizza\n2. Sushi',
  })

  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, channel)
    await expect(timeline(page).getByText('Where shall we eat on Friday?')).toBeVisible({ timeout: 20_000 })
    await expect(timeline(page).getByText('1 reply')).toBeVisible()
    // Not in the channel: it was started in the thread.
    await expect(timeline(page).getByRole('group', { name: /Pizza or sushi\?/ })).toHaveCount(0)

    const message = timeline(page).locator('[id^="message-"]').filter({ hasText: 'Where shall we eat on Friday?' })
    await message.hover()
    await message.getByRole('button', { name: 'Reply in thread' }).click()
    const thread = page.getByRole('complementary', { name: 'Thread' })
    const poll = thread.getByRole('group', { name: /Pizza or sushi\?/ })
    await expect(poll).toBeVisible()
    const sushi = poll.getByRole('button', { name: /Sushi/ })
    await sushi.click()
    await expect(sushi).toHaveAccessibleDescription('1 vote, 100%', { timeout: 20_000 })

    // One started from the thread stays there, unless it is posted to the channel too.
    await thread.getByLabel(/Also post to/).uncheck()
    await thread.getByRole('button', { name: 'Start a poll' }).click()
    const dialog = page.getByRole('dialog', { name: 'Start a poll' })
    await dialog.getByLabel('Question').fill('Twelve or one?')
    await dialog.getByLabel('Answer 1').fill('Twelve')
    await dialog.getByLabel('Answer 2').fill('One')
    await dialog.getByRole('button', { name: 'Start poll' }).click()
    await expect(thread.getByRole('group', { name: /Twelve or one\?/ })).toBeVisible({ timeout: 20_000 })
    await expect(timeline(page).getByText('2 replies')).toBeVisible()
    await expect(timeline(page).getByRole('group', { name: /Twelve or one\?/ })).toHaveCount(0)
  } finally {
    await context.close()
  }
})
