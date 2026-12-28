import { t } from '@lingui/core/macro'
import { VerificationPhase } from 'matrix-js-sdk/lib/crypto-api'
import { VerificationMethod } from 'matrix-js-sdk/lib/types'
import type {
  GeneratedSas,
  ShowSasCallbacks,
  VerificationRequest,
  Verifier,
} from 'matrix-js-sdk/lib/crypto-api'
import type { MatrixClient } from 'matrix-js-sdk'

/**
 * Verifying one device from another, in the only way that is worth anything:
 * two people — or one person with two devices in front of them — compare seven
 * pictures that the devices worked out between themselves.
 *
 * The comparison is the whole point. A device cannot prove to another device
 * that nobody is standing in the middle; a human looking at both screens can.
 * Everything in this module exists to get those seven pictures in front of
 * somebody and take their answer.
 */

/** Where a verification stands, in terms the interface can act on. */
export type VerificationStage =
  | 'none'
  | 'asked'
  | 'accepted'
  | 'comparing'
  | 'verified'
  | 'stopped'

/**
 * The phase the engine reports, translated.
 *
 * `comparing` is not one of the engine's phases: it is `Started` once the
 * seven pictures exist. Before they do there is nothing to show and nothing
 * to answer, so the distinction matters to the interface even though it does
 * not matter to the protocol.
 */
export function stageFrom(phase: VerificationPhase, hasSas: boolean): VerificationStage {
  switch (phase) {
    case VerificationPhase.Unsent:
      return 'none'
    case VerificationPhase.Requested:
      return 'asked'
    case VerificationPhase.Ready:
      return 'accepted'
    case VerificationPhase.Started:
      return hasSas ? 'comparing' : 'accepted'
    case VerificationPhase.Done:
      return 'verified'
    case VerificationPhase.Cancelled:
      return 'stopped'
  }
}

/** What to tell somebody at each stage. */
export function describeStage(stage: VerificationStage, initiatedByMe: boolean): string {
  switch (stage) {
    case 'none':
      return t`Nothing is being verified.`
    case 'asked':
      return initiatedByMe
        ? t`Waiting for your other device. Open Trapez there and accept.`
        : t`Another of your devices wants to be verified.`
    case 'accepted':
      return t`Working out the pictures to compare…`
    case 'comparing':
      return t`Check that both devices show the same seven pictures, in the same order.`
    case 'verified':
      return t`Verified. The two devices now vouch for each other.`
    case 'stopped':
      return t`This verification stopped. Nothing was changed; you can start again.`
  }
}

/** One of the seven pictures, with the word for it. */
export interface SasEmoji {
  symbol: string
  name: string
}

/**
 * The seven pictures, if there are any.
 *
 * The engine only fills these in when both sides agreed on the emoji method.
 * A pair of devices that settled on decimals instead gives us nothing to show,
 * and the caller has to say so rather than render seven blanks.
 */
export function emojiFrom(sas: GeneratedSas | undefined): SasEmoji[] {
  return (sas?.emoji ?? []).map(([symbol, name]) => ({ symbol, name }))
}

/** True when this request can be answered with pictures at all. */
export function supportsEmoji(request: Pick<VerificationRequest, 'otherPartySupportsMethod'>): boolean {
  return request.otherPartySupportsMethod(VerificationMethod.Sas)
}

/** What the interface needs in order to show one verification. */
export interface VerificationView {
  stage: VerificationStage
  /** Which other device, when the engine knows yet. */
  otherDeviceId: string | null
  initiatedByMe: boolean
  emoji: SasEmoji[]
}

/** Reads the current state off a request, without holding on to it. */
export function viewOf(request: VerificationRequest, sas: ShowSasCallbacks | null): VerificationView {
  return {
    stage: stageFrom(request.phase, Boolean(sas)),
    otherDeviceId: request.otherDeviceId ?? null,
    initiatedByMe: request.initiatedByMe,
    emoji: emojiFrom(sas?.sas),
  }
}

/** Every way verification can fail before it has even started. */
export const VERIFICATION_PROBLEMS = ['no-crypto', 'no-other-device', 'failed'] as const
export type VerificationProblem = (typeof VERIFICATION_PROBLEMS)[number]

/** What to tell somebody when it could not be started. */
export function explainVerificationProblem(problem: VerificationProblem): string {
  switch (problem) {
    case 'no-crypto':
      return t`Encryption is not running on this device, so there is nothing to verify.`
    case 'no-other-device':
      return t`You are not signed in anywhere else. Sign in on the other device first, then come back here.`
    case 'failed':
      return t`The request could not be sent. Try again, and if it keeps failing, tell whoever runs the server.`
  }
}

/**
 * Asks this account's other devices to verify this one.
 *
 * Goes to every other device of the same account at once; whichever answers
 * first carries it out and the rest see it withdrawn.
 */
export async function askOtherDevices(
  client: MatrixClient,
): Promise<VerificationRequest | VerificationProblem> {
  const crypto = client.getCrypto()
  const userId = client.getUserId()
  if (!crypto || !userId) return 'no-crypto'

  try {
    const devices = await crypto.getUserDeviceInfo([userId])
    const mine = devices.get(userId)
    const others = [...(mine?.keys() ?? [])].filter((id) => id !== client.getDeviceId())
    if (others.length === 0) return 'no-other-device'

    return await crypto.requestOwnUserVerification()
  } catch (cause) {
    console.warn('[verification] the request could not be sent:', String(cause), cause)
    return 'failed'
  }
}

/**
 * Says yes to an incoming request and starts comparing pictures.
 *
 * `verify()` is deliberately not awaited here: it only settles when the whole
 * exchange is over, and the pictures we need to show arrive long before that.
 * Waiting for it would mean showing nothing until there was nothing left to
 * show.
 */
export async function acceptAndCompare(request: VerificationRequest): Promise<Verifier | null> {
  try {
    if (request.phase === VerificationPhase.Requested) await request.accept()
    return runVerifier(await request.startVerification(VerificationMethod.Sas))
  } catch (cause) {
    console.warn('[verification] could not be started:', String(cause), cause)
    return null
  }
}

/**
 * Sets a verifier going and hands it back.
 *
 * `verify()` rejects when either side cancels or it times out. That is
 * reported through the request's own phase, which the interface is already
 * watching, so the only job here is to keep it from surfacing as an
 * unhandled error.
 */
export function runVerifier(verifier: Verifier): Verifier {
  void verifier.verify().catch(() => {})
  return verifier
}

/** Stops a verification, from either side, at any point before it is done. */
export function stopVerification(request: VerificationRequest): void {
  if (!request.pending) return
  void request.cancel().catch((cause: unknown) => {
    console.warn('[verification] could not be stopped:', String(cause), cause)
  })
}
