import { expect, test, type Page } from '@playwright/test'
import { devicesOf, registerUser, serverForgetsDevice, serverHasKeysFor } from '../fixtures/synapse'
import {
  createChannel,
  expectSignedIn,
  expectSignedOut,
  openChannel,
  sendMessage,
  signIn,
} from '../fixtures/app'

/**
 * Where the sign-in is kept.
 *
 * Trapez used to put its access token in `localStorage`, where any script on
 * the page could read it. It now lives in a service worker: the page is given
 * a placeholder, the worker swaps in the real token on the way out, and in
 * the default mode it writes the token nowhere at all.
 *
 * Two things are worth checking in a real browser, and only in a real
 * browser. That the token really is out of the page's reach — the unit tests
 * can only check the rules, not the browser's part — and that a session built
 * this way still works: that messages arrive, that a reload does not sign
 * anybody out, and that signing out means signing out.
 */

/** Everything the page can read out of its own storage. */
async function storedByThePage(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const everything: Record<string, string> = {}
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key) everything[key] = localStorage.getItem(key) ?? ''
    }
    return everything
  })
}

/** The names of the databases this origin has. */
async function databases(page: Page): Promise<string[]> {
  return page.evaluate(async () =>
    (await indexedDB.databases()).map((db) => db.name ?? ''),
  )
}

/**
 * Everything in the worker's own database, read from the page.
 *
 * That the page *can* read it is the point of reading it here. A service
 * worker's storage is not a vault — it is the same origin, and a script that
 * runs on this page could open it too. The claim the default mode makes is
 * narrower and checkable: there is nothing in there worth taking.
 */
async function workerStore(page: Page): Promise<unknown[]> {
  return page.evaluate(
    () =>
      new Promise<unknown[]>((resolve) => {
        const opening = indexedDB.open('trapez-session-worker')
        opening.onerror = () => resolve([])
        opening.onsuccess = () => {
          const db = opening.result
          if (!db.objectStoreNames.contains('session')) { resolve([]); return }
          const everything = db.transaction('session', 'readonly').objectStore('session').getAll()
          everything.onsuccess = () => resolve(everything.result)
          everything.onerror = () => resolve([])
        }
      }),
  )
}

/** Says something to the worker and waits for its answer. */
async function tellTheWorker(page: Page, message: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    (data) =>
      new Promise<void>((resolve) => {
        const channel = new MessageChannel()
        channel.port1.onmessage = () => resolve()
        navigator.serviceWorker.controller?.postMessage(data, [channel.port2])
      }),
    message,
  )
}

