import { beforeEach, describe, expect, it, vi } from 'vitest'
// The worker's own source, read as text. It is not imported as a module,
// because it is not one: it is a file a browser is handed, and these tests
// run exactly the bytes that get served.
import SOURCE from '../../public/session-worker.js?raw'

/**
 * The worker that holds the token, run outside a browser.
 *
 * `public/session-worker.js` is a plain file rather than part of the bundle,
 * because a service worker has to be served from a fixed path that a build
 * must not rename. That would normally put it out of reach of the unit tests,
 * which is not acceptable for the file that decides where a credential goes —
 * so it is written to reach for nothing but the `self` it is handed, and
 * these tests hand it one of their own.
 *
 * What is checked here is the part with decisions in it: which requests get
 * the token, which get refused, what is written down and what is not. Whether
 * a browser actually starts the thing is the browser suite's question.
 */

const HOMESERVER = 'https://matrix.example.org'
const MARKER = 'Bearer trapez-session-worker'

/** A database in a Map, with just enough of IndexedDB's shape to drive it. */
function fakeIndexedDb(contents = new Map<string, unknown>()) {
  return {
    contents,
    open() {
      const request: Record<string, unknown> = {}
      queueMicrotask(() => {
        request.result = {
          createObjectStore: () => {},
          close: () => {},
          transaction: () => {
            const tx: Record<string, unknown> = {
              objectStore: () => ({
                put: (value: unknown, key: string) => contents.set(key, value),
                get: (key: string) => ({ result: contents.get(key) }),
                delete: (key: string) => contents.delete(key),
              }),
            }
            queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.())
            return tx
          },
        }
        ;(request.onupgradeneeded as (() => void) | undefined)?.()
        ;(request.onsuccess as (() => void) | undefined)?.()
      })
      return request
    },
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/**
 * Loads the worker with a `self` of our making.
 *
 * `database` is shared on purpose: handing the same Map to a second worker is
 * how these tests reproduce a browser stopping an idle worker and starting a
 * new one later.
 */
function loadWorker(options: {
  database?: Map<string, unknown>
  reply?: (request: Request) => Response | Promise<Response>
} = {}) {
  const sent: Request[] = []
  const toClients: unknown[] = []
  const handlers: Record<string, (event: never) => void> = {}

  const self = {
    addEventListener: (type: string, handler: (event: never) => void) => {
      handlers[type] = handler
    },
    skipWaiting: vi.fn(),
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () =>
        Promise.resolve([{ postMessage: (m: unknown) => toClients.push(m) }]),
    },
    indexedDB: fakeIndexedDb(options.database),
    fetch: vi.fn(async (input: Request | string, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init)
      sent.push(request)
      return options.reply ? await options.reply(request) : json({ ok: true })
    }),
    URL,
    Headers,
    Request,
    Response,
  }

  new Function('self', SOURCE)(self)

  const waited: Promise<unknown>[] = []

  return {
    self,
    sent,
    toClients,
    /** The real token on each outgoing request, in order. */
    tokens: () => sent.map((r) => r.headers.get('Authorization')),

    install: () => handlers.install?.(undefined as never),

    /** Sends the worker a message and waits for its answer. */
    tell(message: Record<string, unknown>): Promise<Record<string, unknown>> {
      return new Promise((resolve) => {
        handlers.message?.({
          data: message,
          ports: [{ postMessage: resolve }],
          waitUntil: (p: Promise<unknown>) => waited.push(p),
        } as never)
      })
    },

    /** Puts a request to the worker. Null means it let it pass untouched. */
    async request(url: string, init: RequestInit = {}): Promise<Response | null> {
      let answer: Promise<Response> | null = null
      handlers.fetch?.({
        request: new Request(url, init),
        respondWith: (p: Promise<Response>) => { answer = p },
      } as never)
      return answer === null ? null : await answer
    },

    marked: (url: string, init: RequestInit = {}) => ({
      ...init,
      headers: { ...(init.headers as object), Authorization: MARKER },
    }),
  }
}

let database: Map<string, unknown>

