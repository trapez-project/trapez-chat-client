import { expect, test } from '@playwright/test'
import { registerUser, uniqueName } from '../fixtures/synapse'
import { signIn } from '../fixtures/app'

/**
 * The first screen after a first sign-in.
 *
 * It used to ask the person to select a channel, with nothing on the left to
 * select. Now it offers the few things a person starts with, each as the
 * button that does it — and recovery, which nobody goes looking for and
 * which nobody else can set up for them.
 */
test.describe('The first screen', () => {
  test('offers the ways to start, and each one leads somewhere', async ({ page }) => {
    await signIn(page, await registerUser('welcome'))

    const welcome = page.getByRole('region', { name: 'Where would you like to start?' })
    await expect(welcome).toBeVisible()

    // A channel: the same dialog as the + beside "Channels".
    await welcome.getByRole('button', { name: /^Browse or create a channel/ }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('tab', { name: 'Create Channel' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()

    // Somebody to write to.
    await welcome.getByRole('button', { name: /^New direct message/ }).click()
    await expect(page.getByPlaceholder('alice  or  alice, karl')).toBeVisible()
    await page.keyboard.press('Escape')

    // Recovery, with the reason on the button.
    const recovery = welcome.getByRole('button', { name: /^Set up recovery/ })
    await expect(recovery).toContainText('signing out takes them along')
    await recovery.click()
    await expect(page.getByRole('region', { name: 'Recovery' })).toBeVisible()
  })

  test('gives way to the conversation once there is one', async ({ page }) => {
    await signIn(page, await registerUser('welcomegone'))
    const welcome = page.getByRole('region', { name: 'Where would you like to start?' })
    await expect(welcome).toBeVisible()

    const channel = uniqueName('first')
    await welcome.getByRole('button', { name: /^Browse or create a channel/ }).click()
    await page.getByRole('tab', { name: 'Create Channel' }).click()
    await page.getByPlaceholder('general').fill(channel)
    await page.getByRole('button', { name: 'Create Channel', exact: true })
      .and(page.locator('button:not([role="tab"])'))
      .click()

    await expect(page.getByPlaceholder(`Message #${channel}`)).toBeVisible({ timeout: 20_000 })
    await expect(welcome).toBeHidden()

    // And back again: the name at the top of the list leads to it…
    await page.getByRole('button', { name: 'Trapez, start page' }).click()
    await expect(welcome).toBeVisible()
    await expect(page.getByPlaceholder(`Message #${channel}`)).toBeHidden()

    // …and so does the cloud at the top of the rail.
    await page.getByRole('navigation', { name: 'Channels and conversations' })
      .getByRole('button', { name: new RegExp(channel) }).first().click()
    await expect(welcome).toBeHidden()
    await page.getByRole('button', { name: 'All channels and the start page' }).click()
    await expect(welcome).toBeVisible()
  })
})
