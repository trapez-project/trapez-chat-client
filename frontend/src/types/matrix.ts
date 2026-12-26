/**
 * The types the interface works with.
 *
 * Most of them describe Matrix itself and therefore belong to
 * `@trapez-project/matrix-core`, which the archivar uses as well. They are
 * re-exported here so that components keep importing from one place, and so
 * that this file shows at a glance which types are the client's own.
 */

export type {
  CreatedChannel,
  DirectoryListing,
  ListedOrClosed,
  HistoryChoice,
  HistoryOptions,
  MatrixMessage,
  MatrixRoom,
  NotificationMode,
  PresenceStatus,
  PublicRoom,
  RoomMember,
  SearchHit,
  SearchOutcome,
  SearchQuery,
  UrlPreviewResult,
} from '@trapez-project/matrix-core'

/** Where the interface is: still looking, signed out, or signed in. */
export type LoginState = 'loading' | 'logged_out' | 'logged_in'

/**
 * An invitation from another homeserver, waiting for an answer.
 *
 * The library's `PendingInvite` says rather more — including whether an
 * invitation is federated at all, which is how one ends up here. This is
 * what the interface needs to draw it.
 */
export interface FederatedInvite {
  roomId: string
  roomName: string
  inviterId: string
  isDirect: boolean
}
