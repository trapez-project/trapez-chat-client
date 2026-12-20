import { useContext } from 'react'
import { Ctx } from '../context/MatrixContext'
import type { RoomMember } from '../types/matrix'

/**
 * What the message box needs from the open room, when nobody hands it in.
 *
 * `MessageInput` takes everything as props, and that is the shape worth
 * keeping: it is the one component in this client that can be rendered and
 * tested without a Matrix client anywhere near it. Mentions and typing
 * notifications need the room's member list and a live connection, which
 * props would be the right way to supply — except that the component that
 * renders the message box is not this package's to change.
 *
 * So: the props win whenever they are given, and this is the fallback. A
 * `MessageInput` rendered on its own, with no provider above it, gets empty
 * answers and behaves exactly as it did before — which is why the seventeen
 * tests that render it bare still say what they said.
 *
 * When the composer can be handed these as props, delete this file and pass
 * them; nothing else has to change.
 */
export interface ComposerExtras {
  /** Who can be mentioned in the open room. */
  members: RoomMember[]
  /** Who is signed in, so that they are not offered their own name. */
  myUserId: string | null
  /** Tell the room that somebody is typing, or has stopped. */
  onTyping: (typing: boolean) => void
  /** Who else is typing, by the name the room knows them under. */
  typingNames: string[]
}

const NOBODY: ComposerExtras = {
  members: [],
  myUserId: null,
  onTyping: () => {},
  typingNames: [],
}

export function useComposerExtras(): ComposerExtras {
  // Deliberately `useContext` rather than `useMatrix`: the latter throws when
  // there is no provider, and "no provider" is a supported case here.
  const ctx = useContext(Ctx)
  if (!ctx) return NOBODY

  const members = ctx.currentRoomId ? ctx.getRoomMembers(ctx.currentRoomId) : []
  const byId = new Map(members.map((member) => [member.userId, member.displayName]))

  return {
    members,
    myUserId: ctx.currentUserId,
    onTyping: ctx.setTyping,
    typingNames: ctx.typingUserIds.map((userId) => byId.get(userId) ?? userId),
  }
}
