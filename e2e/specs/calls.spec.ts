import { expect, test, type Page } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { createChannel, joinChannel, openChannel, signIn } from '../fixtures/app'

/**
 * Voice calls, through the whole chain and nothing faked but the microphone.
 *
 * This is the test the call backend was built for. It runs against a real
 * Synapse, a real LiveKit SFU and the real token service, in the test stack;
 * the only thing standing in for the world is Chromium's fake capture device,
 * which produces a tone instead of a microphone.
 *
 * What it is written to catch is the failure that unit tests cannot see: the
 * client publishes its membership, obtains a token, connects to the SFU, and
 * the two halves — who Matrix says is in the call, and who the SFU can
 * actually hear — line up. Any break in that chain shows up here as somebody
 * who is in the call but never becomes audible.
 */

// Exact, because the ringing panel is a region called "Incoming call" and
// Playwright matches an accessible name by substring unless told otherwise.
// Without this, the bar and the ring are the same locator.
const CALL = { name: 'Call', exact: true } as const

/** The call bar, which is above everything and belongs to no channel. */
function callBar(page: Page) {
  return page.getByRole('region', CALL)
}

/**
 * What the bar says about one person: their name and what they are doing.
 *
 * Scoped to the list of people, because the bar also holds a list of
 * pictures, and somebody with their camera on is in both.
 */
function participant(page: Page, name: string) {
  return page
    .getByRole('list', { name: 'In this call' })
    .getByRole('listitem')
    .filter({ hasText: name })
}

