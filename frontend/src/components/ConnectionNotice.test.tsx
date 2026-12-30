// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import ConnectionNotice from './ConnectionNotice'
import { renderWithMatrix } from '../test/matrix'

describe('the notice that the screen is not being kept current', () => {
  it('is there, and read out, when the connection is lost', () => {
    renderWithMatrix(<ConnectionNotice />, { connectionLost: true })
    expect(screen.getByRole('status')).toHaveTextContent(/Not connected to the server/)
  })

  it('keeps an empty live region otherwise, so the change is announced when it comes', () => {
    renderWithMatrix(<ConnectionNotice />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
