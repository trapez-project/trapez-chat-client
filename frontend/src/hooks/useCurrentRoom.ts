import { useMatrix } from './useMatrix'
import type { MatrixRoom } from '../types/matrix'

/**
 * The room on screen, whichever list it came from.
 *
 * Channels and conversations are kept apart because the sidebar shows them
 * apart, which leaves everybody who only wants "the open room" writing the
 * same two lines. More to the point, one of the things a caller asks it is
 * whether the room is encrypted — and that answer has to be the same
 * everywhere it is asked.
 */
export function useCurrentRoom(): MatrixRoom | undefined {
  const { rooms, dmRooms, currentRoomId } = useMatrix()
  if (!currentRoomId) return undefined
  return (
    rooms.find((room) => room.roomId === currentRoomId) ??
    dmRooms.find((room) => room.roomId === currentRoomId)
  )
}
