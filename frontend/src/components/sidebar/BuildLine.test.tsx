// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import BuildLine from './BuildLine'
import { WithI18n } from '../../test/matrix'

const show = (revision: string, builtAt: string) =>
  render(<BuildLine build={{ revision, builtAt }} />, { wrapper: WithI18n })

describe('BuildLine', () => {
  it('says which commit this is and when it was built', () => {
    show('0fd8e47ce60aa983922457570003ec62ae731d3c', '2026-12-27T17:40:00.000Z')
    const line = screen.getByText(/^Version 0fd8e47 · /)
    expect(line).toHaveTextContent(/Dec/)
    expect(line).toHaveAttribute('title', expect.stringContaining('Commit 0fd8e47ce60aa983922457570003ec62ae731d3c'))
  })

  it('says plainly when the checkout had changes of its own', () => {
    show('0fd8e47ce60aa983922457570003ec62ae731d3c-dirty', '2026-12-27T17:40:00.000Z')
    expect(screen.getByText(/^Version 0fd8e47-dirty · /)).toBeInTheDocument()
  })

  it('still shows the time when the build was not told its commit', () => {
    show('unknown', '2026-12-27T17:40:00.000Z')
    expect(screen.getByText(/^Built /)).toBeInTheDocument()
    expect(screen.queryByText(/Version/)).not.toBeInTheDocument()
  })

  it('shows nothing when it knows nothing', () => {
    const { container } = show('unknown', '')
    expect(container).toBeEmptyDOMElement()
  })
})
