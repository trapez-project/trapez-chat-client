// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CallBar from './CallBar'
import { renderWithMatrix } from '../../test/matrix'
import { activateLanguage } from '../../i18n/activate'
import type { CallParticipant } from '../../matrix/rtc'
import { mediaPresence } from '../../test/fakeCallMedia'
import { Ctx } from '../../context/matrixContextValue'

/**
 * The bar that stands above everything while a call is running.
 *
 * The things worth proving here are the ones a person would otherwise find
 * out the hard way: that it is not there when there is no call, that it says
 * who is in it and what they are doing in a form a screen reader can read,
 * and that it offers a way back to the channel the call is in when you have
 * wandered off somewhere else.
 */

const room = {
  roomId: '!standup:example.org',
  name: 'standup',
  isSpace: false,
  memberCount: 3,
}

function participant(fields: Partial<CallParticipant> & { userId: string }): CallParticipant {
  return {
    memberId: `${fields.userId}:D`,
    deviceId: 'D',
    isSelf: false,
    joinedTs: 1000,
    ...fields,
  }
}

const inACall = {
  callRoomId: '!standup:example.org',
  currentRoomId: '!standup:example.org',
  rooms: [room],
  callStatus: 'connected' as const,
  getRoomMembers: () => [
    { userId: '@alice:example.org', displayName: 'Alice' },
    { userId: '@bob:example.org', displayName: 'Bob' },
  ],
}

/** Whether this browser offers `getDisplayMedia`: an iPhone does not. */
function browserCanShowScreens(yes: boolean): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: yes ? { getDisplayMedia: () => Promise.reject(new Error('not in a test')) } : {},
    configurable: true,
  })
}

