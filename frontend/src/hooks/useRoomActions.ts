import { useCallback } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  addToGroupDm,
  createChannel as makeChannel,
  inviteToRoom as invite,
  leaveOrArchive,
  listPublicRooms,
  nameGroupDm,
  openOrCreateDm,
  openOrCreateGroupDm,
  serverOf,
} from '@trapez-project/matrix-core'
import type { PublicRoom } from '../types/matrix'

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

const NO_ENGINE_CONVERSATION =
  'Encryption did not start in this browser, so a conversation cannot be started here.'
const NO_ENGINE_CHANNEL =
  'Encryption did not start in this browser. Turn encryption off to make this channel anyway.'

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
    if (!canEncrypt) throw new Error(NO_ENGINE_CONVERSATION)
    openRoom(await openOrCreateDm(clientRef.current, currentUserId, userInput))
  }, [canEncrypt, clientRef, currentUserId, openRoom])

  const createGroupDm = useCallback(async (userInputs: string[]) => {
    if (!clientRef.current || !currentUserId) return
    if (!canEncrypt) throw new Error(NO_ENGINE_CONVERSATION)
    openRoom(await openOrCreateGroupDm(clientRef.current, currentUserId, userInputs))
  }, [canEncrypt, clientRef, currentUserId, openRoom])

  const addUserToGroupDm = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    if (!canEncrypt) throw new Error(NO_ENGINE_CONVERSATION)
    const newRoomId = await addToGroupDm(clientRef.current, currentUserId, roomId, userInput)
    if (newRoomId) openRoom(newRoomId)
  }, [canEncrypt, clientRef, currentUserId, openRoom])

  const convertGroupDmToChannel = useCallback(async (roomId: string, name: string) => {
    if (!clientRef.current) return
    await nameGroupDm(clientRef.current, roomId, name)
    // Having a name is what makes `sortRooms` call it a channel from now on.
    refreshRooms()
  }, [clientRef, refreshRooms])

  const inviteToRoom = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    const myServer = serverOf(currentUserId)
    await invite(clientRef.current, roomId, userInput, myServer)
  }, [clientRef, currentUserId])

  const createChannel = useCallback(
    async (
      name: string,
      topic: string | undefined,
      isPublic: boolean,
      federate: boolean,
      encrypted: boolean,
    ) => {
      if (!clientRef.current) return
      if (encrypted && !canEncrypt) throw new Error(NO_ENGINE_CHANNEL)
      openRoom(await makeChannel(clientRef.current, { name, topic, isPublic, federate, encrypted }))
    },
    [canEncrypt, clientRef, openRoom],
  )

  const fetchPublicRooms = useCallback(async (): Promise<PublicRoom[]> => {
    if (!clientRef.current) return []
    return listPublicRooms(clientRef.current)
  }, [clientRef])

  const joinChannel = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    await clientRef.current.joinRoom(roomId)
    openRoom(roomId)
  }, [clientRef, openRoom])

  const leaveRoom = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    const outcome = await leaveOrArchive(clientRef.current, roomId)
    if (outcome === 'unknown-room') return
    roomClosed(roomId)
    refreshRooms()
  }, [clientRef, refreshRooms, roomClosed])

  return {
    createDm,
    createGroupDm,
    addUserToGroupDm,
    convertGroupDmToChannel,
    inviteToRoom,
    createChannel,
    fetchPublicRooms,
    joinChannel,
    leaveRoom,
  }
}
