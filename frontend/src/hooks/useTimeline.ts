import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import { buildMessages, buildThreadMessages } from '../matrix/timeline'
import {
  sendEdit as sendEditEvent,
  sendFile as sendFileEvent,
  sendText,
} from '../matrix/messages'
import type { MatrixMessage } from '../types/matrix'

/**
 * The room that is open, what is in it, and the thread beside it.
 *
 * The refs exist because the client's event handlers outlive any one render:
 * a message arriving has to be matched against the room that is open *now*,
 * not the one that was open when the handler was registered.
 */
export function useTimeline(clientRef: RefObject<MatrixClient | null>) {
  const currentRoomIdRef = useRef<string | null>(null)
  const threadEventIdRef = useRef<string | null>(null)

  const [currentRoomId, setCurrentRoomId] = useState<string | null>(null)
  const [messages, setMessages] = useState<MatrixMessage[]>([])
  const [threadEventId, setThreadEventId] = useState<string | null>(null)
  const [threadMessages, setThreadMessages] = useState<MatrixMessage[]>([])

  useEffect(() => { currentRoomIdRef.current = currentRoomId }, [currentRoomId])
  useEffect(() => { threadEventIdRef.current = threadEventId }, [threadEventId])

  // Selecting a room shows what is already in it; anything arriving later
  // comes through `refreshCurrentRoom`.
  useEffect(() => {
    if (!currentRoomId || !clientRef.current) {
      setMessages([])
      return
    }
    const room = clientRef.current.getRoom(currentRoomId)
    if (room) setMessages(buildMessages(room))
  }, [currentRoomId, clientRef])

  const refreshCurrentRoom = useCallback(() => {
    const roomId = currentRoomIdRef.current
    if (!roomId || !clientRef.current) return
    const room = clientRef.current.getRoom(roomId)
    if (!room) return
    setMessages(buildMessages(room))
    const threadId = threadEventIdRef.current
    if (threadId) setThreadMessages(buildThreadMessages(room, threadId))
  }, [clientRef])

  const closeThread = useCallback(() => {
    setThreadEventId(null)
    setThreadMessages([])
  }, [])

  /** Shows a room. A thread belongs to the room it is in, so it closes. */
  const selectRoom = useCallback((roomId: string | null) => {
    setCurrentRoomId(roomId)
    closeThread()
  }, [closeThread])

  const openThread = useCallback((eventId: string) => {
    setThreadEventId(eventId)
    const roomId = currentRoomIdRef.current
    if (!roomId || !clientRef.current) return
    const room = clientRef.current.getRoom(roomId)
    if (room) setThreadMessages(buildThreadMessages(room, eventId))
  }, [clientRef])

  const sendMessage = useCallback(
    async (body: string, threadRootId?: string, alsoInChannel = true) => {
      if (!clientRef.current || !currentRoomIdRef.current) return
      await sendText(clientRef.current, currentRoomIdRef.current, body, {
        threadRootId,
        alsoInChannel,
      })
    },
    [clientRef],
  )

  const sendFile = useCallback(
    async (file: File, threadRootId?: string, alsoInChannel = true) => {
      if (!clientRef.current || !currentRoomIdRef.current) return
      await sendFileEvent(clientRef.current, currentRoomIdRef.current, file, {
        threadRootId,
        alsoInChannel,
      })
    },
    [clientRef],
  )

  const sendEdit = useCallback(
    async (roomId: string, eventId: string, newBody: string) => {
      if (!clientRef.current) return
      await sendEditEvent(clientRef.current, roomId, eventId, newBody)
    },
    [clientRef],
  )

  const reset = useCallback(() => {
    setCurrentRoomId(null)
    setMessages([])
    closeThread()
  }, [closeThread])

  return {
    currentRoomId,
    currentRoomIdRef,
    messages,
    threadEventId,
    threadMessages,
    selectRoom,
    openThread,
    closeThread,
    refreshCurrentRoom,
    sendMessage,
    sendFile,
    sendEdit,
    reset,
  }
}
