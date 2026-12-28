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

import type { MatrixMessage as LibraryMessage } from '@trapez-project/matrix-core'

/**
 * A call that rang in a channel, as the timeline shows it afterwards.
 *
 * Worked out from what the room already holds — the ring, the joins, the
 * declines — from the side of the person reading. Nothing is sent for it.
 */
export interface CallRecord {
  video: boolean
  /** When the ring stopped, or stops, in ms since the epoch. */
  expiresAt: number
  /** This account started the call. */
  mine: boolean
  /** This account joined the call while it was ringing. */
  answered: boolean
  /** This account declined this ring. */
  declined: boolean
}

/**
 * A message as the interface draws it: the library's, and for a call's ring,
 * what became of it. The client's own addition, because the library's
 * messages are what people wrote, and a ring is not.
 */
export type MatrixMessage = LibraryMessage & { call?: CallRecord }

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
