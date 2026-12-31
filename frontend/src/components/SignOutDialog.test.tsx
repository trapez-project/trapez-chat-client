// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithMatrix } from '../test/matrix'
import SignOutDialog from './SignOutDialog'
import type { KeysAtSignOut } from '../matrix/signOutKeys'

function setup(answer: KeysAtSignOut | Promise<KeysAtSignOut>, recoveryState = 'locked') {
  const keepKeys = vi.fn(() => Promise.resolve(answer))
  const logout = vi.fn()
  const onClose = vi.fn()
  renderWithMatrix(<SignOutDialog onClose={onClose} />, { keepKeys, logout, recoveryState } as never)
  return { keepKeys, logout, onClose }
}

describe('SignOutDialog', () => {
  it('signs out by itself once the keys are in the backup', async () => {
    const { logout } = setup('backed-up')
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('signs out by itself when there is nothing to keep', async () => {
    const { logout } = setup('nothing-to-keep')
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('says it is saving the keys while that takes a moment, and cancelling keeps you in', async () => {
    let finish: (answer: KeysAtSignOut) => void = () => {}
    const { logout, onClose } = setup(new Promise((resolve) => { finish = resolve }))
    expect(await screen.findByRole('heading', { name: 'Saving your keys' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(logout).not.toHaveBeenCalled()
    await act(async () => finish('backed-up'))
  })

  it('warns before signing out a device that was never unlocked', async () => {
    const { logout } = setup('not-backed-up', 'locked')
    expect(await screen.findByRole('heading', { name: 'This device does not save its keys' })).toBeInTheDocument()
    expect(screen.getByText(/has not been unlocked/)).toBeInTheDocument()
    expect(screen.getByText(/Unlock this device/)).toBeInTheDocument()
    expect(logout).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Log out anyway' }))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('names recovery as the way out when the account has none', async () => {
    setup('not-backed-up', 'not-set-up')
    expect(await screen.findByText(/Your account has no recovery yet/)).toBeInTheDocument()
    expect(screen.getByText(/Set up recovery/)).toBeInTheDocument()
  })

  it('offers to try again when saving did not finish', async () => {
    const { keepKeys, logout } = setup('unfinished')
    expect(await screen.findByRole('heading', { name: 'Your keys could not be saved' })).toBeInTheDocument()
    keepKeys.mockResolvedValueOnce('backed-up')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    expect(keepKeys).toHaveBeenCalledTimes(2)
  })
})
