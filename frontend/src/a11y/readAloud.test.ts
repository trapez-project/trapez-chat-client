import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, localVoices, pickVoice } from './readAloud'

function voice(over: Partial<SpeechSynthesisVoice>): SpeechSynthesisVoice {
  return {
    voiceURI: 'v',
    name: 'Voice',
    lang: 'en-US',
    localService: true,
    default: false,
    ...over,
  } as SpeechSynthesisVoice
}

function stored(value: unknown) {
  return { getItem: (key: string) => (key === SETTINGS_KEY ? JSON.stringify(value) : null) }
}

describe('loadSettings', () => {
  it('starts from the defaults when nothing is stored', () => {
    expect(loadSettings({ getItem: () => null })).toEqual(DEFAULT_SETTINGS)
    expect(loadSettings(undefined)).toEqual(DEFAULT_SETTINGS)
  })

  it('reads what was stored', () => {
    expect(loadSettings(stored({ continuous: true, voiceURI: 'anna', rate: 1.4, pitch: 0.8 }))).toEqual({
      continuous: true,
      voiceURI: 'anna',
      rate: 1.4,
      pitch: 0.8,
    })
  })

  it('keeps speed and pitch within what the controls offer', () => {
    const settings = loadSettings(stored({ rate: 9, pitch: -3 }))
    expect(settings.rate).toBe(2)
    expect(settings.pitch).toBe(0.5)
  })

  it('puts back anything that is the wrong kind of value', () => {
    expect(loadSettings(stored({ continuous: 'yes', voiceURI: 7, rate: 'fast' }))).toEqual(DEFAULT_SETTINGS)
  })

  it('survives a stored value that is not JSON', () => {
    expect(loadSettings({ getItem: () => '{not json' })).toEqual(DEFAULT_SETTINGS)
  })
})

describe('localVoices', () => {
  it('leaves out every voice that speaks somewhere else', () => {
    const here = voice({ voiceURI: 'here' })
    const away = voice({ voiceURI: 'Google US English', localService: false })
    expect(localVoices([here, away])).toEqual([here])
  })
})

describe('pickVoice', () => {
  const anna = voice({ voiceURI: 'anna', lang: 'de-DE' })
  const david = voice({ voiceURI: 'david', lang: 'en-US', default: true })
  const google = voice({ voiceURI: 'google', lang: 'en-US', localService: false, default: true })

  it('uses the chosen voice while it is installed', () => {
    expect(pickVoice([anna, david], 'anna', 'en')).toBe(anna)
  })

  it('falls back to the device default when the chosen voice is gone', () => {
    expect(pickVoice([anna, david], 'vanished', 'en')).toBe(david)
  })

  it('never uses a voice that sends the text away, even when it was chosen or is the default', () => {
    expect(pickVoice([google, anna], 'google', 'en')).toBe(anna)
  })

  it('prefers a voice in the page language when the device names no default', () => {
    const emma = voice({ voiceURI: 'emma', lang: 'en-GB' })
    expect(pickVoice([anna, emma], null, 'en-US')).toBe(emma)
  })

  it('prefers a voice in the page language over a device default in another', () => {
    // What is read out is in the page's language: an English default voice
    // reading "Bob hat ein Bild gesendet" would not be understood.
    expect(pickVoice([david, anna], null, 'de')).toBe(anna)
  })

  it('keeps the device default when it speaks the page language', () => {
    const helena = voice({ voiceURI: 'helena', lang: 'de-DE', default: true })
    expect(pickVoice([anna, helena], null, 'de')).toBe(helena)
  })

  it('finds nothing on a device with no local voice', () => {
    expect(pickVoice([google], null, 'en')).toBeNull()
  })
})
