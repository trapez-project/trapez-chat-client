// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithMatrix } from '../test/matrix'
import UnreadableMessage from './UnreadableMessage'

describe('a message this device cannot read', () => {
  it('says the message was not meant for this device when encryption is running', () => {
    renderWithMatrix(<UnreadableMessage />, { cryptoProblem: null })

    expect(screen.getByText(/not in/i)).toBeInTheDocument()
  })

  it('says encryption never started here, when that is the actual reason', () => {
    // Two different problems, and conflating them sends somebody looking in
    // the wrong place. "Not for you" is encryption working; "it never started"
    // is something they can fix.
    renderWithMatrix(<UnreadableMessage />, { cryptoProblem: 'insecure-page' })

    expect(screen.getByText(/secure connection/i)).toBeInTheDocument()
  })

  it('never shows an empty space, whatever the reason', () => {
    for (const problem of [null, 'insecure-page', 'no-storage', 'failed'] as const) {
      const { unmount } = renderWithMatrix(<UnreadableMessage />, {
        cryptoProblem: problem,
      })
      expect(screen.getByText(/./)).toBeInTheDocument()
      unmount()
    }
  })
})
