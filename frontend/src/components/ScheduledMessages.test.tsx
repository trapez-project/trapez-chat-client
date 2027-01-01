// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import ScheduledMessages from './ScheduledMessages'
import { renderWithMatrix } from '../test/matrix'
import type { ScheduledMessage } from '../matrix/scheduled'

const HERE = '!general:example.org'
const monday = new Date(2027, 0, 4, 8, 0).getTime()

function waiting(overrides: Partial<ScheduledMessage> = {}): ScheduledMessage {
  return { delayId: 'd1', roomId: HERE, sendAt: monday, body: 'Good morning, all', encrypted: false, ...overrides }
}

describe('ScheduledMessages', () => {
  it('lists what waits in this conversation only, with its time', () => {
    renderWithMatrix(<ScheduledMessages onEdit={vi.fn()} />, {
      currentRoomId: HERE,
      scheduled: [waiting(), waiting({ delayId: 'd2', roomId: '!elsewhere:example.org', body: 'not here' })],
    })
    const list = screen.getByRole('region', { name: 'Scheduled messages' })
    expect(list).toHaveTextContent('Good morning, all')
    expect(list).not.toHaveTextContent('not here')
    expect(list.querySelector('time')).toHaveAttribute('dateTime', new Date(monday).toISOString())
  })

  it('is not there when nothing waits here', () => {
    const { container } = renderWithMatrix(<ScheduledMessages onEdit={vi.fn()} />, { currentRoomId: HERE, scheduled: [] })
    expect(container).toBeEmptyDOMElement()
  })

  it('sends one now', async () => {
    const { matrix, user } = renderWithMatrix(<ScheduledMessages onEdit={vi.fn()} />, { currentRoomId: HERE, scheduled: [waiting()] })
    await user.click(screen.getByRole('button', { name: 'Send now: Good morning, all' }))
    expect(matrix.sendScheduledNow).toHaveBeenCalledWith('d1')
  })

  it('takes one back into the box to be changed', async () => {
    const onEdit = vi.fn()
    const { matrix, user } = renderWithMatrix(<ScheduledMessages onEdit={onEdit} />, { currentRoomId: HERE, scheduled: [waiting()] })
    await user.click(screen.getByRole('button', { name: 'Edit: Good morning, all' }))
    expect(matrix.cancelScheduled).toHaveBeenCalledWith('d1')
    expect(onEdit).toHaveBeenCalledWith('Good morning, all')
  })

  it('shows a reminder without its address, and offers no editing of it', () => {
    renderWithMatrix(<ScheduledMessages onEdit={vi.fn()} />, {
      currentRoomId: HERE,
      scheduled: [waiting({ reminder: true, body: 'Reminder: your note\nbuy milk\nhttps://chat.example.org/#/room/a/b' })],
    })
    const list = screen.getByRole('region', { name: 'Scheduled messages' })
    expect(list).toHaveTextContent('Reminder: your note buy milk')
    expect(list).not.toHaveTextContent('https://')
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^Delete/ })).toBeInTheDocument()
  })

  it('asks before deleting one, and can keep it', async () => {
    const { matrix, user } = renderWithMatrix(<ScheduledMessages onEdit={vi.fn()} />, { currentRoomId: HERE, scheduled: [waiting()] })
    await user.click(screen.getByRole('button', { name: 'Delete: Good morning, all' }))
    expect(matrix.cancelScheduled).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    await user.click(screen.getByRole('button', { name: 'Delete: Good morning, all' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(matrix.cancelScheduled).toHaveBeenCalledWith('d1')
  })

  it('says so when the server refuses, and keeps the text in the box’s way out', async () => {
    const onEdit = vi.fn()
    const { user } = renderWithMatrix(<ScheduledMessages onEdit={onEdit} />, {
      currentRoomId: HERE,
      scheduled: [waiting()],
      cancelScheduled: vi.fn().mockRejectedValue({ httpStatus: 400 }),
    })
    await user.click(screen.getByRole('button', { name: 'Edit: Good morning, all' }))
    expect(screen.getByRole('alert')).toHaveTextContent('could not be taken back')
    expect(onEdit).not.toHaveBeenCalled()
  })
})