describe('the call bar', () => {
  it('is not there when no call is running', () => {
    const { container } = renderWithMatrix(<CallBar />)
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the reason a call could not start on screen, and lets it be put away', async () => {
    // Found on the test instance: the join failed after fifteen seconds, the
    // bar disappeared with its reason in it, and it looked like being thrown
    // out of the call. The reason has to outlive the bar.
    const dismissCallProblem = vi.fn()
    renderWithMatrix(<CallBar />, {
      callProblem: 'connection',
      dismissCallProblem,
    })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The call could not start. The media server could not be reached from this device',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(dismissCallProblem).toHaveBeenCalledTimes(1)
  })

  it('names the channel the call is in', () => {
    renderWithMatrix(<CallBar />, inACall)
    expect(screen.getByRole('region', { name: 'Call' })).toHaveTextContent('standup')
  })

  it('offers the way back when the call is in another channel', async () => {
    // A call outlives the channel it started in. Somebody who walked off to
    // look something up needs one press to get back, not a hunt through the
    // sidebar.
    const selectRoom = vi.fn()
    renderWithMatrix(<CallBar />, {
      ...inACall,
      currentRoomId: '!somewhere-else:example.org',
      selectRoom,
    })
    await userEvent.click(screen.getByRole('button', { name: 'standup' }))
    expect(selectRoom).toHaveBeenCalledWith('!standup:example.org')
  })

  it('does not offer a way back to the channel already on screen', () => {
    renderWithMatrix(<CallBar />, inACall)
    expect(screen.queryByRole('button', { name: 'standup' })).not.toBeInTheDocument()
  })

  it('names everyone in the call and says what they are doing', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [
        participant({ userId: '@alice:example.org', isSelf: true, media: mediaPresence({ speaking: true }) }),
        participant({ userId: '@bob:example.org', media: mediaPresence({ muted: true }) }),
      ],
    })
    const people = screen.getAllByRole('listitem')
    expect(people).toHaveLength(2)
    expect(people[0]).toHaveTextContent('Alice')
    expect(people[0]).toHaveTextContent('(you)')
    expect(people[0]).toHaveTextContent('speaking')
    expect(people[1]).toHaveTextContent('Bob')
    expect(people[1]).toHaveTextContent('muted')
  })

  it('says a call is end-to-end encrypted only while it is, for everybody', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callEncryption: 'everybody',
      callParticipants: [participant({ userId: '@bob:example.org', media: mediaPresence() })],
    })
    expect(screen.getByText('End-to-end encrypted')).toBeInTheDocument()
    expect(screen.queryByText('Not end-to-end encrypted for everybody')).not.toBeInTheDocument()
    expect(screen.getByRole('listitem')).not.toHaveTextContent('not encrypted')
  })

  it('says so when somebody in an encrypted call sends unencrypted, and marks them', () => {
    // Another client in the same channel that does not encrypt: the media
    // server can hear that person, so the bar must not claim the call is
    // private.
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callEncryption: 'not-everybody',
      callParticipants: [
        participant({ userId: '@alice:example.org', isSelf: true, media: mediaPresence() }),
        participant({ userId: '@bob:example.org', media: mediaPresence({ encrypted: false }) }),
      ],
    })
    expect(screen.getByText('Not end-to-end encrypted for everybody')).toBeInTheDocument()
    expect(screen.queryByText('End-to-end encrypted')).not.toBeInTheDocument()
    const [alice, bob] = screen.getAllByRole('listitem')
    expect(alice).not.toHaveTextContent('not encrypted')
    expect(bob).toHaveTextContent('not encrypted')
  })

  it('says nothing about encryption in a channel that is not encrypted', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callEncryption: 'none',
      callParticipants: [participant({ userId: '@bob:example.org', media: mediaPresence({ encrypted: false }) })],
    })
    expect(screen.queryByText(/encrypted/)).not.toBeInTheDocument()
  })

  it('says a member is still joining rather than guessing they are muted', () => {
    // Matrix knows they joined before the media server has seen them. Drawing
    // that as "muted" would be a statement we cannot make.
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [participant({ userId: '@bob:example.org' })],
    })
    expect(screen.getByRole('listitem')).toHaveTextContent('joining')
  })

  it('names somebody it has no name for by their sign-in name and their server', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [participant({ userId: '@carol:elsewhere.org' })],
    })
    expect(screen.getByRole('listitem')).toHaveTextContent('carol on elsewhere.org')
    expect(screen.getByRole('listitem')).not.toHaveTextContent('@carol:elsewhere.org')
  })

  it('turns the microphone off when asked', async () => {
    const toggleMute = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallBar />, { ...inACall, toggleMute })
    const button = screen.getByRole('button', { name: 'Mute' })
    // The words say the state, so there is no pressed state on top of them.
    expect(button).not.toHaveAttribute('aria-pressed')
    await userEvent.click(button)
    expect(toggleMute).toHaveBeenCalledTimes(1)
  })

  it('says it is muted in a way that is not only a picture of a crossed-out microphone', () => {
    renderWithMatrix(<CallBar />, { ...inACall, callMuted: true })
    expect(screen.getByRole('button', { name: 'Unmute' })).not.toHaveAttribute('aria-pressed')
  })

  it('offers a microphone to choose only when there is more than one', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callMicrophones: [{ deviceId: 'a', label: 'Headset' }],
    })
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('lets the person pick between the microphones there are', async () => {
    const selectMicrophone = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallBar />, {
      ...inACall,
      selectMicrophone,
      callMicrophones: [
        { deviceId: 'a', label: 'Headset' },
        { deviceId: 'b', label: 'Built-in' },
      ],
    })
    // Behind one button, with the camera: a choice made once a call.
    const devices = screen.getByRole('button', { name: 'Microphone and camera' })
    expect(devices).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(devices)
    expect(devices).toHaveAttribute('aria-expanded', 'true')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Microphone' }), 'b')
    expect(selectMicrophone).toHaveBeenCalledWith('b')

    // Escape puts it away and hands the focus back to its button.
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('combobox', { name: 'Microphone' })).not.toBeInTheDocument()
    expect(devices).toHaveFocus()
  })

  it('offers no device button when there is nothing to choose', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callMicrophones: [{ deviceId: 'a', label: 'Headset' }],
      callCameras: [{ deviceId: 'one', label: 'Built-in' }],
    })
    expect(screen.queryByRole('button', { name: 'Microphone and camera' })).not.toBeInTheDocument()
  })

  it('offers to let the sound through when the browser is holding it back', async () => {
    // Safari in particular will not play a call's audio on the strength of
    // the button that joined it. Without this the call runs in silence and
    // nothing says why.
    const startCallAudio = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallBar />, { ...inACall, callAudioBlocked: true, startCallAudio })
    await userEvent.click(screen.getByRole('button', { name: 'Let the sound through' }))
    expect(startCallAudio).toHaveBeenCalledTimes(1)
  })

  it('keeps quiet about the sound when the browser is playing it', () => {
    renderWithMatrix(<CallBar />, inACall)
    expect(screen.queryByRole('button', { name: /sound/i })).not.toBeInTheDocument()
  })

  it('puts a problem where a screen reader will say it', () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callProblem: 'no-microphone',
    })
    expect(screen.getByRole('alert')).toHaveTextContent('No microphone was available.')
  })

  it('announces the state of the connection rather than only drawing it', () => {
    renderWithMatrix(<CallBar />, { ...inACall, callStatus: 'reconnecting' })
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting…')
  })

  it('leaves the call when asked', async () => {
    const leaveCall = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallBar />, { ...inACall, leaveCall })
    const bar = screen.getByRole('region', { name: 'Call' })
    await userEvent.click(within(bar).getByRole('button', { name: 'Leave' }))
    expect(leaveCall).toHaveBeenCalledTimes(1)
  })

  it('offers the camera, and says which way it is pointing', async () => {
    const toggleCamera = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallBar />, { ...inACall, toggleCamera })

    const button = screen.getByRole('button', { name: 'Turn camera on' })
    expect(button).not.toHaveAttribute('aria-pressed')
    await userEvent.click(button)
    expect(toggleCamera).toHaveBeenCalledTimes(1)
  })

  it('says the camera is on once it is', () => {
    renderWithMatrix(<CallBar />, { ...inACall, callCameraOn: true })
    expect(screen.getByRole('button', { name: 'Turn camera off' })).not.toHaveAttribute('aria-pressed')
  })

  it('offers the blur only where the browser can do it', () => {
    renderWithMatrix(<CallBar />, inACall)
    expect(screen.queryByRole('button', { name: 'Blur background' })).not.toBeInTheDocument()
  })

  it('offers the blur as a switch, which says whether it is on, camera or not', async () => {
    const toggleBlur = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallBar />, { ...inACall, callBlurAvailable: true, toggleBlur })
    const blur = screen.getByRole('button', { name: 'Blur background' })
    expect(blur).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(blur)
    expect(toggleBlur).toHaveBeenCalledTimes(1)
  })

  it('shows the blur as on while it is, with the camera off as well', () => {
    renderWithMatrix(<CallBar />, { ...inACall, callBlurAvailable: true, callBlurred: true })
    expect(screen.getByRole('button', { name: 'Blur background' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says while the blur is being prepared', () => {
    renderWithMatrix(<CallBar />, { ...inACall, callBlurAvailable: true, callBlurStarting: true })
    expect(screen.getByText('Preparing the blur…')).toHaveAttribute('aria-live', 'polite')
  })

  it('says where the blur went on a device found too slow, and offers to try again', async () => {
    const retryBlur = vi.fn()
    renderWithMatrix(<CallBar />, { ...inACall, callBlurTooSlow: true, retryBlur })
    expect(screen.queryByRole('button', { name: 'Blur background' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Blur too slow here: try again' }))
    expect(retryBlur).toHaveBeenCalledTimes(1)
  })

  it('offers a choice of camera only when there is a choice to make', async () => {
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callCameras: [{ deviceId: 'one', label: 'Built-in' }],
    })
    expect(screen.queryByLabelText('Camera')).not.toBeInTheDocument()

    const selectCamera = vi.fn().mockResolvedValue(undefined)
    const { unmount } = renderWithMatrix(<CallBar />, {
      ...inACall,
      selectCamera,
      callCameras: [
        { deviceId: 'one', label: 'Built-in' },
        { deviceId: 'two', label: 'The good one' },
      ],
    })
    await userEvent.click(screen.getByRole('button', { name: 'Microphone and camera' }))
    await userEvent.selectOptions(screen.getByLabelText('Camera'), 'two')
    expect(selectCamera).toHaveBeenCalledWith('two')
    unmount()
  })

  it('offers the screen, and says when it is being shown', async () => {
    browserCanShowScreens(true)
    const toggleScreenShare = vi.fn().mockResolvedValue(undefined)
    const { unmount } = renderWithMatrix(<CallBar />, { ...inACall, toggleScreenShare })

    const button = screen.getByRole('button', { name: 'Share screen' })
    expect(button).not.toHaveAttribute('aria-pressed')
    await userEvent.click(button)
    expect(toggleScreenShare).toHaveBeenCalledTimes(1)
    unmount()

    renderWithMatrix(<CallBar />, { ...inACall, callSharingScreen: true })
    expect(screen.getByRole('button', { name: 'Stop sharing' })).not.toHaveAttribute('aria-pressed')
  })

  it('does not offer the screen where the browser cannot show one', () => {
    // An iPhone: Safari on iOS has no getDisplayMedia, and the button could
    // only fail.
    browserCanShowScreens(false)
    renderWithMatrix(<CallBar />, inACall)
    expect(screen.queryByRole('button', { name: 'Share screen' })).not.toBeInTheDocument()
  })

  it('says in words who is showing a screen', () => {
    // The stage shows it, which is no use to somebody who cannot see it.
    renderWithMatrix(<CallBar />, {
      ...inACall,
      callParticipants: [
        participant({
          userId: '@bob:example.org',
          media: mediaPresence({ sharing: true }),
          mediaIdentity: '@bob:example.org:D',
        }),
      ],
    })
    expect(screen.getByRole('list', { name: 'In this call' })).toHaveTextContent(
      'showing their screen',
    )
  })
})

describe('the call on a phone', () => {
  const onCamera = participant({
    userId: '@bob:example.org',
    media: mediaPresence({ camera: true }),
    mediaIdentity: '@bob:example.org:D',
  })

  it('takes the whole screen, with every button on it and a way back to the conversation', async () => {
    browserCanShowScreens(true)
    const onMinimize = vi.fn()
    renderWithMatrix(<CallBar compact onMinimize={onMinimize} />, { ...inACall, callParticipants: [onCamera] })
    const call = screen.getByRole('region', { name: 'Call' })
    expect(call).toHaveClass('fixed', 'inset-0')
    for (const name of ['Mute', 'Turn camera on', 'Share screen', 'Leave']) {
      expect(within(call).getByRole('button', { name })).toBeInTheDocument()
    }
    expect(within(call).getByRole('list', { name: 'In this call' })).toHaveTextContent('Bob')
    await userEvent.click(within(call).getByRole('button', { name: 'Back to the conversation' }))
    expect(onMinimize).toHaveBeenCalledTimes(1)
  })

  it('is made small by Escape, as anything else covering the page is closed', async () => {
    const onMinimize = vi.fn()
    renderWithMatrix(<CallBar compact onMinimize={onMinimize} />, inACall)
    within(screen.getByRole('region', { name: 'Call' })).getByRole('button', { name: 'Mute' }).focus()
    await userEvent.keyboard('{Escape}')
    expect(onMinimize).toHaveBeenCalledTimes(1)
  })

  it('made small, is one line with the microphone, the way back, and Leave', async () => {
    const onExpand = vi.fn()
    renderWithMatrix(<CallBar compact minimized onExpand={onExpand} />, { ...inACall, callParticipants: [onCamera] })
    const call = screen.getByRole('region', { name: 'Call' })
    expect(call).not.toHaveClass('fixed')
    expect(within(call).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'Mute',
      'Show the call',
      'Leave',
    ])
    // Still says whether it is connected.
    expect(within(call).getByRole('status')).toHaveTextContent('Connected')
    await userEvent.click(within(call).getByRole('button', { name: 'Show the call' }))
    expect(onExpand).toHaveBeenCalledTimes(1)
  })

  it('keeps the place for the other people’s sound the same element in every shape', () => {
    // Audio elements are put there by the media library, not by React. A new
    // element on making the call small would silence everybody.
    const setCallAudioContainer = vi.fn()
    const { rerender, matrix } = renderWithMatrix(<CallBar compact />, { ...inACall, setCallAudioContainer })
    const last = () => setCallAudioContainer.mock.calls[setCallAudioContainer.mock.calls.length - 1]?.[0]
    const first = last()
    rerender(
      <Ctx.Provider value={matrix}>
        <CallBar compact minimized />
      </Ctx.Provider>,
    )
    expect(setCallAudioContainer.mock.calls.filter(([element]) => element === null)).toEqual([])
    expect(last()).toBe(first)
  })
})

describe('the call bar in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('names its buttons and its state in German', async () => {
    await activateLanguage('de', document.documentElement)
    renderWithMatrix(<CallBar />, { ...inACall, callStatus: 'connected' })
    expect(screen.getByRole('region', { name: 'Anruf' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Stummschalten/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Verlassen/ })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Verbunden')
  })

  it('says what went wrong in the language the page is in now', async () => {
    // The hook keeps the code, so the sentence follows a change of language
    // made while the problem is on screen.
    renderWithMatrix(<CallBar />, { callProblem: 'no-microphone' })
    expect(screen.getByRole('alert')).toHaveTextContent('No microphone was available.')
    await act(() => activateLanguage('de', document.documentElement))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Der Anruf konnte nicht beginnen. Es war kein Mikrofon verfügbar.',
    )
  })
})
