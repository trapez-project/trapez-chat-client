import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient, Room } from 'matrix-js-sdk'
import {
  buildMessages,
  buildThreadMessages,
  hasOlderMessages,
  loadHistoryToStart,
  loadOlderMessages,
} from '../matrix/timeline'
import type { OlderMessages } from '../matrix/timeline'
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

  // History: whether there is more of it, and whether we are fetching it.
  const [canLoadOlder, setCanLoadOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  // One request at a time. Two fetches in flight interleave their results
  // and leave the scroll anchoring measuring against a list that moved
  // underneath it — a jump that is almost impossible to reproduce on purpose.
  const loadingOlderRef = useRef(false)

  useEffect(() => { currentRoomIdRef.current = currentRoomId }, [currentRoomId])
  useEffect(() => { threadEventIdRef.current = threadEventId }, [threadEventId])

  // Selecting a room shows what is already in it; anything arriving later
  // comes through `refreshCurrentRoom`.
  useEffect(() => {
    if (!currentRoomId || !clientRef.current) {
      setMessages([])
      setCanLoadOlder(false)
      return
    }
    const room = clientRef.current.getRoom(currentRoomId)
    if (room) {
      setMessages(buildMessages(room))
      setCanLoadOlder(hasOlderMessages(room))
    }
  }, [currentRoomId, clientRef])

  const refreshCurrentRoom = useCallback(() => {
    const roomId = currentRoomIdRef.current
    if (!roomId || !clientRef.current) return
    const room = clientRef.current.getRoom(roomId)
    if (!room) return
    setMessages(buildMessages(room))
    setCanLoadOlder(hasOlderMessages(room))
    const threadId = threadEventIdRef.current
    if (threadId) setThreadMessages(buildThreadMessages(room, threadId))
  }, [clientRef])

  /**
   * Fetch more history for the room that is open.
   *
   * `fetch` is handed in so that both buttons — one page, or all the way to
   * the start — share the one piece of bookkeeping that matters: nothing else
   * may be fetching, and the caller has to be told when it is over so it can
   * put the scroll position back. The return value says whether anything was
   * fetched at all, which is what the caller waits on before measuring.
   */
  const fetchOlder = useCallback(
    async (
      fetch: (client: MatrixClient, room: Room) => Promise<OlderMessages>,
    ): Promise<boolean> => {
      if (loadingOlderRef.current) return false
      const roomId = currentRoomIdRef.current
      const client = clientRef.current
      if (!roomId || !client) return false
      const room = client.getRoom(roomId)
      if (!room) return false

      loadingOlderRef.current = true
      setLoadingOlder(true)
      try {
        const { messages: older, reachedStart } = await fetch(client, room)
        // The room may have changed underneath us while the request was out.
        if (currentRoomIdRef.current !== roomId) return false
        setMessages(older)
        setCanLoadOlder(!reachedStart)
        return true
      } catch (error) {
        // A failed fetch is not the end of the history: leave the button
        // there so the person can try again.
        console.error('[timeline] could not load older messages', error)
        return false
      } finally {
        loadingOlderRef.current = false
        setLoadingOlder(false)
      }
    },
    [clientRef],
  )

  /** One page of older messages. */
  const loadOlder = useCallback(
    () => fetchOlder((client, room) => loadOlderMessages(client, room)),
    [fetchOlder],
  )

  /** Back to the first message anybody ever sent in this room. */
  const loadToStart = useCallback(
    () => fetchOlder((client, room) => loadHistoryToStart(client, room)),
    [fetchOlder],
  )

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
    setCanLoadOlder(false)
    closeThread()
  }, [closeThread])

  return {
    currentRoomId,
    currentRoomIdRef,
    messages,
    threadEventId,
    threadMessages,
    canLoadOlder,
    loadingOlder,
    loadOlder,
    loadToStart,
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
