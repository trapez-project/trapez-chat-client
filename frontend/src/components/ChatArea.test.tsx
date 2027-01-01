// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChatArea from './ChatArea'
import CommandPalette from './CommandPalette'
import PaletteProvider from '../palette/PaletteProvider'
import { WithI18n, aMessage, aRoom, fakeMatrix, renderWithMatrix } from '../test/matrix'
import { Ctx } from '../context/matrixContextValue'
import { WithReadAloud, fakeReadAloud } from '../test/readAloud'
import { DEFAULT_SETTINGS } from '../a11y/readAloud'

/**
 * The conversation area, as far as history and unread state go.
 *
 * Scroll positions cannot be tested here — jsdom lays nothing out, so every
 * height is zero — and the arithmetic that depends on them lives in
 * `utils/scroll.ts`, which is tested on its own. What is tested here is the
 * part that is about the screen: which controls exist when, what they are
 * called, and which of the context's actions they reach.
 */

beforeAll(() => {
  // jsdom has no layout and therefore no scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn()
})

const room = aRoom({ name: 'general' })

// From somebody else — `aMessage` is Alice by default, and the signed-in
// person in these tests is Bob. A message of your own counts as read, which
// is right and would make every test below assert nothing.
const three = [
  aMessage({ eventId: '$a', body: 'first', timestamp: 1_000 }),
  aMessage({ eventId: '$b', body: 'second', timestamp: 2_000 }),
  aMessage({ eventId: '$c', body: 'third', timestamp: 3_000 }),
]

const inGeneral = { rooms: [room], currentRoomId: room.roomId, messages: three }

describe('ChatArea — older messages', () => {
  it('offers to load the page before this one when there is one', async () => {
    const { user, matrix } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      canLoadOlder: true,
    })

    await user.click(screen.getByRole('button', { name: 'Load earlier messages' }))

    expect(matrix.loadOlder).toHaveBeenCalled()
  })

  it('offers a way straight to the start of the conversation', async () => {
    // Not the same thing as the button above. A channel that has been
    // running a year is a lot of wheel.
    const { user, matrix } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      canLoadOlder: true,
    })

    await user.click(screen.getByRole('button', { name: 'Go to the beginning' }))

    expect(matrix.loadToStart).toHaveBeenCalled()
  })

  it('says so when there is nothing older, rather than offering a button that does nothing', () => {
    renderWithMatrix(<ChatArea />, { ...inGeneral, canLoadOlder: false })

    expect(screen.getByText('This is the beginning of the conversation.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Load earlier messages' })).toBeNull()
  })

  it('says a page is on its way while it is', () => {
    renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      canLoadOlder: true,
      loadingOlder: true,
    })

    expect(screen.getByText('Loading earlier messages…').getAttribute('role')).toBe('status')
    // And does not accept a second fetch on top of the first. The buttons
    // stay where they are rather than vanishing: a control that disappears
    // from under the pointer sends the click to whatever takes its place.
    expect(screen.getByRole('button', { name: 'Load earlier messages' })).toHaveProperty(
      'disabled',
      true,
    )
  })

  it('takes a press on the beginning while a page is on its way, once', async () => {
    // Reaching for the button scrolls to the top, and that sends for a page.
    let arrive = (_fetched: boolean) => {}
    const loadToStart = vi.fn(() => new Promise<boolean>((resolve) => { arrive = resolve }))
    const { user } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      canLoadOlder: true,
      loadingOlder: true,
      loadToStart,
    })
    const beginning = screen.getByRole('button', { name: 'Go to the beginning' })
    expect(beginning).toHaveProperty('disabled', false)

    await user.click(beginning)
    expect(beginning).toHaveProperty('disabled', true)
    await user.click(beginning)
    expect(loadToStart).toHaveBeenCalledTimes(1)

    // And the view goes there, rather than holding the place it was left at.
    const log = screen.getByRole('log')
    log.scrollTop = 300
    await act(async () => arrive(true))
    expect(log.scrollTop).toBe(0)
    expect(beginning).toHaveProperty('disabled', false)
  })

  it('stays where it is when the beginning could not be fetched', async () => {
    const { user } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      canLoadOlder: true,
      loadToStart: vi.fn().mockResolvedValue(false),
    })
    const log = screen.getByRole('log')
    log.scrollTop = 300

    await user.click(screen.getByRole('button', { name: 'Go to the beginning' }))

    expect(log.scrollTop).toBe(300)
    expect(screen.getByRole('button', { name: 'Go to the beginning' })).toHaveProperty('disabled', false)
  })
})

