import { useCallback, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  mutedRoomIds as readMutedRoomIds,
  setRoomMuted as writeRoomMuted,
} from '@trapez-project/matrix-core'

/** Which rooms are muted on the homeserver, or `null` if that is unknown. */
async function readMuted(client: MatrixClient): Promise<string[] | null> {
  try {
    return readMutedRoomIds(await client.getPushRules())
  } catch {
    return null
  }
}

function withRoom(ids: string[], roomId: string, muted: boolean): string[] {
  const others = ids.filter((id) => id !== roomId)
  return muted ? [...others, roomId] : others
}

/**
 * The rooms this account has muted, as push rules on the homeserver.
 *
 * A change is shown at once, because a mute that waits for a round trip feels
 * broken, and taken back if the homeserver did not accept it: a bell struck
 * through over a channel that still notifies every other device is worse than
 * one that did not react.
 */
export function useMutedRooms(
  clientRef: RefObject<MatrixClient | null>,
  currentUserId: string | null,
) {
  const [mutedRoomIds, setMutedRoomIds] = useState<string[]>([])

  // Signing in reads the account's push rules; signing out clears them.
  useEffect(() => {
    const client = clientRef.current
    let current = true
    void (async () => {
      const ids = client && currentUserId ? await readMuted(client) : []
      // An account whose push rules cannot be read is not a muted account, and
      // nothing here is worth interrupting the person for.
      if (current) setMutedRoomIds(ids ?? [])
    })()
    return () => { current = false }
  }, [clientRef, currentUserId])

  /** Rejects if the homeserver did not take the change, which is undone. */
  const setRoomMuted = useCallback(
    async (roomId: string, muted: boolean) => {
      const client = clientRef.current
      if (!client) return
      setMutedRoomIds((ids) => withRoom(ids, roomId, muted))

      let written = true
      try {
        await writeRoomMuted(client, roomId, muted)
      } catch {
        written = false
      }

      // Read back rather than believed: removing a rule reports no failure,
      // because there may have been none to remove.
      const ids = await readMuted(client)
      if (clientRef.current !== client) return
      // Unreadable rules say nothing about the other rooms, so those stay as
      // they are. An unmute that nothing confirms counts as failed.
      const took = ids ? ids.includes(roomId) === muted : written && muted
      if (ids) setMutedRoomIds(ids)
      else if (!took) setMutedRoomIds((shown) => withRoom(shown, roomId, !muted))
      if (!took) throw new Error('The homeserver did not change the push rule')
    },
    [clientRef],
  )

  return { mutedRoomIds, setRoomMuted }
}
