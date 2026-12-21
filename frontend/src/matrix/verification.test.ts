import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VerificationPhase } from 'matrix-js-sdk/lib/crypto-api'
import type { ShowSasCallbacks, VerificationRequest } from 'matrix-js-sdk/lib/crypto-api'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  VERIFICATION_PROBLEMS,
  acceptAndCompare,
  askOtherDevices,
  describeStage,
  emojiFrom,
  explainVerificationProblem,
  stageFrom,
  stopVerification,
  supportsEmoji,
  viewOf,
} from './verification'

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('reading where a verification stands', () => {
  it('waits, accepts, compares, finishes', () => {
    expect(stageFrom(VerificationPhase.Unsent, false)).toBe('none')
    expect(stageFrom(VerificationPhase.Requested, false)).toBe('asked')
    expect(stageFrom(VerificationPhase.Ready, false)).toBe('accepted')
    expect(stageFrom(VerificationPhase.Done, false)).toBe('verified')
    expect(stageFrom(VerificationPhase.Cancelled, false)).toBe('stopped')
  })

  it('only says "comparing" once there is something to compare', () => {
    // Started arrives before the pictures do. Calling that comparing would
    // put an empty row of boxes in front of somebody and ask them to confirm.
    expect(stageFrom(VerificationPhase.Started, false)).toBe('accepted')
    expect(stageFrom(VerificationPhase.Started, true)).toBe('comparing')
  })

  it('has something to say at every stage, from both sides', () => {
    const stages = ['none', 'asked', 'accepted', 'comparing', 'verified', 'stopped'] as const
    for (const stage of stages) {
      for (const mine of [true, false]) {
        expect(describeStage(stage, mine).length).toBeGreaterThan(10)
      }
    }
  })

  it('tells the two sides of a waiting request apart', () => {
    // One side has to go and do something; the other has to wait. Saying the
    // same thing to both would send somebody looking for a button that is on
    // the other screen.
    expect(describeStage('asked', true)).not.toBe(describeStage('asked', false))
  })
})

describe('the seven pictures', () => {
  const sas = (emoji: [string, string][]): ShowSasCallbacks =>
    ({ sas: { emoji } }) as unknown as ShowSasCallbacks

  it('comes out as symbol and name', () => {
    expect(emojiFrom(sas([['🐱', 'Cat']]).sas)).toEqual([{ symbol: '🐱', name: 'Cat' }])
  })

  it('is empty when the two sides settled on numbers instead', () => {
    expect(emojiFrom({ decimal: [1, 2, 3] })).toEqual([])
    expect(emojiFrom(undefined)).toEqual([])
  })

  it('is read off the request together with the rest of the view', () => {
    const request = {
      phase: VerificationPhase.Started,
      otherDeviceId: 'OTHER',
      initiatedByMe: true,
    } as unknown as VerificationRequest

    expect(viewOf(request, sas([['🐶', 'Dog']]))).toEqual({
      stage: 'comparing',
      otherDeviceId: 'OTHER',
      initiatedByMe: true,
      emoji: [{ symbol: '🐶', name: 'Dog' }],
    })
  })

  it('reports no other device rather than undefined before one is known', () => {
    const request = {
      phase: VerificationPhase.Requested,
      otherDeviceId: undefined,
      initiatedByMe: false,
    } as unknown as VerificationRequest

    expect(viewOf(request, null).otherDeviceId).toBeNull()
  })

  it('asks the request whether pictures are possible at all', () => {
    const supports = (yes: boolean) =>
      ({ otherPartySupportsMethod: () => yes }) as unknown as VerificationRequest

    expect(supportsEmoji(supports(true))).toBe(true)
    expect(supportsEmoji(supports(false))).toBe(false)
  })
})