beforeEach(() => {
  database = new Map()
})

describe('starting up', () => {
  it('takes over at once', () => {
    // The alternative is a new worker waiting for every tab to close, with the
    // old one answering by rules that no longer exist.
    const worker = loadWorker()
    worker.install()
    expect(worker.self.skipWaiting).toHaveBeenCalled()
  })
})

describe('requests it has nothing to do with', () => {
  it('lets them past untouched', async () => {
    const worker = loadWorker()
    expect(await worker.request('https://example.org/logo.png')).toBeNull()
    expect(await worker.request(`${HOMESERVER}/_matrix/client/v3/sync`)).toBeNull()
    expect(worker.sent).toHaveLength(0)
  })
})

describe('signing in', () => {
  it('keeps the token and hands the page the rest', async () => {
    const worker = loadWorker({
      database,
      reply: () =>
        json({
          user_id: '@alice:example.org',
          device_id: 'DEVICE1',
          access_token: 'syt_real_token',
          refresh_token: 'syr_real_refresh',
          expires_in_ms: 300000,
          home_server: 'example.org',
        }),
    })

    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })
    const response = await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, {
      method: 'POST',
    })
    const body = await response!.json()

    // What the page is given has no credential in it at all. `expires_in_ms`
    // goes too: it describes a token the page does not have, and a client
    // that saw it might try to act on it.
    expect(body).toEqual({
      user_id: '@alice:example.org',
      device_id: 'DEVICE1',
      home_server: 'example.org',
    })
    expect(JSON.stringify(body)).not.toContain('syt_real_token')

    // And the worker has it.
    await worker.request(`${HOMESERVER}/_matrix/client/v3/sync`, worker.marked(''))
    const tokens = worker.tokens()
    expect(tokens[tokens.length - 1]).toBe('Bearer syt_real_token')
  })

  it('writes nothing down unless it has been allowed to', async () => {
    // The default, and the whole claim of the strict mode: when this worker
    // stops, the session is gone, because there is nowhere it was kept.
    const worker = loadWorker({
      database,
      reply: () => json({ user_id: '@alice:example.org', access_token: 'syt_real_token' }),
    })

    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })

    expect(JSON.stringify([...database.values()])).not.toContain('syt_real_token')
  })

  it('passes a refused sign-in straight through', async () => {
    // Registration's first attempt is a 401 carrying what the server wants
    // next. Rewriting it would break the flow that follows.
    const worker = loadWorker({
      database,
      reply: () => json({ session: 'abc', flows: [] }, 401),
    })

    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })
    const response = await worker.request(`${HOMESERVER}/_matrix/client/v3/register`, {
      method: 'POST',
    })

    expect(response!.status).toBe(401)
    expect(await response!.json()).toEqual({ session: 'abc', flows: [] })
  })
})

