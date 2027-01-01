import React, { useCallback, useMemo, useRef } from 'react'
import { useLingui } from '@lingui/react/macro'
import type { MatrixClient } from 'matrix-js-sdk'
import { Ctx } from './matrixContextValue'
import { useInvites } from '../hooks/useInvites'
import { useNotifications } from '../hooks/useNotifications'
import { useRoomActions } from '../hooks/useRoomActions'
import { useRoomList } from '../hooks/useRoomList'
import { useSearch } from '../hooks/useSearch'
import { useSession } from '../hooks/useSession'
import { useReadState } from '../hooks/useReadState'
import { useTimeline } from '../hooks/useTimeline'
import { useTyping } from '../hooks/useTyping'
import { useCall } from '../hooks/useCall'
import { useSwitchCall } from '../hooks/useSwitchCall'
import { useVerification } from '../hooks/useVerification'
import { useDisplaySettings } from '../hooks/useDisplaySettings'
import { useLanguage } from '../hooks/useLanguage'
import { usePreviewDomains } from '../hooks/usePreviewDomains'
import { useHistoryExport } from '../hooks/useHistoryExport'
import { useScheduledMessages } from '../hooks/useScheduledMessages'
import { useReminders } from '../hooks/useReminders'
import { useConnection } from '../hooks/useConnection'
import { withSelfFirst } from '../utils/selfRoom'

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

  const { t } = useLingui()

  const roomList = useRoomList(clientRef)
  const dmRooms = useMemo(() => withSelfFirst(roomList.dmRooms, t`Note to self`), [roomList.dmRooms, t])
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

  const verification = useVerification(clientRef, session.currentUserId)
  const display = useDisplaySettings(clientRef, session.loginState === 'logged_in')
  const language = useLanguage(clientRef, session.loginState === 'logged_in')
  const previewDomains = usePreviewDomains(clientRef, session.loginState === 'logged_in')
  const exportHistory = useHistoryExport(clientRef)
  const { scheduleContent, ...scheduledMessages } = useScheduledMessages(clientRef, session.currentUserId, session.loginState === 'logged_in')
  const connectionLost = useConnection(clientRef, session.loginState === 'logged_in')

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

  const { selfRoomId, ...actions } = useRoomActions(
    clientRef,
    session.currentUserId,
    openRoom,
    roomList.refreshRooms,
    (roomId) => {
      // Left or hidden: if it was the one on screen, there is nothing to show.
      if (timeline.currentRoomIdRef.current === roomId) timeline.selectRoom(null)
    },
    // A room cannot be encrypted after it exists, so whether the engine is
    // running decides what may be created, not only what may be read.
    session.cryptoProblem === null,
  )

  const scheduleReminder = useReminders(clientRef, selfRoomId, scheduleContent)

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
  const { askForCallNotifications, ...notifications } = useNotifications(clientRef, {
    currentUserId: session.currentUserId,
    myDisplayName: session.displayName,
    openRoomId: timeline.currentRoomId,
    dmRoomIds: roomList.dmRooms.map((room) => room.roomId),
    onOpenRoom: openRoom,
  })

  // The first call started or answered on this browser asks whether Trapez
  // may raise notifications, so that the next call is heard in a tab nobody
  // is looking at. Before the call's own work, which awaits; the browser only
  // takes the question during the click. See `askOnFirstCall`.
  const { joinCall: joinCallOnly, answerCall: answerCallOnly } = call
  const joinCallNow = useCallback(
    (roomId: string) => {
      askForCallNotifications()
      return joinCallOnly(roomId)
    },
    [askForCallNotifications, joinCallOnly],
  )
  const switchCall = useSwitchCall(call.callRoomId, joinCallNow)
  const answerCall = useCallback(() => {
    askForCallNotifications()
    return answerCallOnly()
  }, [askForCallNotifications, answerCallOnly])

  return (
    <Ctx.Provider
      value={{
        loginState: session.loginState,
        synced: session.synced,
        currentUserId: session.currentUserId,
        presence: session.presence,
        displayName: session.displayName,
        avatarUrl: session.avatarUrl,
        cryptoProblem: session.cryptoProblem,
        sessionProblem: session.sessionProblem,
        sessionEnded: session.sessionEnded,
        connectionLost,
        recoveryState: session.recoveryState,
        setUpRecovery: session.setUpRecovery,
        unlockRecovery: session.unlockRecovery,
        verification: verification.verification,
        verificationProblem: verification.verificationProblem,
        startVerification: verification.startVerification,
        acceptVerification: verification.acceptVerification,
        confirmEmoji: verification.confirmEmoji,
        rejectEmoji: verification.rejectEmoji,
        dismissVerification: verification.dismissVerification,
        login: session.login,
        register: session.register,
        keepKeys: session.keepKeys,
        logout: session.logout,
        getRoomMembers: session.getRoomMembers,
        mxcToHttp: session.mxcToHttp,
        fetchUrlPreview: session.fetchUrlPreview,
        updateProfile,

        rooms: roomList.rooms,
        dmRooms,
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
        sendEmote: timeline.sendEmote,
        sendFile: timeline.sendFile,
        sendEdit: timeline.sendEdit,
        sendReply: timeline.sendReply,
        toggleReaction: timeline.toggleReaction,
        startPoll: timeline.startPoll,
        votePoll: timeline.votePoll,
        endPoll: timeline.endPoll,
        deleteMessage: timeline.deleteMessage,
        togglePinned: timeline.togglePinned,
        eventSource: timeline.eventSource,
        revealMessage: timeline.revealMessage,
        jumpRequest: timeline.jumpRequest,
        canLoadOlder: timeline.canLoadOlder,
        loadingOlder: timeline.loadingOlder,
        loadOlder: timeline.loadOlder,
        loadToStart: timeline.loadToStart,
        listFiles: timeline.listFiles,
        loadOlderFiles: timeline.loadOlderFiles,

        visitMarker: readState.visitMarker,
        markRoomRead: readState.markRoomRead,
        unreadCountFor: readState.unreadCountFor,
        readReceiptsSetting: readState.readReceipts,
        presenceSetting: readState.presence,

        searchMessages: search.searchMessages,
        ...previewDomains,
        ...scheduledMessages,
        scheduleReminder,

        ...display,
        ...language,
        exportHistory,

        typingUserIds: typing.typingUserIds,
        setTyping: typing.setTyping,

        ...call,
        ...switchCall,
        answerCall,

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
