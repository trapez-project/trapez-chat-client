// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import DeviceVerification from './DeviceVerification'
import { renderWithMatrix } from '../test/matrix'
import type { VerificationView } from '../matrix/verification'

const comparing = (overrides: Partial<VerificationView> = {}): VerificationView => ({
  stage: 'comparing',
  otherDeviceId: 'OTHER',
  initiatedByMe: true,
  emoji: [
    { symbol: '🐱', name: 'Cat' },
    { symbol: '🚀', name: 'Rocket' },
  ],
  ...overrides,
})

describe('verifying a device', () => {
  it('offers to start one, and asks the other devices when pressed', async () => {
    const startVerification = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<DeviceVerification />, { startVerification })

    await userEvent.click(screen.getByRole('button', { name: 'Verify this device' }))

    expect(startVerification).toHaveBeenCalled()
  })

  it('offers nothing to start on a device the account has already signed', () => {
    // It says "Recovery is set up" beside it. A device that is already
    // trusted, and holds the keys to vouch for others, has nothing to verify;
    // the button beside that line read as if something were still missing.
    renderWithMatrix(<DeviceVerification />, { recoveryState: 'ready' })

    expect(screen.queryByRole('button', { name: 'Verify this device' })).not.toBeInTheDocument()
  })

  it('still opens on a signed device when another device asks', () => {
    // That is the road from here: the new device asks, this one answers.
    renderWithMatrix(<DeviceVerification />, {
      recoveryState: 'ready',
      verification: comparing({ stage: 'asked', initiatedByMe: false }),
    })

    expect(screen.getByRole('button', { name: 'Verify it' })).toBeInTheDocument()
  })

  it('shows nothing where encryption never started', () => {
    // A button that cannot work is worse than no button: it sends somebody
    // looking for the reason it did nothing.
    const { container } = renderWithMatrix(<DeviceVerification />, {
      cryptoProblem: 'insecure-page',
    })

    expect(container).toBeEmptyDOMElement()
  })

  it('opens by itself when another device asks', () => {
    // Nobody goes looking for a panel they do not know is waiting.
    renderWithMatrix(<DeviceVerification />, {
      verification: comparing({ stage: 'asked', initiatedByMe: false }),
    })

    expect(screen.getByRole('region', { name: 'Device verification' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Verify it' })).toBeInTheDocument()
  })

  it('shows every picture with the word for it', () => {
    renderWithMatrix(<DeviceVerification />, { verification: comparing() })

    const pictures = screen.getByRole('list', { name: 'Pictures to compare' })

    expect(pictures).toHaveTextContent('Cat')
    expect(pictures).toHaveTextContent('Rocket')
    expect(pictures).toHaveTextContent('🐱')
  })

  it('takes both answers, and they are different answers', async () => {
    // "They do not match" is not a cancel button: it tells the other side
    // that somebody may be in the middle, which is the whole point of looking.
    const confirmEmoji = vi.fn().mockResolvedValue(undefined)
    const rejectEmoji = vi.fn()
    renderWithMatrix(<DeviceVerification />, {
      verification: comparing(),
      confirmEmoji,
      rejectEmoji,
    })

    await userEvent.click(screen.getByRole('button', { name: 'They match' }))
    await userEvent.click(screen.getByRole('button', { name: 'They do not match' }))

    expect(confirmEmoji).toHaveBeenCalled()
    expect(rejectEmoji).toHaveBeenCalled()
  })

  it('says it is done, and has nothing left to press but close', async () => {
    const dismissVerification = vi.fn()
    renderWithMatrix(<DeviceVerification />, {
      verification: comparing({ stage: 'verified' }),
      dismissVerification,
    })

    expect(screen.getByText(/vouch for each other/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'They match' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(dismissVerification).toHaveBeenCalled()
  })

  it('explains why one could not be started', () => {
    renderWithMatrix(<DeviceVerification />, { verificationProblem: 'no-other-device' })

    expect(screen.getByRole('alert')).toHaveTextContent('not signed in anywhere else')
  })

  it('tells the waiting side what to do, and where', () => {
    renderWithMatrix(<DeviceVerification />, {
      verification: comparing({ stage: 'asked', initiatedByMe: true }),
    })

    expect(screen.getByText(/Open Trapez there and accept/)).toBeInTheDocument()
  })
})
