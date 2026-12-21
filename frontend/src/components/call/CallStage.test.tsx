// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import CallBar from './CallBar'
import { renderWithMatrix } from '../../test/matrix'
import type { CallParticipant } from '../../matrix/rtc'
import { mediaPresence } from '../../test/fakeCallMedia'

/**
 * The pictures in a call.
 *
 * What is worth proving here is the arithmetic of who gets a tile and who
 * does not, and that the element a tile makes is handed to the media half
 * and taken back again. What the picture looks like is the browser's job and
 * is checked where a browser is involved, in `e2e/specs/calls.spec.ts`.
 */

function participant(fields: Partial<CallParticipant> & { userId: string }): CallParticipant {
  return {
    memberId: `${fields.userId}:D`,
    deviceId: 'D',
    isSelf: false,
    joinedTs: 1000,
    ...fields,
  }
}

const onCamera = (userId: string, rest: Partial<CallParticipant> = {}): CallParticipant =>
  participant({
    userId,
    media: mediaPresence({ camera: true }),
    mediaIdentity: `${userId}:D`,
    ...rest,
  })

const inACall = {
  callRoomId: '!standup:example.org',
  currentRoomId: '!standup:example.org',
  rooms: [{ roomId: '!standup:example.org', name: 'standup', isSpace: false, memberCount: 3 }],
  callStatus: 'connected' as const,
  getRoomMembers: () => [
    { userId: '@alice:example.org', displayName: 'Alice' },
    { userId: '@bob:example.org', displayName: 'Bob' },
  ],
}

describe('the pictures in a call', () => {
  it('shows nothing at all while the call is sound only', () => {
    // An audio call has to look exactly as it did before video existed.
    // An empty black rectangle above the bar would be a cost paid by
    // everybody for a feature nobody in the call is using.
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [participant({ userId: '@alice:example.org', media: mediaPresence() })],
    })
    expect(screen.queryByRole('list', { name: 'Cameras' })).not.toBeInTheDocument()
  })

  it('gives a tile to the cameras that are on and to nobody else', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [
        onCamera('@alice:example.org'),
        participant({ userId: '@bob:example.org', media: mediaPresence({ speaking: true }) }),
      ],
    })
    const cameras = screen.getByRole('list', { name: 'Cameras' })
    expect(within(cameras).getAllByRole('listitem')).toHaveLength(1)
    expect(cameras).toHaveTextContent('Alice')
    expect(cameras).not.toHaveTextContent('Bob')
  })

  it('leaves out somebody the media server has not placed yet', () => {
    // Matrix says they joined and their camera is on; the media server has
    // not seen them, so there is no picture to ask for. A tile wired to
    // nothing would be a black rectangle that never fills.
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [
        participant({
          userId: '@alice:example.org',
          media: mediaPresence({ camera: true }),
          mediaIdentity: undefined,
        }),
      ],
    })
    expect(screen.queryByRole('list', { name: 'Cameras' })).not.toBeInTheDocument()
  })

  it('asks the media half for each picture, and gives it back on the way out', () => {
    const detach = vi.fn()
    const attachCallVideo = vi.fn().mockReturnValue(detach)
    const { unmount } = renderWithMatrix(<CallBar />, {
      ...inACall,
      attachCallVideo,
      callParticipants: [onCamera('@alice:example.org')],
    })

    expect(attachCallVideo).toHaveBeenCalledTimes(1)
    const [identity, source, element] = attachCallVideo.mock.calls[0]
    expect(identity).toBe('@alice:example.org:D')
    expect(source).toBe('camera')
    expect(element).toBeInstanceOf(HTMLVideoElement)

    // Without this a call that ends leaves the media library writing into an
    // element nobody will ever see again.
    unmount()
    expect(detach).toHaveBeenCalledTimes(1)
  })

  it('plays our own picture back silently', () => {
    // Our own microphone is already in the room we are sitting in. Playing it
    // back is an echo, and browsers refuse unmuted autoplay anyway.
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [onCamera('@alice:example.org', { isSelf: true })],
    })
    const video = screen.getByRole('list', { name: 'Cameras' }).querySelector('video')
    expect(video).toHaveProperty('muted', true)
  })

  it('says in words who has a camera on, for somebody who cannot see the tiles', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [onCamera('@alice:example.org')],
    })
    const people = screen.getByRole('list', { name: 'In this call' })
    expect(within(people).getByRole('listitem')).toHaveTextContent('camera on')
  })

  it('gives the stage to a shared screen, and puts the cameras beneath it', () => {
    // Whatever is on somebody's screen is what the call is about at that
    // moment. Leaving it the same size as a face would be the wrong way
    // round.
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [
        onCamera('@alice:example.org'),
        participant({
          userId: '@bob:example.org',
          media: mediaPresence({ sharing: true }),
          mediaIdentity: '@bob:example.org:D',
        }),
      ],
      attachCallVideo: vi.fn().mockReturnValue(() => {}),
    })

    expect(screen.getByText('Bob is showing their screen')).toBeInTheDocument()
    // Alice's camera is still there, in the strip rather than the grid.
    const others = screen.getByRole('list', { name: 'Other cameras' })
    expect(within(others).getAllByRole('listitem')).toHaveLength(1)
  })

  it('keeps everybody the same size while they all fit', () => {
    // Six is the limit. A meeting of equals should look like one, so nobody
    // is singled out until there is a reason to.
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => onCamera(`@${name}:example.org`))
    renderWithMatrix(<CallBar />, { ...inACall, callParticipants: six })

    expect(screen.getByRole('list', { name: 'Cameras' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Other cameras' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Cameras' })).getAllByRole('listitem')).toHaveLength(6)
  })

  it('singles out one person once there are more than fit', () => {
    const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name, index) =>
      onCamera(`@${name}:example.org`, {
        media: mediaPresence({ camera: true, speaking: index === 3 }),
        memberId: `@${name}:example.org:D`,
      }),
    )
    renderWithMatrix(<CallBar />, { ...inACall, callParticipants: seven })

    // The one talking is on the stage, and the other six are in the strip.
    const others = screen.getByRole('list', { name: 'Other cameras' })
    expect(within(others).getAllByRole('listitem')).toHaveLength(6)
    expect(within(others).queryByText('@d:example.org')).not.toBeInTheDocument()
  })

  it('asks for a screen as a screen, not as a camera', () => {
    const attachCallVideo = vi.fn().mockReturnValue(() => {})
    renderWithMatrix(<CallBar />, {
      ...inACall,
      attachCallVideo,
      callParticipants: [
        participant({
          userId: '@bob:example.org',
          media: mediaPresence({ sharing: true }),
          mediaIdentity: '@bob:example.org:D',
        }),
      ],
    })
    expect(attachCallVideo).toHaveBeenCalledWith(
      '@bob:example.org:D',
      'screen',
      expect.any(HTMLVideoElement),
    )
  })
})
