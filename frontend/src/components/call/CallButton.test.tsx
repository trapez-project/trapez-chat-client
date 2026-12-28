// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CallButton from './CallButton'
import { renderWithMatrix } from '../../test/matrix'

/**
 * The single control that starts, joins or leaves the call in a channel.
 *
 * What is worth testing is that it offers exactly one of the three at a
 * time, and that what it says matches what pressing it will do. A button
 * labelled "Start call" that joins somebody else's is the failure this is
 * written against.
 */

describe('the call button', () => {
  it('offers to start a call when there is none', () => {
    renderWithMatrix(<CallButton roomId="!room:example.org" />)
    expect(screen.getByRole('button', { name: 'Start call' })).toBeInTheDocument()
  })

  it('offers to join, and says how many are already in', () => {
    renderWithMatrix(<CallButton roomId="!room:example.org" />, { roomCallPeople: 3 })
    expect(screen.getByRole('button', { name: 'Join call · 3' })).toBeInTheDocument()
  })

  it('offers to leave once you are in it', () => {
    renderWithMatrix(<CallButton roomId="!room:example.org" />, {
      roomCallPeople: 2,
      inRoomCall: true,
    })
    expect(screen.getByRole('button', { name: 'Leave call' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /join/i })).not.toBeInTheDocument()
  })

  it('joins the room it was given, not the one on screen', async () => {
    // The button is drawn in the header of the open channel, but a call can
    // already be running elsewhere. Passing the room in rather than reading
    // the open one is what keeps those two from being confused.
    const joinCall = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallButton roomId="!elsewhere:example.org" />, {
      currentRoomId: '!open:example.org',
      joinCall,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Start call' }))
    expect(joinCall).toHaveBeenCalledWith('!elsewhere:example.org')
  })

  it('leaves without being told which room, because there is only one call', async () => {
    const leaveCall = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallButton roomId="!room:example.org" />, {
      inRoomCall: true,
      leaveCall,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Leave call' }))
    expect(leaveCall).toHaveBeenCalledTimes(1)
  })

  it('cannot be pressed twice while a join is under way, and keeps the focus', async () => {
    const joinCall = vi.fn().mockResolvedValue(undefined)
    renderWithMatrix(<CallButton roomId="!room:example.org" />, { callJoining: true, joinCall })
    const button = screen.getByRole('button', { name: 'Joining…' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button)
    expect(joinCall).not.toHaveBeenCalled()
    // Not `disabled`: a disabled button drops the focus, and a keyboard user
    // who pressed Enter on it would be sent back to the top of the page.
    expect(button).not.toBeDisabled()
    expect(button).toHaveFocus()
  })
})
