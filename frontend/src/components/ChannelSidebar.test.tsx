// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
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
})
