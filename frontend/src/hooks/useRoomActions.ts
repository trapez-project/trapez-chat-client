import { useCallback, useRef } from 'react'
import { t } from '@lingui/core/macro'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  addToGroupDm,
  createChannel as makeChannel,
  listOrClose as listOrCloseChannel,
  historyOptions,
  inviteToRoom as invite,
  leaveOrArchive,
  listInDirectory,
  listPublicRooms,
  nameGroupDm,
  openOrCreateDm,
  openOrCreateGroupDm,
  openOrCreateSelfRoom,
  serverOf,
} from '@trapez-project/matrix-core'
import type { CreatedChannel, DirectoryListing, HistoryChoice, ListedOrClosed, HistoryOptions, PublicRoom } from '../types/matrix'

/**
 * The things a person does *to* rooms: make one, join one, invite somebody,
 * leave.
 *
 * Each is a call into `src/matrix/` followed by one of two answers to "and
 * then what does the screen show" — open the room, or just redraw the list.
 * Those two are passed in, because they belong to the room list and the
 * timeline, not here.
 *
 * Conversations and private channels are created encrypted, and a room cannot
 * be encrypted after the fact — so when the engine is not running, this
 * refuses rather than quietly making a readable room that nobody can ever
 * close again. See `doc/encryption.md`.
 */

// Functions rather than constants, so that each is said in the language of the
// moment it is shown, not the one Trapez had when this file loaded.
const noEngineForConversation = () =>
  t`Encryption did not start in this browser, so a conversation cannot be started here.`
const noEngineForChannel = () =>
  t`Encryption did not start in this browser. Turn encryption off to make this channel anyway.`