describe('with no session', () => {
  it('refuses rather than sending a request nobody is behind', async () => {
    const worker = loadWorker({ database })
    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })

    const response = await worker.request(
      `${HOMESERVER}/_matrix/client/v3/sync`,
      worker.marked(''),
    )

    expect(response!.status).toBe(401)
    expect((await response!.json()).errcode).toBe('M_UNKNOWN_TOKEN')
    // Nothing went to the network, and in particular the marker did not.
    expect(worker.sent).toHaveLength(0)
  })

  it('tells the page, so it can show the sign-in form', async () => {
    // This is how the default mode ends in practice: a browser stops a worker
    // that has had nothing to do, and with it goes the only copy of the
    // token. Without this the page would sit there failing quietly.
    const worker = loadWorker({ database })
    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/sync`, worker.marked(''))

    expect(worker.toClients).toEqual([{ type: 'trapez-session-lost' }])
  })
})

describe('when the network drops a request', () => {
  it('answers the page with a network error, not a rejection left behind', async () => {
    let dropped = false
    const worker = loadWorker({
      database,
      reply: () => {
        if (dropped) throw new TypeError('Failed to fetch')
        return json({ user_id: '@alice:example.org', device_id: 'DEVICE1', access_token: 'syt_real' })
      },
    })
    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })

    dropped = true
    const response = await worker.request(`${HOMESERVER}/_matrix/client/v3/sync`, worker.marked(''))

    expect(response!.type).toBe('error')
    // A dropped request is not a lost session: the page is not told to sign in.
    expect(worker.toClients).toEqual([])
  })
})

describe('a request addressed somewhere else', () => {
  it('is refused, and the marker is not passed on', async () => {
    // Our own bug if it happens. Refusing loudly beats stripping the header
    // and leaving a request that mysteriously fails to authenticate — and it
    // is the rule that keeps the session off every other server in the world.
    const worker = loadWorker({
      database,
      reply: () => json({ user_id: '@alice:example.org', access_token: 'syt_real_token' }),
    })
    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })

    const response = await worker.request(
      'https://somewhere-else.example/_matrix/client/v3/sync',
      worker.marked(''),
    )

    expect(response!.status).toBe(400)
    expect((await response!.json()).errcode).toBe('M_TRAPEZ_MISDIRECTED')
    expect(worker.tokens()).not.toContain(MARKER)
    expect(worker.tokens()).not.toContain('Bearer syt_real_token')
  })
})

describe('when the administrator allows a session to be kept', () => {
  async function signedInWorker() {
    const worker = loadWorker({
      database,
      reply: () =>
        json({
          user_id: '@alice:example.org',
          access_token: 'syt_first',
          refresh_token: 'syr_first',
        }),
    })
    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: true })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })
    return worker
  }

  it('a session outlives the worker that started it', async () => {
    await signedInWorker()

    // A second worker over the same database is what a browser does after it
    // has stopped an idle one: nothing in memory, everything to be found again.
    const later = loadWorker({ database })
    const response = await later.request(
      `${HOMESERVER}/_matrix/client/v3/sync`,
      later.marked(''),
    )

    expect(response!.status).toBe(200)
    expect(later.tokens()).toEqual(['Bearer syt_first'])
  })

  it('turning the switch off takes the stored copy away', async () => {
    await signedInWorker()
    expect(JSON.stringify([...database.values()])).toContain('syr_first')

    const later = loadWorker({ database })
    await later.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: false })

    expect(JSON.stringify([...database.values()])).not.toContain('syr_first')
  })

  it('trades an expired token for a new one and tries again', async () => {
    const worker = loadWorker({
      database,
      reply: (request) => {
        const url = new URL(request.url)
        if (url.pathname.endsWith('/login')) {
          return json({ user_id: '@alice:example.org', access_token: 'syt_first', refresh_token: 'syr_first' })
        }
        if (url.pathname.endsWith('/refresh')) {
          return json({ access_token: 'syt_second', refresh_token: 'syr_second' })
        }
        const token = request.headers.get('Authorization')
        if (token === 'Bearer syt_first') {
          return json({ errcode: 'M_UNKNOWN_TOKEN', error: 'expired' }, 401)
        }
        return json({ next_batch: 's1' })
      },
    })

    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: true })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })

    const response = await worker.request(
      `${HOMESERVER}/_matrix/client/v3/sync`,
      worker.marked(''),
    )

    expect(response!.status).toBe(200)
    expect(await response!.json()).toEqual({ next_batch: 's1' })
    // The page asked once. The worker signed in, tried the expired token,
    // traded it in, and tried again — and that last attempt is why the
    // request is copied before the first one: a body can only be read once.
    expect(worker.tokens()).toEqual([null, 'Bearer syt_first', null, 'Bearer syt_second'])
  })

  it('gives up when the refresh is refused', async () => {
    const worker = loadWorker({
      database,
      reply: (request) => {
        const url = new URL(request.url)
        if (url.pathname.endsWith('/login')) {
          return json({ user_id: '@alice:example.org', access_token: 'syt_first', refresh_token: 'syr_first' })
        }
        if (url.pathname.endsWith('/refresh')) {
          return json({ errcode: 'M_UNKNOWN_TOKEN' }, 401)
        }
        return json({ errcode: 'M_UNKNOWN_TOKEN', error: 'expired' }, 401)
      },
    })

    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: true })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/sync`, worker.marked(''))

    expect(worker.toClients).toEqual([{ type: 'trapez-session-lost' }])
    expect(JSON.stringify([...database.values()])).not.toContain('syr_first')
  })
})