describe('ChatArea — what has not been read', () => {
  it('draws the line where the person stopped reading, and says how many are below it', () => {
    renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      currentUserId: '@bob:example.org',
      visitMarker: { eventId: '$a', timestamp: 1_000 },
    })

    expect(screen.getByRole('separator', { name: /New messages start here/ })).toBeTruthy()
    expect(screen.getByText('2 new messages')).toBeTruthy()
  })

  it('counts one message in the singular, because people read these', () => {
    renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      currentUserId: '@bob:example.org',
      visitMarker: { eventId: '$b', timestamp: 2_000 },
    })

    expect(screen.getByText('1 new message')).toBeTruthy()
  })

  it('draws nothing when the room was left read', () => {
    renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      currentUserId: '@bob:example.org',
      visitMarker: { eventId: '$c', timestamp: 3_000 },
    })

    expect(screen.queryByRole('separator', { name: /New messages start here/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Jump to the first unread/ })).toBeNull()
  })

  it('takes you to the line when you ask', async () => {
    const { user } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      currentUserId: '@bob:example.org',
      visitMarker: { eventId: '$a', timestamp: 1_000 },
    })

    await user.click(screen.getByRole('button', { name: 'Jump to the first unread message' }))

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('records the room as read when the newest message is on screen', () => {
    const { matrix } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      currentUserId: '@bob:example.org',
    })

    expect(matrix.markRoomRead).toHaveBeenCalledWith(room.roomId, three)
  })

  it('records nothing for a room with nothing in it', () => {
    const { matrix } = renderWithMatrix(<ChatArea />, {
      rooms: [room],
      currentRoomId: room.roomId,
      messages: [],
    })

    expect(matrix.markRoomRead).not.toHaveBeenCalled()
  })
})

describe('ChatArea — what the channel has pinned', () => {
  it('says how many, in the header with the channel’s other facts', () => {
    renderWithMatrix(<ChatArea />, { ...inGeneral, pinnedEventIds: ['$a'] })

    // Named rather than located: what matters is that the header carries it
    // and that it is a button somebody can reach, not which pixel it is on.
    expect(screen.queryByRole('button', { name: /1 pinned message/ })).not.toBeNull()
  })

  it('says nothing at all when the channel has no pins', () => {
    renderWithMatrix(<ChatArea />, inGeneral)

    expect(screen.queryByRole('button', { name: /pinned message/ })).toBeNull()
  })
})

describe('ChatArea — the bell beside the name', () => {
  it('mutes the channel on screen, and sits with its name', async () => {
    // It was a switch at the bottom of a panel at the top of the channel
    // list, about whichever channel was open; nobody found it there. Beside
    // the heading it can only be about this one.
    const { matrix, user } = renderWithMatrix(<ChatArea />, inGeneral)

    const heading = screen.getByRole('heading', { name: 'general' })
    const bell = screen.getByRole('button', { name: 'Mute this channel' })
    expect(heading.parentElement).toContainElement(bell)

    await user.click(bell)
    expect(matrix.setRoomMuted).toHaveBeenCalledWith(room.roomId, true)
  })

  it('is there in a direct message too', () => {
    const bob = aRoom({ name: 'Bob', dmPeerUserId: '@bob:example.org' })
    renderWithMatrix(<ChatArea />, { dmRooms: [bob], currentRoomId: bob.roomId, messages: three })

    expect(screen.getByRole('button', { name: 'Mute this conversation' })).toBeInTheDocument()
  })

  it('is not there while no conversation is open', () => {
    renderWithMatrix(<ChatArea />)

    expect(screen.queryByRole('button', { name: /^(Mute|Unmute) this/ })).toBeNull()
  })
})

