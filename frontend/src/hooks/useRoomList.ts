import { useCallback, useState } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  sortRooms,
} from '@trapez-project/matrix-core'
import type { MatrixRoom } from '../types/matrix'

/**
 * What the sidebar shows: spaces, channels, conversations, and which space
 * is open.
 *
 * Everything here is derived from the client's own room list. `sortRooms`
 * decides what each room is; this hook only remembers the answer so React
 * can draw it.
 */
export function useRoomList(clientRef: RefObject<MatrixClient | null>) {
  const [rooms, setRooms] = useState<MatrixRoom[]>([])
  const [dmRooms, setDmRooms] = useState<MatrixRoom[]>([])
  const [spaces, setSpaces] = useState<MatrixRoom[]>([])
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null)

  const refreshRooms = useCallback(() => {
    if (!clientRef.current) return
    const sorted = sortRooms(clientRef.current)
    setSpaces(sorted.spaces)
    setRooms(sorted.channels)
    setDmRooms(sorted.conversations)
  }, [clientRef])

  const reset = useCallback(() => {
    setRooms([])
    setDmRooms([])
    setSpaces([])
    setSelectedSpaceId(null)
  }, [])

  return {
    rooms,
    dmRooms,
    spaces,
    selectedSpaceId,
    selectSpace: setSelectedSpaceId,
    refreshRooms,
    reset,
  }
}
