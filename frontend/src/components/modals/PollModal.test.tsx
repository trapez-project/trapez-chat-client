// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PollModal from './PollModal'
import { WithI18n } from '../../test/matrix'

function setup(onStart = vi.fn().mockResolvedValue(undefined), initialQuestion?: string) {
  const user = userEvent.setup()
  const onClose = vi.fn()
  render(<PollModal onClose={onClose} onStart={onStart} initialQuestion={initialQuestion} />, { wrapper: WithI18n })
  return { user, onClose, onStart }
}

describe('PollModal', () => {
  it('asks for a question and two answers, and starts the poll with what was written', async () => {
    const { user, onStart, onClose } = setup()
    expect(screen.getByRole('dialog', { name: 'Start a poll' })).toBeInTheDocument()
    expect(screen.getByLabelText('Question')).toHaveFocus()
    await user.type(screen.getByLabelText('Question'), ' Lunch where? ')
    await user.type(screen.getByLabelText('Answer 1'), 'Pizza')
    await user.type(screen.getByLabelText('Answer 2'), 'Sushi')
    await user.click(screen.getByRole('button', { name: 'Start poll' }))
    expect(onStart).toHaveBeenCalledWith('Lunch where?', ['Pizza', 'Sushi'], true)
    expect(onClose).toHaveBeenCalled()
  })

  it('says what is missing rather than sending half a poll', async () => {
    const { user, onStart } = setup()
    await user.type(screen.getByLabelText('Question'), 'Lunch?')
    await user.type(screen.getByLabelText('Answer 1'), 'Pizza')
    await user.click(screen.getByRole('button', { name: 'Start poll' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Write a question and at least two answers.')
    expect(onStart).not.toHaveBeenCalled()
  })

  it('adds an answer and puts the focus in it, and removes one down to two', async () => {
    const { user, onStart } = setup(undefined, 'Lunch?')
    expect(screen.queryByRole('button', { name: /Remove answer/ })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Add an answer' }))
    expect(screen.getByLabelText('Answer 3')).toHaveFocus()
    await user.type(screen.getByLabelText('Answer 1'), 'Pizza')
    await user.type(screen.getByLabelText('Answer 2'), 'Kebab')
    await user.type(screen.getByLabelText('Answer 3'), 'Sushi')

    await user.click(screen.getByRole('button', { name: 'Remove answer 2' }))
    expect(screen.queryByLabelText('Answer 3')).toBeNull()
    expect(screen.getByLabelText('Answer 2')).toHaveValue('Sushi')
    expect(screen.getByLabelText('Answer 2')).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Start poll' }))
    expect(onStart).toHaveBeenCalledWith('Lunch?', ['Pizza', 'Sushi'], true)
  })

  it('keeps the results back until the end when asked to', async () => {
    const { user, onStart } = setup(undefined, 'Lunch?')
    await user.type(screen.getByLabelText('Answer 1'), 'Pizza')
    await user.type(screen.getByLabelText('Answer 2'), 'Sushi')
    await user.click(screen.getByRole('checkbox', { name: /Show the results while the poll is open/ }))
    await user.click(screen.getByRole('button', { name: 'Start poll' }))
    expect(onStart).toHaveBeenCalledWith('Lunch?', ['Pizza', 'Sushi'], false)
  })

  it('says before the poll exists that a vote is not anonymous', () => {
    setup()
    expect(screen.getByText('Not anonymous: everyone in this conversation will see who chose what.')).toBeInTheDocument()
  })

  it('stays open and says so when the poll could not be started', async () => {
    const refused = Object.assign(new Error('M_FORBIDDEN'), { errcode: 'M_FORBIDDEN', httpStatus: 403 })
    const { user, onClose } = setup(vi.fn().mockRejectedValue(refused), 'Lunch?')
    await user.type(screen.getByLabelText('Answer 1'), 'Pizza')
    await user.type(screen.getByLabelText('Answer 2'), 'Sushi')
    await user.click(screen.getByRole('button', { name: 'Start poll' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You are not allowed to send messages here.')
    expect(onClose).not.toHaveBeenCalled()
  })
})
