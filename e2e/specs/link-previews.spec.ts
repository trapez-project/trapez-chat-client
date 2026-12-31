import { expect, test, type Page } from '@playwright/test'
import { SYNAPSE, registerUser, uniqueName, type TestUser } from '../fixtures/synapse'
import { createChannel, sendMessage, signIn } from '../fixtures/app'

/** The person's own list, as the homeserver holds it. */
async function accountDomains(user: TestUser): Promise<unknown> {
  const response = await fetch(
    `${SYNAPSE}/_matrix/client/v3/user/${encodeURIComponent(user.userId)}/account_data/chat.trapez.preview_domains`,
    { headers: { Authorization: `Bearer ${user.accessToken}` } },
  )
  return response.ok ? response.json() : null
}

/** The host of the link a preview request asks about, or `null` for another request. */
function previewedHost(requestUrl: string): string | null {
  if (!requestUrl.includes('preview_url')) return null
  const link = new URL(requestUrl).searchParams.get('url')
  return link ? new URL(link).hostname : null
}

/** Every link the page has asked the homeserver to preview, as it was asked. */
function previewRequests(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('preview_url')) asked.push(decodeURIComponent(request.url()))
  })
  return asked
}

/**
 * Link previews in an open room.
 *
 * The homeserver reads an open room anyway, so asking it for a preview tells
 * it nothing. The site is another matter: the server visits it, and so it
 * learns that its link was shared here. A link gets a button there too, as
 * on websites that ask before they embed somebody else's content — unless
 * the administrator made open rooms preview by themselves.
 *
 * The test homeserver has previews switched off, so what comes back is "no
 * preview"; the request leaving, or not, is what is being tested.
 */
test.describe('Link previews in an open room', () => {
  test('ask before the server visits the site', async ({ page }) => {
    const user = await registerUser('previewopen')
    const asked = previewRequests(page)

    await signIn(page, user)
    const open = uniqueName('open')
    await createChannel(page, open, { encrypted: false })
    await sendMessage(page, open, 'The agenda: https://example.org/agenda')

    const button = page.getByRole('button', { name: 'Show a preview of example.org' })
    await expect(button).toBeVisible()
    await expect(page.getByText('Your server fetches it, so the site learns that its link was shared here.')).toBeVisible()
    expect(asked).toEqual([])

    await Promise.all([page.waitForRequest(/preview_url/), button.click()])
    expect(asked).toHaveLength(1)
    await expect(page.getByText('There is no preview for this link.')).toBeVisible()
  })

  test('an address typed with www. is a link, opens over https, and is offered a preview like any other',
    async ({ page }) => {
      // The message drew www.ebay.de as a link while the message box did not
      // see it, so no preview was offered while writing (test instance, 31 Dec).
      const user = await registerUser('previewwww')
      await signIn(page, user)
      const open = uniqueName('open')
      await createChannel(page, open, { encrypted: false })

      const box = page.getByPlaceholder(`Message #${open}`)
      await box.fill('Bare domains stay text: example.net')
      await page.waitForTimeout(500)
      await expect(page.getByRole('button', { name: /Add a preview of/ })).toHaveCount(0)

      await box.fill('Agenda: www.example.org/agenda')
      await expect(page.getByRole('button', { name: 'Add a preview of www.example.org' })).toBeVisible()
      await box.press('Enter')

      const link = page.getByRole('log').getByRole('link', { name: 'www.example.org/agenda' })
      await expect(link).toHaveAttribute('href', 'https://www.example.org/agenda')
      await expect(page.getByRole('button', { name: 'Show a preview of www.example.org' })).toBeVisible()
    })

  test('preview by themselves when the administrator set it so, and the Privacy panel says so', async ({ page }) => {
    await page.route('**/config.json', async (route) => {
      const response = await route.fetch()
      const config = await response.json()
      config.urlPreview = { ...config.urlPreview, openRooms: 'automatic' }
      await route.fulfill({ response, json: config })
    })
    const user = await registerUser('previewauto')
    const asked = previewRequests(page)
    await signIn(page, user)

    const open = uniqueName('open')
    await createChannel(page, open, { encrypted: false })

    // A link still being written is not looked up, whatever the setting says.
    const box = page.getByPlaceholder(`Message #${open}`)
    await box.fill('Draft: https://example.org/draft')
    await expect(page.getByRole('button', { name: 'Add a preview of example.org' })).toBeVisible()
    await page.waitForTimeout(1500)
    expect(asked.some((url) => url.includes('example.org/draft'))).toBe(false)
    await box.fill('')

    await Promise.all([
      page.waitForRequest((r) => previewedHost(r.url()) === 'example.org'),
      sendMessage(page, open, 'Automatic: https://example.org/auto'),
    ])
    await expect(page.getByRole('button', { name: /Show a preview of/ })).toHaveCount(0)

    // Encrypted rooms ask whatever the setting says.
    const vault = uniqueName('vault')
    await createChannel(page, vault)
    await sendMessage(page, vault, 'Not automatic: https://example.com/secret')
    await expect(page.getByRole('button', { name: 'Show a preview of example.com' })).toBeVisible()
    expect(asked.some((url) => url.includes('example.com/secret'))).toBe(false)

    await page.getByRole('button', { name: 'Privacy settings' }).click()
    const panel = page.getByRole('dialog', { name: 'Privacy settings' })
    await expect(panel.getByText(/every link shows its preview without asking\. Your administrator has set it so\./)).toBeVisible()
  })
})

