/**
 * The page's side of the worker that holds the access token.
 *
 * Nothing here ever sees a token. The worker takes it out of the sign-in
 * response and puts it back into every request that asks for it; this module
 * only starts the worker, tells it which server the session belongs to, asks
 * whether there is one, and tells it to forget.
 *
 * The worker itself is `public/session-worker.js`. Why it is a plain file
 * rather than part of the bundle is explained there.
 */

/**
 * What goes where a token would go.
 *
 * The Matrix client is built with this string, so every request it makes
 * arrives at the worker carrying it, and the worker swaps it for the real
 * token. It is a marker and not a credential: a request without it is none of
 * the worker's business, and a request with it proves nothing.
 *
 * Kept in step with `PLACEHOLDER` in `public/session-worker.js`.
 */
export const PLACEHOLDER_TOKEN = 'trapez-session-worker'

/** The path the worker is served from. Fixed, as a service worker's must be. */
const WORKER_URL = '/session-worker.js'

/** Long enough for a worker the browser has to start first, short enough to fail. */
const ANSWER_TIMEOUT_MS = 5000

export type SessionWorkerProblem =
  /** No `navigator.serviceWorker`: almost always a page served over plain http. */
  | 'insecure-context'
  /** The browser has one and refused to start ours. */
  | 'refused'

/** What a person should be told, per problem. One sentence, no jargon. */
export const SESSION_WORKER_MESSAGES: Record<SessionWorkerProblem, string> = {
  'insecure-context':
    'Trapez keeps your sign-in out of the page, and browsers only allow that over https. Open Trapez over https, or over localhost while developing.',
  refused:
    'This browser would not start the part of Trapez that holds your sign-in, so signing in is not possible here.',
}

function controller(): ServiceWorker | null {
  return globalThis.navigator?.serviceWorker?.controller ?? null
}

/**
 * Starts the worker and waits until it is the one answering for this page.
 *
 * Waiting matters. A worker that is active but not yet controlling sees none
 * of the page's requests, so a sign-in started a moment too early would hand
 * the token to the page instead of to the worker — the one thing the whole
 * arrangement exists to prevent.
 */
export async function startSessionWorker(): Promise<SessionWorkerProblem | null> {
  const container = globalThis.navigator?.serviceWorker
  if (!container) return 'insecure-context'

  try {
    const registration = await container.register(WORKER_URL, { scope: '/' })
    if (container.controller) return null

    // Not in charge of this page yet, and the takeover arrives as an event.
    // Without a deadline a browser that never sends it would leave the
    // sign-in form waiting for ever.
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        container.removeEventListener('controllerchange', onChange)
        reject(new Error('the worker did not take over'))
      }, ANSWER_TIMEOUT_MS)
      const onChange = () => {
        clearTimeout(timer)
        container.removeEventListener('controllerchange', onChange)
        resolve()
      }
      container.addEventListener('controllerchange', onChange)

      // Two ways to get here. On a first visit the worker is still being
      // installed and takes the page over when it activates. After a forced
      // reload (Ctrl+Shift+R) it is already active and the page is not its,
      // because a forced reload bypasses service workers by definition — and
      // activation will not come again. So an active worker is asked to take
      // the page over now. Found on the test instance, where a hard reload
      // left the sign-in form refusing to sign anybody in.
      registration?.active?.postMessage({ type: 'trapez-claim' })
    })
    return null
  } catch {
    return 'refused'
  }
}

/** Asks the worker something and waits for its answer. */
async function ask(message: Record<string, unknown>): Promise<{ signedIn: boolean }> {
  const active = controller()
  if (!active) return { signedIn: false }

  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => {
      channel.port1.close()
      resolve({ signedIn: false })
    }, ANSWER_TIMEOUT_MS)

    channel.port1.onmessage = (event: MessageEvent) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve({ signedIn: Boolean((event.data as { signedIn?: boolean })?.signedIn) })
    }
    active.postMessage(message, [channel.port2])
  })
}

/**
 * Tells the worker which server this session belongs to, and whether it may
 * keep it. Answers whether it is already holding one.
 *
 * Has to finish before a sign-in starts: the worker needs to know the server
 * before it can recognise what comes back from it.
 */
export function configureSessionWorker(
  homeserver: string,
  keepSignedIn: boolean,
): Promise<{ signedIn: boolean }> {
  return ask({ type: 'trapez-configure', homeserver, keepSignedIn })
}

/** Whether the worker is holding a session right now. */
export function sessionWorkerHasSession(): Promise<{ signedIn: boolean }> {
  return ask({ type: 'trapez-status' })
}

/** Signing out: the worker drops the token and whatever it had stored. */
export function forgetSessionWorker(): Promise<{ signedIn: boolean }> {
  return ask({ type: 'trapez-forget' })
}

/**
 * Called when the worker no longer has a session and nobody asked it to stop.
 *
 * This is how the default mode ends: a browser may stop a worker that has had
 * nothing to do, and with it goes the token, because in that mode the token
 * is only ever in its memory. The page finds out here rather than through a
 * string of failing requests.
 */
export function onSessionLost(handler: () => void): () => void {
  const container = globalThis.navigator?.serviceWorker
  if (!container) return () => {}

  const listener = (event: MessageEvent) => {
    if ((event.data as { type?: string })?.type === 'trapez-session-lost') handler()
  }
  container.addEventListener('message', listener)
  return () => container.removeEventListener('message', listener)
}

/**
 * Fetches something from the homeserver that needs the session.
 *
 * For the places that ask the homeserver directly rather than through the
 * Matrix client — authenticated media, mostly. The header is the marker the
 * worker looks for; it is not the token, and it is worth nothing to anybody
 * who intercepts it.
 */
export function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${PLACEHOLDER_TOKEN}`)
  return fetch(url, { ...init, headers })
}
