import { describe, expect, it } from 'vitest'
import {
  LANGUAGE_KEY,
  deviceLanguage,
  htmlLang,
  loadLanguage,
  parseLanguage,
  resolveLanguage,
  saveLanguage,
  toLanguageContent,
} from './language'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    data,
  }
}

describe('deviceLanguage', () => {
  it('takes the first of the device languages that Trapez has', () => {
    expect(deviceLanguage(['fr-FR', 'de-DE', 'en-US'])).toBe('de')
    expect(deviceLanguage(['en-GB', 'de'])).toBe('en')
  })

  it('compares by the language alone, so every German gets German', () => {
    expect(deviceLanguage(['de-AT'])).toBe('de')
    expect(deviceLanguage(['de-CH'])).toBe('de')
    expect(deviceLanguage(['DE_de'])).toBe('de')
  })

  it('speaks English to a device that asks for none of them', () => {
    expect(deviceLanguage(['fr-FR', 'pl'])).toBe('en')
    expect(deviceLanguage([])).toBe('en')
  })
})

describe('resolveLanguage', () => {
  it('lets the person decide when they have chosen', () => {
    expect(resolveLanguage('de', 'en', ['en-US'])).toBe('de')
    expect(resolveLanguage('device', 'de', ['en-US'])).toBe('en')
  })

  it('gives somebody who has not chosen the administrator default', () => {
    expect(resolveLanguage(undefined, 'de', ['en-US'])).toBe('de')
    expect(resolveLanguage(undefined, 'device', ['de-DE'])).toBe('de')
  })
})

describe('parseLanguage', () => {
  it('reads a choice it knows', () => {
    expect(parseLanguage({ language: 'de' })).toBe('de')
    expect(parseLanguage({ language: 'device' })).toBe('device')
  })

  it('takes anything else for no choice at all, so the default applies', () => {
    expect(parseLanguage({ language: 'fr' })).toBeUndefined()
    expect(parseLanguage({ language: 'DE' })).toBeUndefined()
    expect(parseLanguage({})).toBeUndefined()
    expect(parseLanguage(null)).toBeUndefined()
    expect(parseLanguage('de')).toBeUndefined()
  })

  it('writes the choice and nothing else', () => {
    expect(toLanguageContent('de')).toEqual({ language: 'de' })
  })
})

describe('the browser copy', () => {
  it('keeps a choice and reads it back', () => {
    const storage = memoryStorage()
    saveLanguage(storage, 'de')
    expect(loadLanguage(storage)).toBe('de')
  })

  it('forgets it when there is no choice to keep', () => {
    const storage = memoryStorage({ [LANGUAGE_KEY]: '{"language":"de"}' })
    saveLanguage(storage, undefined)
    expect(storage.data.has(LANGUAGE_KEY)).toBe(false)
  })

  it('shrugs off storage that is missing, broken or full', () => {
    expect(loadLanguage(undefined)).toBeUndefined()
    expect(loadLanguage(memoryStorage({ [LANGUAGE_KEY]: 'not json' }))).toBeUndefined()
    const full = { ...memoryStorage(), setItem: () => { throw new Error('QuotaExceededError') } }
    expect(() => saveLanguage(full, 'de')).not.toThrow()
  })
})

describe('German, formal and informal', () => {
  it('gives a German device the formal German, never the informal one', () => {
    expect(deviceLanguage(['de-DE'])).toBe('de')
    expect(deviceLanguage(['de-x-informal'])).toBe('de')
  })

  it('takes the informal German when somebody chooses it', () => {
    expect(resolveLanguage('de-x-informal', 'device', ['en-US'])).toBe('de-x-informal')
    expect(parseLanguage({ language: 'de-x-informal' })).toBe('de-x-informal')
  })

  it('marks the page as German either way, for a screen reader looking for a voice', () => {
    expect(htmlLang('de-x-informal')).toBe('de')
    expect(htmlLang('de')).toBe('de')
    expect(htmlLang('en')).toBe('en')
  })
})
