import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import {
  createChannel,
  expectSignedOut,
  openChannel,
  sendMessage,
  setUpRecovery,
  signIn,
} from '../fixtures/app'

test.describe('Recovery', () => {
  // Far above the suite's usual limit, and it has to be. One run sets up
  // cross-signing, secret storage and a key backup, signs out, signs back in
  // and unlocks — and the encryption engine migrates its database through a
  // hundred schema versions the first time it opens one. The default thirty
  // seconds is not generosity short, it is an order of magnitude short.
  test.describe.configure({ timeout: 180_000 })

  test('a recovery key survives signing out, and lets the next session back in',
    async ({ page }) => {
      const user = await registerUser('recoverer')
      await signIn(page, user)

      // --- Set it up -------------------------------------------------------
      await page.getByRole('button', { name: 'Set up recovery', exact: true }).click()
      await page.getByLabel('Your password').fill(user.password)
      await page.getByRole('button', { name: 'Create a recovery key' }).click()

      const shown = page.getByRole('region', { name: 'Recovery' }).locator('code')
      await expect(shown).toBeVisible({ timeout: 60_000 })
      const recoveryKey = (await shown.innerText()).trim()
      expect(recoveryKey.length).toBeGreaterThan(40)

      await page.getByRole('button', { name: 'I have written it down' }).click()
      await expect(page.getByRole('button', { name: 'Recovery is set up' })).toBeVisible()

      // --- Lose the device -------------------------------------------------
      // Signing out deletes this device's keys, which is the whole reason a
      // recovery key has to exist before any room is encrypted.
      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)

      await signIn(page, user)

      // --- Back in ---------------------------------------------------------
      // The account knows it has recovery; this device does not have the keys.
      const unlock = page.getByRole('button', { name: 'Unlock this device', exact: true })
      await expect(unlock).toBeVisible({ timeout: 60_000 })

      await unlock.click()
      await page.getByLabel('Recovery key').fill(recoveryKey)
      await page.getByRole('button', { name: 'Unlock', exact: true }).click()

      await expect(page.getByRole('button', { name: 'Recovery is set up' }))
        .toBeVisible({ timeout: 60_000 })
    })

  test('what was said in an encrypted channel can be read again on the next device',
    async ({ page }) => {
      // The point of a recovery key, and until now no test asked for it: the
      // recovery test above stops at "Recovery is set up". On the test
      // instance the key backup held two keys per account after a day of
      // use, and messages from before a device signed in stayed unreadable
      // on it for good.
      const user = await registerUser('historian')
      await signIn(page, user)

      const channel = uniqueName('diary')
      await createChannel(page, channel)

      // One message from before recovery existed, one from after: the backup
      // is made later than the first, and has to take it in all the same.
      await sendMessage(page, channel, 'Written before there was a key')
      const recoveryKey = await setUpRecovery(page, user.password)

      const backedUp = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && /\/room_keys\/keys/.test(r.url()) && r.ok(),
        { timeout: 60_000 },
      )
      await sendMessage(page, channel, 'Written after the key was made')
      // Signing out takes this device's keys with it. Whatever is not in the
      // backup by then is gone, so wait for the upload rather than for luck.
      await backedUp

      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)
      await signIn(page, user)

      const unlock = page.getByRole('button', { name: 'Unlock this device', exact: true })
      await expect(unlock).toBeVisible({ timeout: 60_000 })
      await unlock.click()
      await page.getByLabel('Recovery key').fill(recoveryKey)
      await page.getByRole('button', { name: 'Unlock', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Recovery is set up' }))
        .toBeVisible({ timeout: 60_000 })

      await openChannel(page, channel)
      const log = page.getByRole('log')
      await expect(log.getByText('Written after the key was made')).toBeVisible({ timeout: 60_000 })
      await expect(log.getByText('Written before there was a key')).toBeVisible({ timeout: 60_000 })
    })

  test('what was written just before signing out can be read on the next sign-in',
    async ({ page }) => {
      // The test instance lost two messages this way: a message written on an
      // unlocked device, and a scheduled one. Each was encrypted with a
      // session made after the SDK's backup upload had last run, and nothing
      // started it again before signing out deleted the only copy of the key.
      // The SDK uploads when backup is switched on and when a key arrives
      // from somebody else, not when this device makes one.
      const user = await registerUser('lastword')
      await signIn(page, user)
      const recoveryKey = await setUpRecovery(page, user.password)

      // Let the upload that switching backup on starts run out first, so that
      // nothing but signing out can take the next key along.
      await page.waitForTimeout(12_000)

      const channel = uniqueName('lastword')
      await createChannel(page, channel)
      await sendMessage(page, channel, 'Written a moment before signing out')

      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await expectSignedOut(page)
      await signIn(page, user)

      const unlock = page.getByRole('button', { name: 'Unlock this device', exact: true })
      await expect(unlock).toBeVisible({ timeout: 60_000 })
      await unlock.click()
      await page.getByLabel('Recovery key').fill(recoveryKey)
      await page.getByRole('button', { name: 'Unlock', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Recovery is set up' }))
        .toBeVisible({ timeout: 60_000 })

      await openChannel(page, channel)
      await expect(page.getByRole('log').getByText('Written a moment before signing out'))
        .toBeVisible({ timeout: 60_000 })
    })

  test('signing out a device that saves no keys says what is lost, and can be cancelled',
    async ({ page }) => {
      const user = await registerUser('keyless')
      await signIn(page, user)
      const channel = uniqueName('keyless')
      await createChannel(page, channel)
      await sendMessage(page, channel, 'Only this device can read this')

      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      const dialog = page.getByRole('dialog', { name: 'This device does not save its keys' })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByText(/Your account has no recovery yet/)).toBeVisible()

      // Cancelling keeps everything as it was.
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeHidden()
      await expect(page.getByRole('log').getByText('Only this device can read this')).toBeVisible()

      await page.getByRole('button', { name: 'Your account' }).click()
      await page.getByRole('menuitem', { name: 'Log out' }).click()
      await page.getByRole('dialog', { name: 'This device does not save its keys' })
        .getByRole('button', { name: 'Log out anyway' }).click()
      await expectSignedOut(page)
    })

  test('a wrong recovery key is refused, in the same words whatever kind of wrong', async ({ page }) => {
    const user = await registerUser('mistyper')
    await signIn(page, user)

    await page.getByRole('button', { name: 'Set up recovery', exact: true }).click()
    await page.getByLabel('Your password').fill(user.password)
    await page.getByRole('button', { name: 'Create a recovery key' }).click()
    await expect(page.getByRole('region', { name: 'Recovery' }).locator('code'))
      .toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: 'I have written it down' }).click()

    await page.getByRole('button', { name: 'Your account' }).click()
    await page.getByRole('menuitem', { name: 'Log out' }).click()
    await expectSignedOut(page)
    await signIn(page, user)

    await page.getByRole('button', { name: 'Unlock this device', exact: true })
      .click({ timeout: 60_000 })
    await page.getByLabel('Recovery key').fill('EsTx not a real recovery key at all')
    await page.getByRole('button', { name: 'Unlock', exact: true }).click()

    // Refused in words, and the device stays locked rather than pretending.
    const refusal = /does not open this account's recovery/i
    await expect(page.getByRole('alert')).toContainText(refusal)
    await expect(page.getByRole('button', { name: 'Unlock this device', exact: true })).toBeVisible()

    // A real recovery key, check digits and all, that belongs to no account
    // here. Refused in the same words as a typo: telling the two apart
    // confirmed that what was typed is a real key, and Peter decided against
    // saying so (test instance, 31 Dec 2026). The form stays open after a
    // refusal, to try again.
    await page.getByLabel('Recovery key')
      .fill('EsT3 fMTv FBy6 RMKA Jg3Z cSwt ipNx 3mwo hTtg iBAv yPDZ hKyK')
    await page.getByRole('button', { name: 'Unlock', exact: true }).click()

    await expect(page.getByRole('alert')).toContainText(refusal)
    await expect(page.getByRole('alert')).not.toContainText(/another account|not the one/i)
    await expect(page.getByRole('button', { name: 'Unlock this device', exact: true })).toBeVisible()
  })
})

