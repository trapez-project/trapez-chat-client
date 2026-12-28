// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import WorkspaceSidebar from './WorkspaceSidebar'
import { aRoom, renderWithMatrix } from '../test/matrix'

/**
 * The spaces rail — the first component tested through the shared fake
 * context (`src/test/matrix.tsx`).
 *
 * It reads six values from the context and writes back through two of them,
 * which makes it a fair proof that the harness works: if the fake were
 * missing something, this would not render at all.
 */
const engineering = aRoom({ name: 'Engineering', isSpace: true })
const marketing = aRoom({ name: 'Marketing', isSpace: true })

describe('WorkspaceSidebar', () => {
  it('shows a button for every space, titled with its name', () => {
    renderWithMatrix(<WorkspaceSidebar />, { spaces: [engineering, marketing] })

    expect(screen.getByTitle('Engineering')).toBeInTheDocument()
    expect(screen.getByTitle('Marketing')).toBeInTheDocument()
  })

  it('selects a space when its button is pressed', async () => {
    const { matrix, user } = renderWithMatrix(<WorkspaceSidebar />, {
      spaces: [engineering, marketing],
    })

    await user.click(screen.getByTitle('Marketing'))

    expect(matrix.selectSpace).toHaveBeenCalledWith(marketing.roomId)
  })

  it('goes back to all channels with null, not with an empty string', async () => {
    // The distinction matters: the context treats null as "no space chosen"
    // and anything else as a room ID it will try to look up.
    const { matrix, user } = renderWithMatrix(<WorkspaceSidebar />, {
      spaces: [engineering],
      selectedSpaceId: engineering.roomId,
    })

    await user.click(screen.getByTitle('All channels and the start page'))

    expect(matrix.selectSpace).toHaveBeenCalledWith(null)
  })

  it('names the account button for a screen reader, not with an initial', () => {
    // The visible label is the letter "A". Without the accessible name a
    // screen reader announces "A, button", which says nothing about what
    // pressing it does.
    renderWithMatrix(<WorkspaceSidebar />)

    expect(screen.getByRole('button', { name: 'Your account' })).toBeInTheDocument()
  })

  it('opens the account menu and reports that it is open', async () => {
    const { user } = renderWithMatrix(<WorkspaceSidebar />, {
      currentUserId: '@alice:example.org',
      displayName: 'Alice Allison',
    })
    const account = screen.getByRole('button', { name: 'Your account' })

    expect(account).toHaveAttribute('aria-expanded', 'false')
    await user.click(account)

    expect(account).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Alice Allison')).toBeInTheDocument()
    expect(screen.getByText('@alice:example.org')).toBeInTheDocument()
  })

  it('logs out from that menu', async () => {
    const { matrix, user } = renderWithMatrix(<WorkspaceSidebar />)

    await user.click(screen.getByRole('button', { name: 'Your account' }))
    await user.click(screen.getByRole('menuitem', { name: /log out/i }))

    expect(matrix.logout).toHaveBeenCalled()
  })

  it('closes the menu when the pointer goes elsewhere', async () => {
    const { user } = renderWithMatrix(<WorkspaceSidebar />)
    const account = screen.getByRole('button', { name: 'Your account' })

    await user.click(account)
    expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument()

    await user.click(document.body)

    await waitFor(() =>
      expect(screen.queryByRole('menuitem', { name: /log out/i })).not.toBeInTheDocument(),
    )
  })

  // The menu, as a menu. It used to be two buttons in a floating div, which a
  // screen reader read as two buttons that happened to be there — while the
  // avatar button already claimed `aria-haspopup="menu"`.
  describe('the account menu', () => {
    it('is a menu, and takes the focus when it opens', async () => {
      const { user } = renderWithMatrix(<WorkspaceSidebar />)

      await user.click(screen.getByRole('button', { name: 'Your account' }))

      expect(screen.getByRole('menu')).toBeInTheDocument()
      await waitFor(() =>
        expect(screen.getByRole('menuitem', { name: /profile settings/i })).toHaveFocus(),
      )
    })

    it('moves between items with the arrow keys, and wraps', async () => {
      const { user } = renderWithMatrix(<WorkspaceSidebar />)
      await user.click(screen.getByRole('button', { name: 'Your account' }))

      const profile = screen.getByRole('menuitem', { name: /profile settings/i })
      const logout = screen.getByRole('menuitem', { name: /log out/i })

      await user.keyboard('{ArrowDown}')
      expect(logout).toHaveFocus()

      await user.keyboard('{ArrowDown}')
      expect(profile).toHaveFocus()

      await user.keyboard('{ArrowUp}')
      expect(logout).toHaveFocus()
    })

    it('leaves one tab stop between the two items, not two', async () => {
      // The point of a roving tabindex. Every item but the current one is
      // taken out of the tab order, so the menu is one stop and the arrows
      // do the rest.
      const { user } = renderWithMatrix(<WorkspaceSidebar />)
      await user.click(screen.getByRole('button', { name: 'Your account' }))

      const items = screen.getAllByRole('menuitem')
      await waitFor(() =>
        expect(items.filter((item) => item.tabIndex === 0)).toHaveLength(1),
      )
    })

    it('closes on Escape and gives the focus back to the avatar', async () => {
      const { user } = renderWithMatrix(<WorkspaceSidebar />)
      const account = screen.getByRole('button', { name: 'Your account' })
      await user.click(account)

      await user.keyboard('{Escape}')

      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
      expect(account).toHaveFocus()
    })
  })

  it('does not offer the unbuilt "add workspace" button to the keyboard', () => {
    // It has no handler: adding a workspace is not implemented. A control
    // that takes a tab stop, announces itself and then does nothing is worse
    // than one that is plainly unavailable.
    renderWithMatrix(<WorkspaceSidebar />)

    expect(screen.getByRole('button', { name: /add workspace/i })).toBeDisabled()
  })

  it('falls back to the localpart when nobody has set a display name', async () => {
    const { user } = renderWithMatrix(<WorkspaceSidebar />, {
      currentUserId: '@bob:example.org',
      displayName: null,
    })

    await user.click(screen.getByRole('button', { name: 'Your account' }))

    expect(screen.getByText('bob')).toBeInTheDocument()
  })
})
