import { useCallback } from 'react'
import { t } from '@lingui/core/macro'
import { serverOf } from '@trapez-project/matrix-core'
import { useCurrentRoom } from './useCurrentRoom'
import { useMatrix } from './useMatrix'
import { plainError } from '../utils/plainError'
import { NEEDS_OTHERS, shrugged, type CommandName } from '../utils/slashCommands'

/** What came of a command: whether it worked, and what to say about it. */
export interface CommandOutcome {
  ok: boolean
  /** A line under the message box: what happened, or why it did not. */
  say: string | null
}

/**
 * What `/join` was given, as something the server can look up: a room ID
 * as it is, an address with a server as it is (with the `#` it may lack),
 * and a bare name as a channel on this person's own server.
 */
export function channelAddress(typed: string, myUserId: string | null): string {
  const value = typed.trim()
  if (value.startsWith('!')) return value
  const address = value.startsWith('#') ? value : `#${value}`
  if (address.includes(':') || !myUserId) return address
  return `${address}:${serverOf(myUserId)}`
}

interface Options {
  /** Where `/me` and `/shrug` go when typed in a thread. */
  threadRootId?: string
  alsoInChannel?: boolean
  /**
   * Opens the invitation dialog with this name filled in. `/invite` never
   * invites on its own: in an encrypted channel the invitation is what
   * hands over the keys to the past, and the dialog is where that is asked.
   */
  openInvite?: (name: string) => void
  /** Opens the poll dialog with this question filled in. */
  openPoll?: (question: string) => void
}

/**
 * Carries out what was typed after a slash, in the open channel, or in the
 * open thread for what is sent. Never throws: a refusal comes back as a
 * sentence to show under the box, and the box keeps what was typed.
 */
export function useSlashCommands({ threadRootId, alsoInChannel, openInvite, openPoll }: Options = {}): (
  name: CommandName,
  args: string,
) => Promise<CommandOutcome> {
  const {
    currentRoomId,
    currentUserId,
    sendMessage,
    sendEmote,
    setTopic,
    joinChannel,
    createDm,
    joinCall,
    inRoomCall,
    callRoomId,
    callJoining,
  } = useMatrix()
  const onlyMe = useCurrentRoom()?.isSelf === true

  return useCallback(
    async (name: CommandName, args: string): Promise<CommandOutcome> => {
      if (onlyMe && NEEDS_OTHERS.has(name)) {
        return { ok: false, say: t`This works in a conversation with others. Here there is only you.` }
      }
      const address = name === 'join' ? channelAddress(args, currentUserId) : ''
      try {
        switch (name) {
          case 'me':
            await sendEmote(args, threadRootId, alsoInChannel)
            return { ok: true, say: null }
          case 'shrug':
            await sendMessage(shrugged(args), threadRootId, alsoInChannel)
            return { ok: true, say: null }
          case 'topic': {
            if (!currentRoomId) return { ok: false, say: null }
            await setTopic(currentRoomId, args)
            // Named, so that a translator sees `{topic}` rather than `{args}`.
            const topic = args
            return { ok: true, say: t`The topic is now “${topic}”.` }
          }
          case 'invite':
            if (!openInvite) {
              return { ok: false, say: t`To invite somebody, use /invite in the channel, where you can choose how much of the past they see.` }
            }
            openInvite(args)
            return { ok: true, say: null }
          case 'join':
            await joinChannel(address)
            return { ok: true, say: null }
          case 'dm':
            // Opens the conversation there is, or starts one, as the
            // sidebar's form does.
            await createDm(args)
            return { ok: true, say: null }
          case 'call':
            // "/call me when you are back" is a message that happens to
            // start like a command. Starting a call on it would be a nasty
            // surprise, so it stays in the box with a word on how to send it.
            if (args !== '') {
              return { ok: false, say: t`/call takes nothing after it. To send this as a message, begin it with //.` }
            }
            if (!currentRoomId) return { ok: false, say: null }
            // Joining again would hang up and rejoin the call you are in.
            // Connected is not enough to be counted among the call's members:
            // that waits for the server to hand back your membership, and a
            // second /call in between joined again. The call this device is
            // in says so sooner.
            //
            // Asked before "still joining", because the call here can be
            // both: the bar says Connected while the microphone is still
            // being published, which in an encrypted call takes a moment
            // longer. A second /call in that moment used to say nothing at
            // all — the browser test for it went red with encrypted calls.
            if (inRoomCall || callRoomId === currentRoomId) {
              return { ok: true, say: t`You are already in the call here.` }
            }
            if (callJoining) return { ok: true, say: null }
            // Not waited for. Joining reports its own trouble in the call
            // bar, and while it ran the box counted as still sending: a
            // second /call typed in that moment, after the bar already said
            // Connected, was swallowed without a word.
            void joinCall(currentRoomId)
            return { ok: true, say: null }
          case 'poll':
            // Answers are typed one to a field; a dialog is where they fit.
            if (!openPoll) {
              return { ok: false, say: t`To start a poll, use /poll in the channel rather than in a thread.` }
            }
            openPoll(args)
            return { ok: true, say: null }
        }
      } catch (error) {
        return { ok: false, say: explainFailure(name, address, error) }
      }
    },
    [
      onlyMe,
      threadRootId,
      alsoInChannel,
      openInvite,
      openPoll,
      currentRoomId,
      currentUserId,
      sendMessage,
      sendEmote,
      setTopic,
      joinChannel,
      createDm,
      joinCall,
      inRoomCall,
      callRoomId,
      callJoining,
    ],
  )
}

function explainFailure(name: CommandName, address: string, error: unknown): string {
  switch (name) {
    case 'me':
    case 'shrug':
      return plainError(error, t`The message could not be sent. Try again.`)
    case 'topic':
      return plainError(error, t`The topic could not be changed.`, {
        words: { M_FORBIDDEN: t`You are not allowed to change the topic of this channel.` },
      })
    case 'invite':
      // Nothing is sent here; the dialog says what came of it.
      return plainError(error, t`The invitation could not be sent.`)
    case 'join':
      return plainError(error, t`You could not join this channel. Try again.`, {
        words: {
          M_FORBIDDEN: t`This channel takes members by invitation only.`,
          M_NOT_FOUND: t`There is no channel at ${address}.`,
        },
      })
    case 'dm':
      // The same sentences as the form in the sidebar.
      return plainError(error, t`The conversation could not be started.`, {
        words: { M_NOT_FOUND: t`There is no such person on that server.` },
      })
    case 'call':
      // A call that cannot start says why in the call bar; this is only for
      // what fails before it gets that far.
      return plainError(error, t`The call could not start. Try again.`)
    case 'poll':
      // Nothing is sent here; the dialog says what came of it.
      return plainError(error, t`The poll could not be started. Try again.`)
  }
}
