// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { aRoom, renderWithMatrix } from '../../test/matrix'
import SwitchCallDialog from './SwitchCallDialog'

const rooms = [aRoom({ roomId: '!a:x', name: 'standup' }), aRoom({ roomId: '!b:x', name: 'incident' })]

function setup(switchCallTo: string | null) {
  const confirmSwitchCall = vi.fn().mockResolvedValue(undefined)
  const cancelSwitchCall = vi.fn()
  renderWithMatrix(<SwitchCallDialog />, {
    rooms, callRoomId: '!a:x', switchCallTo, confirmSwitchCall, cancelSwitchCall,
  })
  return { confirmSwitchCall, cancelSwitchCall }
}

describe('SwitchCallDialog', () => {
  it('is not there while nothing is asked', () => {
    setup(null)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('names the call that would end and the one wanted, and switches on agreement', async () => {
    const { confirmSwitchCall, cancelSwitchCall } = setup('!b:x')
    const dialog = screen.getByRole('dialog', { name: 'You are already in a call' })
    expect(dialog).toHaveTextContent('You are in the call in “standup”')
    expect(dialog).toHaveTextContent('the call in “incident”')
    await userEvent.click(screen.getByRole('button', { name: 'Leave and switch' }))
    expect(confirmSwitchCall).toHaveBeenCalledTimes(1)
    expect(cancelSwitchCall).not.toHaveBeenCalled()
  })

  it('stays in the call on Escape and on the button', async () => {
    const { confirmSwitchCall, cancelSwitchCall } = setup('!b:x')
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Stay in this call' }))
    expect(cancelSwitchCall).toHaveBeenCalledTimes(2)
    expect(confirmSwitchCall).not.toHaveBeenCalled()
  })
})
