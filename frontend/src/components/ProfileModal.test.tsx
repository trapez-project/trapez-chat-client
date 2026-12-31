// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import ProfileModal from './ProfileModal'
import { renderWithMatrix } from '../test/matrix'

/**
 * A real dialog of the client's, rather than the shell on its own.
 *
 * `Dialog.test.tsx` proves the shell behaves; this proves one of the five is
 * actually wired to it — including the case the shell is subtlest about. The
 * display-name field carries `autoFocus`, so React moves the focus into the
 * dialog while it commits, before any effect runs. An implementation that
 * remembered "where the focus came from" in an effect would record that field
 * and hand the focus back to an element that no longer exists.
 */
function Harness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Profile Settings</button>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  )
}

describe('ProfileModal', () => {
  it('is a modal dialog named by its heading', async () => {
    const { user } = renderWithMatrix(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Profile Settings' }))

    const dialog = screen.getByRole('dialog', { name: 'Profile Settings' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it('names the close button in words rather than with a glyph', async () => {
    const { user } = renderWithMatrix(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Profile Settings' }))

    // The visible text is "✕". Announced as it stands, that is
    // "multiplication x, button".
    expect(screen.getByRole('dialog').querySelector('button')).toHaveAccessibleName('Close')
  })

  it('ties the display-name field to its label', async () => {
    const { user } = renderWithMatrix(<Harness />, { displayName: 'Alice Allison' })
    await user.click(screen.getByRole('button', { name: 'Profile Settings' }))

    // `getByLabel` is how a screen reader addresses a field, and how the
    // browser tests do. A `placeholder` would make this pass without a label
    // ever being linked — which is exactly how the login form once shipped
    // broken past a green axe run.
    expect(screen.getByLabelText('Display name')).toHaveValue('Alice Allison')
  })

  it('tells the name you sign in with from the address people elsewhere invite you by', async () => {
    // It said "Login name" and showed `@alice:example.org`, which is not what
    // anybody types to sign in, and gave no hint what else it is good for.
    const { user } = renderWithMatrix(<Harness />, { currentUserId: '@alice:example.org' })
    await user.click(screen.getByRole('button', { name: 'Profile Settings' }))

    expect(screen.getByLabelText('Display name')).toHaveAccessibleDescription(
      'You sign in as alice. Someone on another server invites you as @alice:example.org.',
    )
  })

  it('opens with the focus inside, not on the page behind', async () => {
    const { user } = renderWithMatrix(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Profile Settings' }))

    await waitFor(() => expect(screen.getByLabelText('Display name')).toHaveFocus())
  })

  it('gives the focus back to the button that opened it', async () => {
    const { user } = renderWithMatrix(<Harness />)
    const opener = screen.getByRole('button', { name: 'Profile Settings' })

    await user.click(opener)
    await user.keyboard('{Escape}')

    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('does not let Tab out of the dialog and into the page', async () => {
    const { user } = renderWithMatrix(<Harness />)
    const opener = screen.getByRole('button', { name: 'Profile Settings' })
    await user.click(opener)

    for (let i = 0; i < 8; i++) {
      await user.tab()
      expect(screen.getByRole('dialog')).toContainElement(
        document.activeElement as HTMLElement,
      )
    }
  })

  it('carries the desktop notifications, under a heading of their own', async () => {
    // They were a panel behind a bell at the top of the channel list. They
    // are about the account, not a conversation, so they live here now.
    const { matrix, user } = renderWithMatrix(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Profile Settings' }))
    const dialog = screen.getByRole('dialog', { name: 'Profile Settings' })

    expect(within(dialog).getByRole('heading', { name: 'Desktop notifications', level: 3 })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Notify me about every message' }))
    expect(matrix.enableNotifications).toHaveBeenCalledWith('all')
    // At once, as before: the browser's question cannot wait for Save.
    expect(matrix.updateProfile).not.toHaveBeenCalled()
  })

  it('starts at the notifications when it is opened for them', async () => {
    renderWithMatrix(<ProfileModal section="notifications" onClose={() => {}} />)

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Notify me about every message' })).toHaveFocus(),
    )
    expect(screen.getByLabelText('Display name')).not.toHaveFocus()
  })
})
