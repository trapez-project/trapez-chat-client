import { describe, expect, it } from 'vitest'
import { pollStartContent, readPollStart, readVote, tallyPoll, textOf, type PollStart, type PollVote } from './polls'

/** As Element sends it: unstable names, the text as a plain string. */
const ELEMENT_START = {
  'org.matrix.msc3381.poll.start': {
    question: { 'org.matrix.msc1767.text': 'Lunch where?' },
    kind: 'org.matrix.msc3381.poll.disclosed',
    max_selections: 1,
    answers: [
      { id: 'a', 'org.matrix.msc1767.text': 'Pizza' },
      { id: 'b', 'org.matrix.msc1767.text': 'Sushi' },
    ],
  },
  'org.matrix.msc1767.text': 'Lunch where?\n1. Pizza\n2. Sushi',
}

const LUNCH: PollStart = {
  question: 'Lunch where?',
  answers: [
    { id: 'a', text: 'Pizza' },
    { id: 'b', text: 'Sushi' },
    { id: 'c', text: 'Salad' },
  ],
  disclosed: true,
  maxSelections: 1,
}

const vote = (sender: string, timestamp: number, answers: unknown): PollVote => ({ sender, timestamp, answers })

describe('textOf', () => {
  it('reads every way extensible events write text', () => {
    expect(textOf('plain')).toBe('plain')
    expect(textOf({ 'org.matrix.msc1767.text': 'unstable' })).toBe('unstable')
    expect(textOf({ 'm.text': 'stable' })).toBe('stable')
    expect(textOf({ 'm.text': [{ mimetype: 'text/html', body: '<b>x</b>' }, { body: 'x' }] })).toBe('x')
    expect(textOf({ body: 'old' })).toBe('old')
    expect(textOf({})).toBe('')
    expect(textOf(42)).toBe('')
  })
})

describe('readPollStart', () => {
  it('reads a poll as Element sends it', () => {
    expect(readPollStart(ELEMENT_START)).toEqual({
      question: 'Lunch where?',
      answers: [
        { id: 'a', text: 'Pizza' },
        { id: 'b', text: 'Sushi' },
      ],
      disclosed: true,
      maxSelections: 1,
    })
  })

  it('reads the stable names too, and an undisclosed poll as one', () => {
    const poll = readPollStart({
      'm.poll': {
        question: { 'm.text': [{ body: 'Release Friday?' }] },
        kind: 'm.poll.undisclosed',
        answers: [
          { 'm.id': 'y', 'm.text': [{ body: 'Yes' }] },
          { 'm.id': 'n', 'm.text': [{ body: 'No' }] },
        ],
      },
    })
    expect(poll).toMatchObject({ question: 'Release Friday?', disclosed: false, maxSelections: 1 })
    expect(poll?.answers).toEqual([
      { id: 'y', text: 'Yes' },
      { id: 'n', text: 'No' },
    ])
  })

  it('reads the start event under its stable type name', () => {
    const content = { 'm.poll.start': ELEMENT_START['org.matrix.msc3381.poll.start'] }
    expect(readPollStart(content)?.question).toBe('Lunch where?')
  })

  it('treats a kind it does not know as undisclosed, which shows less rather than more', () => {
    const content = { 'org.matrix.msc3381.poll.start': { ...ELEMENT_START['org.matrix.msc3381.poll.start'], kind: 'x.custom' } }
    expect(readPollStart(content)?.disclosed).toBe(false)
  })

  it('keeps the number of choices between one and the number of answers', () => {
    const at = (max: unknown) =>
      readPollStart({ 'org.matrix.msc3381.poll.start': { ...ELEMENT_START['org.matrix.msc3381.poll.start'], max_selections: max } })?.maxSelections
    expect(at(5)).toBe(2)
    expect(at(0)).toBe(1)
    expect(at('2')).toBe(1)
    expect(at(undefined)).toBe(1)
  })

  it('drops answers without an id or text, and duplicate ids', () => {
    const poll = readPollStart({
      'org.matrix.msc3381.poll.start': {
        question: { 'org.matrix.msc1767.text': 'Q' },
        answers: [
          { id: 'a', 'org.matrix.msc1767.text': 'One' },
          { id: 'a', 'org.matrix.msc1767.text': 'Again' },
          { 'org.matrix.msc1767.text': 'No id' },
          { id: 'c' },
          { id: 'd', 'org.matrix.msc1767.text': 'Two' },
        ],
      },
    })
    expect(poll?.answers.map((a) => a.id)).toEqual(['a', 'd'])
  })

  it('is not a poll without a question or without answers', () => {
    expect(readPollStart({})).toBeNull()
    expect(readPollStart({ 'org.matrix.msc3381.poll.start': { question: { 'org.matrix.msc1767.text': '' }, answers: [{ id: 'a', 'org.matrix.msc1767.text': 'x' }] } })).toBeNull()
    expect(readPollStart({ 'org.matrix.msc3381.poll.start': { question: { 'org.matrix.msc1767.text': 'Q' }, answers: [] } })).toBeNull()
  })
})

