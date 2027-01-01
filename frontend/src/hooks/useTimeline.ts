import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient, Room } from 'matrix-js-sdk'
import {
  buildMessages,
  buildThreadMessages,
  hasOlderMessages,
  loadHistoryToStart,
  loadHistoryUntil,
  isLoaded,
  loadOlderMessages,
} from '../matrix/timeline'
import type { OlderMessages } from '../matrix/timeline'
import { filesWithThreads, loadHistoryUntilMoreFiles, type ChannelFiles } from '../matrix/channelFiles'
import { eventSource as sourceOf } from '../matrix/eventSource'
import {
  aggregateReactions,
  canPin,
  canRedact,
  pinnedEventIds as pinnedFromState,
  redactEvent,
  replyTargets as replyTargetsOf,
  roomCreators,
  sendEdit as sendEditEvent,
  sendFile as sendFileEvent,
  sendPollEnd,
  sendPollStart,
  sendPollVote,
  sendReaction,
  sendReply as sendReplyEvent,
  sendText,
  setPinnedEvents,
  togglePinned as togglePinnedList,
} from '../matrix/messages'
import type { OutgoingPreview, PowerLevels, ReactionGroup } from '../matrix/messages'
import type { MatrixMessage } from '../types/matrix'
import { pollStartContent } from '../matrix/polls'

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
  const [reactions, setReactions] = useState<Record<string, ReactionGroup[]>>({})
  const [replyTargets, setReplyTargets] = useState<Record<string, string>>({})
  const [pinned, setPinned] = useState<string[]>([])
  const [powerLevels, setPowerLevels] = useState<PowerLevels | undefined>(undefined)
  // Who you are, kept in state rather than read from the client while
  // rendering: what the room allows depends on it, and a ref read during
  // render would not re-render when it changed.
  const [myUserId, setMyUserId] = useState<string | null>(null)
  // Whoever made the room. In a version 12 room — which is what Synapse makes
  // today — that is the only record of their power: the power levels event
  // names nobody.
  const [creators, setCreators] = useState<string[]>([])

  // History: whether there is more of it, and whether we are fetching it.
  const [canLoadOlder, setCanLoadOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  // One request at a time. Two fetches in flight interleave their results
  // and leave the scroll anchoring measuring against a list that moved
  // underneath it — a jump that is almost impossible to reproduce on purpose.
  const loadingOlderRef = useRef(false)

  useEffect(() => { currentRoomIdRef.current = currentRoomId }, [currentRoomId])
  useEffect(() => { threadEventIdRef.current = threadEventId }, [threadEventId])

  /**
   * Everything the open room says about its messages, read in one pass.
   *
   * The messages themselves, what people have reacted with, which message
   * each reply answers, what is pinned, and what this person is allowed to
   * do. Reactions and replies are kept beside the messages rather than inside
   * them because `MatrixMessage` is the shared library's type: the archivar
   * renders the same shape, and this is the client's own view of the room.
   */
  /**
   * What the timeline's events say *about* each other: reactions and replies.
   *
   * Separate from `readRoom` because loading older messages needs it on its
   * own. Those events join the live timeline without the room being selected
   * again, and some of them carry reactions or answer a message further up —
   * so without this the history would arrive stripped of both.
   */
  const readRelations = useCallback((room: Room) => {
    const events = room.getLiveTimeline().getEvents()
    const userId = clientRef.current?.getUserId() ?? null
    setMyUserId(userId)
    setReactions(aggregateReactions(events, userId))
    setReplyTargets(replyTargetsOf(events))
  }, [clientRef])

  const readRoom = useCallback((room: Room) => {
    setCanLoadOlder(hasOlderMessages(room))
    setMessages(buildMessages(room))
    readRelations(room)
    setPinned(pinnedFromState(
      room.currentState.getStateEvents('m.room.pinned_events', '')?.getContent(),
    ))
    setPowerLevels(
      room.currentState.getStateEvents('m.room.power_levels', '')?.getContent() as
        | PowerLevels
        | undefined,
    )
    const create = room.currentState.getStateEvents('m.room.create', '')
    setCreators(roomCreators(create?.getSender(), create?.getContent()))
  }, [readRelations])

  const forgetRoom = useCallback(() => {
    setMessages([])
    setCanLoadOlder(false)
    setReactions({})
    setReplyTargets({})
    setPinned([])
    setPowerLevels(undefined)
    setCreators([])
  }, [])

  // Selecting a room shows what is already in it; anything arriving later
  // comes through `refreshCurrentRoom`.
  useEffect(() => {
    if (!currentRoomId || !clientRef.current) {
      forgetRoom()
      return
    }
    const room = clientRef.current.getRoom(currentRoomId)
    if (room) readRoom(room)
  }, [currentRoomId, clientRef, readRoom, forgetRoom])

  const refreshCurrentRoom = useCallback(() => {
    const roomId = currentRoomIdRef.current
    if (!roomId || !clientRef.current) return
    const room = clientRef.current.getRoom(roomId)
    if (!room) return
    readRoom(room)
    const threadId = threadEventIdRef.current
    if (threadId) setThreadMessages(buildThreadMessages(room, threadId))
  }, [clientRef, readRoom])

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
        readRelations(room)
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
    [clientRef, readRelations],
  )

  /** Waits for a fetch that is already out, for as long as ten seconds. */
  const fetchSettled = useCallback(async () => {
    for (let waited = 0; loadingOlderRef.current && waited < 100; waited++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }, [])

  /** One page of older messages. */
  const loadOlder = useCallback(
    () => fetchOlder((client, room) => loadOlderMessages(client, room)),
    [fetchOlder],
  )

  /**
   * Back to the first message anybody ever sent in this room.
   *
   * It waits its turn rather than being dropped: reaching for the button
   * scrolls to the top, and that alone sends for a page.
   */
  const loadToStart = useCallback(
    async () => {
      const roomId = currentRoomIdRef.current
      await fetchSettled()
      if (currentRoomIdRef.current !== roomId) return false
      return fetchOlder((client, room) => loadHistoryToStart(client, room))
    },
    [fetchOlder, fetchSettled],
  )

  /** The files among the open conversation's messages, and in their threads. */
  const listFiles = useCallback((channel: readonly MatrixMessage[]): ChannelFiles => {
    const roomId = currentRoomIdRef.current
    const room = roomId ? clientRef.current?.getRoom(roomId) : null
    return room ? filesWithThreads(room, channel) : { files: [], unreadable: 0 }
  }, [clientRef])

  /**
   * Older history, until it holds another file. Through the same door as a
   * page scrolled for, so the conversation on screen knows what is loaded.
   */
  const loadOlderFiles = useCallback(
    () => fetchOlder((client, room) => loadHistoryUntilMoreFiles(client, room)),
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
    async (body: string, threadRootId?: string, alsoInChannel = true, preview?: OutgoingPreview) => {
      if (!clientRef.current || !currentRoomIdRef.current) return
      await sendText(clientRef.current, currentRoomIdRef.current, body, {
        threadRootId,
        alsoInChannel,
        preview,
      })
    },
    [clientRef],
  )

  /** `/me waves`: the same as a message, said as something the sender does. */
  const sendEmote = useCallback(
    async (body: string, threadRootId?: string, alsoInChannel = true) => {
      if (!clientRef.current || !currentRoomIdRef.current) return
      await sendText(clientRef.current, currentRoomIdRef.current, body, { threadRootId, alsoInChannel, emote: true })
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

  /** Answers a message, inline in the channel rather than in a thread. */
  const sendReply = useCallback(
    async (body: string, replyToEventId: string) => {
      if (!clientRef.current || !currentRoomIdRef.current) return
      await sendReplyEvent(clientRef.current, currentRoomIdRef.current, body, replyToEventId)
    },
    [clientRef],
  )

  /**
   * Adds your reaction, or takes it back if it was already there.
   *
   * Taking one back is a redaction of the reaction event you sent, which is
   * why the aggregation carries its id.
   */
  const toggleReaction = useCallback(
    async (eventId: string, key: string) => {
      const roomId = currentRoomIdRef.current
      if (!clientRef.current || !roomId) return
      const mine = reactions[eventId]?.find((group) => group.key === key)?.mineEventId
      if (mine) await redactEvent(clientRef.current, roomId, mine)
      else await sendReaction(clientRef.current, roomId, eventId, key)
    },
    [clientRef, reactions],
  )

  /** Starts a poll in the open room, with one answer to choose. */
  const startPoll = useCallback(
    async (question: string, answers: string[], disclosed: boolean, threadRootId?: string, alsoInChannel?: boolean) => {
      const roomId = currentRoomIdRef.current
      if (!clientRef.current || !roomId) return
      await sendPollStart(clientRef.current, roomId, pollStartContent(question, answers, disclosed), {
        threadRootId,
        alsoInChannel,
      })
    },
    [clientRef],
  )

  /** Votes in a poll in the open room; an empty list takes the vote back. */
  const votePoll = useCallback(
    async (pollId: string, answers: string[]) => {
      const roomId = currentRoomIdRef.current
      if (!clientRef.current || !roomId) return
      await sendPollVote(clientRef.current, roomId, pollId, answers)
    },
    [clientRef],
  )

  /** Ends a poll in the open room; `text` is the result in words. */
  const endPoll = useCallback(
    async (pollId: string, text: string) => {
      const roomId = currentRoomIdRef.current
      if (!clientRef.current || !roomId) return
      await sendPollEnd(clientRef.current, roomId, pollId, text)
    },
    [clientRef],
  )

  const deleteMessage = useCallback(
    async (roomId: string, eventId: string) => {
      if (!clientRef.current) return
      await redactEvent(clientRef.current, roomId, eventId)
    },
    [clientRef],
  )

  /** Pins a message, or unpins it. The room holds one list, so both rewrite it. */
  const togglePinned = useCallback(
    async (eventId: string) => {
      const roomId = currentRoomIdRef.current
      if (!clientRef.current || !roomId) return
      await setPinnedEvents(clientRef.current, roomId, togglePinnedList(pinned, eventId))
    },
    [clientRef, pinned],
  )

  /** A message as raw JSON, for somebody looking for a fault. */
  const eventSource = useCallback(
    (roomId: string, eventId: string) => (clientRef.current ? sourceOf(clientRef.current, roomId, eventId) : null),
    [clientRef],
  )

  /**
   * Brings a message into what is loaded, for a link to it.
   *
   * The room is named rather than read from the open one: a link opens its
   * room and asks for the message in the same breath, before the open room
   * has caught up.
   *
   * The server is asked first, because a thread reply is not in the
   * channel's timeline however far back it is fetched: its thread root is,
   * and the reply opens with the thread. The relation is readable even in an
   * encrypted room — it sits beside the ciphertext, not inside it. The
   * server also answers the other question that matters: whether the message
   * exists and this person may see it. `missing` covers both no and not any
   * more.
   */
  // A new object for every request, so that asking for the same message twice
  // is two requests: the conversation compares them by identity.
  const [jumpRequest, setJumpRequest] = useState<{ eventId: string } | null>(null)

  const revealMessage = useCallback(
    async (roomId: string, eventId: string): Promise<'channel' | 'thread' | 'missing' | 'far'> => {
      const client = clientRef.current
      const room = client?.getRoom(roomId)
      if (!client || !room) return 'missing'

      let threadRoot: string | undefined
      try {
        const raw = await client.fetchRoomEvent(roomId, eventId)
        const relation = (raw.content as { 'm.relates_to'?: { rel_type?: unknown; event_id?: unknown } } | undefined)?.['m.relates_to']
        if (relation?.rel_type === 'm.thread' && typeof relation.event_id === 'string') threadRoot = relation.event_id
      } catch {
        return 'missing'
      }

      const inChannel = threadRoot ?? eventId
      if (!isLoaded(room, inChannel)) {
        // A page somebody scrolled for may be on its way; it may even bring
        // the message. Two fetches into one list at once would each set it to
        // what they alone saw.
        await fetchSettled()
        if (loadingOlderRef.current) return 'far'
        // The server has the message and lets this person read it, so if all
        // of the history up to the start does not hold it, nothing will; if
        // the fetch stopped short, it is further back, not gone.
        let reachedStart = false
        if (!isLoaded(room, inChannel)) {
          loadingOlderRef.current = true
          setLoadingOlder(true)
          try {
            const loaded = await loadHistoryUntil(client, room, inChannel)
            reachedStart = loaded.reachedStart
            if (currentRoomIdRef.current === roomId) {
              setMessages(loaded.messages)
              setCanLoadOlder(!loaded.reachedStart)
              readRelations(room)
            }
          } catch (error) {
            console.error('[timeline] could not load the history a link points into', error)
          } finally {
            loadingOlderRef.current = false
            setLoadingOlder(false)
          }
        }
        if (!isLoaded(room, inChannel)) return reachedStart ? 'missing' : 'far'
      }
      if (currentRoomIdRef.current !== roomId) return 'missing'
      if (threadRoot) {
        openThread(threadRoot)
        return 'thread'
      }
      setJumpRequest({ eventId })
      return 'channel'
    },
    [clientRef, fetchSettled, openThread, readRelations],
  )

  /** Whether this person may delete a message that person wrote. */
  const canDeleteMessage = useCallback(
    (senderId: string) => canRedact(powerLevels, myUserId, senderId, creators),
    [powerLevels, myUserId, creators],
  )

  const canPinMessages = canPin(powerLevels, myUserId, creators)

  const reset = useCallback(() => {
    setCurrentRoomId(null)
    forgetRoom()
    closeThread()
  }, [closeThread, forgetRoom])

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
    listFiles,
    loadOlderFiles,
    reactions,
    replyTargets,
    pinnedEventIds: pinned,
    canPinMessages,
    canDeleteMessage,
    selectRoom,
    openThread,
    closeThread,
    refreshCurrentRoom,
    sendMessage,
    sendEmote,
    sendFile,
    sendEdit,
    sendReply,
    toggleReaction,
    startPoll,
    votePoll,
    endPoll,
    deleteMessage,
    togglePinned,
    eventSource,
    revealMessage,
    jumpRequest,
    reset,
  }
}
