import { useCallback } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import { createChannel as makeChannel, listPublicRooms } from '../matrix/channels'
import {
  addToGroupDm,
  nameGroupDm,
  openOrCreateDm,
  openOrCreateGroupDm,
} from '../matrix/dms'
import { inviteToRoom as invite, leaveOrArchive } from '../matrix/membership'
import type { PublicRoom } from '../types/matrix'

/**
 * The things a person does *to* rooms: make one, join one, invite somebody,
 * leave.
 *
 * Each is a call into `src/matrix/` followed by one of two answers to "and
 * then what does the screen show" — open the room, or just redraw the list.
 * Those two are passed in, because they belong to the room list and the
 * timeline, not here.
 */
export function useRoomActions(
  clientRef: RefObject<MatrixClient | null>,
  currentUserId: string | null,
  openRoom: (roomId: string) => void,
  refreshRooms: () => void,
  roomClosed: (roomId: string) => void,
) {
  const createDm = useCallback(async (userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    openRoom(await openOrCreateDm(clientRef.current, currentUserId, userInput))
  }, [clientRef, currentUserId, openRoom])

  const createGroupDm = useCallback(async (userInputs: string[]) => {
    if (!clientRef.current || !currentUserId) return
    openRoom(await openOrCreateGroupDm(clientRef.current, currentUserId, userInputs))
  }, [clientRef, currentUserId, openRoom])

  const addUserToGroupDm = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    const newRoomId = await addToGroupDm(clientRef.current, currentUserId, roomId, userInput)
    if (newRoomId) openRoom(newRoomId)
  }, [clientRef, currentUserId, openRoom])

  const convertGroupDmToChannel = useCallback(async (roomId: string, name: string) => {
    if (!clientRef.current) return
    await nameGroupDm(clientRef.current, roomId, name)
    // Having a name is what makes `sortRooms` call it a channel from now on.
    refreshRooms()
  }, [clientRef, refreshRooms])

  const inviteToRoom = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    const myServer = currentUserId.split(':').slice(1).join(':')
    await invite(clientRef.current, roomId, userInput, myServer)
  }, [clientRef, currentUserId])

  const createChannel = useCallback(
    async (name: string, topic: string | undefined, isPublic: boolean, federate: boolean) => {
      if (!clientRef.current) return
      openRoom(await makeChannel(clientRef.current, { name, topic, isPublic, federate }))
    },
    [clientRef, openRoom],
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
