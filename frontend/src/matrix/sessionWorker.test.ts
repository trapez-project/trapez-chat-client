import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PLACEHOLDER_TOKEN,
  authedFetch,
  configureSessionWorker,
  ensureSessionWorker,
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
    controller: (options.controlled === false ? null : controller) as { postMessage: unknown } | null,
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

  it('fetches the current worker when the active one may be too old to be asked', async () => {
    // Found on the test instance after an update. A tab left open across it
    // still had the old worker, a forced reload kept it — browsers fetch a
    // new worker after an ordinary load, never after a forced one — and the
    // old worker did not know what "take this page over" meant. The new one
    // takes pages over as it starts.
    const updated = vi.fn(() => Promise.resolve())
    const container = fakeContainer({
      controlled: false,
      register: () => Promise.resolve({ active: { postMessage: () => {} }, update: updated }),
    })
    const started = startSessionWorker()

    await Promise.resolve()
    await Promise.resolve()
    expect(updated).toHaveBeenCalledOnce()
    container.emit('controllerchange', {})
    expect(await started).toBeNull()
  })

  it('does not mind an update that fails', async () => {
    // Offline, say. The question to the active worker may still be answered.
    const container = fakeContainer({
      controlled: false,
      register: () =>
        Promise.resolve({
          active: { postMessage: () => {} },
          update: () => Promise.reject(new Error('offline')),
        }),
    })
    const started = startSessionWorker()

    await Promise.resolve()
    await Promise.resolve()
    container.emit('controllerchange', {})
    expect(await started).toBeNull()
  })
})

/**
 * The last resort: reloading the page the ordinary way.
 *
 * An ordinary reload is always handed to the active worker; only a forced one
 * goes past it. So when the worker was asked and still did not take the page
 * over, one reload does it. One, and only one: a browser that never hands a
 * page to a worker must not be reloaded for ever.
 */
describe('startSessionWorker, when asking is not enough', () => {
  function storage(): Storage {
    const items = new Map<string, string>()
    return {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => { items.set(key, value) },
      removeItem: (key: string) => { items.delete(key) },
      clear: () => items.clear(),
      key: () => null,
      get length() { return items.size },
    }
  }

  function setUp(options: { active?: boolean; store?: Storage | null } = {}) {
    vi.useFakeTimers()
    const reload = vi.fn()
    vi.stubGlobal('location', { reload })
    vi.stubGlobal('sessionStorage', options.store === undefined ? storage() : options.store)
    const container = fakeContainer({
      controlled: false,
      register: () =>
        Promise.resolve({ active: options.active === false ? null : { postMessage: () => {} } }),
    })
    return { reload, container }
  }

  it('reloads once, and the page that is going away waits for nothing', async () => {
    const { reload } = setUp()
    let settled = false
    void startSessionWorker().then(() => { settled = true })

    await vi.advanceTimersByTimeAsync(5000)
    expect(reload).toHaveBeenCalledOnce()
    // Showing the form, or a refusal, on a page that is about to be replaced
    // would only flash past. The promise is left unsettled on purpose.
    expect(settled).toBe(false)
  })

  it('does not reload a second time, and says no instead', async () => {
    const { reload } = setUp()
    void startSessionWorker()
    await vi.advanceTimersByTimeAsync(5000)
    expect(reload).toHaveBeenCalledOnce()

    // The page that came back, still not in charge: the mark is in the tab's
    // session store, so it knows the reload was tried.
    const started = startSessionWorker()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await started).toBe('refused')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('forgets the reload once the worker is in charge, so the next forced reload gets one too', async () => {
    const store = storage()
    const { reload, container } = setUp({ store })
    void startSessionWorker()
    await vi.advanceTimersByTimeAsync(5000)
    expect(reload).toHaveBeenCalledOnce()

    // The reloaded page is in the worker's charge from the start.
    container.controller = { postMessage: () => {} }
    expect(await startSessionWorker()).toBeNull()
    expect(store.length).toBe(0)
  })

  it('tries again after a while, because the mark is about one attempt and not a verdict', async () => {
    const { reload } = setUp()
    void startSessionWorker()
    await vi.advanceTimersByTimeAsync(5000)
    expect(reload).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(60_000)
    void startSessionWorker()
    await vi.advanceTimersByTimeAsync(5000)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload on a first visit that ran out of time', async () => {
    // No active worker to hand the page to: a reload would only start over.
    const { reload } = setUp({ active: false })
    const started = startSessionWorker()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await started).toBe('refused')
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload where it could not remember having done so', async () => {
    // Without the mark the second attempt looks like the first, and so does
    // every one after it.
    const { reload } = setUp({ store: null })
    const started = startSessionWorker()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await started).toBe('refused')
    expect(reload).not.toHaveBeenCalled()
  })
})

describe('ensureSessionWorker', () => {
  it('answers at once when the worker is already in charge', async () => {
    const register = vi.fn(() => Promise.resolve({}))
    fakeContainer({ register })
    expect(await ensureSessionWorker()).toBeNull()
    expect(register).not.toHaveBeenCalled()
  })

  it('gets the worker in charge before saying yes', async () => {
    const container = fakeContainer({
      controlled: false,
      register: () => Promise.resolve({ active: { postMessage: () => {} } }),
    })
    const ensured = ensureSessionWorker()

    await Promise.resolve()
    await Promise.resolve()
    container.controller = { postMessage: () => {} }
    container.emit('controllerchange', {})
    expect(await ensured).toBeNull()
  })

  it('says no when the takeover was announced but nobody is in charge', async () => {
    // Belt and braces: the event alone is not what lets a password go out.
    const container = fakeContainer({
      controlled: false,
      register: () => Promise.resolve({ active: { postMessage: () => {} } }),
    })
    const ensured = ensureSessionWorker()

    await Promise.resolve()
    await Promise.resolve()
    container.emit('controllerchange', {})
    expect(await ensured).toBe('refused')
  })

  it('passes a problem on as it is', async () => {
    noContainer()
    expect(await ensureSessionWorker()).toBe('insecure-context')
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
