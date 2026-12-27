import { useCallback, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import { browserStorage } from '../a11y/display'
import { getAppConfig } from '../appConfig'
import { activateLanguage } from '../i18n/activate'
import {
  LANGUAGE_EVENT,
  browserLanguages,
  loadLanguage,
  parseLanguage,
  resolveLanguage,
  saveLanguage,
  toLanguageContent,
  type Language,
  type LanguageChoice,
} from '../i18n/language'
import '../types/accountData'

export interface LanguageControl {
  /** The language Trapez speaks right now. */
  language: Language
  /** What the menu shows: the person's choice, else the administrator's default. */
  languageChoice: LanguageChoice
  setLanguage: (choice: LanguageChoice) => void
}

/** The browser's languages, kept current when somebody changes them. */
function useBrowserLanguages(): readonly string[] {
  const [languages, setLanguages] = useState(browserLanguages)
  useEffect(() => {
    const onChange = () => setLanguages(browserLanguages())
    globalThis.addEventListener?.('languagechange', onChange)
    return () => globalThis.removeEventListener?.('languagechange', onChange)
  }, [])
  return languages
}

/**
 * The language, kept in step with the account, the administrator's default
 * and the device.
 *
 * It starts from this browser's copy of the choice, the same one `main.tsx`
 * used for the first frame. Once signed in it takes the account's choice if
 * there is one and follows it, so a change made on the phone reaches the
 * laptop without a reload. A choice made here goes to both places.
 */
export function useLanguage(
  clientRef: RefObject<MatrixClient | null>,
  signedIn: boolean,
): LanguageControl {
  const [choice, setChoice] = useState<LanguageChoice | undefined>(() => loadLanguage(browserStorage()))
  const [adminDefault, setAdminDefault] = useState<LanguageChoice>('device')
  const preferred = useBrowserLanguages()
  const language = resolveLanguage(choice, adminDefault, preferred)

  useEffect(() => {
    let cancelled = false
    getAppConfig().then((config) => {
      if (!cancelled) setAdminDefault(config.language.default)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    void activateLanguage(language, document.documentElement)
  }, [language])

  useEffect(() => {
    saveLanguage(browserStorage(), choice)
  }, [choice])

  useEffect(() => {
    const client = clientRef.current
    if (!signedIn || !client) return
    function adopt(event: MatrixEvent | undefined) {
      if (!event) return
      const next = parseLanguage(event.getContent())
      if (next) setChoice(next)
    }
    // What the first sync brought, then whatever arrives after it.
    adopt(client.getAccountData(LANGUAGE_EVENT))
    function onAccountData(event: MatrixEvent) {
      if (event.getType() === LANGUAGE_EVENT) adopt(event)
    }
    client.on(ClientEvent.AccountData, onAccountData)
    return () => {
      client.off(ClientEvent.AccountData, onAccountData)
    }
  }, [clientRef, signedIn])

  const setLanguage = useCallback(
    (next: LanguageChoice) => {
      setChoice(next)
      // Best effort, like the display settings: offline, the choice still
      // holds in this browser, and the next change sends it again.
      clientRef.current?.setAccountData(LANGUAGE_EVENT, toLanguageContent(next)).catch(() => {})
    },
    [clientRef],
  )

  return { language, languageChoice: choice ?? adminDefault, setLanguage }
}