describe('ChatArea — the note to oneself', () => {
  const self = aRoom({ name: 'Note to self', isPrivate: true, encrypted: true, isSelf: true, memberCount: 1 })
  const open = { dmRooms: [self], currentRoomId: self.roomId }

  it('offers nothing that needs somebody else', () => {
    renderWithMatrix(<ChatArea />, open)
    expect(screen.getByRole('heading', { name: 'Note to self' })).toBeInTheDocument()
    for (const name of ['Start call', 'Invite user to channel', /^Mute/, 'Start a poll']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    expect(screen.queryByTitle('Show members')).toBeNull()
  })

  it('offers none of it in quick access either', async () => {
    const user = userEvent.setup()
    render(
      <Ctx.Provider value={fakeMatrix(open)}>
        <PaletteProvider>
          <ChatArea />
          <CommandPalette />
        </PaletteProvider>
      </Ctx.Provider>,
      { wrapper: WithI18n },
    )
    await user.keyboard('{Control>}k{/Control}')
    const list = await screen.findByRole('listbox')
    for (const name of [/call/i, /Invite/, /poll/, /members/, /Mute/]) {
      expect(within(list).queryByRole('option', { name })).toBeNull()
    }
  })

  it('speaks to one person in the box and while it is empty', () => {
    renderWithMatrix(<ChatArea />, open)
    expect(screen.getByPlaceholderText('Write yourself a note…')).toBeInTheDocument()
    expect(screen.getByText('Only you can see what you write here.')).toBeInTheDocument()
    expect(screen.queryByText('Be the first to say something!')).toBeNull()
  })
})

describe('ChatArea — the member list', () => {
  it('closes when another room is opened, and is still closed on coming back', async () => {
    const other = aRoom({ name: 'random' })
    const rooms = [room, other]
    const { user, rerender } = renderWithMatrix(<ChatArea />, { ...inGeneral, rooms })
    const showIn = (roomId: string) => (
      <Ctx.Provider value={fakeMatrix({ ...inGeneral, rooms, currentRoomId: roomId })}>
        <ChatArea />
      </Ctx.Provider>
    )

    await user.click(screen.getByTitle('Show members'))
    expect(screen.getByText(/^Members —/)).toBeInTheDocument()

    rerender(showIn(other.roomId))
    expect(screen.queryByText(/^Members —/)).not.toBeInTheDocument()

    rerender(showIn(room.roomId))
    expect(screen.queryByText(/^Members —/)).not.toBeInTheDocument()
  })
})

describe('ChatArea — the member list and the keyboard', () => {
  it('gives the focus back to its button when Escape closes it', async () => {
    const { user } = renderWithMatrix(<ChatArea />, inGeneral)
    await user.click(screen.getByTitle('Show members'))
    expect(screen.getByText(/^Members —/)).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByText(/^Members —/)).not.toBeInTheDocument()
    // Not dropped on the page as the list goes.
    expect(screen.getByTitle('Show members')).toHaveFocus()
  })

  it('has a cross that closes a short list, like every other panel from the top bar', async () => {
    const { user } = renderWithMatrix(<ChatArea />, inGeneral)
    await user.click(screen.getByTitle('Show members'))
    const list = screen.getByRole('region', { name: /^Members —/ })

    await user.click(within(list).getByRole('button', { name: 'Close' }))
    expect(screen.queryByText(/^Members —/)).not.toBeInTheDocument()
    expect(screen.getByTitle('Show members')).toHaveFocus()
  })
})

