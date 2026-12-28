// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import Welcome from './Welcome'
import { PaletteActionsCtx } from '../palette/paletteContext'
import type { PaletteAction } from '../palette/paletteContext'
import { activateLanguage } from '../i18n/activate'
import { renderWithMatrix } from '../test/matrix'
import type { MatrixContextValue } from '../context/matrixContextValue'

/**
 * The first screen after a first sign-in, and whatever shows while no
 * conversation is open.
 *
 * Its buttons are the quick-access list's own actions, so these tests hand
 * it actions and check which ones it offers and that pressing runs them.
 */

function action(id: string): PaletteAction {
  return { id, label: id, scope: 'workspace', run: vi.fn() }
}

function renderWelcome(
  ids: string[] = ['join-or-create', 'new-dm', 'recovery'],
  matrix: Partial<MatrixContextValue> = {},
) {
  const actions = ids.map(action)
  const rendered = renderWithMatrix(
    <PaletteActionsCtx.Provider value={actions}>
      <Welcome />
    </PaletteActionsCtx.Provider>,
    matrix,
  )
  const run = (id: string) => actions.find((a) => a.id === id)!.run
  return { ...rendered, run }
}

describe('Welcome', () => {
  it('offers the ways to start, each as the button that does it', async () => {
    const { user, run } = renderWelcome()

    expect(screen.getByRole('heading', { name: 'Where would you like to start?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Browse or create a channel/ }))
    expect(run('join-or-create')).toHaveBeenCalledOnce()

    await user.click(screen.getByRole('button', { name: /^New direct message/ }))
    expect(run('new-dm')).toHaveBeenCalledOnce()
  })

  it('says why to set up recovery, while it is not set up', async () => {
    const { user, run } = renderWelcome(undefined, { recoveryState: 'not-set-up' })

    const button = screen.getByRole('button', { name: /^Set up recovery/ })
    // The reason is part of what the button says, not a tooltip.
    expect(button).toHaveAccessibleName(/signing out takes them along/)

    await user.click(button)
    expect(run('recovery')).toHaveBeenCalledOnce()
  })

  it('offers to unlock a device that cannot read the encrypted messages yet', () => {
    renderWelcome(undefined, { recoveryState: 'locked' })
    expect(screen.getByRole('button', { name: /^Unlock this device/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Set up recovery/ })).not.toBeInTheDocument()
  })

  it('leaves recovery out once it is done', () => {
    renderWelcome(undefined, { recoveryState: 'ready' })
    expect(screen.queryByRole('button', { name: /recovery|Unlock/ })).not.toBeInTheDocument()
  })

  it('leaves recovery out where encryption never started, as there is nothing to set up', () => {
    renderWelcome(undefined, {
      recoveryState: 'not-set-up',
      cryptoProblem: 'no-storage',
    })
    expect(screen.queryByRole('button', { name: /^Set up recovery/ })).not.toBeInTheDocument()
  })

  it('offers only what is on offer', () => {
    // A button for an action nobody registered would do nothing.
    renderWelcome(['new-dm'])
    expect(screen.queryByRole('button', { name: /^Browse or create a channel/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^New direct message/ })).toBeInTheDocument()
  })

  it('speaks German, formally by default', async () => {
    await act(() => activateLanguage('de'))
    renderWelcome()
    expect(screen.getByRole('heading', { name: 'Wo möchten Sie anfangen?' })).toBeInTheDocument()

    await act(() => activateLanguage('de-x-informal'))
    expect(screen.getByRole('heading', { name: 'Wo möchtest du anfangen?' })).toBeInTheDocument()

    await act(() => activateLanguage('en'))
  })
})
