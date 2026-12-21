// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VerificationPhase, VerifierEvent } from 'matrix-js-sdk/lib/crypto-api'
import type { MatrixClient } from 'matrix-js-sdk'
import { useVerification } from './useVerification'

/** The smallest thing that behaves like the SDK's emitters. */
const emitter = () => {
  const listeners = new Map<string, Set<(...args: never[]) => void>>()
  return {
    on(event: string, fn: (...args: never[]) => void) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(fn))
    },
    off(event: string, fn: (...args: never[]) => void) {
      listeners.get(event)?.delete(fn)
    },
    fire(event: string, ...args: unknown[]) {
      for (const fn of listeners.get(event) ?? []) (fn as (...a: unknown[]) => void)(...args)
    },
  }
}

const fakeVerifier = () => {
  const base = emitter()
  return Object.assign(base, {
    verify: vi.fn(async () => {}),
    getShowSasCallbacks: vi.fn(() => null),
  })
}

const fakeRequest = (phase = VerificationPhase.Requested, initiatedByMe = false) => {
  const base = emitter()
  return Object.assign(base, {
    phase,
    initiatedByMe,
    otherDeviceId: 'OTHER',
    pending: true,
    verifier: undefined as unknown,
    accept: vi.fn(async () => {}),
    startVerification: vi.fn(async () => fakeVerifier()),
    cancel: vi.fn(async () => {}),
  })
}

const fakeClient = (request: unknown) => {
  const base = emitter()
  const crypto = {
    getUserDeviceInfo: vi.fn(async () => new Map([['@ann:t', new Map([['THIS', {}], ['OTHER', {}]])]])),
    requestOwnUserVerification: vi.fn(async () => request),
  }
  return Object.assign(base, {
    getCrypto: () => crypto,
    getUserId: () => '@ann:t',
    getDeviceId: () => 'THIS',
  })
}

const renderFor = (client: unknown) =>
  renderHook(() => useVerification({ current: client as MatrixClient }, '@ann:t'))

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('following a verification', () => {
  it('starts one and shows it waiting', async () => {
    const request = fakeRequest(VerificationPhase.Requested, true)
    const { result } = renderFor(fakeClient(request))

    await act(async () => {
      await result.current.startVerification()
    })

    expect(result.current.verification).toEqual({
      stage: 'asked',
      otherDeviceId: 'OTHER',
      initiatedByMe: true,
      emoji: [],
    })
  })

  it('picks up a request that arrives unasked', async () => {
    const request = fakeRequest()
    const client = fakeClient(request)
    const { result } = renderFor(client)

    act(() => {
      client.fire('crypto.verificationRequestReceived', request)
    })

    await waitFor(() => {
      expect(result.current.verification?.initiatedByMe).toBe(false)
    })
  })

  it('leaves a second request alone while one is running', async () => {
    // Swapping the pictures mid-comparison would have somebody confirm an
    // exchange they never looked at.
    const first = fakeRequest()
    const client = fakeClient(first)
    const { result } = renderFor(client)

    act(() => {
      client.fire('crypto.verificationRequestReceived', first)
    })
    await waitFor(() => expect(result.current.verification).not.toBeNull())

    const second = fakeRequest(VerificationPhase.Requested, true)
    act(() => {
      client.fire('crypto.verificationRequestReceived', second)
    })

    expect(result.current.verification?.initiatedByMe).toBe(false)
  })

  it('shows the pictures when the verifier produces them', async () => {
    const request = fakeRequest()
    const verifier = fakeVerifier()
    const client = fakeClient(request)
    const { result } = renderFor(client)

    act(() => {
      client.fire('crypto.verificationRequestReceived', request)
    })

    act(() => {
      request.verifier = verifier
      request.phase = VerificationPhase.Started
      request.fire('change')
      verifier.fire(VerifierEvent.ShowSas, {
        sas: { emoji: [['🐱', 'Cat']] },
        confirm: async () => {},
        mismatch: () => {},
        cancel: () => {},
      })
    })

    await waitFor(() => {
      expect(result.current.verification?.stage).toBe('comparing')
    })
    expect(result.current.verification?.emoji).toEqual([{ symbol: '🐱', name: 'Cat' }])
  })

  it('takes the answer through to the verifier', async () => {
    const request = fakeRequest()
    const verifier = fakeVerifier()
    const confirm = vi.fn(async () => {})
    const mismatch = vi.fn()
    const client = fakeClient(request)
    const { result } = renderFor(client)

    act(() => {
      client.fire('crypto.verificationRequestReceived', request)
      request.verifier = verifier
      request.fire('change')
      verifier.fire(VerifierEvent.ShowSas, { sas: {}, confirm, mismatch, cancel: () => {} })
    })

    await act(async () => {
      await result.current.confirmEmoji()
    })
    act(() => {
      result.current.rejectEmoji()
    })

    expect(confirm).toHaveBeenCalled()
    expect(mismatch).toHaveBeenCalled()
  })

  it('accepts an incoming request and starts comparing', async () => {
    const request = fakeRequest()
    const client = fakeClient(request)
    const { result } = renderFor(client)

    act(() => {
      client.fire('crypto.verificationRequestReceived', request)
    })
    await act(async () => {
      await result.current.acceptVerification()
    })

    expect(request.accept).toHaveBeenCalled()
    expect(request.startVerification).toHaveBeenCalled()
  })

  it('stops the one it is following when dismissed, and forgets it', async () => {
    const request = fakeRequest()
    const client = fakeClient(request)
    const { result } = renderFor(client)

    act(() => {
      client.fire('crypto.verificationRequestReceived', request)
    })
    await waitFor(() => expect(result.current.verification).not.toBeNull())

    act(() => {
      result.current.dismissVerification()
    })

    expect(request.cancel).toHaveBeenCalled()
    expect(result.current.verification).toBeNull()
  })

  it('reports why there was nobody to ask', async () => {
    const client = fakeClient(fakeRequest())
    client.getCrypto().getUserDeviceInfo.mockResolvedValue(new Map([['@ann:t', new Map([['THIS', {}]])]]))
    const { result } = renderFor(client)

    await act(async () => {
      await result.current.startVerification()
    })

    expect(result.current.verificationProblem).toBe('no-other-device')
    expect(result.current.verification).toBeNull()
  })
})

