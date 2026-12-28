// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import PermalinkOpener from './PermalinkOpener'
import { aRoom, fakeMatrix, renderWithMatrix } from '../test/matrix'
import { Ctx } from '../context/matrixContextValue'

/**
 * Following a link to a message: the address the page was opened with, or
 * one clicked while it is open. The fetching and the thread are covered in
 * the timeline's tests; this is about when the link is followed, and what is
 * said when it cannot be.
 */

const general = aRoom({ name: 'general' })
const LINK = `#/room/${encodeURIComponent(general.roomId)}/${encodeURIComponent('$wanted')}`

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0)
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('PermalinkOpener', () => {
  it('opens the room, asks for the message, and takes the link out of the address', async () => {
    window.history.replaceState(null, '', `/${LINK}`)
    const { matrix } = renderWithMatrix(<PermalinkOpener />, { rooms: [general] })

    expect(matrix.selectRoom).toHaveBeenCalledWith(general.roomId)
    await waitFor(() => expect(matrix.revealMessage).toHaveBeenCalledWith(general.roomId, '$wanted'))
    expect(window.location.hash).toBe('')
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
  })

  it('waits for the first sync before deciding the room is not yours', () => {
    window.history.replaceState(null, '', `/${LINK}`)
    const { matrix, rerender } = renderWithMatrix(<PermalinkOpener />, { rooms: [], synced: false })
    expect(screen.queryByText(/not in/)).toBeNull()
    expect(matrix.selectRoom).not.toHaveBeenCalled()

    // The sync brings the room after all.
    const synced = fakeMatrix({ rooms: [general], synced: true })
    rerender(<Ctx.Provider value={synced}><PermalinkOpener /></Ctx.Provider>)
    expect(synced.selectRoom).toHaveBeenCalledWith(general.roomId)
    expect(screen.queryByText(/not in/)).toBeNull()
  })

  it('says so when the conversation is not one of yours, and goes away when closed', async () => {
    window.history.replaceState(null, '', `/${LINK}`)
    const { matrix, user } = renderWithMatrix(<PermalinkOpener />, { rooms: [] })

    expect(screen.getByText('This link is to a conversation you are not in. Somebody in it can invite you.'))
      .toBeInTheDocument()
    expect(matrix.selectRoom).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText(/not in/)).toBeNull()
    expect(window.location.hash).toBe('')
  })

  it('says so when the message is not there to see', async () => {
    window.history.replaceState(null, '', `/${LINK}`)
    renderWithMatrix(<PermalinkOpener />, {
      rooms: [general],
      revealMessage: vi.fn().mockResolvedValue('missing'),
    })
    expect(await screen.findByText(/is not there to see/)).toBeInTheDocument()
  })

  it('says so when the message is further back than one go fetches, rather than calling it gone', async () => {
    window.history.replaceState(null, '', `/${LINK}`)
    renderWithMatrix(<PermalinkOpener />, {
      rooms: [general],
      revealMessage: vi.fn().mockResolvedValue('far'),
    })
    expect(await screen.findByText(/further back than this app loads in one go/)).toBeInTheDocument()
    expect(screen.queryByText(/is not there to see/)).toBeNull()
  })

  it('follows a link clicked while the page is open, and leaves other fragments alone', async () => {
    const { matrix } = renderWithMatrix(<PermalinkOpener />, { rooms: [general] })
    expect(matrix.selectRoom).not.toHaveBeenCalled()

    await act(async () => {
      window.location.hash = '#main-content'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(matrix.selectRoom).not.toHaveBeenCalled()

    await act(async () => {
      window.location.hash = LINK
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(matrix.selectRoom).toHaveBeenCalledWith(general.roomId)
    await waitFor(() => expect(matrix.revealMessage).toHaveBeenCalledWith(general.roomId, '$wanted'))
  })
})
