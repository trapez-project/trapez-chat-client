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
  EventType,
  Preset,
  RoomEvent,
  SyncState,
  Visibility,
} from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk'
import type { FederatedInvite, LoginState, MatrixMessage, MatrixRoom, PresenceStatus, PublicRoom, RoomMember, UrlPreviewResult } from '../types/matrix'
import { toHtml, sanitizeHtml } from '../utils/markdown'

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

function getDmRoomIds(client: MatrixClient): Set<string> {
  const data = (client.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>
  const ids = new Set<string>()
  for (const roomIds of Object.values(data)) {
    for (const rid of roomIds) ids.add(rid)
  }
  return ids
}

function getDmPeerByRoom(client: MatrixClient): Record<string, string> {
  const data = (client.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>
  const map: Record<string, string> = {}
  for (const [userId, roomIds] of Object.entries(data)) {
    for (const rid of roomIds) map[rid] = userId
  }
  return map
}

// Matrix localparts must be lowercase; normalise whatever the user typed.
function normalizeUserId(input: string, serverName: string): string {
  const raw = input.trim()
  if (raw.startsWith('@') && raw.includes(':')) {
    const localpart = raw.slice(1, raw.indexOf(':')).toLowerCase()
    const server = raw.slice(raw.indexOf(':') + 1)
    return `@${localpart}:${server}`
  }
  return `@${raw.toLowerCase()}:${serverName}`
}

function mapRoom(room: Room): MatrixRoom {
  const joinRule = room.currentState
    .getStateEvents('m.room.join_rules', '')
    ?.getContent()?.join_rule as string | undefined
  return {
    roomId: room.roomId,
    name: room.name,
    topic: room.currentState
      .getStateEvents('m.room.topic', '')
      ?.getContent()?.topic as string | undefined,
    isSpace: room.isSpaceRoom(),
    memberCount: room.getJoinedMemberCount(),
    isPrivate: joinRule === 'invite',
  }
}

type EventContent = ReturnType<MatrixEvent['getContent']>

/**
 * The latest edit for each message, taken from the timeline itself.
 *
 * matrix-js-sdk never rewrites an original event. An edit arrives as its own
 * `m.replace` event carrying `m.new_content`, so reading `getContent()` alone
 * shows what was first written, for ever. That is what used to happen here:
 * the filter below dropped `m.replace` events on the grounds that they were
 * "folded into original", and nothing folded them in. Every edit was sent and
 * none was displayed — including the one that ticking a task-list checkbox
 * sends, so the box sprang back on the next render and the person who ticked
 * it saw nothing happen at all.
 *
 * The SDK also offers `replacingEvent()`, which is the same information after
 * the SDK has aggregated the relation. It is not used here because whether it
 * has aggregated yet depends on timing, and the edits are already in the
 * array we are walking. Reading them directly gives the same answer every
 * time.
 *
 * Several edits to one message are allowed, so the most recent wins.
 */
function latestEdits(events: MatrixEvent[]): Map<string, EventContent> {
  const latest = new Map<string, { ts: number; content: EventContent }>()

  for (const event of events) {
    if (event.getType() !== 'm.room.message') continue
    const rel = event.getContent()?.['m.relates_to']
    if (rel?.rel_type !== 'm.replace') continue

    const target = rel.event_id as string | undefined
    const newContent = event.getContent()?.['m.new_content'] as EventContent | undefined
    if (!target || !newContent) continue

    const held = latest.get(target)
    if (!held || event.getTs() > held.ts) {
      latest.set(target, { ts: event.getTs(), content: newContent })
    }
  }

  return new Map([...latest].map(([id, held]) => [id, held.content]))
}

/** The original content with its latest edit applied, if there is one. */
function withEdit(
  original: EventContent,
  edit: EventContent | undefined,
): EventContent {
  // Spread over the original so a partial edit — one carrying only a new body —
  // keeps the fields it does not mention.
  return edit ? { ...original, ...edit } : original
}

function buildMessages(room: Room): MatrixMessage[] {
  const events = room.getLiveTimeline().getEvents()
  const threadCounts: Record<string, number> = {}

  for (const e of events) {
    const rel = e.getContent()?.['m.relates_to']
    if (e.getType() === 'm.room.message' && rel?.rel_type === 'm.thread' && rel.event_id) {
      threadCounts[rel.event_id] = (threadCounts[rel.event_id] ?? 0) + 1
    }
  }

  const edits = latestEdits(events)

  return events
    .filter((e) => {
      if (e.getType() !== 'm.room.message') return false
      const rel = e.getContent()?.['m.relates_to']
      if (rel?.rel_type === 'm.replace') return false  // edit events — folded in below
      if (!rel || rel.rel_type !== 'm.thread') return true  // regular message — always show
      // Thread reply: only show in main timeline if it was sent with "also in channel"
      return !!rel['m.in_reply_to']
    })
    .map((e) => {
      const original = e.getContent() ?? {}
      const content = withEdit(original, edits.get(e.getId() ?? ''))
      const rel = original['m.relates_to']
      const threadRootEventId =
        rel?.rel_type === 'm.thread' && rel?.event_id ? (rel.event_id as string) : undefined
      const member = room.getMember(e.getSender() ?? '')
      const senderAvatarUrl =
        (member?.events?.member?.getContent()?.avatar_url as string | undefined) ?? undefined

      // Formatted body: sanitize incoming HTML (could be from any Matrix client)
      const rawFormatted = content.formatted_body as string | undefined
      const formattedBody = rawFormatted && content.format === 'org.matrix.custom.html'
        ? sanitizeHtml(rawFormatted)
        : undefined

      // File info for non-text message types
      const info = content.info as { mimetype?: string; size?: number; w?: number; h?: number } | undefined

      return {
        eventId: e.getId() ?? '',
        roomId: room.roomId,
        sender: e.getSender() ?? '',
        senderDisplayName: member?.name ?? e.getSender() ?? '',
        senderAvatarUrl,
        body: content.body ?? '',
        formattedBody,
        msgtype: content.msgtype ?? 'm.text',
        timestamp: e.getTs(),
        threadRootEventId,
        replyCount: threadCounts[e.getId() ?? ''] ?? 0,
        fileUrl: content.url as string | undefined,
        fileName: (content.filename as string | undefined) ?? (content.body as string | undefined),
        mimeType: info?.mimetype,
        fileSize: info?.size,
        imageWidth: info?.w,
        imageHeight: info?.h,
      }
    })
}

function buildThreadMessages(room: Room, rootEventId: string): MatrixMessage[] {
  const timelineEvents = room.getLiveTimeline().getEvents()
  const edits = latestEdits(timelineEvents)

  return timelineEvents
    .filter((e) => {
      const rel = e.getContent()?.['m.relates_to']
      return (
        e.getType() === 'm.room.message' &&
        rel?.rel_type === 'm.thread' &&
        rel?.event_id === rootEventId
      )
    })
    .map((e) => {
      const content = withEdit(e.getContent() ?? {}, edits.get(e.getId() ?? ''))
      const member = room.getMember(e.getSender() ?? '')
      const senderAvatarUrl =
        (member?.events?.member?.getContent()?.avatar_url as string | undefined) ?? undefined
      const rawFormatted = content.formatted_body as string | undefined
      const formattedBody = rawFormatted && content.format === 'org.matrix.custom.html'
        ? sanitizeHtml(rawFormatted)
        : undefined
      const info = content.info as { mimetype?: string; size?: number; w?: number; h?: number } | undefined
      return {
        eventId: e.getId() ?? '',
        roomId: room.roomId,
        sender: e.getSender() ?? '',
        senderDisplayName: member?.name ?? e.getSender() ?? '',
        senderAvatarUrl,
        body: content.body ?? '',
        formattedBody,
        msgtype: content.msgtype ?? 'm.text',
        timestamp: e.getTs(),
        replyCount: 0,
        fileUrl: content.url as string | undefined,
        fileName: (content.filename as string | undefined) ?? (content.body as string | undefined),
        mimeType: info?.mimetype,
        fileSize: info?.size,
        imageWidth: info?.w,
        imageHeight: info?.h,
      }
    })
}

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
    const client = clientRef.current
    const myUserId = client.getUserId() ?? ''
    const dmIds = getDmRoomIds(client)
    const dmPeerByRoom = getDmPeerByRoom(client)
    const allRooms = client.getRooms()

    // Only show rooms the user is currently a member of
    const joinedRooms = allRooms.filter((r) => r.getMyMembership() === 'join')

    // A room is a group DM if it carries the custom marker state event AND has no explicit name yet
    const groupDmIds = new Set(
      joinedRooms
        .filter((r) =>
          !!r.currentState.getStateEvents('chat.trapez.group_dm', '') &&
          !r.currentState.getStateEvents('m.room.name', '')?.getContent()?.name,
        )
        .map((r) => r.roomId),
    )

    setSpaces(joinedRooms.filter((r) => r.isSpaceRoom()).map(mapRoom))
    setRooms(
      joinedRooms
        .filter((r) => !r.isSpaceRoom() && !dmIds.has(r.roomId) && !groupDmIds.has(r.roomId))
        .map(mapRoom),
    )
    setDmRooms([
      // Regular 1:1 DMs — exclude archived (hidden) ones
      ...joinedRooms
        .filter((r) => dmIds.has(r.roomId) && !r.tags?.['chat.trapez.archived'])
        .map((r) => ({ ...mapRoom(r), dmPeerUserId: dmPeerByRoom[r.roomId] })),
      // Group DMs — exclude archived ones; compute display name from sorted member names
      ...joinedRooms
        .filter((r) => groupDmIds.has(r.roomId) && !r.tags?.['chat.trapez.archived'])
        .map((r) => {
          const peers = r.getJoinedMembers()
            .filter((m) => m.userId !== myUserId)
            .sort((a, b) => a.name.localeCompare(b.name))
          const name = peers.map((m) => m.name).join(', ') || r.name
          return { ...mapRoom(r), name, isGroupDm: true }
        }),
    ])
  }, [])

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

      // Invitation handler: auto-join same-server invites; prompt for federated ones
      client.on(RoomEvent.MyMembership, async (room, membership) => {
        if (membership !== 'invite') return

        const myMember  = room.getMember(userId)
        const isDirect  = myMember?.events?.member?.getContent()?.is_direct === true
        const inviterId = myMember?.events?.member?.getSender() ?? ''

        const myServer      = userId.split(':').slice(1).join(':')
        const inviterServer = inviterId.split(':').slice(1).join(':')
        const isFederated   = inviterServer !== myServer

        if (isFederated) {
          // Queue for explicit user approval — do NOT auto-join across server boundaries
          setFederatedInvites(prev => [
            ...prev.filter(i => i.roomId !== room.roomId),
            { roomId: room.roomId, roomName: room.name || room.roomId, inviterId, isDirect },
          ])
          return
        }

        // Same server → auto-join and update m.direct if needed
        try {
          await client.joinRoom(room.roomId)
          if (isDirect && inviterId) {
            const dmData = (client.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>
            await client.setAccountData(EventType.Direct, {
              ...dmData,
              [inviterId]: [...(dmData[inviterId] ?? []), room.roomId],
            })
          }
          refreshRooms()
        } catch (err) {
          console.error('Auto-join failed:', err)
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
    const serverName = currentUserId.split(':').slice(1).join(':')
    const targetUserId = normalizeUserId(userInput, serverName)

    // Navigate to existing DM if one already exists
    const dmData = (clientRef.current.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>
    const existing = dmData[targetUserId]
    if (existing?.length) {
      const roomId = existing[existing.length - 1]
      const room = clientRef.current.getRoom(roomId)
      if (room?.getMyMembership() === 'join') {
        // Unarchive if hidden, then navigate
        if (room.tags?.['chat.trapez.archived']) {
          await clientRef.current.deleteRoomTag(roomId, 'chat.trapez.archived')
        }
        refreshRooms()
        setCurrentRoomId(roomId)
        setThreadEventId(null)
        setThreadMessages([])
        return
      }
      if (room?.getMyMembership() === 'leave') {
        // Stale entry (shouldn't happen with archive approach) — clean up and fall through
        const cleaned = existing.filter((id) => id !== roomId)
        await clientRef.current.setAccountData(EventType.Direct, {
          ...dmData,
          ...(cleaned.length ? { [targetUserId]: cleaned } : {}),
        })
      }
    }

    const { room_id } = await clientRef.current.createRoom({
      invite: [targetUserId],
      is_direct: true,
      preset: Preset.TrustedPrivateChat,
      visibility: Visibility.Private,
    })

    await clientRef.current.setAccountData(EventType.Direct, {
      ...dmData,
      [targetUserId]: [room_id],
    })

    refreshRooms()
    setCurrentRoomId(room_id)
    setThreadEventId(null)
    setThreadMessages([])
  }, [currentUserId, refreshRooms])

  const inviteToRoom = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    const serverName = currentUserId.split(':').slice(1).join(':')
    await clientRef.current.invite(roomId, normalizeUserId(userInput, serverName))
  }, [currentUserId])

  const createGroupDm = useCallback(async (userInputs: string[]) => {
    if (!clientRef.current || !currentUserId) return
    const client = clientRef.current
    const serverName = currentUserId.split(':').slice(1).join(':')
    const targetIds = userInputs
      .map((u) => u.trim())
      .filter(Boolean)
      .map((u) => normalizeUserId(u, serverName))
    const expectedIds = new Set([currentUserId, ...targetIds])

    // Look for an existing (possibly left) group DM with exactly the same members
    for (const room of client.getRooms()) {
      const hasMarker = !!room.currentState.getStateEvents('chat.trapez.group_dm', '')
      const hasName = !!(room.currentState.getStateEvents('m.room.name', '')?.getContent()?.name)
      if (!hasMarker || hasName) continue
      const roomMemberIds = new Set(
        room.getMembers()
          .filter((m) => m.membership === 'join' || m.membership === 'invite' || m.membership === 'leave')
          .map((m) => m.userId),
      )
      const isMatch =
        roomMemberIds.size === expectedIds.size &&
        [...expectedIds].every((id) => roomMemberIds.has(id))
      if (isMatch) {
        if (room.getMyMembership() === 'leave') await client.joinRoom(room.roomId)
        if (room.tags?.['chat.trapez.archived']) {
          await client.deleteRoomTag(room.roomId, 'chat.trapez.archived')
        }
        refreshRooms()
        setCurrentRoomId(room.roomId)
        setThreadEventId(null)
        setThreadMessages([])
        return
      }
    }

    // No existing room — create a new one
    const { room_id } = await client.createRoom({
      invite: targetIds,
      preset: Preset.TrustedPrivateChat,
      visibility: Visibility.Private,
      // Custom marker — visible to all members, identifies this as a group DM
      initial_state: [{ type: 'chat.trapez.group_dm', state_key: '', content: {} }],
    } as never)
    refreshRooms()
    setCurrentRoomId(room_id)
    setThreadEventId(null)
    setThreadMessages([])
  }, [currentUserId, refreshRooms])

  const addUserToGroupDm = useCallback(async (roomId: string, userInput: string) => {
    if (!clientRef.current || !currentUserId) return
    const serverName = currentUserId.split(':').slice(1).join(':')
    const newUserId = normalizeUserId(userInput, serverName)
    const room = clientRef.current.getRoom(roomId)
    if (!room) return
    // Get all current members except self; new room preserves history isolation
    const currentPeers = room.getJoinedMembers()
      .map((m) => m.userId)
      .filter((id) => id !== currentUserId)
    const { room_id } = await clientRef.current.createRoom({
      invite: [...currentPeers, newUserId],
      preset: Preset.TrustedPrivateChat,
      visibility: Visibility.Private,
      initial_state: [{ type: 'chat.trapez.group_dm', state_key: '', content: {} }],
    } as never)
    refreshRooms()
    setCurrentRoomId(room_id)
    setThreadEventId(null)
    setThreadMessages([])
  }, [currentUserId, refreshRooms])

  const convertGroupDmToChannel = useCallback(async (roomId: string, name: string) => {
    if (!clientRef.current) return
    await clientRef.current.setRoomName(roomId, name)
    // The presence of m.room.name now causes refreshRooms to reclassify this room as a channel
    refreshRooms()
  }, [refreshRooms])

  const leaveRoom = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    const client = clientRef.current
    const room = client.getRoom(roomId)
    if (!room) return

    // DMs (1:1 and group): archive (hide) instead of leaving — history and access are preserved.
    // Group DMs: archived member set stays intact so createGroupDm can re-find and unarchive.
    const dmData = (client.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>
    const isGroupDm = !!room.currentState.getStateEvents('chat.trapez.group_dm', '')
    const is1to1Dm = !isGroupDm && Object.values(dmData).some((ids) => ids.includes(roomId))

    if (is1to1Dm || isGroupDm) {
      await client.setRoomTag(roomId, 'chat.trapez.archived', {})
    } else {
      await client.leave(roomId)
    }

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
    const content: Record<string, unknown> = {
      msgtype: 'm.text',
      body,
      format: 'org.matrix.custom.html',
      formatted_body: toHtml(body),
    }
    if (threadRootId) {
      content['m.relates_to'] = {
        rel_type: 'm.thread',
        event_id: threadRootId,
        is_falling_back: false,
        ...(alsoInChannel ? { 'm.in_reply_to': { event_id: threadRootId } } : {}),
      }
    }
    await clientRef.current.sendEvent(currentRoomIdRef.current, 'm.room.message' as never, content as never)
  }, [])

  const sendEdit = useCallback(async (roomId: string, eventId: string, newBody: string) => {
    if (!clientRef.current) return
    const newHtml = toHtml(newBody)
    await clientRef.current.sendEvent(roomId, 'm.room.message' as never, {
      msgtype: 'm.text',
      body: `* ${newBody}`,
      format: 'org.matrix.custom.html',
      formatted_body: `* ${newHtml}`,
      'm.new_content': {
        msgtype: 'm.text',
        body: newBody,
        format: 'org.matrix.custom.html',
        formatted_body: newHtml,
      },
      'm.relates_to': {
        rel_type: 'm.replace',
        event_id: eventId,
      },
    } as never)
  }, [])

  const sendFile = useCallback(async (file: File, threadRootId?: string, alsoInChannel = true) => {
    if (!clientRef.current || !currentRoomIdRef.current) return
    const { content_uri: mxcUrl } = (await clientRef.current.uploadContent(file)) as { content_uri: string }
    const msgtype = file.type.startsWith('image/') ? 'm.image'
      : file.type.startsWith('video/') ? 'm.video'
      : file.type.startsWith('audio/') ? 'm.audio'
      : 'm.file'
    const content: Record<string, unknown> = {
      msgtype,
      body: file.name,
      url: mxcUrl,
      info: { mimetype: file.type, size: file.size },
    }
    if (msgtype === 'm.file') content.filename = file.name
    if (threadRootId) {
      content['m.relates_to'] = {
        rel_type: 'm.thread',
        event_id: threadRootId,
        is_falling_back: false,
        ...(alsoInChannel ? { 'm.in_reply_to': { event_id: threadRootId } } : {}),
      }
    }
    await clientRef.current.sendEvent(currentRoomIdRef.current, 'm.room.message' as never, content as never)
  }, [])

  const fetchUrlPreview = useCallback(async (url: string): Promise<UrlPreviewResult | null> => {
    if (!clientRef.current) return null
    try {
      const p = await clientRef.current.getUrlPreview(url, Date.now()) as Record<string, unknown>
      const title = p['og:title'] as string | undefined
      if (!title) return null
      return {
        title,
        description: p['og:description'] as string | undefined,
        imageUrl: p['og:image'] as string | undefined,
        canonicalUrl: (p['og:url'] as string | undefined) ?? url,
      }
    } catch {
      return null
    }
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
    // Derive a server-unique alias from the channel name (lowercase, hyphens, strip special chars).
    // Synapse enforces alias uniqueness, so a second "general" will be rejected at the API level.
    const aliasName = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '')
    const { room_id } = await clientRef.current.createRoom({
      name,
      ...(aliasName ? { room_alias_name: aliasName } : {}),
      topic: topic || undefined,
      visibility: isPublic ? Visibility.Public : Visibility.Private,
      preset: isPublic ? Preset.PublicChat : Preset.PrivateChat,
      creation_content: { 'm.federate': federate },
    })
    // Attempt to explicitly publish to directory (may fail if user isn't server admin)
    if (isPublic) {
      try {
        await clientRef.current.setRoomDirectoryVisibility(room_id, Visibility.Public)
      } catch (err) {
        console.warn('[createChannel] setRoomDirectoryVisibility failed (server admin may be required):', err)
      }
    }
    refreshRooms()
    setCurrentRoomId(room_id)
    setThreadEventId(null)
    setThreadMessages([])
  }, [refreshRooms])

  const fetchPublicRooms = useCallback(async (): Promise<PublicRoom[]> => {
    if (!clientRef.current) return []
    const client = clientRef.current
    const dmIds = getDmRoomIds(client)

    // Rooms from the server's public directory (no options = plain GET)
    const res = await client.publicRooms()
    console.debug('[fetchPublicRooms] raw response:', JSON.stringify(res))
    const directoryRoomIds = new Set<string>()
    const rooms: PublicRoom[] = (res.chunk ?? []).map((r) => {
      directoryRoomIds.add(r.room_id)
      return {
        roomId: r.room_id,
        name: r.name ?? r.canonical_alias ?? r.room_id,
        topic: r.topic,
        memberCount: r.num_joined_members,
        alias: r.canonical_alias,
        alreadyJoined: true, // will be overwritten below
      }
    })

    // Build a joined-id set from the client's room list
    const joinedIds = new Set(client.getRooms().filter((r) => r.getMyMembership() === 'join').map((r) => r.roomId))

    // Mark directory rooms as joined/not-joined
    for (const room of rooms) {
      room.alreadyJoined = joinedIds.has(room.roomId)
    }

    // Also surface joined private channels not in the directory (so they're always visible).
    // Unconverted group DMs are excluded — they are private conversations, not browsable channels.
    // A converted group DM (has the marker AND has an explicit m.room.name) is treated as a regular
    // private channel and does appear here, with isPrivate: true.
    for (const room of client.getRooms()) {
      const hasGroupDmMarker = !!room.currentState.getStateEvents('chat.trapez.group_dm', '')
      const hasExplicitName = !!(room.currentState.getStateEvents('m.room.name', '')?.getContent()?.name)
      const isUnconvertedGroupDm = hasGroupDmMarker && !hasExplicitName
      if (room.isSpaceRoom() || dmIds.has(room.roomId) || directoryRoomIds.has(room.roomId) || isUnconvertedGroupDm) continue
      const topic = room.currentState
        .getStateEvents('m.room.topic', '')
        ?.getContent()?.topic as string | undefined
      const joinRule = room.currentState
        .getStateEvents('m.room.join_rules', '')
        ?.getContent()?.join_rule as string | undefined
      rooms.push({
        roomId: room.roomId,
        name: room.name || room.roomId,
        topic,
        memberCount: room.getJoinedMemberCount(),
        alias: undefined,
        alreadyJoined: true,
        isPrivate: joinRule === 'invite',
      })
    }

    return rooms
  }, [])

  const joinChannel = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    await clientRef.current.joinRoom(roomId)
    refreshRooms()
    setCurrentRoomId(roomId)
    setThreadEventId(null)
    setThreadMessages([])
  }, [refreshRooms])

  const acceptInvite = useCallback(async (roomId: string) => {
    if (!clientRef.current || !currentUserId) return
    const invite = federatedInvitesRef.current.find(i => i.roomId === roomId)
    await clientRef.current.joinRoom(roomId)
    if (invite?.isDirect && invite.inviterId) {
      const dmData = (clientRef.current.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>
      await clientRef.current.setAccountData(EventType.Direct, {
        ...dmData,
        [invite.inviterId]: [...(dmData[invite.inviterId] ?? []), roomId],
      })
    }
    setFederatedInvites(prev => prev.filter(i => i.roomId !== roomId))
    refreshRooms()
  }, [currentUserId, refreshRooms])

  const declineInvite = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    await clientRef.current.leave(roomId)
    setFederatedInvites(prev => prev.filter(i => i.roomId !== roomId))
  }, [])

  const getRoomMembers = useCallback((roomId: string): RoomMember[] => {
    if (!clientRef.current) return []
    const room = clientRef.current.getRoom(roomId)
    if (!room) return []
    return room.getJoinedMembers().map((m) => ({
      userId: m.userId,
      displayName: m.name || m.userId,
    }))
  }, [])

  const mxcToHttp = useCallback((mxcUrl: string, width?: number, height?: number): string | null => {
    if (!clientRef.current || !mxcUrl) return null
    // useAuthentication: true → /_matrix/client/v1/media/ (required for Synapse ≥1.118
    // where the old /_matrix/media/v3/ endpoints are removed entirely).
    // The actual Bearer token is supplied by AuthImg via fetch() + Authorization header.
    return clientRef.current.mxcUrlToHttp(
      mxcUrl,
      width,
      height,
      width && height ? 'crop' : undefined,
      false,
      undefined,
      true,
    ) ?? null
  }, [])

  const getAccessToken = useCallback((): string | null => {
    return clientRef.current?.getAccessToken() ?? null
  }, [])

  const updateProfile = useCallback(async (newDisplayName: string, avatarFile?: File) => {
    if (!clientRef.current) return
    await clientRef.current.setDisplayName(newDisplayName)
    setDisplayName(newDisplayName)
    if (avatarFile) {
      const response = (await clientRef.current.uploadContent(avatarFile)) as { content_uri: string }
      const mxcUrl = response.content_uri
      await clientRef.current.setAvatarUrl(mxcUrl)
      setAvatarUrl(mxcUrl)
    }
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
