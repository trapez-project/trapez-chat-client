import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PLACEHOLDER_TOKEN,
  authedFetch,
  configureSessionWorker,
  forgetSessionWorker,
  onSessionLost,
  sessionWorkerHasSession,
  startSessionWorker,
} from './sessionWorker'

/**
 * A stand-in for `navigator.serviceWorker`.
 *
 * It answers questions the way the real worker does — by posting back through
 * the port it was handed — so the tests exercise the actual conversation
 * rather than a mock of it.
 */
function fakeContainer(options: {
  controlled?: boolean
  register?: () => Promise<unknown>
  answer?: (message: Record<string, unknown>) => unknown
} = {}) {
  const listeners: Record<string, Set<(event: unknown) => void>> = {}
  const posted: Record<string, unknown>[] = []

  const controller = {
    postMessage: (message: Record<string, unknown>, transfer: MessagePort[]) => {
      posted.push(message)
      const answer = options.answer?.(message)
      if (answer !== undefined) transfer[0].postMessage(answer)
    },
  }

  const container = {
    controller: options.controlled === false ? null : controller,
    register: options.register ?? (() => Promise.resolve({})),
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      ;(listeners[type] ??= new Set()).add(handler)
    },
    removeEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners[type]?.delete(handler)
    },
    /** Pretends the browser sent an event of its own. */
    emit: (type: string, event: unknown) => {
      listeners[type]?.forEach((handler) => handler(event))
    },
    countListeners: (type: string) => listeners[type]?.size ?? 0,
    posted,
  }

  vi.stubGlobal('navigator', { serviceWorker: container })
  return container
}

function noContainer() {
  vi.stubGlobal('navigator', {})
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('startSessionWorker', () => {
  it('reports an insecure context when the browser offers no worker', async () => {
    // Almost always a page served over plain http. The point of saying so is
    // that there is nothing the person can do in the form — the answer is to
    // change how Trapez is served.
    noContainer()
    expect(await startSessionWorker()).toBe('insecure-context')
  })

  it('is satisfied when a worker is already in charge', async () => {
    fakeContainer()
    expect(await startSessionWorker()).toBeNull()
  })

  it('waits until the worker takes the page over', async () => {
    // The wait is the point. A worker that is active but not yet controlling
    // sees none of the page's requests, so a sign-in a moment too early would
    // hand the token to the page — the one thing this arrangement prevents.
    const container = fakeContainer({ controlled: false })
    const started = startSessionWorker()

    await Promise.resolve()
    container.emit('controllerchange', {})

    expect(await started).toBeNull()
    expect(container.countListeners('controllerchange')).toBe(0)
  })

  it('asks an active worker to take over a page a forced reload left uncontrolled', async () => {
    // Ctrl+Shift+R brings the page back past the worker by definition, with
    // the worker active — and activation, where it used to take pages over,
    // does not come again. Asked, it takes the page over now.
    const asked: unknown[] = []
    const container = fakeContainer({
      controlled: false,
      register: () => Promise.resolve({ active: { postMessage: (m: unknown) => asked.push(m) } }),
    })
    const started = startSessionWorker()

    await Promise.resolve()
    await Promise.resolve()
    expect(asked).toEqual([{ type: 'trapez-claim' }])
    container.emit('controllerchange', {})
    expect(await started).toBeNull()
  })

  it('asks nobody on a first visit, where the worker is still being installed', async () => {
    const container = fakeContainer({
      controlled: false,
      register: () => Promise.resolve({ active: null, installing: {} }),
    })
    const started = startSessionWorker()

    await Promise.resolve()
    container.emit('controllerchange', {})
    expect(await started).toBeNull()
  })

  it('gives up waiting rather than leaving the form hanging', async () => {
    vi.useFakeTimers()
    fakeContainer({ controlled: false })
    const started = startSessionWorker()

    await vi.advanceTimersByTimeAsync(5000)
    expect(await started).toBe('refused')
  })

  it('reports a refusal when the browser will not register it', async () => {
    fakeContainer({ register: () => Promise.reject(new Error('no')) })
    expect(await startSessionWorker()).toBe('refused')
  })
})

describe('talking to the worker', () => {
  it('tells it the server and whether it may keep the session', async () => {
    const container = fakeContainer({ answer: () => ({ signedIn: true }) })

    expect(await configureSessionWorker('https://matrix.example.org', true)).toEqual({
      signedIn: true,
    })
    expect(container.posted[0]).toEqual({
      type: 'trapez-configure',
      homeserver: 'https://matrix.example.org',
      keepSignedIn: true,
    })
  })

  it('asks whether a session is being held', async () => {
    const container = fakeContainer({ answer: () => ({ signedIn: false }) })
    expect(await sessionWorkerHasSession()).toEqual({ signedIn: false })
    expect(container.posted[0]).toEqual({ type: 'trapez-status' })
  })

  it('tells it to forget', async () => {
    const container = fakeContainer({ answer: () => ({ signedIn: false }) })
    await forgetSessionWorker()
    expect(container.posted[0]).toEqual({ type: 'trapez-forget' })
  })

  it('treats no worker at all as nobody signed in', async () => {
    noContainer()
    expect(await sessionWorkerHasSession()).toEqual({ signedIn: false })
  })

  it('treats silence as nobody signed in', async () => {
    // A worker that does not answer must not leave the page waiting for ever
    // on a screen that cannot say why.
    vi.useFakeTimers()
    fakeContainer({ answer: () => undefined })
    const asked = sessionWorkerHasSession()

    await vi.advanceTimersByTimeAsync(5000)
    expect(await asked).toEqual({ signedIn: false })
  })
})

describe('onSessionLost', () => {
  it('calls back when the worker says the session is gone', () => {
    const container = fakeContainer()
    const lost = vi.fn()
    onSessionLost(lost)

    container.emit('message', { data: { type: 'trapez-session-lost' } })
    expect(lost).toHaveBeenCalledTimes(1)
  })

  it('ignores anything else the worker says', () => {
    const container = fakeContainer()
    const lost = vi.fn()
    onSessionLost(lost)

    container.emit('message', { data: { type: 'something-else' } })
    container.emit('message', {})
    expect(lost).not.toHaveBeenCalled()
  })

  it('stops listening when told to', () => {
    const container = fakeContainer()
    const stop = onSessionLost(vi.fn())
    expect(container.countListeners('message')).toBe(1)
    stop()
    expect(container.countListeners('message')).toBe(0)
  })

  it('is harmless where there is no worker', () => {
    noContainer()
    expect(() => onSessionLost(vi.fn())()).not.toThrow()
  })
})

describe('authedFetch', () => {
  it('marks the request for the worker and keeps the rest', async () => {
    const fetched = vi.fn().mockResolvedValue(new Response('ok'))
    vi.stubGlobal('fetch', fetched)

    await authedFetch('https://matrix.example.org/_matrix/media/x', {
      method: 'POST',
      headers: { Accept: 'image/png' },
    })

    const [url, init] = fetched.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://matrix.example.org/_matrix/media/x')
    expect(init.method).toBe('POST')

    const headers = init.headers as Headers
    // The marker, not the token. It is worth nothing to anybody who sees it.
    expect(headers.get('Authorization')).toBe(`Bearer ${PLACEHOLDER_TOKEN}`)
    expect(headers.get('Accept')).toBe('image/png')
  })
})
