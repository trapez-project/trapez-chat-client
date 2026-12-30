import { describe, expect, it } from 'vitest'
import { SyncState } from 'matrix-js-sdk'
import { QUIET_LIMIT_MS, connectionLost, syncCameBack } from './connection'

const now = 1_000_000_000

describe('when the screen says it is not connected', () => {
  it('says nothing while syncs keep coming back', () => {
    expect(connectionLost({ state: SyncState.Syncing, lastSyncAt: now - 25_000, now })).toBe(false)
  })

  it('says nothing about one lost answer, which a firewall costs now and then', () => {
    // Reconnecting is what a single dropped long-poll looks like; the next
    // attempt usually gets through.
    expect(connectionLost({ state: SyncState.Reconnecting, lastSyncAt: now - 40_000, now })).toBe(false)
  })

  it('says so once the SDK has given up for now', () => {
    expect(connectionLost({ state: SyncState.Error, lastSyncAt: now - 1_000, now })).toBe(true)
  })

  it('says so when nothing has come back for too long, even though nothing failed', () => {
    // A request that neither answers nor fails: a frozen worker, a dead
    // connection nobody has noticed. The SDK waits almost two minutes.
    expect(
      connectionLost({ state: SyncState.Syncing, lastSyncAt: now - QUIET_LIMIT_MS - 1, now }),
    ).toBe(true)
  })

  it('waits for the first sync, however long it takes on a large account', () => {
    expect(connectionLost({ state: null, lastSyncAt: now - 5 * QUIET_LIMIT_MS, now })).toBe(false)
  })

  it('says nothing about a client that was stopped on purpose', () => {
    expect(connectionLost({ state: SyncState.Stopped, lastSyncAt: now - 5 * QUIET_LIMIT_MS, now })).toBe(false)
  })

  it('counts several missed answers, not one', () => {
    // Synapse answers an idle sync every twenty seconds.
    expect(QUIET_LIMIT_MS).toBeGreaterThanOrEqual(3 * 20_000)
  })
})

describe('what counts as a sync coming back', () => {
  it('is the first one, every later one, and catching up', () => {
    expect(syncCameBack(SyncState.Prepared)).toBe(true)
    expect(syncCameBack(SyncState.Syncing)).toBe(true)
    expect(syncCameBack(SyncState.Catchup)).toBe(true)
    expect(syncCameBack(SyncState.Reconnecting)).toBe(false)
    expect(syncCameBack(SyncState.Error)).toBe(false)
  })
})
