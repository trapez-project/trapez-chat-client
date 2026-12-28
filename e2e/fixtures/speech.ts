import type { BrowserContext, Page } from '@playwright/test'

/**
 * A stand-in for the browser's speech synthesis.
 *
 * Headless Chromium has a speech engine with nothing behind it, so a browser
 * that needs to read aloud gets this instead: it writes down what it was asked
 * to say, and lists the voices it is given. Which voices those are matters,
 * because Trapez refuses a voice that speaks somewhere other than here.
 */

export type Voice = { voiceURI: string; name: string; lang: string; localService: boolean; default: boolean }

export const LOCAL: Voice = { voiceURI: 'local-en', name: 'Local English', lang: 'en-US', localService: true, default: true }
export const REMOTE: Voice = {
  voiceURI: 'Google US English',
  name: 'Google US English',
  lang: 'en-US',
  localService: false,
  default: false,
}

export async function withSpeechStandIn(context: BrowserContext, voices: Voice[]) {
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

export function spoken(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)
}