export function useRoomActions(
  clientRef: RefObject<MatrixClient | null>,
  currentUserId: string | null,
  openRoom: (roomId: string) => void,
  refreshRooms: () => void,
  roomClosed: (roomId: string) => void,
  /** Whether the encryption engine started. False in a browser that refused it. */
  canEncrypt: boolean,
) {
  const createDm = useCallback(async (userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    if (!canEncrypt) throw new Error(noEngineForConversation())
    openRoom(await openOrCreateDm(clientRef.current, currentUserId, userInput))
  }, [canEncrypt, clientRef, currentUserId, openRoom])

  // A room just made is unknown to `getRoom` until a sync brings it, and
  // looking for it in that moment finds nothing. So a second press waits for
  // the first, and one that comes before the sync goes to the room just made,
  // instead of making another.
  const openingSelf = useRef<Promise<string> | null>(null)
  const madeSelf = useRef<{ userId: string; roomId: string } | null>(null)

  /** The note to self, made if there is none yet, without opening it. */
  const selfRoomId = useCallback(async (): Promise<string | null> => {
    const client = clientRef.current
    if (!client || !currentUserId) return null
    if (!canEncrypt) throw new Error(noEngineForConversation())
    const made = madeSelf.current
    if (made?.userId === currentUserId && !client.getRoom(made.roomId)) {
      return made.roomId
    }
    openingSelf.current ??= openOrCreateSelfRoom(client, currentUserId)
      .finally(() => { openingSelf.current = null })
    const roomId = await openingSelf.current
    madeSelf.current = { userId: currentUserId, roomId }
    return roomId
  }, [canEncrypt, clientRef, currentUserId])

  const openSelfRoom = useCallback(async () => {
    const roomId = await selfRoomId()
    if (roomId) openRoom(roomId)
  }, [openRoom, selfRoomId])

  const createGroupDm = useCallback(async (userInputs: string[]) => {
    if (!clientRef.current || !currentUserId) return
    if (!canEncrypt) throw new Error(noEngineForConversation())
    openRoom(await openOrCreateGroupDm(clientRef.current, currentUserId, userInputs))
  }, [canEncrypt, clientRef, currentUserId, openRoom])

  const addUserToGroupDm = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    if (!canEncrypt) throw new Error(noEngineForConversation())
    const newRoomId = await addToGroupDm(clientRef.current, currentUserId, roomId, userInput)
    if (newRoomId) openRoom(newRoomId)
  }, [canEncrypt, clientRef, currentUserId, openRoom])

  const convertGroupDmToChannel = useCallback(async (roomId: string, name: string) => {
    if (!clientRef.current) return
    await nameGroupDm(clientRef.current, roomId, name)
    // Having a name is what makes `sortRooms` call it a channel from now on.
    refreshRooms()
  }, [clientRef, refreshRooms])

  /**
   * Invites somebody, optionally changing what the channel hands a newcomer.
   *
   * The choice goes into `inviteToRoom` rather than being set here first,
   * because the order matters and the library is where that is written down:
   * `client.invite` reads the channel's rule at that moment to decide whether
   * to send the keys to what was said before. See `doc/encryption.md`.
   */
  const inviteToRoom = useCallback(
    async (roomId: string, userInput: string, history?: HistoryChoice) => {
      if (!clientRef.current || !currentUserId) return
      const myServer = serverOf(currentUserId)
      await invite(clientRef.current, roomId, userInput, myServer, history)
    },
    [clientRef, currentUserId],
  )

  /** What the invitation screen needs in order to ask about the past well. */
  const roomHistoryOptions = useCallback(
    async (roomId: string): Promise<HistoryOptions | null> => {
      if (!clientRef.current || !currentUserId) return null
      return historyOptions(clientRef.current, roomId, currentUserId)
    },
    [clientRef, currentUserId],
  )

  const createChannel = useCallback(
    async (
      name: string,
      topic: string | undefined,
      isPublic: boolean,
      federate: boolean,
      encrypted: boolean,
    ): Promise<CreatedChannel | null> => {
      if (!clientRef.current) return null
      if (encrypted && !canEncrypt) throw new Error(noEngineForChannel())
      const created = await makeChannel(
        clientRef.current,
        { name, topic, isPublic, federate, encrypted },
      )
      openRoom(created.roomId)
      // Handed back rather than swallowed: whoever made a public channel has
      // to learn whether others can find it, and that it was made invite-only
      // when the server would not list it.
      return created
    },
    [canEncrypt, clientRef, openRoom],
  )

  const listChannel = useCallback(async (roomId: string): Promise<DirectoryListing> => {
    if (!clientRef.current) return 'failed'
    return listInDirectory(clientRef.current, roomId)
  }, [clientRef])

  const listOrClose = useCallback(
    async (roomId: string): Promise<ListedOrClosed> => {
      if (!clientRef.current) return { listing: 'failed', isPublic: true }
      return listOrCloseChannel(clientRef.current, roomId)
    },
    [clientRef],
  )

  const fetchPublicRooms = useCallback(async (): Promise<PublicRoom[]> => {
    if (!clientRef.current) return []
    return listPublicRooms(clientRef.current)
  }, [clientRef])

  /** Joins by room ID or by address (`#general:example.org`), and opens it. */
  const joinChannel = useCallback(async (roomIdOrAddress: string) => {
    if (!clientRef.current) return
    const room = await clientRef.current.joinRoom(roomIdOrAddress)
    openRoom(room.roomId)
  }, [clientRef, openRoom])

  /** `/topic …`: the line under the channel's name. Refused without the right to change it. */
  const setTopic = useCallback(async (roomId: string, topic: string) => {
    if (!clientRef.current) return
    await clientRef.current.setRoomTopic(roomId, topic)
  }, [clientRef])

  const leaveRoom = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    const outcome = await leaveOrArchive(clientRef.current, roomId)
    if (outcome === 'unknown-room') return
    roomClosed(roomId)
    refreshRooms()
  }, [clientRef, refreshRooms, roomClosed])

  return {
    createDm,
    openSelfRoom,
    selfRoomId,
    createGroupDm,
    addUserToGroupDm,
    convertGroupDmToChannel,
    inviteToRoom,
    roomHistoryOptions,
    createChannel,
    listChannel,
    listOrClose,
    fetchPublicRooms,
    joinChannel,
    setTopic,
    leaveRoom,
  }
}
