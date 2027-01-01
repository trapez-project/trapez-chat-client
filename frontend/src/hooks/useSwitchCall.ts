import { useCallback, useState } from 'react'

/**
 * Asks before a call in one conversation ends the call in another.
 *
 * A device is in one call at a time, so joining a second hangs up the first.
 * That used to happen without a word, and `/call` typed in the wrong channel
 * cost the person the call they were in. Every way of starting or joining a
 * call from a conversation goes through here: the button, quick access and
 * `/call`.
 *
 * Answering a call that rings does not. Its button says what it does, it was
 * pressed for that call, and a question there would be time the caller waits.
 */
export function useSwitchCall(
  callRoomId: string | null,
  join: (roomId: string) => Promise<void>,
) {
  const [wanted, setWanted] = useState<string | null>(null)

  const joinCall = useCallback(
    async (roomId: string): Promise<void> => {
      if (callRoomId !== null && callRoomId !== roomId) {
        setWanted(roomId)
        return
      }
      setWanted(null)
      await join(roomId)
    },
    [callRoomId, join],
  )

  const confirmSwitchCall = useCallback(async (): Promise<void> => {
    if (wanted === null) return
    setWanted(null)
    await join(wanted)
  }, [wanted, join])

  const cancelSwitchCall = useCallback((): void => setWanted(null), [])

  // A question about a call that is over, or about the call one is in by now,
  // has nothing left to ask. Forgotten rather than hidden: hidden, it would
  // come back by itself with the next call.
  if (wanted !== null && (callRoomId === null || callRoomId === wanted)) setWanted(null)

  return { switchCallTo: wanted, joinCall, confirmSwitchCall, cancelSwitchCall }
}
