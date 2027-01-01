import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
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
 *
 * A mute made on another device arrives with the sync, and is followed.
 */
export function useMutedRooms(
  clientRef: RefObject<MatrixClient | null>,
  currentUserId: string | null,
) {
  const [mutedRoomIds, setMutedRoomIds] = useState<string[]>([])
  /** Changes of our own that are still on their way. */
  const writing = useRef(0)

  // Signing in reads the account's push rules; signing out clears them.
  useEffect(() => {
    const client = clientRef.current
    if (!client || !currentUserId) {
      setMutedRoomIds([])
      return
    }

    let current = true
    void readMuted(client).then((ids) => {
      // Rules that cannot be read are not worth interrupting anybody for.
      if (current && ids) setMutedRoomIds(ids)
    })

    const onAccountData = (event: MatrixEvent) => {
      if (event.getType() !== 'm.push_rules') return
      // A sync from before our own change would undo it on screen for a
      // moment. The rules are read back once the change is through.
      if (writing.current > 0) return
      setMutedRoomIds(readMutedRoomIds(event.getContent()))
    }
    client.on(ClientEvent.AccountData, onAccountData)
    return () => {
      current = false
      client.off(ClientEvent.AccountData, onAccountData)
    }
  }, [clientRef, currentUserId])

  /** Rejects if the homeserver did not take the change, which is undone. */
  const setRoomMuted = useCallback(
    async (roomId: string, muted: boolean) => {
      const client = clientRef.current
      if (!client) return
      setMutedRoomIds((ids) => withRoom(ids, roomId, muted))

      let written = true
      writing.current += 1
      try {
        await writeRoomMuted(client, roomId, muted)
      } catch {
        written = false
      } finally {
        writing.current -= 1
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
