import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { RoomMemberEvent } from 'matrix-js-sdk'
import type { MatrixClient, RoomMember } from 'matrix-js-sdk'

/**
 * Who is typing in the open room, and telling the room when you are.
 *
 * `m.typing` is an ephemeral event: it is never stored, never part of the
 * room's history, and it does not survive a reload. That is why there is no
 * pure function for it in `@trapez-project/matrix-core` — there is nothing to
 * transform, only a live client to listen to. A hook is the right home.
 *
 * **The server is told at most once every few seconds.** The naive version
 * sends an `m.typing` on every keystroke, which is one HTTP request per
 * character for everybody in the room. Matrix's own answer is the timeout
 * the event carries: the server keeps showing somebody as typing until it
 * expires, so a client only has to speak again shortly before it does.
 */

/** How long the server should keep showing this person as typing. */
const TYPING_TIMEOUT_MS = 8_000

/** How long after the last keystroke the person is considered to have stopped. */
const IDLE_MS = 4_000

/** Re-send no more often than this, however fast somebody types. */
const RESEND_AFTER_MS = 5_000

export function useTyping(
  clientRef: RefObject<MatrixClient | null>,
  currentUserId: string | null,
  currentRoomId: string | null,
) {
  const [typingUserIds, setTypingUserIds] = useState<string[]>([])

  // When the server was last told, and the timer that will tell it the
  // person has stopped. Refs rather than state: changing either must not
  // re-render the message box somebody is typing into.
  const lastSentAt = useRef(0)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingRoomId = useRef<string | null>(null)

  useEffect(() => {
    const client = clientRef.current
    if (!client || !currentRoomId) {
      setTypingUserIds([])
      return
    }

    function readTypingMembers() {
      const room = clientRef.current?.getRoom(currentRoomId as string)
      if (!room) return
      setTypingUserIds(
        room
          .getJoinedMembers()
          .filter((member) => member.typing && member.userId !== currentUserId)
          .map((member) => member.userId),
      )
    }

    function onTyping(_event: unknown, member: RoomMember) {
      if (member.roomId !== currentRoomId) return
      readTypingMembers()
    }

    // The room may already have somebody typing in it when it is opened.
    readTypingMembers()
    client.on(RoomMemberEvent.Typing, onTyping)
    return () => {
      client.off(RoomMemberEvent.Typing, onTyping)
    }
  }, [clientRef, currentUserId, currentRoomId])

  const stopTyping = useCallback(() => {
    const roomId = typingRoomId.current
    typingRoomId.current = null
    lastSentAt.current = 0
    if (idleTimer.current) {
      clearTimeout(idleTimer.current)
      idleTimer.current = null
    }
    if (roomId) clientRef.current?.sendTyping(roomId, false, 0).catch(() => {})
  }, [clientRef])

  /**
   * Say that the person is typing — or has just stopped.
   *
   * Call it on every keystroke; it decides for itself whether that is worth
   * a request.
   */
  const setTyping = useCallback(
    (typing: boolean) => {
      const client = clientRef.current
      const roomId = currentRoomId
      if (!client || !roomId) return

      if (!typing) {
        stopTyping()
        return
      }

      // Leaving the box in one room and starting in another must not leave
      // the first room showing a ghost.
      if (typingRoomId.current && typingRoomId.current !== roomId) stopTyping()

      const now = Date.now()
      if (now - lastSentAt.current > RESEND_AFTER_MS) {
        lastSentAt.current = now
        typingRoomId.current = roomId
        client.sendTyping(roomId, true, TYPING_TIMEOUT_MS).catch(() => {
          // A homeserver that refuses typing notifications is not a reason to
          // stop somebody writing their message.
        })
      }

      if (idleTimer.current) clearTimeout(idleTimer.current)
      idleTimer.current = setTimeout(stopTyping, IDLE_MS)
    },
    [clientRef, currentRoomId, stopTyping],
  )

  // Leaving the room, or the page, while still shown as typing.
  useEffect(() => () => stopTyping(), [stopTyping])

  return { typingUserIds, setTyping }
}
