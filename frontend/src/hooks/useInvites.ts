import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  acceptInvite as takeInvite,
  type PendingInvite,
} from '@trapez-project/matrix-core'
import type { FederatedInvite } from '../types/matrix'

/**
 * Invitations from other homeservers, waiting for an answer.
 *
 * Invitations from this server never reach here: they are joined as they
 * arrive (see `src/matrix/client.ts`). These are the ones that publish the
 * user's presence on a stranger's server, which is their decision to make.
 */
export function useInvites(
  clientRef: RefObject<MatrixClient | null>,
  onJoined: () => void,
) {
  const [federatedInvites, setFederatedInvites] = useState<FederatedInvite[]>([])
  const invitesRef = useRef<FederatedInvite[]>([])

  useEffect(() => { invitesRef.current = federatedInvites }, [federatedInvites])

  const forget = useCallback((roomId: string) => {
    setFederatedInvites((prev) => prev.filter((i) => i.roomId !== roomId))
  }, [])

  /** Records an invitation, replacing an earlier one for the same room. */
  const add = useCallback((invite: PendingInvite) => {
    setFederatedInvites((prev) => [
      ...prev.filter((i) => i.roomId !== invite.roomId),
      {
        roomId: invite.roomId,
        roomName: invite.roomName,
        inviterId: invite.inviterId,
        isDirect: invite.isDirect,
      },
    ])
  }, [])

  const acceptInvite = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    const pending = invitesRef.current.find((i) => i.roomId === roomId)
    await takeInvite(clientRef.current, roomId, {
      isDirect: pending?.isDirect,
      inviterId: pending?.inviterId,
    })
    forget(roomId)
    onJoined()
  }, [clientRef, forget, onJoined])

  const declineInvite = useCallback(async (roomId: string) => {
    if (!clientRef.current) return
    await clientRef.current.leave(roomId)
    forget(roomId)
  }, [clientRef, forget])

  const reset = useCallback(() => setFederatedInvites([]), [])

  return { federatedInvites, add, acceptInvite, declineInvite, reset }
}
