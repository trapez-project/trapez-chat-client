export interface MatrixMessage {
  eventId: string
  roomId: string
  sender: string
  senderDisplayName: string
  senderAvatarUrl?: string
  body: string
  msgtype: string
  timestamp: number
  threadRootEventId?: string
  replyCount: number
}

export interface MatrixRoom {
  roomId: string
  name: string
  topic?: string
  isSpace: boolean
  memberCount: number
  dmPeerUserId?: string
}

export type PresenceStatus = 'online' | 'offline' | 'unavailable'

export type LoginState = 'loading' | 'logged_out' | 'logged_in'

export interface FederatedInvite {
  roomId: string
  roomName: string
  inviterId: string
  isDirect: boolean
}

export interface PublicRoom {
  roomId: string
  name: string
  topic?: string
  memberCount: number
  alias?: string
  alreadyJoined: boolean
}

export interface RoomMember {
  userId: string
  displayName: string
}
