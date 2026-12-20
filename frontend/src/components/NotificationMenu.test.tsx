// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import NotificationMenu from './NotificationMenu'
import { aRoom, renderWithMatrix } from '../test/matrix'

/**
 * The notification panel.
 *
 * The rule worth a test of its own is the first one: the browser is asked for
 * permission when somebody asks for notifications and at no other moment. A
 * prompt on page load is why browsers now bury the feature, and it is the
 * kind of regression that is invisible until a user complains.
 */
function open(overrides = {}) {
  const onClose = vi.fn()
  return {
    ...renderWithMatrix(<NotificationMenu onClose={onClose} />, overrides),
    onClose,
  }
}

describe('NotificationMenu', () => {
  it('asks the browser nothing until somebody presses a button', async () => {
    const { matrix, user } = open()

    expect(matrix.enableNotifications).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Notify me about every message' }))

    expect(matrix.enableNotifications).toHaveBeenCalledWith('all')
  })

  it('can be switched on for mentions only', async () => {
    const { matrix, user } = open()

    await user.click(screen.getByRole('button', { name: 'Only when I am mentioned' }))

    expect(matrix.enableNotifications).toHaveBeenCalledWith('mentions')
  })

  it('explains a browser that is blocking them', async () => {
    const { user } = open({
      notificationPermission: 'denied',
      enableNotifications: vi.fn().mockResolvedValue('denied'),
    })

    await user.click(screen.getByRole('button', { name: 'Notify me about every message' }))

    expect(await screen.findByText(/blocking notifications/)).toBeInTheDocument()
  })

  it('offers to turn them off again once they are on', async () => {
    const { matrix, user } = open({ notificationMode: 'all', notificationPermission: 'granted' })

    await user.click(screen.getByRole('button', { name: 'Turn notifications off' }))

    expect(matrix.disableNotifications).toHaveBeenCalled()
  })

  it('mutes the open channel', async () => {
    const { matrix, user } = open({
      rooms: [aRoom({ name: 'general' })],
      currentRoomId: '!general:example.org',
    })

    const toggle = screen.getByRole('switch', { name: 'Mute general' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    await user.click(toggle)

    expect(matrix.setRoomMuted).toHaveBeenCalledWith('!general:example.org', true)
  })

  it('shows an already muted channel as muted', () => {
    open({
      rooms: [aRoom({ name: 'general' })],
      currentRoomId: '!general:example.org',
      mutedRoomIds: ['!general:example.org'],
    })

    expect(screen.getByRole('switch', { name: 'Mute general' }))
      .toHaveAttribute('aria-checked', 'true')
  })

  it('offers nothing to mute when no channel is open', () => {
    open()

    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })
})
