// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { activateLanguage } from './activate'
import { renderWithMatrix } from '../test/matrix'
import LoginView from '../views/LoginView'
import DisplaySettings from '../components/DisplaySettings'

vi.mock('../appConfig', () => ({
  getAppConfig: () => Promise.resolve({ homeserver: { default: 'https://matrix.example.org' } }),
}))

describe('activateLanguage', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('speaks German from the German catalog, and says so on the page', async () => {
    await activateLanguage('de', document.documentElement)
    renderWithMatrix(<LoginView />)

    expect(screen.getByRole('tab', { name: 'Anmelden' })).toBeInTheDocument()
    expect(screen.getByLabelText('Benutzername')).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('lang', 'de')
  })

  it('says "Sie" in German, and "du" only in the informal variant', async () => {
    await activateLanguage('de', document.documentElement)
    const formal = renderWithMatrix(<DisplaySettings />)
    await formal.user.click(screen.getByRole('button', { name: 'Anzeigeeinstellungen' }))
    expect(screen.getByText(/In Ihrem Konto gespeichert/)).toBeInTheDocument()
    formal.unmount()

    await activateLanguage('de-x-informal', document.documentElement)
    const informal = renderWithMatrix(<DisplaySettings />)
    await informal.user.click(screen.getByRole('button', { name: 'Anzeigeeinstellungen' }))
    expect(screen.getByText(/In deinem Konto gespeichert/)).toBeInTheDocument()
    // What does not address anybody comes from the formal catalog.
    expect(screen.getByLabelText('Kontrast')).toBeInTheDocument()
    // Both are German to a screen reader looking for a voice.
    expect(document.documentElement).toHaveAttribute('lang', 'de')
  })

  it('goes back to English', async () => {
    await activateLanguage('de', document.documentElement)
    await activateLanguage('en', document.documentElement)
    renderWithMatrix(<LoginView />)
    expect(screen.getByRole('tab', { name: 'Sign in' })).toBeInTheDocument()
  })
})
