import { expect, test } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { createChannel, sendMessage, signIn } from '../fixtures/app'

/**
 * Link previews in an encrypted room.
 *
 * A preview is fetched by the homeserver, so that nobody's address reaches
 * the far site — which means asking for one hands the homeserver the link. In
 * an encrypted room that is the one thing it is not supposed to learn. So a
 * link there gets a button instead of a card, and the homeserver is asked
 * only when somebody presses it.
 *
 * The claim worth checking in a real browser is the negative one: before the
 * press, no request carrying the link goes anywhere. The test homeserver has
 * previews switched off, so what comes back is "no preview"; the request
 * leaving is what is being tested, not the card.
 */
test.describe('Link previews in an encrypted room', () => {
  test('ask the homeserver only when somebody presses for one', async ({ page }) => {
    const user = await registerUser('previews')
    const asked: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('preview_url')) asked.push(decodeURIComponent(request.url()))
    })

    await signIn(page, user)
    // A private channel, encrypted by default.
    await createChannel(page, 'vault')
    await sendMessage(page, 'vault', 'The figures are at https://example.org/report')

    const button = page.getByRole('button', { name: 'Show a preview of example.org' })
    await expect(button).toBeVisible()
    await expect(page.getByText('Your server fetches it, and sees the link to do so.')).toBeVisible()
    expect(asked).toEqual([])

    await Promise.all([page.waitForRequest(/preview_url/), button.click()])
    expect(asked).toHaveLength(1)
    expect(asked[0]).toContain('https://example.org/report')
    await expect(page.getByText('There is no preview for this link.')).toBeVisible()
  })
})