describe('ChatArea — for people who do not see the screen', () => {
  const nine = Array.from({ length: 9 }, (_, i) => ({
    userId: `@member${i}:example.org`,
    displayName: `Member ${i}`,
  }))

  it('names the channel on screen as a heading', () => {
    renderWithMatrix(<ChatArea />, inGeneral)
    expect(screen.getByRole('heading', { name: 'general' })).toBeInTheDocument()
  })

  it('shows a long member list as a dialog with a name, which Escape closes', async () => {
    const { user } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      getRoomMembers: vi.fn().mockReturnValue(nine),
    })

    await user.click(screen.getByTitle('Show members'))
    const dialog = screen.getByRole('dialog', { name: 'Members — 9' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('gives the cross in its corner a name', async () => {
    const { user } = renderWithMatrix(<ChatArea />, {
      ...inGeneral,
      getRoomMembers: vi.fn().mockReturnValue(nine),
    })

    await user.click(screen.getByTitle('Show members'))
    // Two ways out, both called "Close": the cross and the button at the foot.
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(2)
  })
})

describe('ChatArea — reading new messages aloud', () => {
  const statusLine = () => document.querySelector('p.sr-only[role="status"]')!

  it('reads each message that arrives, in full, when the switch is on, and keeps the status line quiet', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(10_000)
    const readAloud = fakeReadAloud({ settings: { ...DEFAULT_SETTINGS, continuous: true } })
    const showWith = (messages: typeof three) => (
      <WithReadAloud value={readAloud}>
        <Ctx.Provider value={fakeMatrix({ ...inGeneral, messages })}>
          <ChatArea />
        </Ctx.Provider>
      </WithReadAloud>
    )
    // `render`, not `renderWithMatrix`: that one wraps the first render in a
    // provider of its own and `rerender` does not, which would mount a new
    // ChatArea and prove nothing about messages arriving in the same one.
    const { rerender } = render(showWith(three), { wrapper: WithI18n })
    // From Carol: the fake signs Alice in, and your own messages are not read.
    const fresh = aMessage({
      eventId: '$d',
      sender: '@carol:example.org',
      senderDisplayName: 'Carol',
      body: 'fourth',
      timestamp: 4_000,
    })
    rerender(showWith([...three, fresh]))

    expect(readAloud.queue).toHaveBeenCalledWith('$d', 'Carol: fourth')
    expect(readAloud.queue).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(1_500))
    expect(statusLine().textContent).toBe('')
    vi.useRealTimers()
  })

  it('reads nothing when the switch is off, and the status line speaks instead', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(10_000)
    const readAloud = fakeReadAloud()
    const showWith = (messages: typeof three) => (
      <WithReadAloud value={readAloud}>
        <Ctx.Provider value={fakeMatrix({ ...inGeneral, messages })}>
          <ChatArea />
        </Ctx.Provider>
      </WithReadAloud>
    )
    const { rerender } = render(showWith(three), { wrapper: WithI18n })
    rerender(
      showWith([
        ...three,
        aMessage({ eventId: '$d', sender: '@carol:example.org', senderDisplayName: 'Carol', body: 'fourth' }),
      ]),
    )
    expect(readAloud.queue).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1_500))
    expect(statusLine().textContent).toBe('Carol: fourth')
    vi.useRealTimers()
  })
})

describe('ChatArea — /invite', () => {
  it('opens the invitation with the name filled in, and sends nothing before it is confirmed', async () => {
    // The dialog is where somebody chooses how much of the past to hand
    // over; the command is only a quicker way to get there.
    const { user, matrix } = renderWithMatrix(<ChatArea />, inGeneral)
    await user.type(screen.getByPlaceholderText('Message #general'), '/invite bob{Enter}')

    expect(await screen.findByLabelText('Who to invite')).toHaveValue('bob')
    expect(matrix.inviteToRoom).not.toHaveBeenCalled()
    expect(screen.getByPlaceholderText('Message #general')).toHaveValue('')

    // The button opens it empty again, not with the last name in it.
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Invite user to channel' }))
    expect(await screen.findByLabelText('Who to invite')).toHaveValue('')
  })
})

describe('ChatArea — going to what was just announced', () => {
  afterEach(() => vi.useRealTimers())

  it('offers the first of the new messages first in quick access, and puts the focus on it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const fromBob = (eventId: string, body: string) =>
      aMessage({ eventId, body, sender: '@bob:example.org', senderDisplayName: 'Bob' })
    const before = [fromBob('$old', 'earlier')]
    const tree = (messages: ReturnType<typeof aMessage>[]) => (
      <Ctx.Provider value={fakeMatrix({ rooms: [room], currentRoomId: room.roomId, messages })}>
        <PaletteProvider>
          <ChatArea />
          <CommandPalette />
        </PaletteProvider>
      </Ctx.Provider>
    )

    const { rerender } = render(tree(before), { wrapper: WithI18n })
    rerender(tree([...before, fromBob('$new1', 'first new'), fromBob('$new2', 'second new')]))
    act(() => vi.advanceTimersByTime(1100))
    expect(screen.getByText('2 new messages from Bob')).toBeInTheDocument()

    // Ctrl+K and Enter: the summary says they came, this goes to where they start.
    await user.keyboard('{Control>}k{/Control}')
    const [first] = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(first).toHaveTextContent('Go to the first of the 2 new messages')
    await user.keyboard('{Enter}')
    expect(document.getElementById('message-$new1')).toHaveFocus()
  })
})
