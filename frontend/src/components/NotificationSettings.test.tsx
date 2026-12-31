// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import NotificationSettings from './NotificationSettings'
import { fakeMatrix, renderWithMatrix } from '../test/matrix'
import { Ctx } from '../context/matrixContextValue'
import type { NotificationMode } from '../types/matrix'

/**
 * The desktop notifications, as a section of the profile dialog.
 *
 * The rule worth a test of its own is the first one: the browser is asked for
 * permission when somebody asks for notifications and at no other moment. A
 * prompt on page load is why browsers now bury the feature, and it is the
 * kind of regression that is invisible until a user complains.
 */
describe('NotificationSettings', () => {
  it('is a section named by its heading', () => {
    renderWithMatrix(<NotificationSettings />)

    expect(screen.getByRole('heading', { name: 'Desktop notifications' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Desktop notifications' })).toBeInTheDocument()
  })

  it('asks the browser nothing until somebody presses a button', async () => {
    const { matrix, user } = renderWithMatrix(<NotificationSettings />)

    expect(matrix.enableNotifications).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Notify me about every message' }))

    expect(matrix.enableNotifications).toHaveBeenCalledWith('all')
  })

  it('can be switched on for mentions only', async () => {
    const { matrix, user } = renderWithMatrix(<NotificationSettings />)

    await user.click(screen.getByRole('button', { name: 'Only when I am mentioned' }))

    expect(matrix.enableNotifications).toHaveBeenCalledWith('mentions')
  })

  it('explains a browser that is blocking them', async () => {
    const { user } = renderWithMatrix(<NotificationSettings />, {
      notificationPermission: 'denied',
      enableNotifications: vi.fn().mockResolvedValue('denied'),
    })

    await user.click(screen.getByRole('button', { name: 'Notify me about every message' }))

    expect(await screen.findByText(/blocking notifications/)).toBeInTheDocument()
  })

  it('offers to turn them off again once they are on', async () => {
    const { matrix, user } = renderWithMatrix(<NotificationSettings />, {
      notificationMode: 'all',
      notificationPermission: 'granted',
    })

    await user.click(screen.getByRole('button', { name: 'Turn notifications off' }))

    expect(matrix.disableNotifications).toHaveBeenCalled()
  })

  it('says a browser that cannot show them cannot, and offers nothing to press', () => {
    renderWithMatrix(<NotificationSettings />, { notificationPermission: 'unsupported' })

    expect(screen.getByText('This browser cannot show desktop notifications.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('no longer mutes a channel, and says where that went', () => {
    // The switch that muted the open channel was the last line of the panel
    // this came from. It was not found there, which is why it moved.
    renderWithMatrix(<NotificationSettings />, {
      currentRoomId: '!general:example.org',
    })

    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.getByText(/use the bell beside its name/)).toBeInTheDocument()
  })

  it('keeps the focus in the section when the buttons change under it', async () => {
    // The pressed button is replaced by the ones for the new state. Without
    // care the focus would fall out of the dialog onto the page.
    function Live() {
      const [mode, setMode] = useState<NotificationMode>('none')
      const matrix = fakeMatrix({
        notificationMode: mode,
        notificationPermission: 'granted',
        enableNotifications: async (wanted = 'all') => { setMode(wanted); return 'granted' },
        disableNotifications: () => setMode('none'),
      })
      return (
        <Ctx.Provider value={matrix}>
          <NotificationSettings />
        </Ctx.Provider>
      )
    }
    const { user } = renderWithMatrix(<Live />)

    await user.click(screen.getByRole('button', { name: 'Notify me about every message' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Only when I am mentioned' })).toHaveFocus(),
    )

    await user.click(screen.getByRole('button', { name: 'Turn notifications off' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Notify me about every message' })).toHaveFocus(),
    )
  })

  it('takes the focus when quick access asks for it', () => {
    renderWithMatrix(<NotificationSettings autoFocus />)

    expect(screen.getByRole('button', { name: 'Notify me about every message' })).toHaveFocus()
  })
})
