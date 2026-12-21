import React, { createContext, useCallback, useRef } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import { useInvites } from '../hooks/useInvites'
import { useNotifications } from '../hooks/useNotifications'
import type { NotificationPermissionState } from '../hooks/useNotifications'
import { useRoomActions } from '../hooks/useRoomActions'
import { useRoomList } from '../hooks/useRoomList'
import { useSearch } from '../hooks/useSearch'
import { useSession } from '../hooks/useSession'
import { useReadState } from '../hooks/useReadState'
import { useTimeline } from '../hooks/useTimeline'
import type { PrivacySwitch } from '../hooks/useReadState'
import type { ReactionGroup } from '../matrix/messages'
import type { ReadMarker } from '../matrix/timeline'
import { useTyping } from '../hooks/useTyping'
import { useCall } from '../hooks/useCall'
import type { CallParticipant } from '../matrix/rtc'
import type { CallStatus, DeviceChoice, VideoSource } from '../matrix/callMedia'
import type {
  FederatedInvite,
  LoginState,
  MatrixMessage,
  MatrixRoom,
  NotificationMode,
  PresenceStatus,
  PublicRoom,
  RoomMember,
  SearchOutcome,
  SearchQuery,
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
  /** The reactions on each message of the open room, by message id. */
  reactions: Record<string, ReactionGroup[]>
  /** Which message each reply answers: reply id → the message it quotes. */
  replyTargets: Record<string, string>
  /** What the open room has pinned, in the order it was pinned. */
  pinnedEventIds: string[]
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
  /** Answers a message inline in the channel. Not a thread; see `openThread`. */
  sendReply: (body: string, replyToEventId: string) => Promise<void>
  /** Adds your reaction to a message, or takes it back. */
  toggleReaction: (eventId: string, key: string) => Promise<void>
  /** Deletes a message, by redacting it. */
  deleteMessage: (roomId: string, eventId: string) => Promise<void>
  /** Pins a message in the open room, or unpins it. */
  togglePinned: (eventId: string) => Promise<void>
  /** Whether the room would accept your deleting a message this person wrote. */
  canDeleteMessage: (senderId: string) => boolean
  /** Whether the room would accept your changing what is pinned. */
  canPinMessages: boolean
  leaveRoom: (roomId: string) => Promise<void>

  /** Is there history before what is on screen? */
  canLoadOlder: boolean
  /** Is a page of history on its way? */
  loadingOlder: boolean
  /** Fetch the page before what is on screen. */
  loadOlder: () => Promise<boolean>
  /** Fetch back to the first message in the room. */
  loadToStart: () => Promise<boolean>

  /** How far the person had read when they opened this room. */
  visitMarker: ReadMarker | null
  /** Everything on screen has been read. */
  markRoomRead: (roomId: string, messages: MatrixMessage[]) => void
  /** How many messages are unread in a room. */
  unreadCountFor: (roomId: string) => number
  /** Whether this client sends `m.read`, and who decides. */
  readReceiptsSetting: PrivacySwitch
  /**
   * Whether this client publishes presence, and who decides.
   *
   * Named apart from `presence`, which is the other people's status this
   * client has been told about. One is what we say, the other is what we
   * hear, and a single name for both is how they would come to be confused.
   */
  presenceSetting: PrivacySwitch
  /** Finds messages, through the homeserver. */
  searchMessages: (query: SearchQuery) => Promise<SearchOutcome>

  /** Who is typing in the open room, excluding you. */
  typingUserIds: string[]
  /** Say that you are typing in the open room, or have stopped. */
  setTyping: (typing: boolean) => void

  /** What the browser has been asked, and answered, about notifications. */
  notificationPermission: NotificationPermissionState
  /** What the user asked to be told about. */
  notificationMode: NotificationMode
  /** Asks the browser's permission. Only ever call this from a user action. */
  enableNotifications: (mode?: 'all' | 'mentions') => Promise<NotificationPermissionState>
  disableNotifications: () => void
  /** Rooms this account has muted, as push rules on the homeserver. */
  mutedRoomIds: string[]
  setRoomMuted: (roomId: string, muted: boolean) => Promise<void>

  /** The room whose call this device is in — not the room on screen. */
  callRoomId: string | null
  /** Everyone in that call, oldest join first. */
  callParticipants: CallParticipant[]
  /** How the connection to the media server is doing. */
  callStatus: CallStatus
  /** A join is under way. */
  callJoining: boolean
  /** This device's microphone is off. */
  callMuted: boolean
  /** The browser is holding the sound back until the person asks for it. */
  callAudioBlocked: boolean
  /** The microphones to choose between, once the browser will name them. */
  callMicrophones: readonly DeviceChoice[]
  callMicrophoneId: string | null
  callCameraOn: boolean
  callCameras: readonly DeviceChoice[]
  callCameraId: string | null
  callSharingScreen: boolean
  /** What went wrong with the call, in words a person can act on. */
  callProblem: string | null
  /** How many people are in the open room's call. Zero means none. */
  roomCallPeople: number
  /** Whether this device is already in the open room's call. */
  inRoomCall: boolean
  joinCall: (roomId: string) => Promise<void>
  leaveCall: () => Promise<void>
  toggleMute: () => Promise<void>
  selectMicrophone: (deviceId: string) => Promise<void>
  toggleCamera: () => Promise<void>
  selectCamera: (deviceId: string) => Promise<void>
  toggleScreenShare: () => Promise<void>
  /** Draws somebody's camera into this element; the result takes it away. */
  attachCallVideo: (identity: string, source: VideoSource, element: HTMLVideoElement) => () => void
  /** Lets sound through after the browser blocked it. Needs a user action. */
  startCallAudio: () => Promise<void>
  /** Where the other people's audio elements are put. */
  setCallAudioContainer: (container: HTMLElement | null) => void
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
  // Reads the room that is open so it can freeze the "new messages" line
  // where the person left off, before anything they do now moves it.
  const readState = useReadState(clientRef, timeline.currentRoomId)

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
      readState.reset()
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

  const search = useSearch(clientRef)
  const typing = useTyping(clientRef, session.currentUserId, timeline.currentRoomId)
  // The call is deliberately not tied to the room on screen: `currentRoomId`
  // only decides whose call the channel header offers to join.
  const call = useCall(
    clientRef,
    session.currentUserId,
    session.currentDeviceId,
    timeline.currentRoomId,
  )
  const notifications = useNotifications(clientRef, {
    currentUserId: session.currentUserId,
    myDisplayName: session.displayName,
    openRoomId: timeline.currentRoomId,
    dmRoomIds: roomList.dmRooms.map((room) => room.roomId),
    onOpenRoom: openRoom,
  })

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
        reactions: timeline.reactions,
        replyTargets: timeline.replyTargets,
        pinnedEventIds: timeline.pinnedEventIds,
        canPinMessages: timeline.canPinMessages,
        canDeleteMessage: timeline.canDeleteMessage,
        selectRoom: timeline.selectRoom,
        openThread: timeline.openThread,
        closeThread: timeline.closeThread,
        sendMessage: timeline.sendMessage,
        sendFile: timeline.sendFile,
        sendEdit: timeline.sendEdit,
        sendReply: timeline.sendReply,
        toggleReaction: timeline.toggleReaction,
        deleteMessage: timeline.deleteMessage,
        togglePinned: timeline.togglePinned,
        canLoadOlder: timeline.canLoadOlder,
        loadingOlder: timeline.loadingOlder,
        loadOlder: timeline.loadOlder,
        loadToStart: timeline.loadToStart,

        visitMarker: readState.visitMarker,
        markRoomRead: readState.markRoomRead,
        unreadCountFor: readState.unreadCountFor,
        readReceiptsSetting: readState.readReceipts,
        presenceSetting: readState.presence,

        searchMessages: search.searchMessages,

        typingUserIds: typing.typingUserIds,
        setTyping: typing.setTyping,

        ...call,

        ...notifications,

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
