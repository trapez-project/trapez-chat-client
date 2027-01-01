import { plural, t } from '@lingui/core/macro'
import { CALL_ENTRY } from '../matrix/timeline'
import { POLL_ENTRY } from '../matrix/polls'
import { reminderText } from '../matrix/reminders'
import { attachmentSentence, unreadableSentence } from './speech'

/**
 * What a screen reader is told when messages arrive in the open conversation.
 *
 * The timeline used to be the live region itself, and a live region reads out
 * everything added to it. Twenty messages arriving at once — a busy channel, or
 * a laptop catching up after it woke — were read out twenty times, one after
 * another, for as long as that takes, and nothing else could be heard until it
 * was over. So the timeline no longer speaks. This decides what is said
 * instead: one message in full, a burst as one sentence. The messages
 * themselves are all in the timeline, to be read when the person chooses.
 */

/** The parts of a message an announcement needs. */
export interface Arrival {
  eventId: string
  sender: string
  senderDisplayName: string
  body: string
  msgtype: string
  timestamp: number
  fileName?: string
  unreadable?: 'no-key'
  /** Set on a reminder, which comes in the person's own name. */
  reminder?: object
}

/** Longer than this, a message is cut short; the rest is in the timeline. */
const SPOKEN_LENGTH = 140

/**
 * How far the server's clock and this computer's may disagree before an empty
 * room filling up is taken for history rather than news. See `arrivedSince`.
 */
const CLOCK_SLACK_MS = 60_000

/**
 * How long after a room is opened its list may still be filling with what was
 * already there. The history usually arrives a moment after the room opens,
 * into a list that was empty for that moment.
 */
const SETTLING_MS = 1500

/**
 * The messages that arrived at the end of the list since it was last seen.
 *
 * Arrivals are what comes after the newest message the previous list and this
 * one have in common. That rules out what should not be announced: older
 * history fetched by scrolling up lands *before* it, and a list replaced
 * wholesale — another room — has nothing in common with the last one. Your
 * own messages are left out; you know what you just said. A reminder is yours
 * too, and is not left out: it was set long before it arrives.
 *
 * An empty previous list has nothing in common with anything, and means one
 * of two things: a room whose history is still loading, or a room nobody had
 * written in, now getting its first message. Right after the room opened it
 * is the history, however recent. Later, only what was sent after the room
 * opened is news, which keeps a history that took long to load from being
 * read out; the slack covers a server clock running a little ahead of this one.
 */
export function arrivedSince(
  previous: readonly Arrival[],
  next: readonly Arrival[],
  me: string | null,
  openedAt: number,
  now: number,
): Arrival[] {
  // A ring is left in the channel as a line of its own (CALL_ENTRY), with no
  // body. It is not a message to announce: the panel that rings says who is
  // calling, and "Anna:" followed by nothing would be all this could add.
  const fromOthers = (message: Arrival) =>
    (message.sender !== me || message.reminder !== undefined) && message.msgtype !== CALL_ENTRY

  if (previous.length === 0) {
    if (now - openedAt < SETTLING_MS) return []
    return next.filter(
      (message) => fromOthers(message) && message.timestamp >= openedAt - CLOCK_SLACK_MS,
    )
  }

  // The newest message still there. Searched from the end, because the very
  // last one may be gone: your own message is shown first under a stand-in
  // id, which the server's answer replaces.
  let anchor = -1
  for (let i = previous.length - 1; i >= 0 && anchor === -1; i--) {
    anchor = next.findIndex((message) => message.eventId === previous[i].eventId)
  }
  if (anchor === -1) return []

  const seen = new Set(previous.map((message) => message.eventId))
  return next.slice(anchor + 1).filter((message) => !seen.has(message.eventId) && fromOthers(message))
}

/** How a message that is not text is spoken of. */
function spokenName(message: Arrival): string {
  return message.senderDisplayName || message.sender
}

function shortened(text: string): string {
  const body = text.trim()
  return body.length > SPOKEN_LENGTH ? `${body.slice(0, SPOKEN_LENGTH).trimEnd()}…` : body
}

/** One message, said the way a person would say it. */
function announceOne(message: Arrival): string {
  const name = spokenName(message)
  if (message.unreadable) return unreadableSentence(name)
  if (message.reminder) return shortened(reminderText(message.body))
  const attachment = attachmentSentence(name, message.msgtype, message.fileName)
  if (attachment) return attachment
  if (message.msgtype === 'm.emote') return `${name} ${shortened(message.body)}`
  if (message.msgtype === POLL_ENTRY) {
    // The body is the question and then the answers; the question is enough.
    const question = shortened(message.body.split('\n')[0])
    return t`${name} started a poll: ${question}`
  }
  return `${name}: ${shortened(message.body)}`
}

/** One sentence for what arrived, or null when nothing did. */
export function summarise(arrivals: readonly Arrival[]): string | null {
  if (arrivals.length === 0) return null
  if (arrivals.length === 1) return announceOne(arrivals[0])

  const names = [...new Set(arrivals.map(spokenName))]
  const count = arrivals.length
  // Whole sentences, so that "and" and the plural agree in every language.
  if (names.length === 1) {
    const name = names[0]
    return plural(count, { one: `# new message from ${name}`, other: `# new messages from ${name}` })
  }
  if (names.length === 2) {
    const [first, second] = names
    return plural(count, {
      one: `# new message from ${first} and ${second}`,
      other: `# new messages from ${first} and ${second}`,
    })
  }
  const people = names.length
  return plural(count, {
    one: `# new message from ${people} people`,
    other: `# new messages from ${people} people`,
  })
}
