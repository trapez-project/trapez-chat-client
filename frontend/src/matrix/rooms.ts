import { EventType } from 'matrix-js-sdk'
import type { MatrixClient, Room } from 'matrix-js-sdk'
import type { MatrixRoom } from '../types/matrix'

/**
 * Rooms, and which of them are conversations.
 *
 * Matrix has no such thing as a direct message: a DM is an ordinary room that
 * the client has listed in its own `m.direct` account data. Nothing on the
 * server enforces it, so this bookkeeping is the whole of the distinction.
 */

/** Every room id that `m.direct` claims is a conversation. */
export function getDmRoomIds(client: MatrixClient): Set<string> {
  const data = directData(client)
  const ids = new Set<string>()
  for (const roomIds of Object.values(data)) {
    for (const rid of roomIds) ids.add(rid)
  }
  return ids
}

/** Which person each of those rooms is a conversation with. */
export function getDmPeerByRoom(client: MatrixClient): Record<string, string> {
  const data = directData(client)
  const map: Record<string, string> = {}
  for (const [userId, roomIds] of Object.entries(data)) {
    for (const rid of roomIds) map[rid] = userId
  }
  return map
}

function directData(client: MatrixClient): Record<string, string[]> {
  return (client.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<
    string,
    string[]
  >
}

/** An SDK room as the rest of the client wants to see it. */
export function mapRoom(room: Room): MatrixRoom {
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
