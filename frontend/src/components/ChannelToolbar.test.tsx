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
    await user.click(within(menu).getAllByRole('button')[0])

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Notifications, / })).toHaveFocus()
  })

  it('gives the focus back to the search button when search closes', async () => {
    const { user } = renderWithMatrix(<ChannelToolbar />)
    const button = screen.getByRole('button', { name: 'Search messages' })
    await user.click(button)
    expect(screen.getByLabelText('Search messages')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Message search' })).toBeNull()
    expect(button).toHaveFocus()
  })

  it('opens search empty from its button, whatever quick access searched for before', async () => {
    const searchMessages = vi.fn()
    const { user } = renderWithMatrix(<ChannelToolbar />, { searchMessages })
    await user.click(screen.getByRole('button', { name: 'Search messages' }))
    expect(screen.getByLabelText('Search messages')).toHaveValue('')
    expect(searchMessages).not.toHaveBeenCalled()
  })
})