/**
 * Link previews in an encrypted room.
 *
 * A preview is fetched by the homeserver, so that nobody's address reaches
 * the far site — which means asking for one hands the homeserver the link. In
 * an encrypted room that is the one thing it is not supposed to learn. So a
 * link there gets a button instead of a card, and the homeserver is asked
 * only when somebody presses it, whatever the administrator set for open
 * rooms.
 *
 * The claim worth checking in a real browser is the negative one: before the
 * press, no request carrying the link goes anywhere. The test homeserver has
 * previews switched off, so what comes back is "no preview"; the request
 * leaving is what is being tested, not the card.
 *
 * Two lists lift the question for the domains on them: the person's own, in
 * their account, and the administrator's, in `config.json`.
 */
test.describe('Link previews in an encrypted room', () => {
  test('ask the homeserver only when somebody presses for one', async ({ page }) => {
    const user = await registerUser('previews')
    const asked: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('preview_url')) asked.push(decodeURIComponent(request.url()))
    })

    await signIn(page, user)
    // A private channel, encrypted by default. Named apart, because a second
    // run of this test would otherwise meet the first run's channel name.
    const vault = uniqueName('vault')
    await createChannel(page, vault)
    await sendMessage(page, vault, 'The figures are at https://example.org/report')

    const button = page.getByRole('button', { name: 'Show a preview of example.org' })
    await expect(button).toBeVisible()
    await expect(page.getByText('Your server fetches it, and sees the link to do so.')).toBeVisible()
    expect(asked).toEqual([])

    await Promise.all([page.waitForRequest(/preview_url/), button.click()])
    expect(asked).toHaveLength(1)
    expect(asked[0]).toContain('https://example.org/report')
    await expect(page.getByText('There is no preview for this link.')).toBeVisible()
  })

  test('a link already looked up in an open channel still asks in an encrypted one', async ({ page }) => {
    // Found on the test instance. The preview from the open channel was kept
    // in memory, and the encrypted channel drew it without asking — fetching
    // its picture from the homeserver, which had made that picture for this
    // very link. Here the homeserver has previews off, so what memory holds
    // is "no preview", and before the fix the encrypted channel showed
    // nothing at all where the question belongs.
    const user = await registerUser('previewmemory')
    const open = uniqueName('open')
    const vault = uniqueName('vault')
    const link = 'https://example.org/remembered'
    const asked: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('preview_url')) asked.push(decodeURIComponent(request.url()))
    })

    await signIn(page, user)
    await createChannel(page, open, { encrypted: false })
    await sendMessage(page, open, `First here: ${link}`)
    await page.getByRole('button', { name: 'Show a preview of example.org' }).click()
    await expect.poll(() => asked.length).toBe(1)

    await createChannel(page, vault)
    await sendMessage(page, vault, `And again: ${link}`)
    const button = page.getByRole('button', { name: 'Show a preview of example.org' })
    await expect(button).toBeVisible()

    // The press is answered from memory: the server is not asked twice.
    await button.click()
    await expect(page.getByText('There is no preview for this link.')).toBeVisible()
    expect(asked).toHaveLength(1)
  })

  test("a domain on the person's own list previews without asking, until it comes off", async ({ page }) => {
    const user = await registerUser('previewlist')
    const asked = previewRequests(page)
    await signIn(page, user)
    const channel = uniqueName('vault')
    await createChannel(page, channel)
    await sendMessage(page, channel, 'Start at https://example.org/one')

    // One press for the whole domain, from now on: the preview of this link
    // is asked for because the domain is now listed.
    await Promise.all([
      page.waitForRequest(/preview_url/),
      page.getByRole('button', { name: 'Always show previews from example.org' }).click(),
    ])
    await expect.poll(() => accountDomains(user)).toEqual({ domains: ['example.org'] })

    // Anything under the domain previews by itself, with no button.
    await Promise.all([
      page.waitForRequest((r) => previewedHost(r.url()) === 'docs.example.org'),
      sendMessage(page, channel, 'Then https://docs.example.org/two'),
    ])
    await expect(page.getByRole('button', { name: /Show a preview of docs\.example\.org/ })).toHaveCount(0)

    // The Privacy panel shows the list, and takes the domain off again.
    await page.getByRole('button', { name: 'Privacy settings' }).click()
    const panel = page.getByRole('dialog', { name: 'Privacy settings' })
    await expect(panel.getByRole('list', { name: 'Your domains' })).toHaveText('example.orgRemove')
    await panel.getByRole('button', { name: 'Remove example.org' }).click()
    await expect(panel.getByText(/Your list is empty/)).toBeVisible()
    await expect.poll(() => accountDomains(user)).toEqual({ domains: [] })
    await page.keyboard.press('Escape')

    // And the question is back: for a new link, and for the two the list had
    // let through. Their previews are still in memory, but drawing one would
    // fetch its picture from the server again, and the list that allowed
    // that is gone.
    await sendMessage(page, channel, 'Last https://example.org/three')
    await expect(page.getByRole('button', { name: 'Show a preview of example.org' })).toHaveCount(2)
    await expect(page.getByRole('button', { name: 'Show a preview of docs.example.org' })).toHaveCount(1)
    expect(asked.some((url) => url.includes('/three'))).toBe(false)
  })

  test("a domain on the administrator's list previews without asking, and the Privacy panel says so", async ({ page }) => {
    // The operator's config.json, with one domain listed.
    await page.route('**/config.json', async (route) => {
      const response = await route.fetch()
      const config = await response.json()
      config.urlPreview = { ...config.urlPreview, domains: ['example.net'] }
      await route.fulfill({ response, json: config })
    })
    const user = await registerUser('previewadmin')
    previewRequests(page)
    await signIn(page, user)
    const channel = uniqueName('vault')
    await createChannel(page, channel)

    await Promise.all([
      page.waitForRequest((r) => previewedHost(r.url()) === 'wiki.example.net'),
      sendMessage(page, channel, 'The runbook: https://wiki.example.net/runbook'),
    ])
    await expect(page.getByRole('button', { name: /Show a preview of wiki\.example\.net/ })).toHaveCount(0)

    await page.getByRole('button', { name: 'Privacy settings' }).click()
    const panel = page.getByRole('dialog', { name: 'Privacy settings' })
    await expect(panel.getByRole('list', { name: 'Set by your administrator, for everybody here' })).toHaveText('example.net')
    // Nothing went into the person's own list.
    expect(await accountDomains(user)).toBeNull()
  })
})
