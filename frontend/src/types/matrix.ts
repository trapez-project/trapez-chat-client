export interface MatrixMessage {
  eventId: string
  roomId: string
  sender: string
  senderDisplayName: string
  senderAvatarUrl?: string
  body: string
  formattedBody?: string  // sanitized HTML for rendering
  msgtype: string
  timestamp: number
  threadRootEventId?: string
  replyCount: number
  // non-text messages (m.image / m.file / m.video / m.audio)
  fileUrl?: string
  fileName?: string
  mimeType?: string
  fileSize?: number
  imageWidth?: number
  imageHeight?: number
}

export interface UrlPreviewResult {
  title?: string
  description?: string
  imageUrl?: string   // mxc:// URL stored by Synapse
  canonicalUrl?: string
}

export interface MatrixRoom {
  roomId: string
  name: string
  topic?: string
  isSpace: boolean
  memberCount: number
  dmPeerUserId?: string
  isGroupDm?: boolean
  isPrivate?: boolean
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
  isPrivate?: boolean
}

export interface RoomMember {
  userId: string
  displayName: string
}
