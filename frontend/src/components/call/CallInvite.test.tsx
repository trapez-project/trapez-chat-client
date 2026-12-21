// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CallInvite from './CallInvite'
import { renderWithMatrix } from '../../test/matrix'
import type { IncomingCall } from '../../matrix/rtc'

/**
 * The panel that says somebody is calling.
 *
 * What is worth proving: that it stays out of the way when nothing is
 * ringing, that it says who is calling and from where in words rather than
 * in colour alone, and that both answers reach the hook. A person who
 * cannot see the panel must still be told a call is coming, which is why the
 * announcement is tested and not just the text.
 */

const room = {
  roomId: '!standup:example.org',
  name: 'standup',
  isSpace: false,
  memberCount: 3,
}

const ring: IncomingCall = {
  roomId: '!standup:example.org',
  notificationId: '$ring',
  callerId: '@alice:example.org',
  expiresAt: Date.now() + 60_000,
  intent: 'm.audio',
}

const ringing = {
  incomingCall: ring,
  rooms: [room],
  getRoomMembers: () => [{ userId: '@alice:example.org', displayName: 'Alice' }],
}

describe('a call ringing', () => {
  it('is not there when nothing is ringing', () => {
    const { container } = renderWithMatrix(<CallInvite />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says who is calling and which channel from', () => {
    renderWithMatrix(<CallInvite />, ringing)
    expect(
      screen.getByRole('status'),
    ).toHaveTextContent('Alice is starting a call in standup')
  })

  it('says so out loud, not only in colour', () => {
    // Without the live region the panel appears and disappears in silence,
    // and somebody using a screen reader learns about the call afterwards.
    renderWithMatrix(<CallInvite />, ringing)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('calls a video call a video call', () => {
    renderWithMatrix(<CallInvite />, {
      ...ringing,
      incomingCall: { ...ring, intent: 'm.video' },
    })
    expect(screen.getByRole('status')).toHaveTextContent('video call')
  })

  it('falls back to the plain user id when the name is not known yet', () => {
    // A person who has just been invited may not be in the member list. An
    // id is ugly; "somebody" would be worse.
    renderWithMatrix(<CallInvite />, { ...ringing, getRoomMembers: () => [] })
    expect(screen.getByRole('status')).toHaveTextContent('@alice:example.org')
  })

  it('answers', async () => {
    const answerCall = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallInvite />, { ...ringing, answerCall })
    await userEvent.click(screen.getByRole('button', { name: 'Answer' }))
    expect(answerCall).toHaveBeenCalled()
  })

  it('declines', async () => {
    const declineCall = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallInvite />, { ...ringing, declineCall })
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(declineCall).toHaveBeenCalled()
  })
})
