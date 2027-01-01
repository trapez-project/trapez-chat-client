import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'

/**
 * Commands typed into the message box: `/me waves`, `/topic …`.
 *
 * Only what is cheaper typed than clicked, and what people bring with them
 * from other chat programs. Each one does something the interface can do
 * elsewhere too, so a command is a shortcut, never the only way.
 *
 * What counts as a command is deliberately narrow: a slash, a word, then a
 * space or the end. `/etc/hosts is wrong` is a message, not an unknown
 * command, and a message that has to begin with a command-like word is sent
 * by typing two slashes.
 */

export type CommandName = 'me' | 'shrug' | 'topic' | 'invite' | 'join' | 'dm' | 'call' | 'poll'

export interface CommandSpec {
  name: CommandName
  /**
   * What goes after it, as the list shows it. Translated where shown.
   * Absent for a command that takes nothing, like `/call`.
   */
  argument?: MessageDescriptor
  /**
   * What to say when it is sent with nothing after it. Absent for a
   * command that does something without, like `/shrug` on its own.
   * A sentence per command, because "needs a {thing}" cannot be
   * translated: the article changes with the thing.
   */
  whenMissing?: MessageDescriptor
  /** One line on what it does. Translated where shown. */
  description: MessageDescriptor
}

/** In the order the list offers them. */
export const COMMANDS: readonly CommandSpec[] = [
  {
    name: 'me',
    argument: msg({ message: 'action', comment: 'After /me in the list of commands: what you do' }),
    whenMissing: msg`Write what you do after /me, as in “/me waves”.`,
    description: msg`Say it as something you do: “Anna waves”`,
  },
  {
    name: 'shrug',
    argument: msg({ message: 'message', comment: 'After /shrug in the list of commands, optional' }),
    description: msg`Send a message with a shrug at the end`,
  },
  {
    name: 'topic',
    argument: msg({ message: 'topic', comment: 'After /topic in the list of commands: the new topic' }),
    whenMissing: msg`Write the new topic after /topic.`,
    description: msg`Change the topic of this channel`,
  },
  {
    name: 'invite',
    argument: msg({ message: 'name', comment: 'After /invite in the list of commands: who to invite' }),
    whenMissing: msg`Write who to invite after /invite, as in “/invite @anna:example.org”.`,
    description: msg`Invite someone to this channel`,
  },
  {
    name: 'join',
    argument: msg({ message: '#channel', comment: 'After /join in the list of commands: a channel address' }),
    whenMissing: msg`Write the channel’s address after /join, as in “/join #general”.`,
    description: msg`Join a channel by its address`,
  },
  {
    name: 'dm',
    argument: msg({ message: 'name', comment: 'After /dm in the list of commands: who to write to' }),
    whenMissing: msg`Write who you want to write to after /dm, as in “/dm @anna:example.org”.`,
    description: msg`Write to someone directly`,
  },
  {
    name: 'call',
    description: msg`Start the call here, or join it`,
  },
  {
    name: 'poll',
    argument: msg({ message: 'question', comment: 'After /poll in the list of commands, optional: the question to ask' }),
    description: msg`Start a poll`,
  },
]

/** What makes no sense in a conversation with nobody but oneself. */
export const NEEDS_OTHERS: ReadonlySet<CommandName> = new Set(['invite', 'call', 'poll'])

export type ParsedCommand =
  /** Not a command: send it as it is. */
  | { kind: 'text'; body: string }
  | { kind: 'command'; name: CommandName; args: string }
  /** Looks like a command, but there is none by that name. */
  | { kind: 'unknown'; name: string }
  /** A command that needs something after it, without it. */
  | { kind: 'missing'; name: CommandName; hint: MessageDescriptor }

const COMMAND = /^\/([A-Za-z]+)(?=\s|$)([\s\S]*)$/

/** What a finished message in the box asks for. */
export function parseCommand(text: string): ParsedCommand {
  if (text.startsWith('//')) return { kind: 'text', body: text.slice(1) }
  const match = COMMAND.exec(text)
  if (!match) return { kind: 'text', body: text }
  const name = match[1].toLowerCase()
  const args = match[2].trim()
  const spec = COMMANDS.find((command) => command.name === name)
  if (!spec) return { kind: 'unknown', name }
  if (spec.whenMissing && args === '') return { kind: 'missing', name: spec.name, hint: spec.whenMissing }
  return { kind: 'command', name: spec.name, args }
}

/**
 * The commands to offer while a name is being typed: the box holds a slash
 * and letters, nothing else yet. `onlyMe` leaves out those that need
 * somebody else.
 */
export function commandsMatching(text: string, { onlyMe = false } = {}): CommandSpec[] {
  const match = /^\/([A-Za-z]*)$/.exec(text)
  if (!match) return []
  const typed = match[1].toLowerCase()
  return COMMANDS.filter((command) => command.name.startsWith(typed) && !(onlyMe && NEEDS_OTHERS.has(command.name)))
}

/**
 * ¯\_(ツ)_/¯ as Markdown. The backslash and both underscores are escaped:
 * sent as typed, the arm would vanish and the face would turn italic.
 */
const SHRUG = '¯\\\\\\_(ツ)\\_/¯'

/** The message with a shrug at the end, ready to be formatted and sent. */
export function shrugged(text: string): string {
  return text === '' ? SHRUG : `${text} ${SHRUG}`
}
