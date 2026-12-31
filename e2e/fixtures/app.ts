import { expect, type Page } from '@playwright/test'
import { SYNAPSE, type TestUser } from './synapse'

/**
 * Driving the client's own screens.
 *
 * These helpers use the same accessible names a screen reader would announce —
 * `getByLabel('Username')`, `getByRole('button', { name: 'Sign in' })` — rather
 * than CSS classes. That is deliberate twice over: a Tailwind class changes
 * whenever someone restyles the page and would make the tests brittle, and a
 * control with no accessible name cannot be addressed here at all. When a
 * helper cannot find its control, that is usually an accessibility bug and not
 * a test bug.
 */

/** Fills in the login form and signs the user in. */
export async function signIn(page: Page, user: TestUser): Promise<void> {
  await page.goto('/')
  await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible()

  await page.getByLabel('Server', { exact: true }).fill(SYNAPSE)
  await page.getByLabel('Username').fill(user.username)
  await page.getByLabel('Password', { exact: true }).fill(user.password)
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expectSignedIn(page)
}

/** Creates an account through the form, the way a new user would. */
export async function registerThroughTheForm(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Register' }).click()

  await page.getByLabel('Server', { exact: true }).fill(SYNAPSE)
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expectSignedIn(page)
}

/**
 * Waits until the client is past the login screen and showing the workspace.
 *
 * The channel list is the right thing to wait for rather than the mere absence
 * of the login form: it only renders once the first sync has come back, so a
 * test that continues from here is looking at a client that is actually
 * connected, not one that is still starting up.
 */
export async function expectSignedIn(page: Page): Promise<void> {
  // In either language: an account that chose German shows the list in
  // German from its first sync on, and a second device signing in to it is
  // exactly the case a test wants to see.
  await expect(page.getByRole('heading', { name: /^(Channels|Kanäle)$/ })).toBeVisible({
    timeout: 20_000,
  })
}

export async function expectSignedOut(page: Page): Promise<void> {
  // Signing out first has the key backup brought up to date when there is one
  // and an encrypted conversation: the SDK starts its upload up to ten seconds
  // late, so the form can take that long to come back.
  await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible({ timeout: 40_000 })
}

/**
 * Opens the channel dialog and creates a channel, then waits until it is open.
 *
 * `isPublic` defaults to off in the form — a new channel is invite-only unless
 * you say otherwise, which is the right default for a product that sells
 * confidentiality. A test that wants a second person to find the channel in
 * the directory has to turn it on, the way a user would.
 */
export async function createChannel(
  page: Page,
  name: string,
  { isPublic = false, encrypted }: { isPublic?: boolean; encrypted?: boolean } = {},
): Promise<void> {
  await page.getByRole('button', { name: 'New channel' }).click()
  await page.getByRole('tab', { name: 'Create Channel' }).click()
  await page.getByPlaceholder('general').fill(name)

  // A private channel is encrypted unless this says otherwise, which is the
  // product's own default and therefore the one the tests should meet. A spec
  // about something the homeserver does for us — searching, link previews —
  // has to say `encrypted: false`, exactly as a person would have to turn the
  // switch off to get those things.
  if (!isPublic && encrypted === false) {
    await page.getByRole('switch', { name: 'End-to-end encrypted' }).click()
    await expect(page.getByRole('switch', { name: 'End-to-end encrypted' }))
      .toHaveAttribute('aria-checked', 'false')
  }

  if (isPublic) {
    await page.getByRole('switch', { name: 'Public channel' }).click()
    await expect(page.getByRole('switch', { name: 'Public channel' }))
      .toHaveAttribute('aria-checked', 'true')
  }

  await page.getByRole('button', { name: 'Create Channel', exact: true })
    .and(page.locator('button:not([role="tab"])'))
    .click()

  // The dialog closes and the channel becomes the open one.
  await expect(page.getByPlaceholder(`Message #${name}`)).toBeVisible({
    timeout: 20_000,
  })
}

