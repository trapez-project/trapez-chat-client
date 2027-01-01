import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { registerUser } from '../fixtures/synapse'
import { createChannel, joinChannel, openChannel, signIn, timeline } from '../fixtures/app'
import { bytesOverheard, difference, eavesdrop, thumbnail, watchForCallRoom } from '../fixtures/livekit'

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

  test('a call that cannot reach the media server says why, and the reason stays', async ({
    page,
  }) => {
    test.setTimeout(120_000)

    const alice = await registerUser('callblocked')
    const channel = `blocked-${Date.now().toString(36)}`

    await signIn(page, alice)
    await createChannel(page, channel)
    await openChannel(page, channel)

    // Found on the test instance: an iPhone never got a connection to the
    // media server, the bar came up, said "Connecting…" and vanished with
    // its reason inside it. Refusing the media server's signalling fails the
    // same way here, only faster.
    await page.routeWebSocket(/\/rtc/, (socket) => socket.close())

    await page.getByRole('button', { name: 'Start call' }).click()

    const alert = callBar(page).getByRole('alert')
    await expect(alert).toContainText('The call could not start.', { timeout: 60_000 })
    await expect(alert).toContainText('could not be reached')
    // Still there a moment later: nothing but the person puts it away.
    await page.waitForTimeout(2_000)
    await expect(alert).toBeVisible()

    await callBar(page).getByRole('button', { name: 'Dismiss' }).click()
    await expect(callBar(page)).toBeHidden()
  })

  test('every control of a call can be reached on a phone', async ({ page }) => {
    // 320 pixels is the narrowest width WCAG asks a page to work at without
    // scrolling sideways (1.4.10). The page does not scroll sideways at all,
    // so a control drawn past the edge is a control nobody can press: on an
    // iPhone that was Mute and Leave.
    const alice = await registerUser('callphone')
    await signIn(page, alice)
    await createChannel(page, `phone-${Date.now().toString(36)}`, { isPublic: true })
    await page.getByRole('button', { name: 'Start call' }).click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
    await callBar(page).getByRole('button', { name: 'Turn camera on' }).click()
    await expect(callBar(page).getByRole('button', { name: 'Turn camera off' })).toBeVisible()

    await page.setViewportSize({ width: 320, height: 640 })
    const controls = callBar(page).locator('button, select')
    await expect(controls.first()).toBeVisible()
    for (const control of await controls.all()) {
      const box = await control.boundingBox()
      if (box === null) continue
      expect(box.x, await control.innerText()).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, await control.innerText()).toBeLessThanOrEqual(320)
    }
    await callBar(page).getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(callBar(page)).toBeHidden()
  })

  test('on a phone the call fills the screen, upright and turned: the other person large, yourself in the corner, the buttons on the picture', async ({
    browser,
  }) => {
    // Found on an iPhone. As a band above the conversation the call did not
    // fit upright at all, and turned on its side it was a jumble of worded
    // buttons, wrapped over two lines, above a sliver of video. On a phone it
    // now has the screen, the way every phone call does.
    test.setTimeout(240_000)

    const [alice, bob] = await Promise.all([registerUser('deskside'), registerUser('phoneside')])
    const channel = `phone-${Date.now().toString(36)}`
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    type Box = { x: number; y: number; width: number; height: number }
    const overlaps = (a: Box, b: Box): boolean =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
    const inside = (inner: Box, outer: Box): boolean =>
      inner.x >= outer.x - 1 &&
      inner.y >= outer.y - 1 &&
      inner.x + inner.width <= outer.x + outer.width + 1 &&
      inner.y + inner.height <= outer.y + outer.height + 1

    /** Everything that has to hold on a phone, whichever way it is held. */
    const looksLikeAPhoneCall = async (width: number, height: number): Promise<void> => {
      await bobPage.setViewportSize({ width, height })
      const screenBox = { x: 0, y: 0, width, height }
      const call = callBar(bobPage)
      await expect.poll(async () => (await call.boundingBox())?.height).toBe(height)

      // Alice fills the screen.
      const aliceTile = call.getByText(alice.username, { exact: true }).locator('..')
      await expect(aliceTile).toBeVisible({ timeout: 30_000 })
      const big = (await aliceTile.boundingBox())!
      expect(big.width * big.height).toBeGreaterThan(0.9 * width * height)

      // Bob is small, in the corner, on the screen.
      const ownTile = call.getByText(`${bob.username} (you)`, { exact: true }).locator('..')
      await expect(ownTile).toBeVisible()
      const small = (await ownTile.boundingBox())!
      expect(inside(small, screenBox)).toBe(true)
      expect(small.width).toBeLessThan(width / 3)
      expect(small.x + small.width / 2).toBeGreaterThan(width / 2)

      // Every button is on the screen, on the picture, named, and clear of
      // every other. Measured in one go: a locator per button waits without
      // limit for a button that a re-render has just replaced.
      const buttons = await call.getByRole('button').evaluateAll((elements) =>
        elements
          .map((element) => {
            const rect = element.getBoundingClientRect()
            return {
              name: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim(),
              box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
            }
          })
          .filter(({ box }) => box.width > 0 && box.height > 0),
      )
      expect(buttons.length).toBeGreaterThanOrEqual(5)
      const boxes: Box[] = []
      for (const { name, box } of buttons) {
        expect(name, 'every button has a name').not.toBe('')
        expect(inside(box, screenBox), name).toBe(true)
        expect(inside(box, big), name).toBe(true)
        for (const other of boxes) expect(overlaps(box, other), name).toBe(false)
        boxes.push(box)
      }
    }

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
      await callBar(alicePage).getByRole('button', { name: 'Turn camera on' }).click()
      await bobPage.getByRole('button', { name: /^Join call/ }).click({ timeout: 30_000 })
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
      await callBar(bobPage).getByRole('button', { name: 'Turn camera on' }).click()

      // Upright, the size of an iPhone…
      await looksLikeAPhoneCall(390, 844)
      // …and turned on its side, where it is wide and has no height.
      await looksLikeAPhoneCall(844, 390)
      // The narrowest width WCAG asks a page to work at (1.4.10).
      await looksLikeAPhoneCall(320, 640)

      // Made small, the conversation is back and the call goes on.
      await bobPage.setViewportSize({ width: 390, height: 844 })
      await callBar(bobPage).getByRole('button', { name: 'Back to the conversation' }).click()
      await expect(bobPage.getByPlaceholder(`Message #${channel}`)).toBeVisible()
      expect((await callBar(bobPage).boundingBox())!.height).toBeLessThan(80)
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected')
      await expect(participant(alicePage, bob.username)).toBeVisible()

      // And back.
      await callBar(bobPage).getByRole('button', { name: 'Show the call' }).click()
      await expect.poll(async () => (await callBar(bobPage).boundingBox())?.height).toBe(844)

      // On a screen with room for both, the band is back, whatever was chosen.
      await bobPage.setViewportSize({ width: 1280, height: 800 })
      await expect(bobPage.getByPlaceholder(`Message #${channel}`)).toBeVisible()
      expect((await callBar(bobPage).boundingBox())!.height).toBeLessThan(800 * 0.6)

      await callBar(bobPage).getByRole('button', { name: 'Leave', exact: true }).click()
      await expect(callBar(bobPage)).toBeHidden()
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('a voice call asks for the microphone and not for the camera', async ({ page }) => {
    // Listing the cameras at the start of a call used to open one, for a
    // moment, to learn their names. Safari asked for the camera at the start
    // of every call, and Chrome, where the camera had never been allowed,
    // asked for it and lit its lamp for a call that was only to be heard.
    // Every request for a device is written down here.
    //
    // The browser in this suite allows everything, and once the microphone is
    // allowed it names the cameras too, so the old code had no reason to open
    // one here. A browser that has not been allowed the camera lists the
    // cameras without names, and Safari does that on every visit. That is what
    // the page is shown until the camera is asked for.
    await page.addInitScript(() => {
      const asked: string[] = []
      ;(window as unknown as { asked: string[] }).asked = asked
      const media = navigator.mediaDevices
      const getUserMedia = media.getUserMedia.bind(media)
      media.getUserMedia = (constraints?: MediaStreamConstraints) => {
        if (constraints?.audio) asked.push('microphone')
        if (constraints?.video) asked.push('camera')
        return getUserMedia(constraints)
      }
      const enumerateDevices = media.enumerateDevices.bind(media)
      media.enumerateDevices = async () => {
        const devices = await enumerateDevices()
        if (asked.includes('camera')) return devices
        return devices.map((device) =>
          device.kind === 'videoinput'
            ? ({ deviceId: device.deviceId, groupId: device.groupId, kind: device.kind, label: '', toJSON: () => ({}) } as MediaDeviceInfo)
            : device,
        )
      }
    })
    const asked = () => page.evaluate(() => (window as unknown as { asked: string[] }).asked)

    const alice = await registerUser('voiceonly')
    await signIn(page, alice)
    await createChannel(page, `voice-${Date.now().toString(36)}`, { isPublic: true })
    await page.getByRole('button', { name: 'Start call' }).click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
    // Long enough for the lists of devices to have been made.
    await expect.poll(asked).toContain('microphone')
    await page.waitForTimeout(2_000)
    expect(await asked()).not.toContain('camera')

    // The camera is asked for when it is wanted, which also shows the probe works.
    await callBar(page).getByRole('button', { name: 'Turn camera on' }).click()
    await expect.poll(asked).toContain('camera')
  })

  test('the next call starts on the microphone chosen in the last one, with the camera still off', async ({ page }) => {
    // A microphone chosen behind "Microphone and camera" used to be forgotten
    // as the call ended, and a laptop with a headset started every call on the
    // built-in one again. Chromium's fake devices are three microphones, so
    // there is a choice to make. Every microphone the page asks for is written
    // down, to see that the next call opens the chosen one first, rather than
    // the default and then the chosen one.
    await page.addInitScript(() => {
      const asked: string[] = []
      ;(window as unknown as { askedFor: string[] }).askedFor = asked
      const media = navigator.mediaDevices
      const getUserMedia = media.getUserMedia.bind(media)
      media.getUserMedia = (constraints?: MediaStreamConstraints) => {
        const audio = constraints?.audio
        if (audio) asked.push(JSON.stringify(typeof audio === 'object' ? (audio.deviceId ?? null) : null))
        return getUserMedia(constraints)
      }
    })
    const askedFor = () => page.evaluate(() => (window as unknown as { askedFor: string[] }).askedFor)
    const devices = callBar(page).getByRole('button', { name: 'Microphone and camera' })
    const microphone = page.locator('#call-microphone')

    const alice = await registerUser('devices')
    await signIn(page, alice)
    await createChannel(page, `devices-${Date.now().toString(36)}`, { isPublic: true })
    await page.getByRole('button', { name: 'Start call' }).click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

    await devices.click()
    const chosen = await microphone.locator('option', { hasText: 'Fake Audio Input 2' }).getAttribute('value')
    expect(chosen, 'Chromium offers its second fake microphone').toBeTruthy()
    await microphone.selectOption(chosen!)
    await expect(microphone).toHaveValue(chosen!)
    // Switched to while the call runs, so the browser was asked for it exactly.
    const exactly = JSON.stringify({ exact: chosen })
    await expect.poll(askedFor).toContain(exactly)

    await callBar(page).getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(callBar(page)).toBeHidden()

    const before = (await askedFor()).length
    await page.getByRole('button', { name: /^(Start call|Join call)/ }).first().click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

    // The new call opened the chosen microphone, and only that one.
    await expect.poll(async () => (await askedFor()).slice(before)).toContain(exactly)
    expect((await askedFor()).slice(before).every((deviceId) => deviceId === exactly)).toBe(true)
    // The picker says so.
    await devices.click()
    await expect(microphone).toHaveValue(chosen!)
    // And remembering a device turned nothing on: a call starts with the camera off.
    await expect(callBar(page).getByRole('button', { name: 'Turn camera on' })).toBeVisible()
  })

  test('a call in an encrypted conversation is end-to-end encrypted: the two in it see each other, and the media server sees nothing', async ({
    browser,
  }) => {
    // What whoever runs the media server could do: let themselves into the
    // call with the server's own key, and look. In an encrypted conversation
    // the frames reach them and cannot be turned into a picture; the two
    // people in the call, who have each other's keys, see each other.
    test.setTimeout(240_000)

    const [alice, bob] = await Promise.all([registerUser('private'), registerUser('privately')])
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const operatorContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()
    const operatorPage = await operatorContext.newPage()
    const callRoom = watchForCallRoom(alicePage)

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await alicePage.getByRole('button', { name: 'New direct message', exact: true }).click()
      await alicePage.getByPlaceholder('alice  or  alice, karl').fill(bob.username)
      await alicePage.getByRole('button', { name: 'Start conversation' }).click()
      await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' })).toBeVisible({ timeout: 30_000 })
      await bobPage.getByRole('button', { name: new RegExp(alice.username) }).first().click({ timeout: 30_000 })
      await expect(bobPage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
      await bobPage.getByRole('button', { name: /^Join call/ }).click({ timeout: 30_000 })
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      // Each side is told, and only once it is true for both.
      for (const page of [alicePage, bobPage]) {
        await expect(callBar(page).getByText('End-to-end encrypted')).toBeVisible({ timeout: 30_000 })
      }

      await alicePage.getByRole('button', { name: 'Turn camera on' }).click()

      // Bob sees what Alice's camera sees: her frames, opened with her key.
      await expect
        .poll(
          async () => {
            const [sent, received] = [await thumbnail(alicePage, 'video'), await thumbnail(bobPage, 'video')]
            return sent === null || received === null ? 255 : difference(sent, received)
          },
          { timeout: 30_000 },
        )
        .toBeLessThan(4)

      // The media server's view: the same frames, and no key.
      await eavesdrop(operatorPage, callRoom()!)
      await expect.poll(() => bytesOverheard(operatorPage), { timeout: 30_000 }).toBeGreaterThan(20_000)
      for (let second = 0; second < 10; second++) {
        await operatorPage.waitForTimeout(1_000)
        const [sent, overheard] = [await thumbnail(alicePage, 'video'), await thumbnail(operatorPage, 'video')]
        // Nothing that can be shown, or nothing like the picture.
        if (overheard !== null && sent !== null) expect(difference(sent, overheard)).toBeGreaterThan(20)
      }

      // Nobody in the call was shown a listener: the media server can hide
      // one, which is why the encryption has to hold without anybody seeing.
      await expect(callBar(alicePage).getByRole('list', { name: 'In this call' }).getByRole('listitem')).toHaveCount(2)
    } finally {
      await aliceContext.close()
      await bobContext.close()
      await operatorContext.close()
    }
  })

  /*
    Every test above has both people signed in before the call starts, so the
    second one learns of it as it happens. On the test instance the second
    device signed in while the call was already running, and never saw it:
    "Start call" where "Join call" belonged, and starting one put klaus into
    the call fred had been sitting in all along. These two are that order.
  */
  test('a device that signs in while a call is running sees the call and who is in it', async ({
    browser,
  }) => {
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('caller'), registerUser('latecomer')])
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await alicePage.getByRole('button', { name: 'New direct message', exact: true }).click()
      await alicePage.getByPlaceholder('alice  or  alice, karl').fill(bob.username)
      await alicePage.getByRole('button', { name: 'Start conversation' }).click()
      await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' })).toBeVisible({ timeout: 30_000 })
      await bobPage.getByRole('button', { name: new RegExp(alice.username) }).first().click({ timeout: 30_000 })
      await expect(bobPage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })
      // Bob's browser goes away: the device that will see the call is a new one.
      await bobContext.close()

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      const laterContext = await browser.newContext()
      try {
        const laterPage = await laterContext.newPage()
        await signIn(laterPage, bob)
        await laterPage.getByRole('button', { name: new RegExp(alice.username) }).first().click({ timeout: 30_000 })
        await expect(laterPage.getByRole('button', { name: 'Join call · 1' })).toBeVisible({ timeout: 30_000 })
      } finally {
        await laterContext.close()
      }
    } finally {
      await aliceContext.close()
      await bobContext.close().catch(() => {})
    }
  })

  test('signing in again on the same browser while a call is running shows the call', async ({
    browser,
  }) => {
    // What a phone does: the tab is closed, the browser stops the worker that
    // held the session, and the next tab signs in again — onto a disk that
    // still has everything the last session synced.
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('caller'), registerUser('returning')])
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await alicePage.getByRole('button', { name: 'New direct message', exact: true }).click()
      await alicePage.getByPlaceholder('alice  or  alice, karl').fill(bob.username)
      await alicePage.getByRole('button', { name: 'Start conversation' }).click()
      await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' })).toBeVisible({ timeout: 30_000 })
      await bobPage.getByRole('button', { name: new RegExp(alice.username) }).first().click({ timeout: 30_000 })
      await expect(bobPage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })

      await bobPage.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const channel = new MessageChannel()
            channel.port1.onmessage = () => resolve()
            navigator.serviceWorker.controller?.postMessage({ type: 'trapez-forget' }, [channel.port2])
          }),
      )
      await bobPage.goto('about:blank')

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      await signIn(bobPage, bob)
      await bobPage.getByRole('button', { name: new RegExp(alice.username) }).first().click({ timeout: 30_000 })
      await expect(bobPage.getByRole('button', { name: 'Join call · 1' })).toBeVisible({ timeout: 30_000 })
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('the media server sees a call in a channel that is not encrypted, which is what shows the check above can see', async ({
    browser,
  }) => {
    // The control for the test above. Without it, "the media server sees no
    // picture" could just as well mean the check cannot see pictures at all.
    test.setTimeout(240_000)

    const [alice, bob] = await Promise.all([registerUser('open'), registerUser('openly')])
    const channel = `open-call-${Date.now().toString(36)}`
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const operatorContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()
    const operatorPage = await operatorContext.newPage()
    const callRoom = watchForCallRoom(alicePage)

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)
      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
      await bobPage.getByRole('button', { name: /^Join call/ }).click({ timeout: 30_000 })
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      // A call in a channel that is not encrypted makes no claim.
      await expect(callBar(alicePage).getByText(/end-to-end/i)).toHaveCount(0)

      await alicePage.getByRole('button', { name: 'Turn camera on' }).click()
      await eavesdrop(operatorPage, callRoom()!)
      await expect
        .poll(
          async () => {
            const [sent, overheard] = [await thumbnail(alicePage, 'video'), await thumbnail(operatorPage, 'video')]
            return sent === null || overheard === null ? 255 : difference(sent, overheard)
          },
          { timeout: 30_000 },
        )
        .toBeLessThan(4)
    } finally {
      await aliceContext.close()
      await bobContext.close()
      await operatorContext.close()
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

  test('/call in another channel asks before it ends the call you are in', async ({ page }) => {
    test.setTimeout(120_000)

    const alice = await registerUser('callswitch')
    const first = `first-${Date.now().toString(36)}`
    const second = `second-${Date.now().toString(36)}`

    await signIn(page, alice)
    await createChannel(page, first)
    await createChannel(page, second)
    await openChannel(page, first)
    await page.getByRole('button', { name: 'Start call' }).click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

    await openChannel(page, second)
    const box = page.getByPlaceholder(`Message #${second}`)
    const question = page.getByRole('dialog', { name: 'You are already in a call' })

    await box.fill('/call')
    await box.press('Enter')
    await expect(question).toContainText(first)
    await question.getByRole('button', { name: 'Stay in this call' }).click()
    await expect(question).toBeHidden()
    await expect(callBar(page).getByRole('button', { name: first })).toBeVisible()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected')

    await box.fill('/call')
    await box.press('Enter')
    await question.getByRole('button', { name: 'Leave and switch' }).click()
    await expect(page.getByRole('button', { name: 'Leave call' })).toBeVisible({ timeout: 30_000 })
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
    await expect(callBar(page).getByRole('button', { name: first })).toHaveCount(0)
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

  test('the blur is withheld on a software renderer, comes from this server only, and gives up on a slow one', async ({
    page,
  }) => {
    // MediaPipe's WebAssembly comes from the preview server on first use, and
    // segmenting on a software renderer is slow.
    test.setTimeout(240_000)

    const alice = await registerUser('blur')
    const channel = `blur-${Date.now().toString(36)}`
    await signIn(page, alice)
    await createChannel(page, channel)
    await openChannel(page, channel)

    // This browser draws WebGL with SwiftShader, on the processor, as a
    // virtual desktop without a graphics card does. There the blur froze the
    // page for seconds at a time, so it is not offered.
    await page.getByRole('button', { name: 'Start call' }).click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
    await page.waitForTimeout(3_000)
    await expect(callBar(page).getByRole('button', { name: 'Blur background' })).toHaveCount(0)
    await callBar(page).getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(callBar(page)).toHaveCount(0)

    // From here on the renderer is given another name, as a virtual graphics
    // adapter nobody has listed would have. The blur is offered then, and
    // has to notice for itself that this machine cannot carry it.
    await page.addInitScript(() => {
      const original = WebGL2RenderingContext.prototype.getParameter
      WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, name: number) {
        const value: unknown = original.call(this, name)
        return typeof value === 'string' && /swiftshader/i.test(value) ? 'Test GPU' : value
      }
    })
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.reload()
    await openChannel(page, channel)
    await page.getByRole('button', { name: 'Start call' }).click()
    await expect(callBar(page).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

    // Chosen before the camera is on: a wish, and nothing is loaded for it yet.
    const blur = callBar(page).getByRole('button', { name: 'Blur background' })
    await blur.click()
    await expect(blur).toHaveAttribute('aria-pressed', 'true')
    expect(asked.filter((url) => url.includes('/mediapipe/'))).toEqual([])

    await callBar(page).getByRole('button', { name: 'Turn camera on' }).click()
    await expect(callBar(page).getByRole('button', { name: 'Turn camera off' })).toBeVisible({
      timeout: 120_000,
    })

    // The blur came from this server and nowhere else: not MediaPipe's CDN,
    // not Google's storage, which is where the library looks when left alone.
    expect(asked.some((url) => /\/mediapipe\/tasks-vision-[^/]+\/vision_wasm_internal\.wasm$/.test(url))).toBe(true)
    expect(asked.some((url) => /\/assets\/selfie_segmenter-[^/]+\.tflite$/.test(url))).toBe(true)
    expect(asked.filter((url) => /jsdelivr|googleapis|gstatic/.test(url))).toEqual([])

    // Too slow here: the camera goes off rather than on unblurred, and it says why.
    await expect(callBar(page).getByRole('alert')).toContainText('too slow to blur', { timeout: 120_000 })
    await expect(callBar(page).getByRole('button', { name: 'Turn camera on' })).toBeVisible()
    await expect(callBar(page).getByRole('button', { name: 'Blur background' })).toHaveCount(0)
    await expect(callBar(page).getByRole('button', { name: 'Blur too slow here: try again' })).toBeVisible()

    // The page answers again at once, and the camera, asked for, comes on as it is.
    await callBar(page).getByRole('button', { name: 'Turn camera on' }).click()
    await expect(callBar(page).getByRole('button', { name: 'Turn camera off' })).toBeVisible({ timeout: 30_000 })
    await expect
      .poll(
        async () =>
          page.evaluate(() => document.querySelector<HTMLVideoElement>('video')?.videoWidth ?? 0),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0)

    // The verdict outlives the page, so the next call does not try again.
    await callBar(page).getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(callBar(page)).toHaveCount(0, { timeout: 30_000 })
    expect(await page.evaluate(() => localStorage.getItem('trapez.call.blur'))).toBe('slow')
  })

  test('a camera is drawn on the other side even when nobody makes a sound', async ({
    playwright,
  }, testInfo) => {
    // Every other call test runs on Chrome's fake microphone, which beeps
    // without pause — so in every one of them somebody is always speaking.
    // That hid a bug for the whole of M2: a remote camera was only ever put on
    // its tile by a redraw that happened to follow a change of speaker. On a
    // real call in a quiet room the far side's picture stayed black until
    // somebody said something, and the browser suite could not have noticed.
    //
    // So this one gets a microphone that records silence, and its own browser
    // to carry it: launch arguments belong to a browser, not to a context.
    test.setTimeout(180_000)

    // In this test's own output directory, which Playwright creates for it
    // alone, rather than at a guessable name in the shared temp directory.
    const silence = testInfo.outputPath('silence.wav')
    writeFileSync(silence, silentWav(2))

    const quietBrowser = await playwright.chromium.launch({
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${silence}`,
      ],
    })
    const baseURL = testInfo.project.use.baseURL

    const [alice, bob] = await Promise.all([registerUser('quiet_a'), registerUser('quiet_b')])
    const channel = `quiet-${Date.now().toString(36)}`

    const aliceContext = await quietBrowser.newContext({ baseURL })
    const bobContext = await quietBrowser.newContext({ baseURL })
    // Every peer connection the page opens, so the test can ask it what is
    // actually arriving — the difference between "no picture is being sent"
    // and "a picture is arriving and nobody put it on the screen".
    await bobContext.addInitScript(() => {
      const Native = window.RTCPeerConnection
      const seen: RTCPeerConnection[] = []
      ;(window as unknown as { __peerConnections: RTCPeerConnection[] }).__peerConnections = seen
      window.RTCPeerConnection = class extends Native {
        constructor(...args: ConstructorParameters<typeof Native>) {
          super(...args)
          seen.push(this)
        }
      } as typeof RTCPeerConnection
    })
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

      await alicePage.getByRole('button', { name: 'Turn camera on' }).click()
      await expect(
        bobPage.getByRole('list', { name: 'Cameras' }).getByRole('listitem'),
      ).toHaveCount(1, { timeout: 30_000 })

      // Nobody speaks from here on. The picture has to arrive anyway.
      const drawn = await expect
        .poll(
          async () =>
            bobPage.evaluate(() => {
              const video = document.querySelector<HTMLVideoElement>('video')
              return video === null ? 0 : video.videoWidth
            }),
          { timeout: 20_000 },
        )
        .toBeGreaterThan(0)
        .then(
          () => true,
          () => false,
        )

      // Whatever the tile shows, say what the network did. If it failed, this
      // is what tells a missing picture from a picture nobody attached.
      const videoBytes = await bobPage.evaluate(async () => {
        const pcs = (window as unknown as { __peerConnections: RTCPeerConnection[] })
          .__peerConnections
        let bytes = 0
        for (const pc of pcs) {
          const stats = await pc.getStats()
          stats.forEach((report) => {
            if (report.type === 'inbound-rtp' && report.kind === 'video') {
              bytes += report.bytesReceived ?? 0
            }
          })
        }
        return bytes
      })
      testInfo.annotations.push({
        type: 'inbound video bytes on the receiving side',
        description: String(videoBytes),
      })
      console.log(`[quiet call] drawn=${drawn} inboundVideoBytes=${videoBytes}`)

      expect(drawn, `remote camera never drawn; inbound video bytes: ${videoBytes}`).toBe(true)
    } finally {
      await aliceContext.close()
      await bobContext.close()
      await quietBrowser.close()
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
    // Counts how often the page asks the browser whether it may notify. The
    // first call started, and the first answered, each ask once: the ring
    // needs that permission, and nothing else on the way to a call asks. A
    // stand-in, as in notifications.spec.ts, because headless Chromium
    // answers "denied" before anybody asks, and a page that has been refused
    // has nothing left to ask.
    for (const context of [aliceContext, bobContext]) {
      await context.addInitScript(() => {
        const probe = window as unknown as { asked: number }
        probe.asked = 0
        class StandIn {
          static permission: string = 'default'
          static async requestPermission(): Promise<string> {
            probe.asked += 1
            StandIn.permission = 'granted'
            return 'granted'
          }
          onclick: (() => void) | null = null
          close(): void {}
        }
        Object.defineProperty(window, 'Notification', {
          value: StandIn,
          configurable: true,
          writable: true,
        })
      })
    }
    const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: number }).asked)
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await createChannel(alicePage, channel, { isPublic: true })
      await joinChannel(bobPage, channel)
      await openChannel(alicePage, channel)
      expect(await asked(alicePage)).toBe(0)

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

      // Each was asked once, by the click that started or answered the call.
      expect(await asked(alicePage)).toBe(1)
      expect(await asked(bobPage)).toBe(1)
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('a call in an encrypted conversation rings on the other side, too', async ({ browser }) => {
    // Found on the test instance: a phone rang for a call in an open channel
    // and stayed silent for one in an encrypted conversation, while its own
    // history showed the call. In an encrypted room the ring arrives
    // encrypted, and it only says it is a ring once it has been opened.
    test.setTimeout(180_000)

    const [alice, bob] = await Promise.all([registerUser('dmringer'), registerUser('dmringee')])
    const aliceContext = await browser.newContext()
    const bobContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobPage = await bobContext.newPage()

    try {
      await signIn(alicePage, alice)
      await signIn(bobPage, bob)

      await alicePage.getByRole('button', { name: 'New direct message', exact: true }).click()
      await alicePage.getByPlaceholder('alice  or  alice, karl').fill(bob.username)
      await alicePage.getByRole('button', { name: 'Start conversation' }).click()
      await expect(alicePage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })
      await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' })).toBeVisible({ timeout: 30_000 })
      const row = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
      await expect(row).toBeVisible({ timeout: 30_000 })
      await row.click()
      await expect(bobPage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })

      // Bob walks off, as in the test above: a ring is for the call you are
      // not looking at.
      const elsewhere = `elsewhere-${Date.now().toString(36)}`
      await createChannel(bobPage, elsewhere, { isPublic: false })
      await expect(bobPage.getByPlaceholder(`Message #${elsewhere}`)).toBeVisible()

      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      const ring = bobPage.getByRole('region', { name: 'Incoming call' })
      await expect(ring).toBeVisible({ timeout: 30_000 })
      await expect(ring).toContainText(alice.username)

      await ring.getByRole('button', { name: 'Answer' }).click()
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })
      await expect(participant(alicePage, bob.username)).toBeVisible({ timeout: 30_000 })
      await expect(participant(bobPage, alice.username)).toBeVisible({ timeout: 30_000 })
      await expect(ring).toHaveCount(0)
      // And the caller is not rung back by the one who answered.
      await expect(alicePage.getByRole('region', { name: 'Incoming call' })).toHaveCount(0)
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })

  test('a device that signs in after an encrypted call began sees who is in it, and nobody is told of a call that was not one', async ({
    browser,
  }) => {
    // Found on the test instance. A laptop started a call in an encrypted
    // conversation; a phone signed in a minute later, as a new device, and
    // joined. In an encrypted room a membership is encrypted like a message,
    // and the phone had no key for one sent before it existed. So it saw an
    // empty call: it rang the room as if it were starting one, showed only
    // itself, and the laptop's history said "Missed call from" the person who
    // had just joined it.
    test.setTimeout(300_000)

    const [alice, bob] = await Promise.all([registerUser('callfirst'), registerUser('calllate')])
    const aliceContext = await browser.newContext()
    const bobsOldContext = await browser.newContext()
    const alicePage = await aliceContext.newPage()
    const bobsOldPage = await bobsOldContext.newPage()
    let bobsNewContext: Awaited<ReturnType<typeof browser.newContext>> | undefined

    try {
      await signIn(alicePage, alice)
      await signIn(bobsOldPage, bob)

      // An encrypted conversation between the two, which Bob has joined.
      await alicePage.getByRole('button', { name: 'New direct message', exact: true }).click()
      await alicePage.getByPlaceholder('alice  or  alice, karl').fill(bob.username)
      await alicePage.getByRole('button', { name: 'Start conversation' }).click()
      await expect(alicePage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })
      await expect(alicePage.getByRole('button', { name: 'Encryption: Encrypted' })).toBeVisible({ timeout: 30_000 })
      const row = bobsOldPage.getByRole('button', { name: new RegExp(alice.username) }).first()
      await expect(row).toBeVisible({ timeout: 30_000 })
      await row.click()
      await expect(bobsOldPage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })
      await bobsOldContext.close()

      // Alice starts a call.
      await alicePage.getByRole('button', { name: 'Start call' }).click()
      await expect(callBar(alicePage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      // Only now does Bob's new device exist.
      bobsNewContext = await browser.newContext()
      const bobPage = await bobsNewContext.newPage()
      await signIn(bobPage, bob)
      const conversation = bobPage.getByRole('button', { name: new RegExp(alice.username) }).first()
      await expect(conversation).toBeVisible({ timeout: 30_000 })
      await conversation.click()
      await expect(bobPage.getByPlaceholder(/^Message #/)).toBeVisible({ timeout: 20_000 })

      // It cannot read Alice's membership, so to it there is no call to join
      // yet, only one to start. Pressing it puts Bob into Alice's call.
      await bobPage.getByRole('button', { name: /^(Start call|Join call)/ }).first().click()
      await expect(callBar(bobPage).getByRole('status')).toHaveText('Connected', { timeout: 30_000 })

      // Each sees the other: Alice sends her membership again once Bob is
      // there, and that one Bob can read.
      await expect(participant(alicePage, bob.username)).toBeVisible({ timeout: 30_000 })
      await expect(participant(bobPage, alice.username)).toBeVisible({ timeout: 30_000 })

      // Bob's device rang, because it could not know better. Nobody is told:
      // no "is calling", no missed call, and no "started a call" for Bob.
      const aboutBob = new RegExp(`(${bob.username} is calling|Missed call from ${bob.username}|Call from ${bob.username})`)
      await expect(timeline(alicePage).getByText(aboutBob)).toHaveCount(0)
      await expect(timeline(bobPage).getByText('You started a call')).toHaveCount(0)
      await expect(alicePage.getByRole('region', { name: 'Incoming call' })).toHaveCount(0)
      // Alice's own line is still there: she did start a call.
      await expect(timeline(alicePage).getByText('You started a call')).toHaveCount(1)
    } finally {
      await aliceContext.close()
      await bobsNewContext?.close()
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

      // What the channel keeps of it, each from their own side.
      await openChannel(bobPage, channel)
      await expect(timeline(bobPage).getByText(`Call from ${alice.username}, declined`)).toBeVisible({
        timeout: 20_000,
      })
      await expect(timeline(alicePage).getByText('You started a call')).toBeVisible({ timeout: 20_000 })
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

      // And the channel says so afterwards, at once rather than when the
      // minute a ring may last is up.
      await openChannel(bobPage, channel)
      await expect(timeline(bobPage).getByText(`Missed call from ${alice.username}`)).toBeVisible({
        timeout: 20_000,
      })
    } finally {
      await aliceContext.close()
      await bobContext.close()
    }
  })
})

/**
 * A WAV file of nothing at all, for a microphone that records silence.
 *
 * Built here rather than checked in: forty-four bytes of header and a run of
 * zeros is easier to read than a binary in the repository.
 */
function silentWav(seconds: number, rate = 48_000): Buffer {
  const dataSize = seconds * rate * 2
  const wav = Buffer.alloc(44 + dataSize)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + dataSize, 4)
  wav.write('WAVE', 8)
  wav.write('fmt ', 12)
  wav.writeUInt32LE(16, 16) // size of the format block
  wav.writeUInt16LE(1, 20) // PCM
  wav.writeUInt16LE(1, 22) // mono
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28) // bytes per second
  wav.writeUInt16LE(2, 32) // bytes per frame
  wav.writeUInt16LE(16, 34) // bits per sample
  wav.write('data', 36)
  wav.writeUInt32LE(dataSize, 40)
  return wav
}