test.describe('Keys an earlier device left behind', () => {
  // The engine's first open migrates its database, and this test opens two.
  test.describe.configure({ timeout: 180_000 })

  test('do not keep encryption off in this browser for good', async ({ page }) => {
    // Found on the test instance: creating an encrypted channel or starting a
    // conversation said "Encryption did not start in this browser", on every
    // sign-in, with nothing to click that would change it. The browser held
    // the keys of an earlier device of the same account and signed in as a
    // newer one, and the engine will not open another device's keys.
    const user = await registerUser('stranded')
    await signIn(page, user)

    // Only offered once the engine is running, so this is the proof it
    // started — and that it has written this device's keys to the browser.
    await expect(page.getByRole('button', { name: 'Set up recovery', exact: true }))
      .toBeVisible({ timeout: 60_000 })

    // The way it happened: the browser forgets which device it was, and the
    // keys stay. Signing in again is then a new device, over the old keys.
    await page.evaluate(() => {
      for (const key of ['sc_user_id', 'sc_device_id', 'sc_homeserver']) {
        localStorage.removeItem(key)
      }
    })
    await signIn(page, user)

    await expect(page.getByRole('button', { name: 'Set up recovery', exact: true }))
      .toBeVisible({ timeout: 60_000 })

    // And what the person was trying to do in the first place. Named apart
    // from every other run: a channel name is taken server-wide.
    await createChannel(page, uniqueName('afterwards'))
    await expect(page.getByRole('button', { name: 'Encryption: Encrypted' }))
      .toBeVisible({ timeout: 20_000 })
  })
})
