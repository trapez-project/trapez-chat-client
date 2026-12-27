import { i18n } from '@lingui/core'
import { messages as english } from '../locales/en/messages.po'
import { SOURCE_LANGUAGE, htmlLang, type Language } from './language'

/**
 * Loads a language's catalog and makes it the one Trapez speaks.
 *
 * English is part of the bundle, and every other language is fetched the
 * first time it is needed. English has to be there from the start: a build
 * keeps only the id of each message, not its English words, so without the
 * English catalog a failed fetch would put ids on the screen. With it, a
 * catalog that cannot be fetched leaves the page in English.
 */
i18n.load(SOURCE_LANGUAGE, english)

const loaded = new Set<Language>([SOURCE_LANGUAGE])

export async function activateLanguage(language: Language, root?: HTMLElement): Promise<Language> {
  let spoken = language
  if (!loaded.has(language)) {
    try {
      const { messages } = await import(`../locales/${language}/messages.po`)
      i18n.load(language, messages)
      loaded.add(language)
    } catch {
      spoken = SOURCE_LANGUAGE
    }
  }
  i18n.activate(spoken)
  // So that a screen reader picks a voice that can say the words, and the
  // browser hyphenates and offers translation for the right language.
  root?.setAttribute('lang', htmlLang(spoken))
  return spoken
}

export { i18n }
