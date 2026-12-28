// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import ChannelToolbar from './ChannelToolbar'
import { renderWithMatrix } from '../test/matrix'

describe('ChannelToolbar', () => {
  it('gives the focus back to the notifications button when Escape closes the menu', async () => {
    const { user } = renderWithMatrix(<ChannelToolbar />)
    await user.click(screen.getByRole('button', { name: /^Notifications, / }))
    const menu = screen.getByRole('dialog', { name: 'Notifications' })
    // Into the menu, by a button that does not close it.
    await user.click(within(menu).getAllByRole('button').find((b) => b.getAttribute('aria-label') !== 'Close')!)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Notifications, / })).toHaveFocus()
  })

  it('gives the focus back to the search button when search closes', async () => {
    const { user } = renderWithMatrix(<ChannelToolbar />)
    const button = screen.getByRole('button', { name: 'Search messages' })
    await user.click(button)
    expect(screen.getByRole('textbox', { name: 'Search messages' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Message search' })).toBeNull()
    expect(button).toHaveFocus()
  })

  it('opens search empty from its button, whatever quick access searched for before', async () => {
    const searchMessages = vi.fn()
    const { user } = renderWithMatrix(<ChannelToolbar />, { searchMessages })
    await user.click(screen.getByRole('button', { name: 'Search messages' }))
    expect(screen.getByRole('textbox', { name: 'Search messages' })).toHaveValue('')
    expect(searchMessages).not.toHaveBeenCalled()
  })
})

describe('ChannelToolbar — search as a magnifier', () => {
  it('is a button with a name, not a field-shaped block of words', () => {
    renderWithMatrix(<ChannelToolbar />)
    const button = screen.getByRole('button', { name: 'Search messages' })
    expect(button).toHaveTextContent('')
    expect(button).toHaveAttribute('title', 'Search messages')
  })

  it('closes search with the cross in its corner, and the focus goes back', async () => {
    const { user } = renderWithMatrix(<ChannelToolbar />)
    const button = screen.getByRole('button', { name: 'Search messages' })
    await user.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Message search' })
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Message search' })).toBeNull()
    expect(button).toHaveFocus()
  })

  it('closes the notification menu with its cross', async () => {
    const { user } = renderWithMatrix(<ChannelToolbar />)
    await user.click(screen.getByRole('button', { name: /^Notifications, / }))
    const menu = screen.getByRole('dialog', { name: 'Notifications' })
    await user.click(within(menu).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Notifications, / })).toHaveFocus()
  })
})
