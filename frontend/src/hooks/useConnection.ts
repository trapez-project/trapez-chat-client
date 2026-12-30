import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { ClientEvent, type MatrixClient, type SyncState } from 'matrix-js-sdk'
import { connectionLost, syncCameBack } from '../matrix/connection'

/** How often the time since the last sync is looked at. */
const LOOK_EVERY_MS = 10_000

/**
 * Whether this session has lost its connection to the server, as far as the
 * screen should say.
 *
 * The SDK keeps showing what it last had when its requests stop coming back,
 * and nothing on the screen changes: the rooms and messages look current. On
 * the test instance a phone sat like that for a day, and its owner spent
 * twenty minutes typing a recovery key into a client that was not talking to
 * anybody. This is what lets the screen say so.
 *
 * Looked at on every sync and every few seconds, not when the tab comes back
 * into view: a laptop that wakes up resumes syncing within a second or two,
 * and saying "not connected" for that second would be an alarm about nothing.
 */
export function useConnection(clientRef: RefObject<MatrixClient | null>, loggedIn: boolean): boolean {
  const [lost, setLost] = useState(false)

  useEffect(() => {
    const client = clientRef.current
    if (!loggedIn || !client) return

    let state: SyncState | null = client.getSyncState()
    let lastSyncAt = Date.now()
    const look = (): void => setLost(connectionLost({ state, lastSyncAt, now: Date.now() }))

    const onSync = (next: SyncState): void => {
      state = next
      if (syncCameBack(next)) lastSyncAt = Date.now()
      look()
    }

    client.on(ClientEvent.Sync, onSync)
    const timer = setInterval(look, LOOK_EVERY_MS)
    return () => {
      client.off(ClientEvent.Sync, onSync)
      clearInterval(timer)
      setLost(false)
    }
  }, [clientRef, loggedIn])

  return loggedIn && lost
}
