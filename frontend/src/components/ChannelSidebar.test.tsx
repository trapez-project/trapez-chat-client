// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ChannelSidebar from './ChannelSidebar'
import CommandPalette from './CommandPalette'
import PaletteProvider from '../palette/PaletteProvider'
import { Ctx } from '../context/matrixContextValue'
import { WithI18n, fakeMatrix, renderWithMatrix } from '../test/matrix'

describe('ChannelSidebar', () => {
  it('says whose server an invitation comes from, without the Matrix punctuation', () => {
    // Invitations from this server are joined as they arrive, so every one
    // listed here comes from elsewhere, and the server is the part of the
    // sender that says who they are.
    renderWithMatrix(<ChannelSidebar />, {
      currentUserId: '@anna:example.org',
      federatedInvites: [
        { roomId: '!r:partner.example', roomName: 'Joint project', inviterId: '@bob:partner.example', isDirect: false },
      ],
    })

    expect(screen.getByText('from bob on partner.example')).toBeInTheDocument()
    expect(screen.queryByText(/@bob:partner\.example/)).not.toBeInTheDocument()
  })

  describe('the name at the top', () => {
    it('is the way back to the start page', async () => {
      const onRoomSelect = vi.fn()
      const { matrix, user } = renderWithMatrix(<ChannelSidebar onRoomSelect={onRoomSelect} />, {
        currentRoomId: '!general:example.org',
      })

      // The visible name is part of the spoken one (WCAG 2.5.3).
      await user.click(screen.getByRole('button', { name: 'Trapez, start page' }))
      expect(matrix.selectRoom).toHaveBeenCalledWith(null)
      // On a phone that shows the conversation area, where the start page is.
      expect(onRoomSelect).toHaveBeenCalled()
    })

    it('has search beside it, inside the navigation, and no bell', () => {
      renderWithMatrix(<ChannelSidebar />)
      const nav = screen.getByRole('navigation', { name: 'Channels and conversations' })
      expect(nav).toContainElement(screen.getByRole('button', { name: 'Search messages' }))
      // The notifications are in the profile dialog, and muting is the bell
      // beside a conversation's name.
      expect(screen.queryByRole('button', { name: /^Notifications/ })).toBeNull()
    })
  })

  describe('muted conversations', () => {
    const general = { roomId: '!general:example.org', name: 'general', isSpace: false, memberCount: 3 }
    const release = { roomId: '!release:example.org', name: 'release', isSpace: false, memberCount: 3 }
    const bob = { roomId: '!bob:example.org', name: 'Bob', isSpace: false, memberCount: 2, dmPeerUserId: '@bob:example.org' }

    it('says which are muted, in words as well as with the struck-through bell', () => {
      renderWithMatrix(<ChannelSidebar />, {
        rooms: [general, release],
        dmRooms: [bob],
        mutedRoomIds: [general.roomId, bob.roomId],
        unreadCountFor: vi.fn((roomId: string) => (roomId === general.roomId ? 3 : 0)),
      })

      expect(screen.getByRole('button', { name: 'general, muted, 3 unread messages' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Bob, Offline, muted' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'release' })).toBeInTheDocument()
      // The picture is beside the name, and only beside the muted one.
      expect(screen.getByRole('button', { name: /^general/ }).querySelector('svg')).not.toBeNull()
      expect(screen.getByRole('button', { name: 'release' }).querySelector('svg')).toBeNull()
    })
  })

  describe('the note to oneself', () => {
    const self = { roomId: '!me:example.org', name: 'Note to self', isSpace: false, memberCount: 1, isSelf: true, dmPeerUserId: '@alice:example.org' }
    const bob = { roomId: '!bob:example.org', name: 'Bob', isSpace: false, memberCount: 2, dmPeerUserId: '@bob:example.org' }

    it('is offered before it exists, above the people, and made when opened', async () => {
      const { matrix, user } = renderWithMatrix(<ChannelSidebar />, { dmRooms: [bob] })
      const entry = screen.getByRole('button', { name: 'Note to self' })
      expect(entry.compareDocumentPosition(screen.getByRole('button', { name: /^Bob/ }))
        & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      await user.click(entry)
      expect(matrix.openSelfRoom).toHaveBeenCalledOnce()
    })

    it('is one entry once it exists, with no presence of oneself and nothing to hide it with', async () => {
      const { matrix, user } = renderWithMatrix(<ChannelSidebar />, {
        dmRooms: [self, bob], currentRoomId: self.roomId,
      })
      // Exactly this name: not "Note to self, Online".
      const entry = screen.getByRole('button', { name: 'Note to self' })
      expect(entry).toHaveAttribute('aria-current', 'true')
      expect(screen.queryByRole('button', { name: /Hide conversation Note to self/ })).toBeNull()

      await user.click(entry)
      expect(matrix.selectRoom).toHaveBeenCalledWith(self.roomId)
      expect(matrix.openSelfRoom).not.toHaveBeenCalled()
    })

    it('counts the reminders that have come, and not while it is open', () => {
      const unreadCountFor = (roomId: string) => (roomId === self.roomId ? 2 : 0)
      const closed = renderWithMatrix(<ChannelSidebar />, { dmRooms: [self], unreadCountFor })
      expect(screen.getByRole('button', { name: 'Note to self, 2 unread messages' })).toBeInTheDocument()
      closed.unmount()
      renderWithMatrix(<ChannelSidebar />, { dmRooms: [self], currentRoomId: self.roomId, unreadCountFor })
      expect(screen.getByRole('button', { name: 'Note to self' })).toBeInTheDocument()
    })

    it('waits for the first sync, before which an existing one is not known', () => {
      renderWithMatrix(<ChannelSidebar />, { synced: false })
      expect(screen.queryByRole('button', { name: 'Note to self' })).toBeNull()
    })

    it('says so when it could not be opened', async () => {
      const { user } = renderWithMatrix(<ChannelSidebar />, {
        openSelfRoom: vi.fn().mockRejectedValue(new Error('Encryption did not start in this browser.')),
      })
      await user.click(screen.getByRole('button', { name: 'Note to self' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Encryption did not start')
    })
  })

  describe('the notification settings', () => {
    it('are found in quick access by their old name, and open in the profile dialog', async () => {
      const matrix = fakeMatrix()
      render(
        <Ctx.Provider value={matrix}>
          <PaletteProvider>
            <ChannelSidebar />
            <CommandPalette />
          </PaletteProvider>
        </Ctx.Provider>,
        { wrapper: WithI18n },
      )
      const user = userEvent.setup()

      await user.keyboard('{Control>}k{/Control}')
      await user.keyboard('notification')
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Notification settings/ }))

      const dialog = await screen.findByRole('dialog', { name: 'Profile Settings' })
      expect(within(dialog).getByRole('heading', { name: 'Desktop notifications' })).toBeInTheDocument()
      // Straight to them, rather than to the name field at the top.
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: 'Notify me about every message' })).toHaveFocus(),
      )
    })
  })

  describe('unread messages', () => {
    const general = { roomId: '!general:example.org', name: 'general', isSpace: false, memberCount: 3 }
    const release = { roomId: '!release:example.org', name: 'release', isSpace: false, memberCount: 3 }
    const bob = { roomId: '!bob:example.org', name: 'Bob', isSpace: false, memberCount: 2, dmPeerUserId: '@bob:example.org' }
    const counts: Record<string, number> = { [general.roomId]: 3, [release.roomId]: 0, [bob.roomId]: 1 }

    function renderList(currentRoomId: string | null = null) {
      renderWithMatrix(<ChannelSidebar />, {
        rooms: [general, release],
        dmRooms: [bob],
        currentRoomId,
        unreadCountFor: vi.fn((roomId: string) => counts[roomId] ?? 0),
      })
    }

    it('counts them beside the name, and says so in words to a screen reader', () => {
      renderList()
      const channel = screen.getByRole('button', { name: 'general, 3 unread messages' })
      expect(channel).toHaveTextContent('3')
      expect(screen.getByRole('button', { name: 'Bob, Offline, 1 unread message' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'release' })).toBeInTheDocument()
    })

    it('leaves the count off the conversation that is open, which is being read', () => {
      renderList(general.roomId)
      expect(screen.getByRole('button', { name: 'general' })).toBeInTheDocument()
    })
  })
})
