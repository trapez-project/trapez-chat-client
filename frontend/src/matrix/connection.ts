import { SyncState } from 'matrix-js-sdk'

/**
 * How long without a successful sync before the screen says it is not
 * connected.
 *
 * A sync is answered at least every twenty seconds even when nothing happens
 * (see `SYNC_POLL_TIMEOUT_MS` in matrix-core), so ninety seconds is several
 * missed answers, not one. One missed answer is common and harmless: a network
 * that drops idle streams loses one now and then, the client asks again, and
 * nothing is lost. A notice that came and went with each of those would teach
 * people to ignore it.
 */
export const QUIET_LIMIT_MS = 90_000

export interface SyncSeen {
  /** The SDK's sync state, or null before it has reported one. */
  state: SyncState | null
  /** When a sync last came back, in ms since the epoch. */
  lastSyncAt: number
  now: number
}

/**
 * Whether the screen should say that it is not connected.
 *
 * Yes when the SDK itself has given up for now (`ERROR`, which it reaches
 * after several failures in a row), or when no sync has come back for longer
 * than `QUIET_LIMIT_MS` — the case of a request that never fails and never
 * answers, which the SDK does not notice for nearly two minutes. Not before
 * the first sync: a first sync can take a while on a large account, and it is
 * not a lost connection.
 */
export function connectionLost({ state, lastSyncAt, now }: SyncSeen): boolean {
  if (state === SyncState.Error) return true
  if (state === null || state === SyncState.Stopped) return false
  return now - lastSyncAt > QUIET_LIMIT_MS
}

/** The states in which a sync has just come back. */
export function syncCameBack(state: SyncState): boolean {
  return state === SyncState.Prepared || state === SyncState.Syncing || state === SyncState.Catchup
}
