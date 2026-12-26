import type { HistoryChoice, HistoryOptions } from '../types/matrix'

/**
 * What the invitation screen should say about the channel's past.
 *
 * The question "does this newcomer get to read what was said before them"
 * has an honest answer only some of the time, and the whole point of this
 * file is to keep the interface from pretending otherwise.
 *
 * Matrix applies `m.room.history_visibility` at the moment an event is
 * *sent*. A client cannot reach back and withdraw what the room was already
 * handing out — the specification says so in as many words. So in a channel
 * the server can read, there is nothing to decide: whoever joins reads the
 * lot, and the only useful thing an interface can do is say so.
 *
 * In an encrypted channel the server never had anything but ciphertext. What
 * makes the past readable is the keys, and the keys travel only if this
 * client sends them with the invitation. There the question is real, and it
 * is worth asking.
 *
 * See `doc/encryption.md`.
 */

/** Either a question worth asking, or a fact worth stating. */
export type InviteHistoryView =
  | {
      kind: 'choice'
      /** What the channel does today, and so what the form starts on. */
      choice: HistoryChoice
      /** Whether part of the past is beyond reach whichever answer is given. */
      partialPast: boolean
    }
  | { kind: 'statement'; text: string }

/** The two answers, as they are put to somebody. */
export const HISTORY_OPTION_TEXT: Record<HistoryChoice, { label: string; hint: string }> = {
  everything: {
    label: 'Everything that was said before them',
    hint: 'Trapez hands over the keys to this channel\'s past. Those only reach somebody whose own device has recovery set up.',
  },
  'from-join': {
    label: 'Only what is said once they are in',
    hint: 'Earlier messages stay unreadable to them.',
  },
}

/**
 * Shown when the channel is currently holding its past back.
 *
 * Switching it back to sharing does not undo that. A message key is marked
 * at the moment it is made with whether it may be passed on later, and keys
 * made while the channel was closed carry no such mark — so they are not in
 * the bundle an invitation sends, whatever the channel says today.
 */
export const PARTIAL_PAST_NOTE =
  'Whatever was said while this channel was holding its past back stays unreadable either way: those keys were never kept to be passed on.'

const NOT_ENCRYPTED =
  'This channel is not encrypted, so anyone who joins reads everything in it. Matrix settles that when a message is sent rather than when somebody arrives, so it is not a decision left to make now.'

const DEVICE_NOT_VERIFIED =
  'This device is not verified, so it cannot hand over the keys to earlier messages — whoever you invite will find them unreadable. Verify this device in Settings to be able to pass the past on.'

const FIXED: Record<HistoryChoice, string> = {
  everything:
    'New members of this channel are given everything that was said before them. Changing that takes a moderator.',
  'from-join':
    'New members of this channel start from the moment they join. Changing that takes a moderator.',
}

/** Works out which of the two the screen is in. `null` until the room is known. */
export function inviteHistoryView(options: HistoryOptions | null): InviteHistoryView | null {
  if (!options) return null
  if (options.reach === 'future-only') return { kind: 'statement', text: NOT_ENCRYPTED }
  if (options.blocker === 'device-not-verified') {
    return { kind: 'statement', text: DEVICE_NOT_VERIFIED }
  }
  if (!options.mayChange) return { kind: 'statement', text: FIXED[options.choice] }

  return { kind: 'choice', choice: options.choice, partialPast: options.choice === 'from-join' }
}
