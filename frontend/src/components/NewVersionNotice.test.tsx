// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import NewVersionNotice from './NewVersionNotice'
import { renderWithMatrix } from '../test/matrix'
import { activateLanguage } from '../i18n/activate'

const state = { available: true, reloadSignsOut: false, later: vi.fn() }
vi.mock('../hooks/useNewVersion', () => ({ useNewVersion: () => state }))

describe('NewVersionNotice', () => {
  it('says nothing while there is nothing new, but keeps its live region ready', () => {
    state.available = false
    renderWithMatrix(<NewVersionNotice />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    state.available = true
  })

  it('offers to reload, and reloads when asked', async () => {
    const reload = vi.fn()
    const { user } = renderWithMatrix(<NewVersionNotice reload={reload} />)

    expect(screen.getByRole('status')).toHaveTextContent('A new version of Trapez is available.')
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('can be put off', async () => {
    const { user } = renderWithMatrix(<NewVersionNotice reload={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Later' }))
    expect(state.later).toHaveBeenCalledOnce()
  })

  it('says before the button is pressed that reloading signs you out, when it will', () => {
    state.reloadSignsOut = true
    renderWithMatrix(<NewVersionNotice />)
    expect(screen.getByRole('status')).toHaveTextContent('Reloading signs you out')
    state.reloadSignsOut = false
  })

  it('says that reloading ends a call that is running', () => {
    renderWithMatrix(<NewVersionNotice />, { callRoomId: '!call:example.org' })
    expect(screen.getByRole('status')).toHaveTextContent('Reloading ends your call.')
  })

  it('does not mention a call when there is none', () => {
    renderWithMatrix(<NewVersionNotice />)
    expect(screen.getByRole('status')).not.toHaveTextContent('call')
  })
})

describe('the notice in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('says each part as a sentence of its own', async () => {
    await activateLanguage('de-x-informal', document.documentElement)
    renderWithMatrix(<NewVersionNotice />, { callRoomId: '!call:example.org' })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Eine neue Version von Trapez ist verfügbar. Neu laden beendet deinen Anruf.',
    )
    expect(screen.getByRole('button', { name: 'Neu laden' })).toBeInTheDocument()
  })
})
