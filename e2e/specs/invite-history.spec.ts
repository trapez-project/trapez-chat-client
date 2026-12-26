import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import {
  createChannel,
  openChannel,
  sendMessage,
  setUpRecovery,
  signIn,
  timeline,
} from '../fixtures/app'

/**
 * What a newcomer is given of what was said before them.
 *
 * These are the tests that decide whether the feature is real, so they are
 * worth reading carefully. Matrix applies `m.room.history_visibility` at the
 * point an event is *sent*: a client cannot withdraw what the room was
 * already handing out. In a channel the homeserver can read, the answer to
 * "may they see the backlog" was therefore settled long before anybody was
 * invited, and no dialogue can change it.
 *
 * In an encrypted channel the homeserver only ever held ciphertext. It hands
 * the old events to the newcomer either way — and in both tests below it
 * does, which is why the difference shows up as readable text versus a
 * placeholder rather than as a message that is there or missing. What
 * decides is whether the inviting client sends the keys along.
 */
test.describe('What a newcomer may read', () => {
  // Two browsers, each starting an encryption engine and migrating its
  // database, plus a cross-signing setup and a key bundle crossing between
  // them. The suite's usual thirty seconds is the wrong order of magnitude.
  test.describe.configure({ timeout: 240_000 })

  const UNREADABLE = /cannot be read on this device/

  /**
   * Scrolls back to the start, which is where the past is.
   *
   * A newcomer's live timeline begins at their own arrival: everything said
   * before them is behind a page fetch, exactly as it is for a person who
   * has to scroll up to find it.
   */
  async function readFromTheStart(page: Page): Promise<void> {
    const toStart = page.getByRole('button', { name: 'Go to the beginning' })
    await expect(toStart).toBeVisible({ timeout: 60_000 })
    await toStart.click()
  }

  /** Invites somebody, answering the question about the past. */
  async function invite(
    page: Page,
    username: string,
    answer: RegExp,
  ): Promise<void> {
    await page.getByRole('button', { name: 'Invite user to channel' }).click()
    await page.getByLabel('Who to invite').fill(username)

    // The dialogue reads the channel before it can ask, so the radio is not
    // there on the first frame.
    const option = page.getByRole('radio', { name: answer })
    await expect(option).toBeVisible({ timeout: 30_000 })
    await option.check()

    await page.getByRole('button', { name: 'Send invite' }).click()
    await expect(page.getByText('Invitation sent!')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Close' }).click()
  }

  test('"only what is said once they are in" leaves the past unreadable',
    async ({ browser }) => {
      const [alice, bob] = await Promise.all([
        registerUser('histkeeper'),
        registerUser('histnewcomer'),
      ])

      const aliceContext = await browser.newContext()
      const bobContext = await browser.newContext()
      const alicePage = await aliceContext.newPage()
      const bobPage = await bobContext.newPage()

      try {
        await signIn(alicePage, alice)
        await signIn(bobPage, bob)

        // Both halves of the precondition, and they are easy to miss. Alice
        // needs a cross-signing identity before the engine will build a key
        // bundle at all; Bob needs one before the finished bundle is sent to
        // him, because it goes out to verified identities and he would not
        // be one. Either missing, and nothing is sent and nothing is logged
        // as wrong. In Trapez both come from setting up recovery.
        await setUpRecovery(alicePage, alice.password)
        await setUpRecovery(bobPage, bob.password)

        const channel = 'past-withheld'
        await createChannel(alicePage, channel)
        await sendMessage(alicePage, channel, 'the budget talks are going badly')

        await invite(alicePage, bob.username, /Only what is said once they are in/)

        // Same server, so Bob joins without being asked.
        await openChannel(bobPage, channel)
        await readFromTheStart(bobPage)
        await expect(timeline(bobPage)).toContainText(UNREADABLE, { timeout: 60_000 })
        await expect(timeline(bobPage)).not.toContainText('budget talks')

        // And from his arrival onwards he reads normally, which is the half
        // of the promise that is easy to break by withholding too much.
        await sendMessage(alicePage, channel, 'welcome aboard bob')
        await expect(timeline(bobPage)).toContainText('welcome aboard bob', {
          timeout: 60_000,
        })
      } finally {
        await aliceContext.close()
        await bobContext.close()
      }
    })

  test('"everything that was said before them" hands the past over',
    async ({ browser }) => {
      const [alice, bob] = await Promise.all([
        registerUser('histsharer'),
        registerUser('histreader'),
      ])

      const aliceContext = await browser.newContext()
      const bobContext = await browser.newContext()
      const alicePage = await aliceContext.newPage()
      const bobPage = await bobContext.newPage()

      try {
        await signIn(alicePage, alice)
        await signIn(bobPage, bob)
        await setUpRecovery(alicePage, alice.password)
        await setUpRecovery(bobPage, bob.password)

        const channel = 'past-handed-over'
        await createChannel(alicePage, channel)
        await sendMessage(alicePage, channel, 'the budget talks are going badly')

        await invite(alicePage, bob.username, /Everything that was said before them/)

        await openChannel(bobPage, channel)
        await readFromTheStart(bobPage)
        await expect(timeline(bobPage)).toContainText('the budget talks are going badly', {
          timeout: 90_000,
        })
      } finally {
        await aliceContext.close()
        await bobContext.close()
      }
    })

  test('a channel the homeserver can read states the fact instead of asking',
    async ({ page }) => {
      const user = await registerUser('histopen')
      await signIn(page, user)

      const channel = 'past-already-public'
      await createChannel(page, channel, { isPublic: true })

      await page.getByRole('button', { name: 'Invite user to channel' }).click()
      await expect(page.getByText(/not encrypted/)).toBeVisible({ timeout: 30_000 })

      // Offering the choice here would be offering one that changes nothing
      // for the person being invited: the backlog was settled when it was
      // sent, and they will read all of it whatever this dialogue says.
      await expect(page.getByRole('radio')).toHaveCount(0)
    })

  test('a device without a cross-signing identity says so rather than failing quietly',
    async ({ page }) => {
      // The engine declines to build a key bundle from an unvouched-for
      // device, in a log line, while the invitation succeeds. Somebody would
      // choose "everything" and the newcomer would find a wall of
      // unreadable messages with nothing to explain it.
      const user = await registerUser('histunverified')
      await signIn(page, user)

      const channel = 'past-no-identity'
      await createChannel(page, channel)

      await page.getByRole('button', { name: 'Invite user to channel' }).click()
      await expect(page.getByText(/This device is not verified/)).toBeVisible({
        timeout: 30_000,
      })
      await expect(page.getByRole('radio')).toHaveCount(0)
    })
})
