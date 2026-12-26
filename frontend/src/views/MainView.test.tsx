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