describe('signing out', () => {
  it('sends the request that revokes the token, and only then forgets it',
    async () => {
      // The ordering is the whole point. The page cannot tell the worker to
      // forget, because that message would arrive before the request it is
      // about — a message is posted at once, a request goes out a tick later
      // — and the worker would refuse the very request that revokes the
      // token. The token would then keep working on the server.
      const worker = loadWorker({
        database,
        reply: (request) =>
          new URL(request.url).pathname.endsWith('/login')
            ? json({ user_id: '@alice:example.org', access_token: 'syt_first' })
            : json({}),
      })
      await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: true })
      await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })

      await worker.request(`${HOMESERVER}/_matrix/client/v3/logout`, {
        ...worker.marked(''),
        method: 'POST',
      })

      // The server was told, with the real token.
      expect(worker.tokens()).toEqual([null, 'Bearer syt_first'])

      // And afterwards there is nothing left to sign anything with.
      const after = await worker.request(
        `${HOMESERVER}/_matrix/client/v3/sync`,
        worker.marked(''),
      )
      expect(after!.status).toBe(401)
    })

  it('forgets even when the sign-out could not be delivered', async () => {
    // Offline, most likely. The session still has to end here: a token left
    // in a worker because the network was down is a token still in use.
    const worker = loadWorker({
      database,
      reply: (request) => {
        if (new URL(request.url).pathname.endsWith('/login')) {
          return json({ user_id: '@alice:example.org', access_token: 'syt_first' })
        }
        return Promise.reject(new Error('no network'))
      },
    })
    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: true })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })

    // Answered as a network error, which is what the page's fetch sees.
    const signOut = await worker.request(`${HOMESERVER}/_matrix/client/v3/logout`, {
      ...worker.marked(''),
      method: 'POST',
    })
    expect(signOut!.type).toBe('error')

    const after = await worker.request(
      `${HOMESERVER}/_matrix/client/v3/sync`,
      worker.marked(''),
    )
    expect(after!.status).toBe(401)
  })

  it('forgets the token and whatever was stored when asked directly', async () => {
    const worker = loadWorker({
      database,
      reply: () =>
        json({ user_id: '@alice:example.org', access_token: 'syt_first', refresh_token: 'syr_first' }),
    })
    await worker.tell({ type: 'trapez-configure', homeserver: HOMESERVER, keepSignedIn: true })
    await worker.request(`${HOMESERVER}/_matrix/client/v3/login`, { method: 'POST' })

    expect(await worker.tell({ type: 'trapez-forget' })).toEqual({ signedIn: false })
    expect(JSON.stringify([...database.values()])).not.toContain('syr_first')

    const response = await worker.request(
      `${HOMESERVER}/_matrix/client/v3/sync`,
      worker.marked(''),
    )
    expect(response!.status).toBe(401)
  })
})

describe('a page it does not control', () => {
  it('takes it over when asked, which a forced reload makes necessary', async () => {
    const worker = loadWorker({ database })
    const claim = vi.spyOn(worker.self.clients, 'claim')
    expect(await worker.tell({ type: 'trapez-claim' })).toEqual({ claimed: true })
    expect(claim).toHaveBeenCalledTimes(1)
  })

  it('says so when the browser will not let it', async () => {
    const worker = loadWorker({ database })
    worker.self.clients.claim = () => Promise.reject(new Error('not now'))
    expect(await worker.tell({ type: 'trapez-claim' })).toEqual({ claimed: false })
  })
})

describe('questions it does not understand', () => {
  it('says so rather than going quiet', async () => {
    const worker = loadWorker({ database })
    expect(await worker.tell({ type: 'something-else' })).toEqual({
      error: 'unknown-message',
    })
  })
})