test.describe('Where the sign-in is kept', () => {
  test('the page holds no credential, and the worker holds the session',
    async ({ page }) => {
      const user = await registerUser('tokenless')
      await signIn(page, user)

      // The worker is in charge of this page. Everything below depends on it,
      // and a page that is not controlled would quietly fall back to being
      // handed the token itself.
      expect(await page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true)

      const stored = await storedByThePage(page)

      // What Trapez itself keeps is who you are, not what proves it. Checked
      // as a whole set rather than key by key, so that a key added here later
      // has to be thought about. (The Matrix client keeps a note of its own
      // sync filter beside them, which is neither ours nor a secret.)
      expect(Object.keys(stored).filter((key) => key.startsWith('sc_')).sort()).toEqual([
        'sc_device_id',
        'sc_homeserver',
        'sc_user_id',
      ])

      // And nothing anywhere in it looks like a Matrix access token. Synapse
      // issues them with this prefix; the old `sc_access_token` held one.
      expect(JSON.stringify(stored)).not.toContain('syt_')

      // The worker does keep a database, and it is readable from here: it
      // notes which server this session belongs to and whether it is allowed
      // to keep it. What it does not contain, in the default mode, is any
      // part of the credential — so there is nothing on this disk to take.
      expect(await databases(page)).toContain('trapez-session-worker')
      const kept = JSON.stringify(await workerStore(page))
      expect(kept).not.toContain('syt_')
      expect(kept).not.toContain('syr_')
      expect(kept).toContain('keepSignedIn')
    })

  test('a hard reload still signs in, although it bypasses the worker', async ({ page }) => {
    // Found on the test instance: Ctrl+Shift+R on the laptop, and the sign-in
    // form said this browser would not start the part of Trapez that holds
    // the sign-in. A forced reload is defined to bypass the service worker —
    // the page comes back uncontrolled while the worker sits there active —
    // and the worker only ever took pages over when it was first activated,
    // which had happened long before. So nothing took the page over, the wait
    // ran out, and the person could not sign in until they reloaded again,
    // normally. CDP's reload with `ignoreCache` is the same forced reload.
    const user = await registerUser('hardreload')
    await signIn(page, user)

    const cdp = await page.context().newCDPSession(page)
    // CDP answers before the reload has happened, so wait for the new page.
    await Promise.all([
      page.waitForEvent('load'),
      cdp.send('Page.reload', { ignoreCache: true }),
    ])

    // The worker has to be in charge of the page again — the refusal only
    // shows after a five-second wait, so its absence alone proves nothing —
    // and the session it holds carries on.
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null).catch(() => false), {
        timeout: 10_000,
      })
      .toBe(true)
    await expectSignedIn(page)
    await expect(page.getByText(/would not start the part of Trapez/)).toHaveCount(0)
  })

  test('a session held this way still works', async ({ page }) => {
    // The other half. A page that cannot reach its own token is no use if the
    // requests it makes stop working. Two paths need the token and they are
    // different paths: the Matrix client sends the message, and the picture
    // is fetched by the page itself from the media endpoint.
    const user = await registerUser('working')
    await signIn(page, user)

    const channel = `tokenless-${Date.now()}`
    await createChannel(page, channel, { isPublic: true })

    await sendMessage(page, channel, 'Sent with a token this page never saw')
    await expect(page.getByText('Sent with a token this page never saw')).toBeVisible()

    // A one-pixel PNG, small enough to write out here and real enough for
    // Synapse to accept and serve back.
    await page.locator('input[type="file"]').setInputFiles({
      name: 'one-pixel.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    })

    // The picture only appears once it has been fetched and decoded, and that
    // fetch carries no token the page could have supplied.
    await expect(page.getByRole('img', { name: 'one-pixel.png' })).toBeVisible({
      timeout: 20_000,
    })

    await page.reload()
    await expectSignedIn(page)
    // Trapez does not reopen the last channel by itself, so the reload lands
    // on the channel list; what is being checked is that it lands there
    // signed in, with a worker that still has the token.
    await openChannel(page, channel)
    await expect(page.getByText('Sent with a token this page never saw')).toBeVisible()
  })

  test('when the worker loses the session, signing in again keeps the device',
    async ({ page }) => {
      // This is how a session ends in the default mode: the browser stops a
      // worker that has had nothing to do, and the only copy of the token
      // goes with it. Telling the worker to forget reproduces that.
      //
      // What must not happen is that signing in again costs more than a
      // password. A new device id each time would mean a device to verify and
      // a recovery key to type before the history on this machine could be
      // read again — several times a day.
      const user = await registerUser('returner')
      await signIn(page, user)

      const device = async () =>
        page.evaluate(() => localStorage.getItem('sc_device_id'))
      const before = await device()
      expect(before).toBeTruthy()

      await tellTheWorker(page, { type: 'trapez-forget' })
      await page.reload()
      await expectSignedOut(page)

      // The identity stayed behind. It is not a credential, and it is what
      // makes the next sign-in cheap.
      expect(await device()).toBe(before)

      await signIn(page, user)
      expect(await device()).toBe(before)
    })

  test('a device the server has forgotten starts afresh, with its keys sent again',
    async ({ page }) => {
      // What a wipe does to a browser that never signed out. Found on the test
      // instance: the phone came back as its old device, the server made a
      // new device under that id without keys, and the encryption engine,
      // sure it had sent its keys long ago, never sent them again. Nobody
      // could encrypt to that device, and clearing the site's data by hand
      // was the only way out.
      const user = await registerUser('forgotten')
      await signIn(page, user)

      const device = async () => page.evaluate(() => localStorage.getItem('sc_device_id'))
      const deviceId = await device()
      expect(deviceId).toBeTruthy()
      await expect.poll(() => serverHasKeysFor(user, deviceId!), { timeout: 20_000 }).toBe(true)

      // The session ends the ordinary way, so the identity stays behind; then
      // the server forgets the device, keys and all.
      await tellTheWorker(page, { type: 'trapez-forget' })
      await page.reload()
      await expectSignedOut(page)
      await serverForgetsDevice(user, deviceId!)
      expect(await serverHasKeysFor(user, deviceId!)).toBe(false)

      await signIn(page, user)

      // Same device id, as on the phone, and this time its keys reach the
      // server again.
      expect(await device()).toBe(deviceId)
      await expect.poll(() => serverHasKeysFor(user, deviceId!), { timeout: 20_000 }).toBe(true)
    })

  test('a session the server ends while the page is open lands on the sign-in form, which says why',
    async ({ page }) => {
      // The screen must not stay signed in to a session that has ended. The
      // SDK's own reaction to a refused token is to stop syncing quietly and
      // leave the rooms on the screen, looking current.
      const user = await registerUser('ended')
      await signIn(page, user)
      const deviceId = await page.evaluate(() => localStorage.getItem('sc_device_id'))
      expect(deviceId).toBeTruthy()

      // Signed out from somewhere else: the server deletes the device, and
      // the token with it.
      await serverForgetsDevice(user, deviceId!)

      await expectSignedOut(page)
      await expect(page.getByRole('status').filter({ hasText: 'Your sign-in in this browser has ended' }))
        .toBeVisible({ timeout: 60_000 })

      // And the next session starts without the notice.
      await signIn(page, user)
      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)
      await expect(page.getByText('Your sign-in in this browser has ended')).toHaveCount(0)
    })

  test('signing out revokes the session on the server, not only here',
    async ({ page }) => {
    const user = await registerUser('departing')
    await signIn(page, user)

    const device = await page.evaluate(() => localStorage.getItem('sc_device_id'))
    expect(await devicesOf(user)).toContain(device)

    await page.getByRole('button', { name: 'Your account' }).click()
    await page.getByRole('menuitem', { name: 'Log out' }).click()
    await expectSignedOut(page)

    // The point of the test, and the reason the worker — not the page —
    // decides when to drop the token. A page that told the worker to forget
    // would have that message arrive before the request that revokes the
    // token, the worker would refuse it, and this device would still be here
    // with a working credential behind it.
    await expect.poll(() => devicesOf(user), { timeout: 10_000 }).not.toContain(device)

    // Nothing left to sign back in with, in the page or behind it.
    const stored = await storedByThePage(page)
    expect(Object.keys(stored).filter((key) => key.startsWith('sc_'))).toEqual([])
    expect(JSON.stringify(await workerStore(page))).not.toContain('syt_')
    await page.reload()
    await expectSignedOut(page)
  })
})
