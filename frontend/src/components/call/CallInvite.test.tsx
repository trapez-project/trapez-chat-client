// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CallInvite from './CallInvite'
import { renderWithMatrix } from '../../test/matrix'
import { activateLanguage } from '../../i18n/activate'
import type { IncomingCall } from '../../matrix/rtc'
import { useIncomingCallAlert } from '../../hooks/useIncomingCallAlert'

// The sound and the system notification are the hook's business and are
// tested there. What belongs here is the decision this panel makes: what it
// hands the hook, and when it hands it nothing.
vi.mock('../../hooks/useIncomingCallAlert', () => ({
  useIncomingCallAlert: vi.fn(() => ({ soundNeedsTap: false })),
}))
const alerted = vi.mocked(useIncomingCallAlert)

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

  it('puts the focus in the conversation on declining, as the panel and its button go', async () => {
    const conversation = document.createElement('main')
    conversation.id = 'main-content'
    conversation.tabIndex = -1
    document.body.append(conversation)
    try {
      renderWithMatrix(<CallInvite />, ringing)
      await userEvent.click(screen.getByRole('button', { name: 'Decline' }))
      expect(conversation).toHaveFocus()
    } finally {
      conversation.remove()
    }
  })
})

describe('making a call noticeable', () => {
  beforeEach(() => alerted.mockClear())

  it('asks for a ring, naming the caller rather than their address', () => {
    renderWithMatrix(<CallInvite />, ringing)
    expect(alerted).toHaveBeenLastCalledWith({
      key: '$ring',
      callerName: 'Alice',
      roomName: 'standup',
      video: false,
      direct: false,
    })
  })

  it('says a camera is expected when one is', () => {
    renderWithMatrix(<CallInvite />, {
      ...ringing,
      incomingCall: { ...ring, intent: 'm.video' },
    })
    expect(alerted).toHaveBeenLastCalledWith(expect.objectContaining({ video: true }))
  })

  it('rings quietly from a muted channel, but still shows the call', () => {
    // Muting says "stop interrupting me", not "hide calls from me". A call
    // that was hidden outright could not be answered at all.
    renderWithMatrix(<CallInvite />, {
      ...ringing,
      mutedRoomIds: ['!standup:example.org'],
    })
    expect(alerted).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('status')).toHaveTextContent('Alice is starting a call in standup')
  })

  it('asks for nothing while no call is ringing', () => {
    renderWithMatrix(<CallInvite />)
    expect(alerted).toHaveBeenLastCalledWith(null)
  })
})

describe('a ring the browser will not let be heard', () => {
  beforeEach(() => alerted.mockReturnValue({ soundNeedsTap: false }))

  it('says that it is ringing silently and how to hear it', () => {
    // A phone that rings silently and a phone that cannot ring look the same
    // without this line — to the person holding it, and to the person trying
    // to find out why.
    alerted.mockReturnValue({ soundNeedsTap: true })
    renderWithMatrix(<CallInvite />, ringing)
    expect(screen.getByText('Ringing silently: tap anywhere to hear it')).toBeInTheDocument()
  })

  it('says nothing about sound when the ring can be heard', () => {
    renderWithMatrix(<CallInvite />, ringing)
    expect(screen.queryByText(/Ringing silently/)).not.toBeInTheDocument()
  })
})

describe('a call from a conversation between two people', () => {
  // Such a conversation is named after the other person, so "in" its name
  // would read "Alice is starting a call in Alice".
  const direct = {
    ...ringing,
    rooms: [],
    dmRooms: [{ ...room, name: 'Alice', memberCount: 2 }],
  }

  beforeEach(() => alerted.mockClear())

  it('says the call is for you, not where it is', () => {
    renderWithMatrix(<CallInvite />, direct)
    expect(screen.getByRole('status')).toHaveTextContent('Alice is starting a call with you')
    expect(alerted).toHaveBeenLastCalledWith(expect.objectContaining({ direct: true }))
  })

  it('still names the place in a group conversation', () => {
    renderWithMatrix(<CallInvite />, {
      ...direct,
      dmRooms: [{ ...room, name: 'Alice, Bo', memberCount: 3, isGroupDm: true }],
    })
    expect(screen.getByRole('status')).toHaveTextContent('Alice is starting a call in Alice, Bo')
  })
})

describe('a call ringing, in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('says who is calling and offers the answers in German', async () => {
    await activateLanguage('de', document.documentElement)
    renderWithMatrix(<CallInvite />, { ...ringing, incomingCall: { ...ring, intent: 'm.video' } })
    expect(screen.getByRole('region', { name: 'Eingehender Anruf' })).toHaveTextContent(
      'Alice beginnt einen Videoanruf in standup',
    )
    expect(screen.getByRole('button', { name: 'Annehmen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ablehnen' })).toBeInTheDocument()
  })

  it('says "dich" where the person asked to be spoken to informally', async () => {
    await activateLanguage('de-x-informal', document.documentElement)
    renderWithMatrix(<CallInvite />, {
      ...ringing,
      rooms: [],
      dmRooms: [{ ...room, name: 'Alice', memberCount: 2 }],
    })
    expect(screen.getByRole('status')).toHaveTextContent('Alice beginnt einen Anruf mit dir')
  })
})
