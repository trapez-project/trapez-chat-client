// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import PanelHeader from './PanelHeader'
import { renderWithMatrix } from '../../test/matrix'

describe('PanelHeader', () => {
  it('puts a title on the left and a named cross on the right that closes', async () => {
    const onClose = vi.fn()
    const { user } = renderWithMatrix(<PanelHeader title="Display" onClose={onClose} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Display' })).toBeInTheDocument()
    const cross = screen.getByRole('button', { name: 'Close' })
    expect(cross).toHaveAttribute('title', 'Close (Esc)')
    await user.click(cross)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('promises Escape only where Escape closes it', () => {
    renderWithMatrix(<PanelHeader title="Device verification" onClose={vi.fn()} escape={false} />)
    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('title', 'Close')
  })
})
