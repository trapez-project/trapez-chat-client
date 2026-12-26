import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { publicRoom, registerUser, sayAs, uniqueName } from '../fixtures/synapse'
import { openChannel, sendMessage, signIn, timeline } from '../fixtures/app'

/**
 * Reading messages aloud.
 *
 * Headless Chromium has a speech engine with nothing behind it, so each
 * browser here gets a stand-in that writes down what it was asked to say
 * instead of saying it. The voices it lists are the point of the second
 * test: Trapez must refuse a voice that speaks somewhere other than here.
 */

type Voice = { voiceURI: string; name: string; lang: string; localService: boolean; default: boolean }

const LOCAL: Voice = { voiceURI: 'local-en', name: 'Local English', lang: 'en-US', localService: true, default: true }
const REMOTE: Voice = {
  voiceURI: 'Google US English',
  name: 'Google US English',
  lang: 'en-US',
  localService: false,
  default: false,
}

async function withSpeechStandIn(context: BrowserContext, voices: Voice[]) {
  await context.addInitScript((list: Voice[]) => {
    const spoken: string[] = []
    ;(window as unknown as { spoken: string[] }).spoken = spoken
    class Utterance {
      text: string
      voice: unknown = null
      lang = ''
      rate = 1
      pitch = 1
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true })
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => list,
        speak(u: Utterance) {
          spoken.push(u.text)
          setTimeout(() => {
            u.onstart?.()
            setTimeout(() => u.onend?.(), 50)
          }, 0)
        },
        cancel() {},
        addEventListener() {},
        removeEventListener() {},
      },
    })
  }, voices)
}

function spoken(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)
}

test('a message is read out on request, and new ones as they arrive', async ({ browser }) => {
  const channel = uniqueName('aloud')
  const [alice, bob] = await Promise.all([registerUser('alice'), registerUser('bob')])
  const roomId = await publicRoom(bob, channel, alice)
  await sayAs(bob, roomId, 'the **build** is green')

  const context = await browser.newContext()
  await withSpeechStandIn(context, [REMOTE, LOCAL])
  const page = await context.newPage()
  try {
    await signIn(page, alice)
    await openChannel(page, channel)
    const message = timeline(page).getByText('is green')
    await expect(message).toBeVisible({ timeout: 20_000 })

    // On request, from the message's own row of controls. Markdown is not
    // read out as punctuation.
    await message.hover()
    await page.getByRole('button', { name: 'Read this message aloud' }).click()
    await expect.poll(() => spoken(page)).toContain(`${bob.username}: the build is green`)

    // New messages, once the switch is on.
    await page.getByRole('button', { name: 'Read-aloud settings' }).click()
    await page.getByRole('switch', { name: 'Read new messages aloud' }).click()
    await page.getByRole('button', { name: 'Close' }).click()

    await sayAs(bob, roomId, 'deploy starts at five')
    await expect.poll(() => spoken(page), { timeout: 20_000 }).toContain(`${bob.username}: deploy starts at five`)

    // Not your own.
    await sendMessage(page, channel, 'on my way')
    await page.waitForTimeout(1_500)
    expect((await spoken(page)).some((text) => text.includes('on my way'))).toBe(false)
  } finally {
    await context.close()
  }
})

test('is not offered when the only voices would send the text away', async ({ browser }) => {
  const user = await registerUser('aloudremote')
  const context = await browser.newContext()
  await withSpeechStandIn(context, [REMOTE])
  const page = await context.newPage()
  try {
    await signIn(page, user)
    await expect(page.getByRole('button', { name: 'New channel' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Read-aloud settings' })).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('is not offered when the administrator turned it off', async ({ browser }) => {
  const user = await registerUser('aloudoff')
  const context = await browser.newContext()
  await withSpeechStandIn(context, [LOCAL])
  await context.route('**/config.json', async (route) => {
    const response = await route.fetch()
    const config = (await response.json()) as Record<string, unknown>
    await route.fulfill({ response, json: { ...config, readAloud: { enabled: false } } })
  })
  const page = await context.newPage()
  try {
    await signIn(page, user)
    await expect(page.getByRole('button', { name: 'New channel' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Read-aloud settings' })).toHaveCount(0)
  } finally {
    await context.close()
  }
})
