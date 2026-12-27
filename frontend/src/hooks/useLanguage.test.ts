// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import { LANGUAGE_EVENT, LANGUAGE_KEY, type LanguageChoice } from '../i18n/language'
import { useLanguage } from './useLanguage'

const config = vi.hoisted(() => ({ languageDefault: 'device' as LanguageChoice }))
vi.mock('../appConfig', () => ({
  getAppConfig: () => Promise.resolve({ language: { default: config.languageDefault } }),
}))

const activateLanguage = vi.hoisted(() => vi.fn(async (language: string) => language))
vi.mock('../i18n/activate', () => ({ activateLanguage }))

function accountEvent(type: string, content: object) {
  return { getType: () => type, getContent: () => content }
}

function fakeClient(stored?: object) {
  const listeners = new Set<(event: unknown) => void>()
  return {
    getAccountData: vi.fn((type: string) => (type === LANGUAGE_EVENT && stored ? accountEvent(type, stored) : undefined)),
    setAccountData: vi.fn(async () => ({})),
    on: vi.fn((name: string, fn: (event: unknown) => void) => {
      if (name === ClientEvent.AccountData) listeners.add(fn)
    }),
    off: vi.fn((_name: string, fn: (event: unknown) => void) => listeners.delete(fn)),
    fire(event: unknown) {
      for (const fn of listeners) fn(event)
    },
  }
}

function setup(client: ReturnType<typeof fakeClient>, signedIn = true) {
  const ref = { current: client as unknown as MatrixClient }
  return renderHook(({ on }) => useLanguage(ref, on), { initialProps: { on: signedIn } })
}

function deviceSpeaks(...languages: string[]) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages)
}

describe('useLanguage', () => {
  beforeEach(() => {
    localStorage.clear()
    config.languageDefault = 'device'
    activateLanguage.mockClear()
    deviceSpeaks('en-US')
  })
  afterEach(() => vi.restoreAllMocks())

  it('follows the device when nobody has chosen and the administrator left it so', async () => {
    deviceSpeaks('fr-FR', 'de-AT')
    const { result } = setup(fakeClient(), false)
    expect(result.current.language).toBe('de')
    expect(result.current.languageChoice).toBe('device')
    await waitFor(() => expect(activateLanguage).toHaveBeenCalledWith('de', document.documentElement))
  })

  it("gives somebody who has not chosen the administrator's default", async () => {
    config.languageDefault = 'de'
    const { result } = setup(fakeClient(), false)
    await waitFor(() => expect(result.current.language).toBe('de'))
    expect(result.current.languageChoice).toBe('de')
    // A default is not a choice: nothing is written down for this person.
    expect(localStorage.getItem(LANGUAGE_KEY)).toBeNull()
  })

  it("starts from this browser's copy of the choice", () => {
    localStorage.setItem(LANGUAGE_KEY, JSON.stringify({ language: 'de' }))
    const { result } = setup(fakeClient(), false)
    expect(result.current.language).toBe('de')
  })

  it("takes the account's choice once signed in, and keeps a copy here", () => {
    const { result } = setup(fakeClient({ language: 'de' }))
    expect(result.current.language).toBe('de')
    expect(JSON.parse(localStorage.getItem(LANGUAGE_KEY)!)).toEqual({ language: 'de' })
  })

  it('follows a choice made on another device', () => {
    const client = fakeClient()
    const { result } = setup(client)
    act(() => client.fire(accountEvent(LANGUAGE_EVENT, { language: 'de' })))
    expect(result.current.language).toBe('de')
  })

  it('keeps a choice of the device even where the administrator set a language', async () => {
    config.languageDefault = 'de'
    localStorage.setItem(LANGUAGE_KEY, JSON.stringify({ language: 'device' }))
    const { result } = setup(fakeClient(), false)
    await waitFor(() => expect(result.current.languageChoice).toBe('device'))
    expect(result.current.language).toBe('en')
  })

  it('writes a choice to the account and to this browser', () => {
    const client = fakeClient()
    const { result } = setup(client)
    act(() => result.current.setLanguage('de'))
    expect(result.current.language).toBe('de')
    expect(client.setAccountData).toHaveBeenCalledWith(LANGUAGE_EVENT, { language: 'de' })
    expect(JSON.parse(localStorage.getItem(LANGUAGE_KEY)!)).toEqual({ language: 'de' })
  })

  it('follows the device when somebody changes its languages', () => {
    const { result } = setup(fakeClient(), false)
    expect(result.current.language).toBe('en')
    deviceSpeaks('de-DE')
    act(() => {
      window.dispatchEvent(new Event('languagechange'))
    })
    expect(result.current.language).toBe('de')
  })
})
