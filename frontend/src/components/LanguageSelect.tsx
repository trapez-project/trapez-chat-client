import { useId } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import {
  LANGUAGES,
  LANGUAGE_NAMES,
  browserLanguages,
  deviceLanguage,
  htmlLang,
  type LanguageChoice,
} from '../i18n/language'

/**
 * The language menu, in the Display panel and on the sign-in screen.
 *
 * Each language is listed by its own name and marked as that language, so
 * that "Deutsch" is read out in German to somebody who cannot read the
 * English around it: the person who most needs to find this menu. "Same as
 * this device" names what it amounts to here, so nobody has to try it to find
 * out.
 */
export default function LanguageSelect({ labelClassName, selectClassName }: {
  labelClassName: string
  selectClassName: string
}) {
  const { languageChoice, setLanguage } = useMatrix()
  const { t } = useLingui()
  const id = useId()
  const deviceName = LANGUAGE_NAMES[deviceLanguage(browserLanguages())]

  return (
    <>
      <label htmlFor={id} className={labelClassName}>
        <Trans>Language</Trans>
      </label>
      <select
        id={id}
        value={languageChoice}
        onChange={(e) => setLanguage(e.target.value as LanguageChoice)}
        className={selectClassName}
      >
        <option value="device">{t`Same as this device (${deviceName})`}</option>
        {LANGUAGES.map((language) => (
          <option key={language} value={language} lang={htmlLang(language)}>
            {LANGUAGE_NAMES[language]}
          </option>
        ))}
      </select>
    </>
  )
}
