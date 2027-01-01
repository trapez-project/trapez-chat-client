// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ChannelBell from './ChannelBell'
import CommandPalette from './CommandPalette'
import PaletteProvider from '../palette/PaletteProvider'
import { Ctx } from '../context/matrixContextValue'
import { WithI18n, aRoom, fakeMatrix, renderWithMatrix } from '../test/matrix'

/**
 * The bell beside a conversation's name, which mutes it.
 *
 * It replaced a switch at the bottom of the notification panel that applied
 * to whichever channel was open and was not found in testing. What matters is
 * that it can only be about its own conversation, says what pressing it will
 * do, and reaches the same push rule the switch did.
 */
const general = aRoom({ name: 'general' })
const bob = aRoom({ name: 'Bob', dmPeerUserId: '@bob:example.org' })

describe('ChannelBell', () => {
  it('mutes its channel, and says that is what pressing it does', async () => {
    const { matrix, user } = renderWithMatrix(<ChannelBell roomId={general.roomId} />, {
      rooms: [general],
    })

    const bell = screen.getByRole('button', { name: 'Mute this channel' })
    expect(bell).toHaveAttribute('title', 'Mute this channel')

    await user.click(bell)

    expect(matrix.setRoomMuted).toHaveBeenCalledWith(general.roomId, true)
  })

  it('unmutes a channel that is muted', async () => {
    const { matrix, user } = renderWithMatrix(<ChannelBell roomId={general.roomId} />, {
      rooms: [general],
      mutedRoomIds: [general.roomId],
    })

    await user.click(screen.getByRole('button', { name: 'Unmute this channel' }))

    expect(matrix.setRoomMuted).toHaveBeenCalledWith(general.roomId, false)
  })

  it('says so when the server did not take it, until it is tried again', async () => {
    const { matrix, user } = renderWithMatrix(<ChannelBell roomId={general.roomId} />, {
      rooms: [general],
    })
    vi.mocked(matrix.setRoomMuted).mockRejectedValueOnce(new Error('offline'))

    await user.click(screen.getByRole('button', { name: 'Mute this channel' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not mute.')

    await user.click(screen.getByRole('button', { name: 'Mute this channel' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says the state in its words alone, with no pressed state on top', () => {
    // "Unmute this channel, toggle button, pressed" would say both at once.
    renderWithMatrix(<ChannelBell roomId={general.roomId} />, {
      rooms: [general],
      mutedRoomIds: [general.roomId],
    })

    expect(screen.getByRole('button', { name: 'Unmute this channel' })).not.toHaveAttribute('aria-pressed')
  })

  it('draws the bell struck through once the channel is muted', () => {
    const { rerender } = renderWithMatrix(<ChannelBell roomId={general.roomId} />, { rooms: [general] })
    const strokes = () => screen.getByRole('button').querySelectorAll('path').length
    const loud = strokes()

    rerender(
      <Ctx.Provider value={fakeMatrix({ rooms: [general], mutedRoomIds: [general.roomId] })}>
        <ChannelBell roomId={general.roomId} />
      </Ctx.Provider>,
    )

    expect(strokes()).toBe(loud + 1)
  })

  it('is about one channel only, whatever else is muted', () => {
    renderWithMatrix(<ChannelBell roomId={general.roomId} />, {
      rooms: [general, aRoom({ name: 'random' })],
      mutedRoomIds: ['!random:example.org'],
    })

    expect(screen.getByRole('button', { name: 'Mute this channel' })).toBeInTheDocument()
  })

  it('calls a direct message a conversation', async () => {
    const { matrix, user } = renderWithMatrix(<ChannelBell roomId={bob.roomId} />, {
      dmRooms: [bob],
    })

    await user.click(screen.getByRole('button', { name: 'Mute this conversation' }))

    expect(matrix.setRoomMuted).toHaveBeenCalledWith(bob.roomId, true)
  })

  it('is offered in quick access under the same words', async () => {
    const matrix = fakeMatrix({ rooms: [general], currentRoomId: general.roomId })
    render(
      <Ctx.Provider value={matrix}>
        <PaletteProvider>
          <ChannelBell roomId={general.roomId} />
          <CommandPalette />
        </PaletteProvider>
      </Ctx.Provider>,
      { wrapper: WithI18n },
    )
    const user = userEvent.setup()

    await user.keyboard('{Control>}k{/Control}')
    await user.keyboard('mute')
    const option = within(screen.getByRole('listbox')).getByRole('option', { name: /Mute this channel/ })
    await user.click(option)

    expect(matrix.setRoomMuted).toHaveBeenCalledWith(general.roomId, true)
  })
})
