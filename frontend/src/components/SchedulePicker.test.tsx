// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import SchedulePicker from './SchedulePicker'
import { renderWithMatrix } from '../test/matrix'

// Wednesday 30 December 2026, 21:30 local.
const wednesday = () => new Date(2026, 11, 30, 21, 30)
const sunday = () => new Date(2026, 11, 27, 21, 30)

function renderPicker(overrides: Partial<Parameters<typeof SchedulePicker>[0]> = {}) {
  const onSchedule = vi.fn().mockResolvedValue(undefined)
  const onClose = vi.fn()
  const result = renderWithMatrix(
    <SchedulePicker onSchedule={onSchedule} onClose={onClose} encrypted={false} now={wednesday} {...overrides} />,
  )
  return { ...result, onSchedule, onClose }
}

describe('SchedulePicker', () => {
  it('offers tomorrow morning and Monday morning, each with its date and time zone', () => {
    renderPicker()
    const tomorrow = screen.getByRole('radio', { name: /Tomorrow morning/ })
    expect(tomorrow).toBeChecked()
    expect(tomorrow.closest('label')).toHaveTextContent(/Thursday, December 31.*08:00/)
    expect(screen.getByRole('radio', { name: /Monday morning/ }).closest('label')).toHaveTextContent(/Monday, January 4.*08:00/)
  })

  it('offers an hour from now for a reminder, and not for a message', async () => {
    const message = renderPicker()
    expect(screen.queryByRole('radio', { name: /In an hour/ })).toBeNull()
    message.unmount()

    const { user, onSchedule } = renderPicker({ reminder: true })
    expect(screen.getByRole('dialog', { name: 'Remind me' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /In an hour/ }))
    await user.click(screen.getByRole('button', { name: 'Set reminder' }))
    expect(onSchedule).toHaveBeenCalledWith(new Date(2026, 11, 30, 22, 30).getTime())
  })

  it('does not warn of people who join where nobody does', () => {
    renderPicker({ encrypted: true, onlyMe: true })
    expect(screen.queryByText(/Somebody who joins/)).toBeNull()
    expect(screen.getByText(/signing out deletes that copy/)).toBeInTheDocument()
  })

  it('offers Monday once on a Sunday, as tomorrow', () => {
    renderPicker({ now: sunday })
    expect(screen.getByRole('radio', { name: /Tomorrow morning/ }).closest('label')).toHaveTextContent(/Monday/)
    expect(screen.queryByRole('radio', { name: /Monday morning/ })).toBeNull()
  })

  it('schedules for tomorrow at eight and closes', async () => {
    const { user, onSchedule, onClose } = renderPicker()
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(onSchedule).toHaveBeenCalledWith(new Date(2026, 11, 31, 8, 0).getTime())
    expect(onClose).toHaveBeenCalled()
  })

  it('takes a time of one’s own, and refuses one that has passed', async () => {
    const { user, onSchedule } = renderPicker()
    await user.click(screen.getByRole('radio', { name: 'Another time' }))
    // Typed into, a date field is the browser's own widget; jsdom has none.
    fireEvent.change(screen.getByLabelText(/Date and time/), { target: { value: '2026-12-30T09:00' } })
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(screen.getByRole('alert')).toHaveTextContent('at least a minute from now')
    expect(onSchedule).not.toHaveBeenCalled()
  })

  it('says how far ahead the server will go when the time is too far off', async () => {
    const tooFar = Object.assign(new Error('too far'), {
      errcode: 'ORG.MATRIX.MSC4140_DELAY_TOO_LARGE',
      data: { error: 'The requested delay (691200000ms) exceeds the allowed maximum (604800000ms)' },
    })
    const { user, onClose } = renderPicker({ onSchedule: vi.fn().mockRejectedValue(tooFar) })
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(screen.getByRole('alert')).toHaveTextContent('at most 7 days. Choose an earlier time.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('says who can read it in an encrypted conversation, and where its text is kept', () => {
    renderPicker({ encrypted: true })
    expect(screen.getByText(/Somebody who joins before it is sent cannot read it/)).toHaveTextContent(
      'signing out deletes that copy',
    )
  })

  it('says the server sends it with no browser open', () => {
    renderPicker()
    expect(screen.getByText(/even if none of your devices is online then/)).toBeInTheDocument()
  })
})
