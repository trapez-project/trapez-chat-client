// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import MainView from './MainView'
import { aRoom, fakeMatrix, renderWithMatrix } from '../test/matrix'
import { Ctx } from '../context/matrixContextValue'

/**
 * On a phone the list and the conversation take turns at the whole screen.
 *
 * jsdom applies no breakpoints, so what is checked is the class that hides
 * the conversation below the `sm` width: it is the only thing that differs.
 */

beforeAll(() => {
  // jsdom has no layout and therefore no scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn()
})

const room = aRoom({ name: 'general' })
const conversation = () => screen.getByRole('main').parentElement

describe('MainView on a phone', () => {
  it('shows the list while no room is open', () => {
    renderWithMatrix(<MainView />, { rooms: [room], currentRoomId: null })

    expect(conversation()).toHaveClass('hidden')
  })

  it('shows the conversation of a room already open at the start', () => {
    // A room restored at sign-in counts as opened: it starts out different
    // from the nothing the view had followed before.
    renderWithMatrix(<MainView />, { rooms: [room], currentRoomId: room.roomId })

    expect(conversation()).not.toHaveClass('hidden')
  })

  it('shows a room opened some other way than the sidebar, such as joining it', () => {
    const { rerender } = renderWithMatrix(<MainView />, { rooms: [room], currentRoomId: null })

    rerender(
      <Ctx.Provider value={fakeMatrix({ rooms: [room], currentRoomId: room.roomId })}>
        <MainView />
      </Ctx.Provider>,
    )

    expect(conversation()).not.toHaveClass('hidden')
  })
})

describe('a call on a phone', () => {
  /** A screen the size of a phone, as far as `matchMedia` says. */
  const phone = (yes: boolean): void => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({
        matches: yes,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    })
  }
  const columns = () => screen.getByRole('main').closest('[inert]')

  it('puts what it covers out of reach, until it is made small', async () => {
    phone(true)
    const { user } = renderWithMatrix(<MainView />, {
      rooms: [room],
      currentRoomId: room.roomId,
      callRoomId: room.roomId,
      callStatus: 'connected',
    })
    expect(columns()).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Back to the conversation' }))
    expect(columns()).toBeNull()
    expect(screen.getByRole('button', { name: 'Show the call' })).toBeInTheDocument()
  })

  it('covers nothing on a screen with room for both', () => {
    phone(false)
    renderWithMatrix(<MainView />, {
      rooms: [room],
      currentRoomId: room.roomId,
      callRoomId: room.roomId,
      callStatus: 'connected',
    })
    expect(columns()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Back to the conversation' })).not.toBeInTheDocument()
  })
})
