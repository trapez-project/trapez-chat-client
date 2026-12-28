// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ChannelSidebar from './ChannelSidebar'
import { renderWithMatrix } from '../test/matrix'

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

    it('has search and the bell beside it, inside the navigation', () => {
      renderWithMatrix(<ChannelSidebar />)
      const nav = screen.getByRole('navigation', { name: 'Channels and conversations' })
      expect(nav).toContainElement(screen.getByRole('button', { name: 'Search messages' }))
      expect(nav).toContainElement(screen.getByRole('button', { name: /^Notifications, / }))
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