test.describe('Calls', () => {
  test('two people join one call and each can hear the other', async ({ browser }) => {
    // Two browsers, two first syncs, a channel to create and join, and then
    // a WebRTC negotiation on each side. The default budget is for a test
    // with one browser in it.
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('caller'), registerUser('callee')])
    const channel = `call-${Date.now().toString(36)}`

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      // Nobody is in a call, so the only thing on offer is starting one.
      await expect(alicePage.getByRole('button', { name: 'Start call' })).toBeVisible()
      await expect(callBar(alicePage)).toHaveCount(0)

      await alicePage.getByRole('button', { name: 'Start call' }).click()

      // The bar appears, and the connection to the media server completes.
      // "Connected" is the SFU's word, not ours: it is only said once the
      // WebSocket and the peer connection are both up.
      await expect(callBar(alicePage)).toBeVisible({ timeout: 30_000 })
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })
      await expect(participant(alicePage, alice.username)).toContainText('(you)')

      // Bob is told, through the room, that there is a call to join.
      await expect(bobPage.getByRole('button', { name: 'Join call · 1' })).toBeVisible({
        timeout: 30_000,
      })
      await bobPage.getByRole('button', { name: /^Join call/ }).click()

      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })

      // The part that matters. Each side has to see the other as somebody the
      // media server can account for — "listening" or "speaking", never the
      // "joining" that means Matrix knows about them and the SFU does not.
      // That is the join between the two halves of a call, and it is the one
      // thing no unit test can prove.
      for (const [page, other] of [
        [alicePage, bob.username],
        [bobPage, alice.username],
      ] as const) {
        await expect(participant(page, other)).toBeVisible({ timeout: 30_000 })
        await expect(participant(page, other)).not.toContainText('joining', { timeout: 30_000 })
      }

      // And the audio is actually attached to the page: an element with a
      // stream behind it, created by the media library when it subscribed to
      // the other person's track. Without this the list could be right while
      // nobody hears anything.
      for (const page of [alicePage, bobPage]) {
        await expect
          .poll(
            async () =>
              page.evaluate(() =>
                [...document.querySelectorAll('audio')].filter(
                  (element) => element.srcObject !== null,
                ).length,
              ),
            { timeout: 30_000 },
          )
          .toBeGreaterThan(0)
      }

      // Leaving takes you out of the call and out of everyone else's list.
      await bobPage.getByRole('region', CALL).getByRole('button', { name: 'Leave' }).click()
      await expect(callBar(bobPage)).toHaveCount(0)
      await expect(participant(alicePage, bob.username)).toHaveCount(0, { timeout: 30_000 })

      // Alice is still in it, alone, and the channel offers her the way out.
      await expect(callBar(alicePage)).toBeVisible()
      await expect(alicePage.getByRole('button', { name: 'Leave call' })).toBeVisible()
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('the call outlives walking into another channel', async ({ page }) => {
    test.setTimeout(120_000)

    const alice = await registerUser('callroam')
    const calling = `calling-${Date.now().toString(36)}`
    const elsewhere = `elsewhere-${Date.now().toString(36)}`

    await signIn(page, alice)
    await createChannel(page, calling)
    await createChannel(page, elsewhere)
    await openChannel(page, calling)

    await page.getByRole('button', { name: 'Start call' }).click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

    // Walking off to look something up must not hang up on anybody. This is
    // the whole reason the bar lives above the three columns rather than in
    // the conversation.
    await openChannel(page, elsewhere)
    await expect(callBar(page)).toBeVisible()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected')

    // The channel you are standing in offers to start its own call, because
    // there is none here — the one you are in is somewhere else.
    await expect(page.getByRole('button', { name: 'Start call' })).toBeVisible()

    // And the bar is the way back.
    await callBar(page).getByRole('button', { name: calling }).click()
    await expect(page.getByRole('button', { name: 'Leave call' })).toBeVisible()
  })

  test('a camera switched on is seen as a moving picture on the other side', async ({
    browser,
  }) => {
    // Two browsers negotiating a video track, on top of everything the audio
    // test already does.
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('seer'), registerUser('seen')])
    const channel = `video-${Date.now().toString(36)}`

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })
      await bobPage.getByRole('button', { name: /^Join call/ }).click({ timeout: 30_000 })
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })

      // Until somebody turns a camera on there is nothing to show, and the
      // call looks exactly as it did before video existed.
      await expect(alicePage.getByRole('list', { name: 'Cameras' })).toHaveCount(0)

      await alicePage.getByRole('button', { name: 'Turn camera on' }).click()

      // Her own picture first: the tile exists on the side that owns the
      // camera without anything crossing the network.
      await expect(
        alicePage.getByRole('list', { name: 'Cameras' }).getByRole('listitem'),
      ).toHaveCount(1, { timeout: 30_000 })

      // And then on Bob's side, which is the half that can actually fail.
      await expect(
        bobPage.getByRole('list', { name: 'Cameras' }).getByRole('listitem'),
      ).toHaveCount(1, { timeout: 30_000 })
      await expect(bobPage.getByRole('list', { name: 'Cameras' })).toContainText(alice.username)

      // The tile is not merely present: frames are arriving and being
      // decoded. `videoWidth` is zero until the first one has been, so this
      // is the difference between a picture and a black rectangle — which is
      // exactly how adaptive streaming fails when an element is the wrong
      // size or not visible. Nothing else in the suite would notice.
      await expect
        .poll(
          async () =>
            bobPage.evaluate(() => {
              const video = document.querySelector<HTMLVideoElement>('video')
              return video === null ? 0 : video.videoWidth
            }),
          { timeout: 30_000 },
        )
        .toBeGreaterThan(0)

      // Somebody who cannot see the tiles is told in words.
      await expect(participant(bobPage, alice.username)).toContainText('camera on')

      // Switching it off takes the picture away on both sides, and leaves the
      // call running in sound.
      await alicePage.getByRole('button', { name: 'Turn camera off' }).click()
      await expect(bobPage.getByRole('list', { name: 'Cameras' })).toHaveCount(0, {
        timeout: 30_000,
      })
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected')
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('a shared screen takes the stage on the other side', async ({ browser }) => {
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('sharer'), registerUser('watcher')])
    const channel = `screen-${Date.now().toString(36)}`

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })
      await bobPage.getByRole('button', { name: /^Join call/ }).click({ timeout: 30_000 })
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })

      await alicePage.getByRole('button', { name: 'Share screen' }).click()
      await expect(alicePage.getByRole('button', { name: 'Stop sharing' })).toBeVisible({
        timeout: 30_000,
      })

      // Bob sees it as the thing on the stage, named as a screen rather than
      // as a face.
      await expect(bobPage.getByText(`${alice.username} is showing their screen`)).toBeVisible({
        timeout: 30_000,
      })
      await expect(participant(bobPage, alice.username)).toContainText('showing their screen')

      // And frames are arriving, not just an element on the page.
      await expect
        .poll(
          async () =>
            bobPage.evaluate(() => {
              const video = document.querySelector<HTMLVideoElement>('video')
              return video === null ? 0 : video.videoWidth
            }),
          { timeout: 30_000 },
        )
        .toBeGreaterThan(0)

      // Stopping takes the stage away and leaves the call running.
      await alicePage.getByRole('button', { name: 'Stop sharing' }).click()
      await expect(bobPage.getByText(`${alice.username} is showing their screen`)).toHaveCount(0, {
        timeout: 30_000,
      })
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected')
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('a call rings on the other side, and can be answered', async ({ browser }) => {
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('ringer'), registerUser('ringee')])
    const channel = `ring-${Date.now().toString(36)}`

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      // Bob walks off to somewhere else. The whole point of ringing is that
      // he finds out about the call without watching the channel it is in.
      const elsewhere = `elsewhere-${Date.now().toString(36)}`
      await createChannel(bobPage, elsewhere, { isPublic: false })
      await expect(bobPage.getByPlaceholder(`Message #${elsewhere}`)).toBeVisible()

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })

      // It rings, in a channel Bob is not looking at, and says who and where.
      const ring = bobPage.getByRole('region', { name: 'Incoming call' })
      await expect(ring).toBeVisible({ timeout: 30_000 })
      await expect(ring).toContainText(alice.username)
      await expect(ring).toContainText(channel)

      await ring.getByRole('button', { name: 'Answer' }).click()

      // Answering joins the call — the real one, in the channel it rang from.
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })
      await expect(participant(alicePage, bob.username)).toBeVisible({ timeout: 30_000 })
      await expect(participant(alicePage, bob.username)).not.toContainText('joining', {
        timeout: 30_000,
      })
      // And the ringing stops.
      await expect(ring).toHaveCount(0)
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('a call that is declined stops ringing and the caller is told', async ({ browser }) => {
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('decliner'), registerUser('declinee')])
    const channel = `decline-${Date.now().toString(36)}`

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })

      const ring = bobPage.getByRole('region', { name: 'Incoming call' })
      await expect(ring).toBeVisible({ timeout: 30_000 })
      await ring.getByRole('button', { name: 'Decline' }).click()

      // Gone, and it stays gone — a decline that is only remembered on
      // screen would let the next sync bring the same ring straight back.
      await expect(ring).toHaveCount(0)
      await bobPage.waitForTimeout(5_000)
      await expect(ring).toHaveCount(0)

      // Alice is still in her call, alone, waiting.
      await expect(callBar(alicePage)).toBeVisible()
      await expect(participant(alicePage, bob.username)).toHaveCount(0)
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('ringing stops when the caller gives up before anybody answers', async ({ browser }) => {
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('giverup'), registerUser('missed')])
    const channel = `missed-${Date.now().toString(36)}`

    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', {
        timeout: 30_000,
      })

      const ring = bobPage.getByRole('region', { name: 'Incoming call' })
      await expect(ring).toBeVisible({ timeout: 30_000 })

      // Alice changes her mind. The ring must not keep offering a call that
      // nobody is in — answering it would drop Bob into an empty room.
      await callBar(alicePage).getByRole('button', { name: 'Leave' }).click()
      await expect(callBar(alicePage)).toHaveCount(0)

      await expect(ring).toHaveCount(0, { timeout: 30_000 })
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })
})
