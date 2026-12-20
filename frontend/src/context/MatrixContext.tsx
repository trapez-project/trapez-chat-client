import React, {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import {
  ClientEvent,
  createClient,
  RoomEvent,
  SyncState,
} from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk'
import type { FederatedInvite, LoginState, MatrixMessage, MatrixRoom, PresenceStatus, PublicRoom, RoomMember, UrlPreviewResult } from '../types/matrix'
import { sortRooms } from '../matrix/rooms'
import { buildMessages, buildThreadMessages } from '../matrix/timeline'
import {
  fetchUrlPreview as fetchPreview,
  sendEdit as sendEditEvent,
  sendFile as sendFileEvent,
  sendText,
} from '../matrix/messages'
import { getRoomMembers as listRoomMembers } from '../matrix/members'
import { mxcToHttp as mxcUrlToHttp, updateProfile as setProfile } from '../matrix/profile'
import { createChannel as makeChannel, listPublicRooms } from '../matrix/channels'
import {
  addToGroupDm,
  nameGroupDm,
  openOrCreateDm,
  openOrCreateGroupDm,
} from '../matrix/dms'
import {
  acceptInvite as takeInvite,
  describeInvite,
  inviteToRoom as invite,
  leaveOrArchive,
} from '../matrix/membership'

const SK = {
  userId: 'sc_user_id',
  token: 'sc_access_token',
  device: 'sc_device_id',
  homeserver: 'sc_homeserver',
} as const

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

export function MatrixProvider({ children }: { children: React.ReactNode }) {
  const clientRef = useRef<MatrixClient | null>(null)
  const currentRoomIdRef = useRef<string | null>(null)
  const threadEventIdRef = useRef<string | null>(null)
  const federatedInvitesRef = useRef<FederatedInvite[]>([])

  const [loginState, setLoginState] = useState<LoginState>('loading')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [rooms, setRooms] = useState<MatrixRoom[]>([])
  const [dmRooms, setDmRooms] = useState<MatrixRoom[]>([])
  const [spaces, setSpaces] = useState<MatrixRoom[]>([])
  const [currentRoomId, setCurrentRoomId] = useState<string | null>(null)
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null)
  const [messages, setMessages] = useState<MatrixMessage[]>([])
  const [threadEventId, setThreadEventId] = useState<string | null>(null)
  const [threadMessages, setThreadMessages] = useState<MatrixMessage[]>([])
  const [federatedInvites, setFederatedInvites] = useState<FederatedInvite[]>([])
  const [presence, setPresence] = useState<Record<string, PresenceStatus>>({})
  const [displayName, setDisplayName] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  // keep refs in sync with state (for use inside stable callbacks)
  useEffect(() => { currentRoomIdRef.current = currentRoomId }, [currentRoomId])
  useEffect(() => { threadEventIdRef.current = threadEventId }, [threadEventId])
  useEffect(() => { federatedInvitesRef.current = federatedInvites }, [federatedInvites])

  const refreshRooms = useCallback(() => {
    if (!clientRef.current) return
    const { spaces, channels, conversations } = sortRooms(clientRef.current)
    setSpaces(spaces)
    setRooms(channels)
    setDmRooms(conversations)
  }, [])

  /**
   * Shows a room, whichever way the user got to it.
   *
   * The same four steps followed every create, join and open — refresh the
   * list, select the room, and close whatever thread was open, because a
   * thread belongs to the room it is in and showing it beside a different
   * conversation would be nonsense.
   */
  const openRoom = useCallback((roomId: string) => {
    refreshRooms()
    setCurrentRoomId(roomId)
    setThreadEventId(null)
    setThreadMessages([])
  }, [refreshRooms])

  const refreshCurrentRoom = useCallback(() => {
    const rid = currentRoomIdRef.current
    if (!rid || !clientRef.current) return
    const room = clientRef.current.getRoom(rid)
    if (!room) return
    setMessages(buildMessages(room))
    const tid = threadEventIdRef.current
    if (tid) setThreadMessages(buildThreadMessages(room, tid))
  }, [])

  const initClient = useCallback(
    async (homeserver: string, userId: string, accessToken: string, deviceId: string) => {
      clientRef.current?.stopClient()

      const client = createClient({ baseUrl: homeserver, userId, accessToken, deviceId })
      clientRef.current = client

      client.on(ClientEvent.Sync, (state) => {
        if (state === SyncState.Prepared || state === SyncState.Syncing) {
          refreshRooms()
          if (loginState !== 'logged_in') setLoginState('logged_in')
        }
      })

      // matrix-js-sdk re-emits UserEvent.Presence on the client but the TypeScript
      // event-map doesn't include it — cast to reach it without disabling all types.
      type PresenceHandler = (event: unknown, user: { userId: string; presence?: string }) => void
      ;(client as unknown as { on: (e: string, fn: PresenceHandler) => void })
        .on('User.presence', (_event, user) => {
          if (!user?.userId || !user.presence) return
          setPresence((prev) => ({ ...prev, [user.userId]: user.presence as PresenceStatus }))
        })

      client.on(
        RoomEvent.Timeline,
        (event: MatrixEvent, room: Room | undefined, toStart: boolean | undefined) => {
          if (toStart || !room) return
          // Auto-unarchive a hidden 1:1 DM when the other person sends a new message
          if (
            event.getType() === 'm.room.message' &&
            !event.getContent()?.['m.relates_to']?.rel_type &&
            event.getSender() !== userId &&
            room.tags?.['chat.trapez.archived']
          ) {
            client.deleteRoomTag(room.roomId, 'chat.trapez.archived').catch(() => {})
          }
          if (room.roomId === currentRoomIdRef.current) refreshCurrentRoom()
          refreshRooms()
        },
      )

      /**
       * An invitation, answered as it arrives.
       *
       * Same server: joined without asking, because being added to a channel
       * by a colleague is not a decision worth interrupting anyone for.
       * Another server: queued for the person to accept or decline, because
       * joining a room on a stranger's server publishes this user's presence
       * there, and that is their decision to make.
       */
      client.on(RoomEvent.MyMembership, async (room, membership) => {
        if (membership !== 'invite') return
        const invite = describeInvite(room, userId)

        if (invite.isFederated) {
          setFederatedInvites((prev) => [
            ...prev.filter((i) => i.roomId !== invite.roomId),
            {
              roomId: invite.roomId,
              roomName: invite.roomName,
              inviterId: invite.inviterId,
              isDirect: invite.isDirect,
            },
          ])
          return
        }

        try {
          await takeInvite(client, invite.roomId, invite)
          refreshRooms()
        } catch (err) {
          console.error('[invite] could not join', invite.roomId, err)
        }
      })

      await client.startClient({ initialSyncLimit: 30 })
      setCurrentUserId(userId)
      setLoginState('logged_in')

      // Load the user's own profile (display name + avatar)
      client.getProfileInfo(userId).then((profile) => {
        setDisplayName((profile as { displayname?: string }).displayname ?? null)
        setAvatarUrl((profile as { avatar_url?: string }).avatar_url ?? null)
      }).catch(() => {/* no profile yet */})
    },
    [loginState, refreshRooms, refreshCurrentRoom],
  )

  // Restore session from localStorage on mount
  useEffect(() => {
    const uid = localStorage.getItem(SK.userId)
    const tok = localStorage.getItem(SK.token)
    const dev = localStorage.getItem(SK.device)
    const hs = localStorage.getItem(SK.homeserver)

    if (uid && tok && dev && hs) {
      initClient(hs, uid, tok, dev).catch(() => {
        Object.values(SK).forEach((k) => localStorage.removeItem(k))
        setLoginState('logged_out')
      })
    } else {
      setLoginState('logged_out')
    }
    // Only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Reload messages when room selection changes
  useEffect(() => {
    if (!currentRoomId || !clientRef.current) {
      setMessages([])
      return
    }
    const room = clientRef.current.getRoom(currentRoomId)
    if (room) setMessages(buildMessages(room))
  }, [currentRoomId])

  const login = useCallback(
    async (homeserver: string, user: string, password: string) => {
      const tmp = createClient({ baseUrl: homeserver })
      const res = await tmp.login('m.login.password', {
        identifier: { type: 'm.id.user', user },
        password,
      })
      localStorage.setItem(SK.userId, res.user_id)
      localStorage.setItem(SK.token, res.access_token)
      localStorage.setItem(SK.device, res.device_id)
      localStorage.setItem(SK.homeserver, homeserver)
      await initClient(homeserver, res.user_id, res.access_token, res.device_id)
    },
    [initClient],
  )

  const register = useCallback(
    async (homeserver: string, user: string, password: string) => {
      const tmp = createClient({ baseUrl: homeserver })
      let res: { user_id: string; access_token: string; device_id: string }
      try {
        res = (await tmp.register(user, password, null, { type: 'm.login.dummy' })) as typeof res
      } catch (err: unknown) {
        const data = (err as { data?: { session?: string } })?.data
        if (data?.session) {
          res = (await tmp.register(user, password, data.session, {
            type: 'm.login.dummy',
            session: data.session,
          })) as typeof res
        } else {
          throw err
        }
      }
      localStorage.setItem(SK.userId, res.user_id)
      localStorage.setItem(SK.token, res.access_token)
      localStorage.setItem(SK.device, res.device_id)
      localStorage.setItem(SK.homeserver, homeserver)
      await initClient(homeserver, res.user_id, res.access_token, res.device_id)
    },
    [initClient],
  )

  const createDm = useCallback(async (userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    const roomId = await openOrCreateDm(clientRef.current, currentUserId, userInput)
    openRoom(roomId)
  }, [currentUserId, openRoom])

  const inviteToRoom = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    await invite(clientRef.current, roomId, userInput, currentUserId.split(':').slice(1).join(':'))
  }, [currentUserId])

  const createGroupDm = useCallback(async (userInputs: string[]) => {
    if (!clientRef.current || !currentUserId) return
    const roomId = await openOrCreateGroupDm(clientRef.current, currentUserId, userInputs)
    openRoom(roomId)
  }, [currentUserId, openRoom])

  const addUserToGroupDm = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    const newRoomId = await addToGroupDm(clientRef.current, currentUserId, roomId, userInput)
    if (newRoomId) openRoom(newRoomId)
  }, [currentUserId, openRoom])

  const convertGroupDmToChannel = useCallback(async (roomId: string, name: string) => {
    if (!clientRef.current) return
    await nameGroupDm(clientRef.current, roomId, name)
    // Having a name is what makes `sortRooms` call it a channel from now on.
    refreshRooms()
  }, [refreshRooms])

  const leaveRoom = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    const outcome = await leaveOrArchive(clientRef.current, roomId)
    if (outcome === 'unknown-room') return

    if (currentRoomIdRef.current === roomId) {
      setCurrentRoomId(null)
      setMessages([])
      setThreadEventId(null)
      setThreadMessages([])
    }
    refreshRooms()
  }, [refreshRooms])

  const logout = useCallback(() => {
    const client = clientRef.current
    clientRef.current = null
    if (client) {
      // Tell Synapse we're offline immediately so other clients see the status change at once.
      // Fire-and-forget: stopClient() will cancel in-flight requests, so we don't await this.
      client.setPresence({ presence: 'offline' } as never).catch(() => {})
      client.stopClient()
      client.logout().catch(() => {})
    }
    Object.values(SK).forEach((k) => localStorage.removeItem(k))
    setLoginState('logged_out')
    setCurrentUserId(null)
    setRooms([])
    setDmRooms([])
    setSpaces([])
    setCurrentRoomId(null)
    setSelectedSpaceId(null)
    setMessages([])
    setThreadEventId(null)
    setThreadMessages([])
    setFederatedInvites([])
    setPresence({})
    setDisplayName(null)
    setAvatarUrl(null)
  }, [])

  const selectRoom = useCallback((roomId: string | null) => {
    setCurrentRoomId(roomId)
    setThreadEventId(null)
    setThreadMessages([])
  }, [])

  const selectSpace = useCallback((spaceId: string | null) => {
    setSelectedSpaceId(spaceId)
    setCurrentRoomId(null)
    setMessages([])
  }, [])

  const sendMessage = useCallback(async (body: string, threadRootId?: string, alsoInChannel = true) => {
    if (!clientRef.current || !currentRoomIdRef.current) return
    await sendText(clientRef.current, currentRoomIdRef.current, body, { threadRootId, alsoInChannel })
  }, [])

  const sendEdit = useCallback(async (roomId: string, eventId: string, newBody: string) => {
    if (!clientRef.current) return
    await sendEditEvent(clientRef.current, roomId, eventId, newBody)
  }, [])

  const sendFile = useCallback(async (file: File, threadRootId?: string, alsoInChannel = true) => {
    if (!clientRef.current || !currentRoomIdRef.current) return
    await sendFileEvent(clientRef.current, currentRoomIdRef.current, file, { threadRootId, alsoInChannel })
  }, [])

  const fetchUrlPreview = useCallback(async (url: string): Promise<UrlPreviewResult | null> => {
    if (!clientRef.current) return null
    return fetchPreview(clientRef.current, url)
  }, [])

  const openThread = useCallback((eventId: string) => {
    setThreadEventId(eventId)
    const rid = currentRoomIdRef.current
    if (!rid || !clientRef.current) return
    const room = clientRef.current.getRoom(rid)
    if (room) setThreadMessages(buildThreadMessages(room, eventId))
  }, [])

  const closeThread = useCallback(() => {
    setThreadEventId(null)
    setThreadMessages([])
  }, [])

  const createChannel = useCallback(async (name: string, topic: string | undefined, isPublic: boolean, federate: boolean) => {
    if (!clientRef.current) return
    const roomId = await makeChannel(clientRef.current, { name, topic, isPublic, federate })
    openRoom(roomId)
  }, [openRoom])

  const fetchPublicRooms = useCallback(async (): Promise<PublicRoom[]> => {
    if (!clientRef.current) return []
    return listPublicRooms(clientRef.current)
  }, [])

  const joinChannel = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    await clientRef.current.joinRoom(roomId)
    openRoom(roomId)
  }, [openRoom])

  const acceptInvite = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    const pending = federatedInvitesRef.current.find((i) => i.roomId === roomId)
    await takeInvite(clientRef.current, roomId, {
      isDirect: pending?.isDirect,
      inviterId: pending?.inviterId,
    })
    setFederatedInvites((prev) => prev.filter((i) => i.roomId !== roomId))
    refreshRooms()
  }, [refreshRooms])

  const declineInvite = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    await clientRef.current.leave(roomId)
    setFederatedInvites(prev => prev.filter(i => i.roomId !== roomId))
  }, [])

  const getRoomMembers = useCallback((roomId: string): RoomMember[] => {
    if (!clientRef.current) return []
    return listRoomMembers(clientRef.current, roomId)
  }, [])

  const mxcToHttp = useCallback((mxcUrl: string, width?: number, height?: number): string | null => {
    if (!clientRef.current) return null
    return mxcUrlToHttp(clientRef.current, mxcUrl, width, height)
  }, [])

  const getAccessToken = useCallback((): string | null => {
    return clientRef.current?.getAccessToken() ?? null
  }, [])

  const updateProfile = useCallback(async (newDisplayName: string, avatarFile?: File) => {
    if (!clientRef.current) return
    const { avatarUrl: newAvatarUrl } = await setProfile(clientRef.current, newDisplayName, avatarFile)
    setDisplayName(newDisplayName)
    if (newAvatarUrl) setAvatarUrl(newAvatarUrl)
    refreshCurrentRoom()
  }, [refreshCurrentRoom])

  return (
    <Ctx.Provider
      value={{
        loginState,
        currentUserId,
        rooms,
        dmRooms,
        spaces,
        currentRoomId,
        selectedSpaceId,
        messages,
        threadEventId,
        threadMessages,
        login,
        register,
        logout,
        selectRoom,
        selectSpace,
        sendMessage,
        sendEdit,
        sendFile,
        openThread,
        closeThread,
        createDm,
        createChannel,
        fetchPublicRooms,
        joinChannel,
        presence,
        federatedInvites,
        acceptInvite,
        declineInvite,
        inviteToRoom,
        getRoomMembers,
        createGroupDm,
        addUserToGroupDm,
        convertGroupDmToChannel,
        leaveRoom,
        displayName,
        avatarUrl,
        updateProfile,
        mxcToHttp,
        getAccessToken,
        fetchUrlPreview,
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

// useMatrix hook lives in src/hooks/useMatrix.ts (Fast Refresh requires single-type exports)
