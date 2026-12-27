/**
 * Which language Trapez speaks to somebody.
 *
 * Three places can have a say, and they are asked in this order:
 *
 * 1. The person. A choice made in the Display panel is kept in the account,
 *    so every device they sign in on follows it, and in this browser, so the
 *    sign-in screen speaks it too.
 * 2. The administrator. `language.default` in `config.json` is what everybody
 *    who has not chosen gets. Out of the box it is `device`.
 * 3. The device. `device` means the first of the browser's languages that
 *    Trapez has, and English when it has none of them.
 *
 * What the account holds is the choice and nothing else: `de`, `en` or
 * `device`. The device's own languages are never stored.
 *
 * React-free, so that `main.tsx` can settle the language before the first
 * frame and the tests need no browser.
 */

/**
 * The languages Trapez has. English is the one the code is written in.
 *
 * German comes twice. `de` says "Sie", because Trapez is used at work, and
 * it is what a German browser gets. `de-x-informal` says "du" and is only
 * ever chosen by the person: the device cannot ask for it. The tag is BCP 47
 * with a private-use part, so `Intl` treats it as German, and its catalog
 * falls back to `de` for every sentence that does not address the reader.
 */
export const LANGUAGES = ['en', 'de', 'de-x-informal'] as const
export type Language = (typeof LANGUAGES)[number]
export type LanguageChoice = Language | 'device'

export const SOURCE_LANGUAGE: Language = 'en'

/** Each language by its own name, the way a language menu lists them. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  de: 'Deutsch',
  'de-x-informal': 'Deutsch (Du)',
}

/**
 * The language for the page's `lang` attribute: the private-use part
 * dropped, because a screen reader looks for a voice by language, and "du"
 * and "Sie" are both German.
 */
export function htmlLang(language: Language): string {
  return language.split('-x-')[0]
}

/** The account data event the choice travels in. */
export const LANGUAGE_EVENT = 'chat.trapez.language'

/** Where this browser keeps its copy. */
export const LANGUAGE_KEY = 'trapez.language'

/** The shape on the wire. */
export interface LanguageContent {
  language?: LanguageChoice
}

export function isLanguage(value: unknown): value is Language {
  return (LANGUAGES as readonly unknown[]).includes(value)
}

export function isLanguageChoice(value: unknown): value is LanguageChoice {
  return value === 'device' || isLanguage(value)
}

/**
 * A choice read from anything at all: account data from an older or newer
 * client, a hand-edited value, or nothing.
 *
 * `undefined` means nobody has chosen, which is not the same as `device`:
 * somebody who picked "Same as this device" keeps it when the administrator
 * later sets a default; somebody who never picked gets the new default.
 */
export function parseLanguage(raw: unknown): LanguageChoice | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const value = (raw as Record<string, unknown>).language
  return isLanguageChoice(value) ? value : undefined
}

export function toLanguageContent(choice: LanguageChoice): LanguageContent {
  return { language: choice }
}

/**
 * The first of the device's languages that Trapez has.
 *
 * Compared by the language alone, so `de-AT` and `de-CH` both get German, and
 * German in the "Sie" form: the informal variant is a person's choice, not a
 * device's. A device that asks for none of them gets English: it is the
 * language the code is written in, and the one every message exists in.
 */
export function deviceLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const base = tag.trim().toLowerCase().split(/[-_]/)[0]
    if (isLanguage(base)) return base
  }
  return SOURCE_LANGUAGE
}

/** The language to speak, from the person's choice and the default behind it. */
export function resolveLanguage(
  choice: LanguageChoice | undefined,
  adminDefault: LanguageChoice,
  preferred: readonly string[],
): Language {
  const effective = choice ?? adminDefault
  return effective === 'device' ? deviceLanguage(preferred) : effective
}

/** What the browser says the person reads, in order of preference. */
export function browserLanguages(): readonly string[] {
  try {
    const nav = globalThis.navigator
    if (!nav) return []
    if (nav.languages?.length) return nav.languages
    return nav.language ? [nav.language] : []
  } catch {
    return []
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** This browser's copy of the choice, or `undefined` where there is none. */
export function loadLanguage(storage: Pick<Storage, 'getItem'> | undefined): LanguageChoice | undefined {
  try {
    const raw = storage?.getItem(LANGUAGE_KEY)
    return raw ? parseLanguage(JSON.parse(raw)) : undefined
  } catch {
    // Storage switched off, or a value that is not JSON. Neither is worth
    // refusing to draw the page over: the default takes its place.
    return undefined
  }
}

export function saveLanguage(storage: Store | undefined, choice: LanguageChoice | undefined): void {
  try {
    if (choice === undefined) storage?.removeItem(LANGUAGE_KEY)
    else storage?.setItem(LANGUAGE_KEY, JSON.stringify(toLanguageContent(choice)))
  } catch {
    // A full or forbidden storage costs the next sign-in screen its language,
    // nothing more: the account still has the choice.
  }
}
