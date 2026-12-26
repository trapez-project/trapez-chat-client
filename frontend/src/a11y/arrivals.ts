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
 * own messages are left out; you know what you just said.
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
  const fromOthers = (message: Arrival) => message.sender !== me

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
const ATTACHMENT: Record<string, string> = {
  'm.image': 'a picture',
  'm.video': 'a video',
  'm.audio': 'a recording',
  'm.file': 'a file',
}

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
  if (message.unreadable) return `${name} sent a message this device cannot read`
  const attachment = ATTACHMENT[message.msgtype]
  if (attachment) return `${name} sent ${attachment}${message.fileName ? `, ${message.fileName}` : ''}`
  if (message.msgtype === 'm.emote') return `${name} ${shortened(message.body)}`
  return `${name}: ${shortened(message.body)}`
}

/** One sentence for what arrived, or null when nothing did. */
export function summarise(arrivals: readonly Arrival[]): string | null {
  if (arrivals.length === 0) return null
  if (arrivals.length === 1) return announceOne(arrivals[0])

  const names = [...new Set(arrivals.map(spokenName))]
  const from =
    names.length === 1
      ? names[0]
      : names.length === 2
        ? `${names[0]} and ${names[1]}`
        : `${names.length} people`
  return `${arrivals.length} new messages from ${from}`
}
