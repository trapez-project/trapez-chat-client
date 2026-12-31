// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithMatrix } from '../test/matrix'
import RecoverySettings from './RecoverySettings'

describe('the recovery key panel', () => {
  it('is not there at all when encryption never started', async () => {
    // A button that cannot work is worse than no button.
    const { container } = renderWithMatrix(<RecoverySettings />, {
      cryptoProblem: 'insecure-page',
    })

    expect(container).toBeEmptyDOMElement()
  })

  it('offers to set one up when the account has none', async () => {
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'not-set-up',
    })

    await user.click(screen.getByRole('button', { name: 'Set up recovery' }))
    expect(screen.getByRole('button', { name: /create a recovery key/i })).toBeInTheDocument()
  })

  it('closes on Escape, with the focus back on its button', async () => {
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'not-set-up',
    })
    const button = screen.getByRole('button', { name: 'Set up recovery' })
    await user.click(button)
    await user.click(screen.getByRole('button', { name: /create a recovery key/i }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Recovery' })).toBeNull()
    expect(button).toHaveFocus()
  })

  it('closes with the cross in its corner too, with the focus back on its button', async () => {
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'not-set-up',
    })
    const button = screen.getByRole('button', { name: 'Set up recovery' })
    await user.click(button)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region', { name: 'Recovery' })).toBeNull()
    expect(button).toHaveFocus()
  })

  it('keeps a new key for the next opening when it is closed before it was written down', async () => {
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'not-set-up',
      setUpRecovery: vi.fn().mockResolvedValue({ key: 'abcdefghijkl' }),
    })
    await user.click(screen.getByRole('button', { name: 'Set up recovery' }))
    await user.type(screen.getByLabelText(/your password/i), 'hunter2')
    await user.click(screen.getByRole('button', { name: /create a recovery key/i }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('abcd efgh ijkl')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Set up recovery' }))
    expect(screen.getByText('abcd efgh ijkl')).toBeInTheDocument()
  })

  it('asks for the password, and says why it is asking', async () => {
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'not-set-up',
    })

    await user.click(screen.getByRole('button', { name: 'Set up recovery' }))
    expect(screen.getByLabelText(/your password/i)).toBeInTheDocument()
    expect(screen.getByText(/which devices your account trusts/i)).toBeInTheDocument()
  })

  it('shows the key once, and says it is the only copy', async () => {
    const setUpRecovery = vi.fn().mockResolvedValue({ key: 'abcdefghijkl' })
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'not-set-up',
      setUpRecovery,
    })

    await user.click(screen.getByRole('button', { name: 'Set up recovery' }))
    await user.type(screen.getByLabelText(/your password/i), 'hunter2')
    await user.click(screen.getByRole('button', { name: /create a recovery key/i }))

    expect(setUpRecovery).toHaveBeenCalledWith('hunter2')
    // Grouped, because somebody is about to copy it onto paper.
    expect(screen.getByText('abcd efgh ijkl')).toBeInTheDocument()
    expect(screen.getByText(/only copy/i)).toBeInTheDocument()
  })

  it('says what went wrong instead of failing quietly', async () => {
    const setUpRecovery = vi.fn().mockResolvedValue({ problem: 'wrong-password' })
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'not-set-up',
      setUpRecovery,
    })

    await user.click(screen.getByRole('button', { name: 'Set up recovery' }))
    await user.type(screen.getByLabelText(/your password/i), 'nope')
    await user.click(screen.getByRole('button', { name: /create a recovery key/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/not your password/i)
  })

  it('asks for the key when this device is locked out', async () => {
    const unlockRecovery = vi.fn().mockResolvedValue(null)
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'locked',
      unlockRecovery,
    })

    await user.click(screen.getByRole('button', { name: 'Unlock this device' }))
    await user.type(screen.getByLabelText(/recovery key/i), 'EsTx abcd')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(unlockRecovery).toHaveBeenCalledWith('EsTx abcd')
  })

  it('tells somebody their key was wrong, rather than closing as if it worked', async () => {
    const unlockRecovery = vi.fn().mockResolvedValue('not-a-key')
    const { user } = renderWithMatrix(<RecoverySettings />, {
      recoveryState: 'locked',
      unlockRecovery,
    })

    await user.click(screen.getByRole('button', { name: 'Unlock this device' }))
    await user.type(screen.getByLabelText(/recovery key/i), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/does not open this account's recovery/i)
  })

  it('offers nothing to press once it is set up', async () => {
    const { user } = renderWithMatrix(<RecoverySettings />, { recoveryState: 'ready' })

    await user.click(screen.getByRole('button', { name: 'Recovery is set up' }))
    // No invitation to reset what already works.
    expect(screen.queryByRole('button', { name: /create/i })).not.toBeInTheDocument()
    expect(screen.getByText(/stay readable/i)).toBeInTheDocument()
  })
})