describe('asking the other devices', () => {
  const clientWith = (
    devices: string[],
    thisDevice = 'THIS',
    request: unknown = { id: 'request' },
  ) => {
    const crypto = {
      getUserDeviceInfo: vi.fn(async () => new Map([['@ann:trapez.test', new Map(devices.map((d) => [d, {}]))]])),
      requestOwnUserVerification: vi.fn(async () => request),
    }
    const client = {
      getCrypto: () => crypto,
      getUserId: () => '@ann:trapez.test',
      getDeviceId: () => thisDevice,
    } as unknown as MatrixClient
    return { client, crypto }
  }

  it('sends the request when there is somewhere to send it', async () => {
    const { client, crypto } = clientWith(['THIS', 'OTHER'])

    await expect(askOtherDevices(client)).resolves.toEqual({ id: 'request' })
    expect(crypto.requestOwnUserVerification).toHaveBeenCalled()
  })

  it('says so when this is the only device, instead of waiting forever', async () => {
    // Without this the request goes out to nobody and the interface sits on
    // "waiting for your other device" until somebody gives up.
    const { client, crypto } = clientWith(['THIS'])

    await expect(askOtherDevices(client)).resolves.toBe('no-other-device')
    expect(crypto.requestOwnUserVerification).not.toHaveBeenCalled()
  })

  it('reports a failure rather than throwing at the caller', async () => {
    const { client, crypto } = clientWith(['THIS', 'OTHER'])
    crypto.requestOwnUserVerification.mockRejectedValue(new Error('offline'))

    await expect(askOtherDevices(client)).resolves.toBe('failed')
  })

  it('does nothing without an engine', async () => {
    const client = { getCrypto: () => null, getUserId: () => '@ann:t' } as unknown as MatrixClient

    await expect(askOtherDevices(client)).resolves.toBe('no-crypto')
  })

  it('explains each problem in words', () => {
    for (const problem of VERIFICATION_PROBLEMS) {
      expect(explainVerificationProblem(problem).length).toBeGreaterThan(20)
    }
  })
})

describe('accepting a request', () => {
  const requestIn = (phase: VerificationPhase, verify = async () => {}) => {
    const verifier = { verify: vi.fn(verify) }
    const request = {
      phase,
      accept: vi.fn(async () => {}),
      startVerification: vi.fn(async () => verifier),
    }
    return { request: request as unknown as VerificationRequest, raw: request, verifier }
  }

  it('says yes first when the other side is still asking', async () => {
    const { request, raw, verifier } = requestIn(VerificationPhase.Requested)

    await expect(acceptAndCompare(request)).resolves.toBe(verifier)
    expect(raw.accept).toHaveBeenCalled()
  })

  it('does not say yes again to a request already accepted', async () => {
    const { request, raw } = requestIn(VerificationPhase.Ready)

    await acceptAndCompare(request)

    expect(raw.accept).not.toHaveBeenCalled()
    expect(raw.startVerification).toHaveBeenCalled()
  })

  it('does not wait for the exchange to finish', async () => {
    // verify() only settles when everything is over. Awaiting it would mean
    // the pictures never reach the screen that has to compare them.
    let finish = () => {}
    const { request, verifier } = requestIn(
      VerificationPhase.Ready,
      () => new Promise<void>((resolve) => (finish = resolve)),
    )

    await expect(acceptAndCompare(request)).resolves.toBe(verifier)
    expect(verifier.verify).toHaveBeenCalled()
    finish()
  })

  it('swallows a cancelled exchange instead of leaving it unhandled', async () => {
    const { request } = requestIn(VerificationPhase.Ready, async () => {
      throw new Error('cancelled')
    })

    await expect(acceptAndCompare(request)).resolves.not.toBeNull()
  })

  it('gives back nothing when it cannot be started', async () => {
    const { request, raw } = requestIn(VerificationPhase.Ready)
    raw.startVerification.mockRejectedValue(new Error('no'))

    await expect(acceptAndCompare(request)).resolves.toBeNull()
  })
})

describe('stopping a verification', () => {
  it('cancels one that is still running', () => {
    const cancel = vi.fn(async () => {})
    stopVerification({ pending: true, cancel } as unknown as VerificationRequest)

    expect(cancel).toHaveBeenCalled()
  })

  it('leaves a finished one alone', () => {
    const cancel = vi.fn(async () => {})
    stopVerification({ pending: false, cancel } as unknown as VerificationRequest)

    expect(cancel).not.toHaveBeenCalled()
  })

  it('does not throw when the cancellation itself fails', () => {
    const cancel = vi.fn(async () => {
      throw new Error('gone')
    })

    expect(() =>
      stopVerification({ pending: true, cancel } as unknown as VerificationRequest),
    ).not.toThrow()
  })
})