describe('subscribing at the right moment', () => {
  it('listens once there is a client, not only at the first render', async () => {
    // The bug this pins down: the provider mounts before anybody is signed
    // in, so the first run of the effect has no client to listen to. Without
    // something that changes at sign-in, it never runs again — and the device
    // being asked to verify never hears the request at all.
    const request = fakeRequest()
    const client = fakeClient(request)
    const { result, rerender } = renderHook(
      ({ who }: { who: string | null }) =>
        useVerification({ current: who ? (client as unknown as MatrixClient) : null }, who),
      { initialProps: { who: null as string | null } },
    )

    rerender({ who: '@ann:t' })
    act(() => {
      client.fire('crypto.verificationRequestReceived', request)
    })

    await waitFor(() => {
      expect(result.current.verification).not.toBeNull()
    })
  })
})

describe('the side that only asked', () => {
  it('sets the verifier going when one appears without being asked for', async () => {
    // The other device chose the method, so a verifier turns up here on its
    // own. Nobody pressed anything on this screen — and if it is not started,
    // this side waits forever for pictures nobody is computing.
    const request = fakeRequest(VerificationPhase.Requested, true)
    const verifier = fakeVerifier()
    const client = fakeClient(request)
    const { result } = renderFor(client)

    await act(async () => {
      await result.current.startVerification()
    })
    act(() => {
      request.verifier = verifier
      request.phase = VerificationPhase.Started
      request.fire('change')
    })

    expect(verifier.verify).toHaveBeenCalledTimes(1)
  })

  it('does not set the same verifier going twice as the request changes', async () => {
    const request = fakeRequest(VerificationPhase.Requested, true)
    const verifier = fakeVerifier()
    const client = fakeClient(request)
    const { result } = renderFor(client)

    await act(async () => {
      await result.current.startVerification()
    })
    act(() => {
      request.verifier = verifier
      request.fire('change')
      request.fire('change')
      request.fire('change')
    })

    expect(verifier.verify).toHaveBeenCalledTimes(1)
  })
})
