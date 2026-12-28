/**
 * Polls, as MSC3381 describes them and Element sends them.
 *
 * A poll is three kinds of event: the start, with the question and the
 * answers; a response from each person who votes, pointing at the start; and
 * an end, from whoever started it or somebody allowed to remove other
 * people's messages. Each is written under two names, because the MSC is not
 * in the specification yet: Element sends the unstable ones
 * (`org.matrix.msc3381.poll.start`), a later revision of the MSC the stable
 * ones (`m.poll.start`, `m.poll`). This reads both and sends what Element
 * sends, so that a poll started in one client can be voted on in the other.
 *
 * Only reading and counting here, no client and no React, so that it can be
 * tested on its own and moved to the shared library with the timeline.
 */

/** How a poll's start sits in the timeline: a line of its own, like a ring. */
export const POLL_ENTRY = 'trapez.poll'

export const POLL_START_TYPES = ['org.matrix.msc3381.poll.start', 'm.poll.start'] as const
export const POLL_RESPONSE_TYPES = ['org.matrix.msc3381.poll.response', 'm.poll.response'] as const
export const POLL_END_TYPES = ['org.matrix.msc3381.poll.end', 'm.poll.end'] as const

const DISCLOSED = new Set(['org.matrix.msc3381.poll.disclosed', 'm.poll.disclosed', 'm.disclosed'])

export interface PollAnswer {
  id: string
  text: string
}

export interface PollStart {
  question: string
  answers: PollAnswer[]
  /** The results are shown while it runs, not only once it has ended. */
  disclosed: boolean
  /** How many answers one person may choose; 1 for most polls. */
  maxSelections: number
}

/** One response as it came: who, when, and the answers, not yet checked. */
export interface PollVote {
  sender: string
  timestamp: number
  answers: unknown
}

export interface PollTally {
  /** Votes for each answer, every answer present. */
  counts: Record<string, number>
  /** How many people have a vote that counts. */
  voters: number
  /** What this account chose, as answer ids; empty when it has not voted. */
  mine: string[]
}

type Content = Record<string, unknown>

function isObject(value: unknown): value is Content {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Text, however an extensible event writes it: a plain string, an unstable
 * `org.matrix.msc1767.text`, a stable `m.text` (a string, or a list of bodies
 * by type, of which the plain one is wanted), or an old-fashioned `body`.
 */
export function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (!isObject(value)) return ''
  const unstable = value['org.matrix.msc1767.text']
  if (typeof unstable === 'string') return unstable
  const stable = value['m.text']
  if (typeof stable === 'string') return stable
  if (Array.isArray(stable)) {
    const bodies = stable.filter(isObject)
    const plain = bodies.find((b) => b.mimetype === undefined || b.mimetype === 'text/plain') ?? bodies[0]
    if (plain && typeof plain.body === 'string') return plain.body
  }
  return typeof value.body === 'string' ? value.body : ''
}

/** The question and answers of a poll's start, or `null` if it is not one. */
export function readPollStart(content: Content): PollStart | null {
  const poll =
    [content['org.matrix.msc3381.poll.start'], content['m.poll.start'], content['m.poll']].find(isObject) ?? null
  if (!poll) return null
  const question = textOf(poll.question).trim()
  const seen = new Set<string>()
  const answers: PollAnswer[] = []
  for (const raw of Array.isArray(poll.answers) ? poll.answers : []) {
    if (!isObject(raw)) continue
    const id = typeof raw.id === 'string' ? raw.id : typeof raw['m.id'] === 'string' ? raw['m.id'] : ''
    const text = textOf(raw).trim()
    if (id === '' || text === '' || seen.has(id)) continue
    seen.add(id)
    answers.push({ id, text })
  }
  if (question === '' || answers.length === 0) return null
  const max = typeof poll.max_selections === 'number' ? Math.floor(poll.max_selections) : 1
  return {
    question,
    answers,
    // A kind it does not know is read as undisclosed: it shows less, not more.
    disclosed: typeof poll.kind === 'string' && DISCLOSED.has(poll.kind),
    maxSelections: Math.min(Math.max(max, 1), answers.length),
  }
}

/** The answers a response chose, as sent; checked by `tallyPoll`. */
export function readVote(content: Content): unknown {
  for (const key of ['org.matrix.msc3381.poll.response', 'm.poll.response']) {
    const response = content[key]
    if (isObject(response) && 'answers' in response) return response.answers
  }
  return content['m.selections']
}

/**
 * Who chose what, by the MSC's rules.
 *
 * Each person's latest response counts, by when it was sent rather than by
 * the order it arrived in. A response sent after the end does not count. A
 * latest response that names no answer of this poll spoils that person's
 * vote, the earlier ones with it, as the MSC says. Answers beyond the number
 * the poll allows are dropped, and an answer named twice counts once.
 */
export function tallyPoll(
  poll: PollStart,
  votes: readonly PollVote[],
  end: { timestamp: number } | null,
  me: string | null,
): PollTally {
  const ids = new Set(poll.answers.map((answer) => answer.id))
  const latest = new Map<string, PollVote>()
  for (const vote of votes) {
    if (end && vote.timestamp > end.timestamp) continue
    const before = latest.get(vote.sender)
    if (!before || vote.timestamp >= before.timestamp) latest.set(vote.sender, vote)
  }

  const counts: Record<string, number> = Object.fromEntries(poll.answers.map((answer) => [answer.id, 0]))
  let voters = 0
  let mine: string[] = []
  for (const [sender, vote] of latest) {
    if (!Array.isArray(vote.answers)) continue
    const chosen = [...new Set(vote.answers.filter((a): a is string => typeof a === 'string' && ids.has(a)))]
      .slice(0, poll.maxSelections)
    if (chosen.length === 0) continue
    voters += 1
    for (const id of chosen) counts[id] += 1
    if (sender === me) mine = chosen
  }
  return { counts, voters, mine }
}

/** The most answers a poll may have, as Element allows. */
export const MAX_ANSWERS = 20

/**
 * A poll's start, as Element sends it: the unstable names, one answer to
 * choose, and the question and answers again as plain text for clients
 * that do not know polls.
 */
export function pollStartContent(
  question: string,
  answers: readonly string[],
  disclosed: boolean,
  newId: () => string = () => crypto.randomUUID(),
): Record<string, unknown> {
  const text = [question, ...answers.map((answer, i) => `${i + 1}. ${answer}`)].join('\n')
  return {
    'org.matrix.msc3381.poll.start': {
      question: { 'org.matrix.msc1767.text': question, body: question, msgtype: 'm.text' },
      kind: disclosed ? 'org.matrix.msc3381.poll.disclosed' : 'org.matrix.msc3381.poll.undisclosed',
      max_selections: 1,
      answers: answers.map((answer) => ({ id: newId(), 'org.matrix.msc1767.text': answer })),
    },
    'org.matrix.msc1767.text': text,
  }
}
