// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { activateLanguage } from '../i18n/activate'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PollCard from './PollCard'
import { renderWithMatrix } from '../test/matrix'
import type { PollRecord } from '../types/matrix'

const LUNCH: PollRecord = {
  question: 'Lunch where?',
  answers: [
    { id: 'a', text: 'Pizza', votes: 1 },
    { id: 'b', text: 'Sushi', votes: 3 },
  ],
  disclosed: true,
  maxSelections: 1,
  voters: 4,
  unreadableVotes: 0,
  mine: [],
  ended: false,
  canEnd: false,
}

function setup(poll: Partial<PollRecord> = {}, matrix = {}, pollId = '$poll') {
  const user = userEvent.setup()
  const votePoll = vi.fn().mockResolvedValue(undefined)
  const endPoll = vi.fn().mockResolvedValue(undefined)
  renderWithMatrix(<PollCard pollId={pollId} poll={{ ...LUNCH, ...poll }} />, { votePoll, endPoll, ...matrix })
  return { user, votePoll, endPoll }
}

afterEach(async () => {
  await act(() => activateLanguage('en'))
})

describe('PollCard', () => {
  it('offers the answers as buttons in a group named by the question', () => {
    setup()
    const group = screen.getByRole('group', { name: /Lunch where\?/ })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual([
      expect.stringContaining('Pizza'),
      expect.stringContaining('Sushi'),
    ])
    // Votes so far, as the description of each answer.
    expect(screen.getByRole('button', { name: /Sushi/ })).toHaveAccessibleDescription('3 votes, 75%')
  })

  it('takes no vote and offers no end while the poll is still on its way to the server', async () => {
    // Its id is still the one the SDK made up: a vote would point at nothing.
    const { user, votePoll } = setup({ canEnd: true }, {}, '~!room:example.org:m1.1')
    const pizza = screen.getByRole('button', { name: /Pizza/ })
    expect(pizza).toHaveAttribute('aria-disabled', 'true')
    await user.click(pizza)
    expect(votePoll).not.toHaveBeenCalled()
    expect(pizza).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'End poll' })).toBeNull()
  })

  it('says that a vote is not anonymous', () => {
    setup()
    expect(screen.getByText(/Not anonymous: everyone in this conversation can see who chose what/)).toBeInTheDocument()
  })

  it('votes when an answer is pressed, and takes the vote back when it is pressed again', async () => {
    const { user, votePoll } = setup()
    const pizza = screen.getByRole('button', { name: /Pizza/ })
    expect(pizza).toHaveAttribute('aria-pressed', 'false')

    await user.click(pizza)
    expect(votePoll).toHaveBeenLastCalledWith('$poll', ['a'])
    expect(pizza).toHaveAttribute('aria-pressed', 'true')

    await user.click(pizza)
    expect(votePoll).toHaveBeenLastCalledWith('$poll', [])
    expect(pizza).toHaveAttribute('aria-pressed', 'false')
  })

  it('moves a single vote to the other answer', async () => {
    const { user, votePoll } = setup({ mine: ['a'] })
    await user.click(screen.getByRole('button', { name: /Sushi/ }))
    expect(votePoll).toHaveBeenLastCalledWith('$poll', ['b'])
  })

  it('takes several answers when the poll allows it, and no more than that', async () => {
    const three = [...LUNCH.answers, { id: 'c', text: 'Salad', votes: 0 }]
    const { user, votePoll } = setup({ answers: three, maxSelections: 2 })
    expect(screen.getByText('Choose up to 2 answers.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Pizza/ }))
    await user.click(screen.getByRole('button', { name: /Salad/ }))
    expect(votePoll).toHaveBeenLastCalledWith('$poll', ['a', 'c'])
    await user.click(screen.getByRole('button', { name: /Sushi/ }))
    expect(votePoll).toHaveBeenCalledTimes(2)
  })

  it('keeps the results back until the end, when the poll says so', () => {
    setup({ disclosed: false })
    expect(screen.getByRole('button', { name: /Sushi/ })).not.toHaveAccessibleDescription()
    expect(screen.queryByText(/75%/)).toBeNull()
    expect(screen.getByText(/4 votes so far\. The results are shown when the poll ends\./)).toBeInTheDocument()
  })

  it('shows an ended poll as its result, with nothing left to press', () => {
    setup({ ended: true, disclosed: false, mine: ['a'] })
    expect(screen.queryByRole('button')).toBeNull()
    const list = screen.getByRole('list', { name: /Lunch where\?/ })
    const [pizza, sushi] = within(list).getAllByRole('listitem')
    expect(pizza).toHaveTextContent('Pizza(your vote)1 vote, 25%')
    expect(sushi).toHaveTextContent('Sushi(most votes)3 votes, 75%')
    expect(screen.getByText(/Ended\. 4 votes\./)).toBeInTheDocument()
  })

  it('ends the poll after asking once, and says the result in words for other apps', async () => {
    const { user, endPoll } = setup({ canEnd: true })
    await user.click(screen.getByRole('button', { name: 'End poll' }))
    expect(screen.getByText('End the poll now? Nobody can vote after that.')).toBeInTheDocument()
    expect(endPoll).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'End poll' }))
    expect(endPoll).toHaveBeenCalledWith('$poll', 'The poll has ended. Top answer: Sushi')
  })

  it('can be left open after all', async () => {
    const { user, endPoll } = setup({ canEnd: true })
    await user.click(screen.getByRole('button', { name: 'End poll' }))
    await user.click(screen.getByRole('button', { name: 'Keep it open' }))
    expect(endPoll).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'End poll' })).toBeInTheDocument()
  })

  it('says when a vote did not go through, and shows the vote as it stands', async () => {
    const refused = Object.assign(new Error('M_UNKNOWN'), { errcode: 'M_UNKNOWN', httpStatus: 400 })
    const votePoll = vi.fn().mockRejectedValue(refused)
    const { user } = setup({}, { votePoll })
    await user.click(screen.getByRole('button', { name: /Pizza/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your vote could not be sent. Try again.')
    expect(screen.getByRole('button', { name: /Pizza/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('speaks German, and says plainly that a vote is not anonymous', async () => {
    await act(() => activateLanguage('de'))
    setup({ ended: true })
    expect(screen.getByText(/Nicht anonym: Alle in dieser Unterhaltung können sehen, wer was gewählt hat\./)).toBeInTheDocument()
    expect(screen.getByText(/Beendet\. 4 Stimmen\./)).toBeInTheDocument()
  })

  it('counts the votes this device could not read as exactly that', () => {
    setup({ unreadableVotes: 2 })
    expect(screen.getByText('2 votes could not be read on this device and are not counted.')).toBeInTheDocument()
  })
})