/** Joins an existing public channel through Browse Channels. */
export async function joinChannel(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'New channel' }).click()
  await page.getByRole('tab', { name: 'Browse Channels' }).click()

  // The directory is served by Synapse and may lag a moment behind creation.
  const entry = page.getByRole('listitem').filter({ hasText: name }).first()
  await expect(entry).toBeVisible({ timeout: 20_000 })

  // The row itself is not the control: each entry carries its own Join
  // button, and clicking the name does nothing.
  await entry.getByRole('button', { name: 'Join' }).click()

  await expect(page.getByPlaceholder(`Message #${name}`)).toBeVisible({
    timeout: 20_000,
  })
}

/**
 * The rendered conversation, and nothing else.
 *
 * Asserting against the whole page matches the input box too — it still holds
 * the text while the send is in flight — which makes a passing test prove
 * nothing and a failing one hard to read.
 */
export function timeline(page: Page) {
  // The live region, and only it. This used to read `main, [role="log"]`,
  // which was harmless while the client had no `main` landmark — and stopped
  // being harmless the moment it gained one, because a comma-separated
  // selector resolves in document order, not in the order it is written. The
  // `main` wrapping the conversation would have won, bringing the message box
  // back inside the thing these assertions are supposed to exclude.
  //
  // `.first()` because an open thread panel is a second log. The channel
  // timeline comes first in the document, which is the one meant here.
  return page.locator('[role="log"]').first()
}

/**
 * Types a message into the open channel, sends it, and waits for the server to
 * confirm it.
 *
 * Waiting matters. Until Synapse answers, the message is a local echo with no
 * real event id, and anything that refers to it — an edit, a reaction, a reply
 * — is refused by the SDK with "refers to unsent local echo". A test that
 * carried straight on would fail intermittently depending on how fast the
 * homeserver answered, which is the worst kind of test to own.
 */
export async function sendMessage(
  page: Page,
  channel: string,
  text: string,
): Promise<void> {
  await sendInto(page, page.getByPlaceholder(`Message #${channel}`), text)
}

/**
 * The same, but into a message box you have already located.
 *
 * Needed where the room's name is not stable. A group conversation is named
 * after the people in it, so the name grows as the invitations are accepted —
 * and a helper that re-finds the box by `Message #<name>` can be looking for
 * yesterday's name by the time it presses Enter. That failed about two runs in
 * three, which is worse than failing every time.
 */
export async function sendInto(
  page: Page,
  box: ReturnType<Page['getByPlaceholder']>,
  text: string,
): Promise<void> {
  await box.fill(text)

  const sent = page.waitForResponse(
    (r) => /\/_matrix\/client\/v3\/rooms\/.*\/send\//.test(r.url()) && r.ok(),
    { timeout: 20_000 },
  )
  await box.press('Enter')
  await sent

  // Note what this does *not* guarantee. The send call returning means Synapse
  // accepted the event, but the SDK keeps its local echo — with a provisional
  // id beginning "~" — until the event comes back through a later sync.
  // Anything referring to it before then (an edit, a reaction, a reply) is
  // refused with "refers to unsent local echo". A test that needs a real event
  // id has to reload the page, which rebuilds the timeline from the server.
}

/**
 * Selects a channel from the sidebar.
 *
 * Needed after a reload: the client signs back in but does not restore which
 * channel was open, so the conversation area starts empty.
 */
export async function openChannel(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(name) }).first().click()
  await expect(page.getByPlaceholder(`Message #${name}`)).toBeVisible({
    timeout: 20_000,
  })
}

/**
 * Sets up recovery, and hands back the key it showed.
 *
 * More than a convenience: setting up recovery is what gives this device a
 * cross-signing identity, and without one the encryption engine refuses to
 * build the bundle of keys that an invitation can carry. So any test about
 * handing the past to a newcomer has to come through here first — which is
 * also true of the people using it.
 */
export async function setUpRecovery(page: Page, password: string): Promise<string> {
  await page.getByRole('button', { name: 'Set up recovery', exact: true }).click()
  await page.getByLabel('Your password').fill(password)
  await page.getByRole('button', { name: 'Create a recovery key' }).click()

  const shown = page.getByRole('region', { name: 'Recovery' }).locator('code')
  await expect(shown).toBeVisible({ timeout: 60_000 })
  const key = (await shown.innerText()).trim()

  await page.getByRole('button', { name: 'I have written it down' }).click()
  await expect(page.getByRole('button', { name: 'Recovery is set up' })).toBeVisible()
  return key
}