describe('readVote', () => {
  it('reads the answers under either name', () => {
    expect(readVote({ 'org.matrix.msc3381.poll.response': { answers: ['a'] } })).toEqual(['a'])
    expect(readVote({ 'm.selections': ['b'] })).toEqual(['b'])
    expect(readVote({ 'm.poll.response': { answers: ['c'] } })).toEqual(['c'])
    expect(readVote({})).toBeUndefined()
  })
})

describe('tallyPoll', () => {
  it('counts one vote per person: the latest', () => {
    const tally = tallyPoll(LUNCH, [vote('@ann', 1, ['a']), vote('@bob', 2, ['b']), vote('@ann', 3, ['b'])], null, '@ann')
    expect(tally.counts).toEqual({ a: 0, b: 2, c: 0 })
    expect(tally.voters).toBe(2)
    expect(tally.mine).toEqual(['b'])
  })

  it('goes by when a vote was sent, not by the order it arrived in', () => {
    const tally = tallyPoll(LUNCH, [vote('@ann', 5, ['c']), vote('@ann', 3, ['a'])], null, null)
    expect(tally.counts).toEqual({ a: 0, b: 0, c: 1 })
  })

  it('voids a vote whose latest answer is not one of the answers, the earlier one included', () => {
    const tally = tallyPoll(LUNCH, [vote('@ann', 1, ['a']), vote('@ann', 2, ['nonsense'])], null, '@ann')
    expect(tally.counts).toEqual({ a: 0, b: 0, c: 0 })
    expect(tally.voters).toBe(0)
    expect(tally.mine).toEqual([])
  })

  it('voids a vote that is not a list at all', () => {
    expect(tallyPoll(LUNCH, [vote('@ann', 1, 'a')], null, null).voters).toBe(0)
  })

  it('takes no more answers than the poll allows, and each answer once', () => {
    const tally = tallyPoll(LUNCH, [vote('@ann', 1, ['b', 'b', 'a'])], null, '@ann')
    expect(tally.counts).toEqual({ a: 0, b: 1, c: 0 })
    expect(tally.mine).toEqual(['b'])

    const two = tallyPoll({ ...LUNCH, maxSelections: 2 }, [vote('@ann', 1, ['c', 'x', 'a', 'b'])], null, null)
    expect(two.counts).toEqual({ a: 1, b: 0, c: 1 })
  })

  it('ignores votes sent after the poll ended', () => {
    const tally = tallyPoll(LUNCH, [vote('@ann', 1, ['a']), vote('@bob', 9, ['b']), vote('@ann', 9, ['c'])], { timestamp: 5 }, null)
    expect(tally.counts).toEqual({ a: 1, b: 0, c: 0 })
    expect(tally.voters).toBe(1)
  })
})

describe('pollStartContent', () => {
  it('writes a poll that reads back as itself', () => {
    let n = 0
    const content = pollStartContent('Lunch where?', ['Pizza', 'Sushi'], false, () => `id${++n}`)
    expect(readPollStart(content)).toEqual({
      question: 'Lunch where?',
      answers: [
        { id: 'id1', text: 'Pizza' },
        { id: 'id2', text: 'Sushi' },
      ],
      disclosed: false,
      maxSelections: 1,
    })
  })

  it('carries the poll as plain text for a client that does not know polls', () => {
    const content = pollStartContent('Lunch where?', ['Pizza', 'Sushi'], true)
    expect(content['org.matrix.msc1767.text']).toBe('Lunch where?\n1. Pizza\n2. Sushi')
    expect(readPollStart(content)?.disclosed).toBe(true)
  })

  it('gives every answer an id of its own', () => {
    const content = pollStartContent('Q', ['a', 'b', 'c'], true)
    const ids = readPollStart(content)?.answers.map((a) => a.id)
    expect(new Set(ids).size).toBe(3)
  })
})
