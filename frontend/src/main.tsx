import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import 'highlight.js/styles/github.css'
import { applyDisplay, browserStorage, deviceWantsMoreContrast, loadDisplay } from './a11y/display'
import { getAppConfig } from './appConfig'
import { activateLanguage } from './i18n/activate'
import { browserLanguages, loadLanguage, resolveLanguage } from './i18n/language'

// Before the first render, so that somebody who needs large text never sees
// the page drawn small first. The account's own copy takes over once there
// is a session; see `useDisplaySettings`.
applyDisplay(document.documentElement, loadDisplay(browserStorage()), deviceWantsMoreContrast())

/**
 * The language is settled before the first frame too, so that nobody who
 * reads German sees the sign-in screen flash up in English. It waits for
 * `config.json`, which holds the administrator's default, and for the
 * catalog. Neither can stop the page: a missing file means the defaults, and
 * a catalog that does not arrive means English. See `useLanguage`.
 */
async function start() {
  const config = await getAppConfig()
  await activateLanguage(
    resolveLanguage(loadLanguage(browserStorage()), config.language.default, browserLanguages()),
    document.documentElement,
  )
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}

void start()
