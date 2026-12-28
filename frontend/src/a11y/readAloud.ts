import { createContext, useContext } from 'react'

/**
 * Reading messages aloud, with the browser's own speech synthesis.
 *
 * The speech is made on the device. The browser also lists voices that are
 * not: Chrome's "Google" voices and Edge's "Online" voices send the text to
 * their maker's servers to be spoken. Trapez never uses one of those. Only a
 * voice the browser reports as `localService` is offered or used, and when a
 * device has none, the function is not offered at all. Otherwise a message
 * from an end-to-end encrypted room would be decrypted here and handed to a
 * third party to read out.
 */

export interface ReadAloudSettings {
  /** New messages in the open channel are read out as they arrive. */
  continuous: boolean
  /** The chosen voice, or null for the device's own default local voice. */
  voiceURI: string | null
  /** Speed, 0.5 to 2; 1 is the voice's normal speed. */
  rate: number
  /** Pitch, 0.5 to 1.5; 1 is the voice's normal pitch. */
  pitch: number
}

export const DEFAULT_SETTINGS: ReadAloudSettings = {
  continuous: false,
  voiceURI: null,
  rate: 1,
  pitch: 1,
}

/**
 * Where the settings are kept: this browser, not the account.
 *
 * Voices are installed per device. A voice chosen on the laptop does not
 * exist on the phone, so a choice that travelled with the account would be
 * wrong everywhere but the device it was made on.
 */
export const SETTINGS_KEY = 'trapez.readAloud'

function between(value: unknown, low: number, high: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(high, Math.max(low, value))
    : fallback
}

/** The settings as stored, with anything missing or broken put back to its default. */
export function loadSettings(storage: Pick<Storage, 'getItem'> | undefined): ReadAloudSettings {
  let raw: unknown
  try {
    raw = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? 'null')
  } catch {
    raw = null
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS
  const given = raw as Record<string, unknown>
  return {
    continuous: given.continuous === true,
    voiceURI: typeof given.voiceURI === 'string' ? given.voiceURI : null,
    rate: between(given.rate, 0.5, 2, DEFAULT_SETTINGS.rate),
    pitch: between(given.pitch, 0.5, 1.5, DEFAULT_SETTINGS.pitch),
  }
}

/** The voices that speak on this device, and only those. */
export function localVoices(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return voices.filter((voice) => voice.localService)
}

/**
 * The voice to speak with: the one chosen if it is still here; else one in the
 * page's language, the device's default among them first; else the device's
 * default; else the first there is.
 *
 * The page's language comes before the device's default because what is read
 * out is in the page's language too ("Anna hat ein Bild gesendet"): an English
 * voice reading German is not understood.
 */
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  chosen: string | null,
  language: string,
): SpeechSynthesisVoice | null {
  const local = localVoices(voices)
  const prefix = language.toLowerCase().split('-')[0]
  const inLanguage = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase().startsWith(prefix)
  return (
    local.find((voice) => voice.voiceURI === chosen) ??
    local.find((voice) => voice.default && inLanguage(voice)) ??
    local.find(inLanguage) ??
    local.find((voice) => voice.default) ??
    local[0] ??
    null
  )
}

export interface ReadAloud {
  /** False when the administrator turned it off, or the device has no local voice. */
  available: boolean
  settings: ReadAloudSettings
  update: (change: Partial<ReadAloudSettings>) => void
  /** The local voices, for choosing one. */
  voices: SpeechSynthesisVoice[]
  /** What is being read now, by the key it was given, so its button can say "Stop". */
  speaking: string | null
  /** Read this now, interrupting whatever is being read. */
  read: (key: string, text: string) => void
  /** Read this once whatever is being read has finished. */
  queue: (key: string, text: string) => void
  stop: () => void
}

const UNAVAILABLE: ReadAloud = {
  available: false,
  settings: DEFAULT_SETTINGS,
  update: () => {},
  voices: [],
  speaking: null,
  read: () => {},
  queue: () => {},
  stop: () => {},
}

export const ReadAloudContext = createContext<ReadAloud>(UNAVAILABLE)

/**
 * Reading aloud, from wherever it is offered.
 *
 * Outside a provider — a component test, a screen drawn before sign-in — it
 * is simply not available, so a component asks `available` and draws nothing.
 */
export function useReadAloud(): ReadAloud {
  return useContext(ReadAloudContext)
}
