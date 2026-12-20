import React, { createContext, useCallback, useRef } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import { useInvites } from '../hooks/useInvites'
import { useRoomActions } from '../hooks/useRoomActions'
import { useRoomList } from '../hooks/useRoomList'
import { useSession } from '../hooks/useSession'
import { useTimeline } from '../hooks/useTimeline'
import type {
  FederatedInvite,
  LoginState,
  MatrixMessage,
  MatrixRoom,
  PresenceStatus,
  PublicRoom,
  RoomMember,
  UrlPreviewResult,
} from '../types/matrix'

export interface MatrixContextValue {
  loginState: LoginState
  currentUserId: string | null
  rooms: MatrixRoom[]
  dmRooms: MatrixRoom[]
  spaces: MatrixRoom[]
  currentRoomId: string | null
  selectedSpaceId: string | null
  messages: MatrixMessage[]
  threadEventId: string | null
  threadMessages: MatrixMessage[]
  login: (homeserver: string, user: string, password: string) => Promise<void>
  register: (homeserver: string, user: string, password: string) => Promise<void>
  logout: () => void
  selectRoom: (roomId: string | null) => void
  selectSpace: (spaceId: string | null) => void
  sendMessage: (body: string, threadRootId?: string, alsoInChannel?: boolean) => Promise<void>
  sendFile: (file: File, threadRootId?: string, alsoInChannel?: boolean) => Promise<void>
  openThread: (eventId: string) => void
  closeThread: () => void
  createDm: (userInput: string) => Promise<void>
  createChannel: (name: string, topic: string | undefined, isPublic: boolean, federate: boolean) => Promise<void>
  fetchPublicRooms: () => Promise<PublicRoom[]>
  joinChannel: (roomId: string) => Promise<void>
  presence: Record<string, PresenceStatus>
  federatedInvites: FederatedInvite[]
  acceptInvite: (roomId: string) => Promise<void>
  declineInvite: (roomId: string) => Promise<void>
  inviteToRoom: (roomId: string, userInput: string) => Promise<void>
  getRoomMembers: (roomId: string) => RoomMember[]
  createGroupDm: (userInputs: string[]) => Promise<void>
  addUserToGroupDm: (roomId: string, userInput: string) => Promise<void>
  convertGroupDmToChannel: (roomId: string, name: string) => Promise<void>
  displayName: string | null
  avatarUrl: string | null
  updateProfile: (newDisplayName: string, avatarFile?: File) => Promise<void>
  mxcToHttp: (mxcUrl: string, width?: number, height?: number) => string | null
  getAccessToken: () => string | null
  fetchUrlPreview: (url: string) => Promise<UrlPreviewResult | null>
  sendEdit: (roomId: string, eventId: string, newBody: string) => Promise<void>
  leaveRoom: (roomId: string) => Promise<void>
}

export const Ctx = createContext<MatrixContextValue | null>(null)

/**
 * Holds the five hooks the client is made of and hands their values down.
 *
 * Each hook owns one thing and knows nothing of the others: the room list,
 * the open room and its timeline, pending invitations, the session, and the
 * actions that create and leave rooms. What is left here is the wiring
 * between them — the three places where doing one thing has to mean
 * something to another.
 */
export function MatrixProvider({ children }: { children: React.ReactNode }) {
  const clientRef = useRef<MatrixClient | null>(null)

  const roomList = useRoomList(clientRef)
  const timeline = useTimeline(clientRef)
  const invites = useInvites(clientRef, roomList.refreshRooms)

  const session = useSession(clientRef, {
    onSynced: roomList.refreshRooms,
    onRoomActivity: (roomId) => {
      if (roomId === timeline.currentRoomIdRef.current) timeline.refreshCurrentRoom()
      roomList.refreshRooms()
    },
    onFederatedInvite: invites.add,
    onInvitationAccepted: roomList.refreshRooms,
    onSignedOut: () => {
      roomList.reset()
      timeline.reset()
      invites.reset()
    },
  })

  /** Shows a room, whichever way the user got to it. */
  const openRoom = useCallback((roomId: string) => {
    roomList.refreshRooms()
    timeline.selectRoom(roomId)
  }, [roomList, timeline])

  /** A space holds different rooms, so whatever was open is not open now. */
  const selectSpace = useCallback((spaceId: string | null) => {
    roomList.selectSpace(spaceId)
    timeline.selectRoom(null)
  }, [roomList, timeline])

  const actions = useRoomActions(
    clientRef,
    session.currentUserId,
    openRoom,
    roomList.refreshRooms,
    (roomId) => {
      // Left or hidden: if it was the one on screen, there is nothing to show.
      if (timeline.currentRoomIdRef.current === roomId) timeline.selectRoom(null)
    },
  )

  /** A new display name has to reach the messages already on screen. */
  const updateProfile = useCallback(
    async (newDisplayName: string, avatarFile?: File) => {
      await session.updateProfile(newDisplayName, avatarFile)
      timeline.refreshCurrentRoom()
    },
    [session, timeline],
  )

  return (
    <Ctx.Provider
      value={{
        loginState: session.loginState,
        currentUserId: session.currentUserId,
        presence: session.presence,
        displayName: session.displayName,
        avatarUrl: session.avatarUrl,
        login: session.login,
        register: session.register,
        logout: session.logout,
        getRoomMembers: session.getRoomMembers,
        mxcToHttp: session.mxcToHttp,
        getAccessToken: session.getAccessToken,
        fetchUrlPreview: session.fetchUrlPreview,
        updateProfile,

        rooms: roomList.rooms,
        dmRooms: roomList.dmRooms,
        spaces: roomList.spaces,
        selectedSpaceId: roomList.selectedSpaceId,
        selectSpace,

        currentRoomId: timeline.currentRoomId,
        messages: timeline.messages,
        threadEventId: timeline.threadEventId,
        threadMessages: timeline.threadMessages,
        selectRoom: timeline.selectRoom,
        openThread: timeline.openThread,
        closeThread: timeline.closeThread,
        sendMessage: timeline.sendMessage,
        sendFile: timeline.sendFile,
        sendEdit: timeline.sendEdit,

        federatedInvites: invites.federatedInvites,
        acceptInvite: invites.acceptInvite,
        declineInvite: invites.declineInvite,

        ...actions,
      }}
    >
      {children}
    </Ctx.Provider>
  )
}
