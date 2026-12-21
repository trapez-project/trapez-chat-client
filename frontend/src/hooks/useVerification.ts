import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'
import {
  VerificationRequestEvent,
  VerifierEvent,
} from 'matrix-js-sdk/lib/crypto-api'
import type { ShowSasCallbacks, VerificationRequest, Verifier } from 'matrix-js-sdk/lib/crypto-api'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  acceptAndCompare,
  askOtherDevices,
  runVerifier,
  stopVerification,
  viewOf,
  type VerificationProblem,
  type VerificationView,
} from '../matrix/verification'

/** Everything the interface needs in order to run one verification. */
export interface Verification {
  /** The verification in progress, or nothing when there is none. */
  verification: VerificationView | null
  /** Why one could not be started. Cleared as soon as another is tried. */
  verificationProblem: VerificationProblem | null
  /** Ask this account's other devices to verify this one. */
  startVerification: () => Promise<void>
  /** Say yes to a request that came in from another device. */
  acceptVerification: () => Promise<void>
  /** The pictures match. */
  confirmEmoji: () => Promise<void>
  /** They do not — which is worth saying out loud, not just cancelling. */
  rejectEmoji: () => void
  /** Stop, or clear away a finished one. */
  dismissVerification: () => void
}

/**
 * Follows one verification at a time.
 *
 * One at a time is deliberate: a second request arriving mid-comparison would
 * replace the pictures on screen with different ones, and somebody halfway
 * through comparing would confirm the wrong exchange. A second request is
 * therefore left where it is until this one is finished or dismissed.
 */
export function useVerification(
  clientRef: RefObject<MatrixClient | null>,
  /**
   * Who is signed in, or null.
   *
   * Only here so that the subscription below runs again once there is a
   * client to subscribe to. A ref changes without telling React, so an effect
   * that reads one and depends on nothing else runs once, against nothing,
   * and never hears a request arrive.
   */
  signedInAs: string | null,
): Verification {
  const [verification, setVerification] = useState<VerificationView | null>(null)
  const [verificationProblem, setVerificationProblem] = useState<VerificationProblem | null>(null)
  const requestRef = useRef<VerificationRequest | null>(null)
  const verifierRef = useRef<Verifier | null>(null)
  const sasRef = useRef<ShowSasCallbacks | null>(null)

  const refresh = useCallback(() => {
    const request = requestRef.current
    setVerification(request ? viewOf(request, sasRef.current) : null)
  }, [])

  const follow = useCallback(
    (request: VerificationRequest) => {
      // Already following this one, or another. See the note above.
      if (requestRef.current) return

      requestRef.current = request
      verifierRef.current = null
      sasRef.current = null

      const watchVerifier = () => {
        const verifier = request.verifier
        if (!verifier || verifierRef.current === verifier) return
        verifierRef.current = verifier

        const show = (sas: ShowSasCallbacks) => {
          sasRef.current = sas
          refresh()
        }
        verifier.on(VerifierEvent.ShowSas, show)
        // It may have arrived before we were listening.
        const already = verifier.getShowSasCallbacks()
        if (already) show(already)

        // The side that asked never pressed anything: the other device chose
        // the method, and a verifier appeared here on its own. It still has
        // to be set going, or this screen waits forever for pictures that
        // nobody is computing. Starting one that is already started does
        // nothing, so the accepting side is unharmed by this.
        runVerifier(verifier)
      }

      request.on(VerificationRequestEvent.Change, () => {
        watchVerifier()
        refresh()
      })
      watchVerifier()
      refresh()
    },
    [refresh],
  )

  // Requests from this account's other devices arrive without being asked for.
  useEffect(() => {
    const client = clientRef.current
    if (!client) return

    const onRequest = (request: VerificationRequest) => follow(request)
    client.on(CryptoEvent.VerificationRequestReceived, onRequest)
    return () => {
      client.off(CryptoEvent.VerificationRequestReceived, onRequest)
    }
  }, [clientRef, follow, signedInAs])

  const startVerification = useCallback(async () => {
    const client = clientRef.current
    if (!client) return
    setVerificationProblem(null)

    const result = await askOtherDevices(client)
    if (typeof result === 'string') {
      setVerificationProblem(result)
      return
    }
    follow(result)
  }, [clientRef, follow])

  const acceptVerification = useCallback(async () => {
    const request = requestRef.current
    if (!request) return

    await acceptAndCompare(request)
    refresh()
  }, [refresh])

  const confirmEmoji = useCallback(async () => {
    await sasRef.current?.confirm()
    refresh()
  }, [refresh])

  const rejectEmoji = useCallback(() => {
    // Not the same as cancelling: this tells the other side *why*, which is
    // the one signal that says somebody may be sitting in the middle.
    sasRef.current?.mismatch()
    refresh()
  }, [refresh])

  const dismissVerification = useCallback(() => {
    const request = requestRef.current
    if (request) stopVerification(request)
    requestRef.current = null
    verifierRef.current = null
    sasRef.current = null
    setVerification(null)
    setVerificationProblem(null)
  }, [])

  return {
    verification,
    verificationProblem,
    startVerification,
    acceptVerification,
    confirmEmoji,
    rejectEmoji,
    dismissVerification,
  }
}
