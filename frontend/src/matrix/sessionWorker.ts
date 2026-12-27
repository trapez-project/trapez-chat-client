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

import { i18n, type MessageDescriptor } from '@lingui/core'
import { msg } from '@lingui/core/macro'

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

/**
 * Where a page notes that it reloaded itself to get the worker in charge.
 *
 * `sessionStorage`, because it belongs to this tab and survives the reload,
 * which is the whole point: the page that comes back has to know that one
 * reload was already tried, or a browser that never hands a page to the
 * worker would reload for ever.
 */
const RELOAD_MARK = 'trapez-session-worker-reload'

/** How long a reload counts as just tried. Longer than any page takes to load. */
const RELOAD_MARK_MS = 60_000

export type SessionWorkerProblem =
  /** No `navigator.serviceWorker`: almost always a page served over plain http. */
  | 'insecure-context'
  /** The browser has one and refused to start ours. */
  | 'refused'

/** What a person should be told, per problem. No jargon, and what to do next. */
const SESSION_WORKER_MESSAGES: Record<SessionWorkerProblem, MessageDescriptor> = {
  'insecure-context': msg`Trapez keeps your sign-in out of the page, and browsers only allow that over https. Open Trapez over https, or over localhost while developing.`,
  refused: msg`This browser would not start the part of Trapez that holds your sign-in. Reload the page; if this message comes back, signing in is not possible in this browser.`,
}

/** The problem in a sentence, in the language Trapez speaks right now. */
export function sessionWorkerMessage(problem: SessionWorkerProblem): string {
  return i18n._(SESSION_WORKER_MESSAGES[problem])
}

function controller(): ServiceWorker | null {
  return globalThis.navigator?.serviceWorker?.controller ?? null
}

/**
 * Whether the worker is answering for this page right now.
 *
 * Asked before a password goes out. A page the worker is not in charge of
 * sends its sign-in straight to the server, and the token comes back to the
 * page — which is what the worker is there to prevent.
 */
export function sessionWorkerInCharge(): boolean {
  return controller() !== null
}

/** Reads the session store, which a locked-down browser may refuse. */
function session(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

function reloadedRecently(): boolean {
  const mark = Number(session()?.getItem(RELOAD_MARK))
  return Number.isFinite(mark) && mark > 0 && Date.now() - mark < RELOAD_MARK_MS
}

function forgetReload(): void {
  try {
    session()?.removeItem(RELOAD_MARK)
  } catch {
    // Nothing to tidy up in a browser that would not store it.
  }
}

/**
 * Reloads the page once, the ordinary way, and says whether it did.
 *
 * An ordinary reload is always handed to the active worker; only a forced
 * one goes past it. So when asking the worker to take the page over did not
 * work, this does. A browser that refuses to remember the mark gets no
 * reload: without it, there would be no telling the second attempt from the
 * first.
 */
function reloadOnce(): boolean {
  if (reloadedRecently()) return false
  try {
    const store = session()
    if (!store) return false
    store.setItem(RELOAD_MARK, String(Date.now()))
  } catch {
    return false
  }
  globalThis.location.reload()
  return true
}

/** Resolves true when the worker takes the page over, false when time runs out. */
function takeover(container: ServiceWorkerContainer, ask: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      container.removeEventListener('controllerchange', onChange)
      resolve(false)
    }, ANSWER_TIMEOUT_MS)
    const onChange = () => {
      clearTimeout(timer)
      container.removeEventListener('controllerchange', onChange)
      resolve(true)
    }
    container.addEventListener('controllerchange', onChange)
    ask()
  })
}

/**
 * Starts the worker and waits until it is the one answering for this page.
 *
 * Waiting matters. A worker that is active but not yet controlling sees none
 * of the page's requests, so a sign-in started a moment too early would hand
 * the token to the page instead of to the worker — the one thing the whole
 * arrangement exists to prevent.
 *
 * May reload the page, once, as a last resort; the promise then never
 * settles, because the page it belongs to is going away.
 */
export async function startSessionWorker(): Promise<SessionWorkerProblem | null> {
  const container = globalThis.navigator?.serviceWorker
  if (!container) return 'insecure-context'

  let registration: ServiceWorkerRegistration | undefined
  try {
    registration = await container.register(WORKER_URL, { scope: '/' })
  } catch {
    return 'refused'
  }

  if (container.controller) {
    forgetReload()
    return null
  }

  // Not in charge of this page yet, and the takeover arrives as an event.
  // Without a deadline a browser that never sends it would leave the sign-in
  // form waiting for ever.
  const tookOver = await takeover(container, () => {
    // Two ways to get here. On a first visit the worker is still being
    // installed and takes the page over when it activates. After a forced
    // reload (Ctrl+Shift+R) it is already active and the page is not its,
    // because a forced reload bypasses service workers by definition — and
    // activation will not come again. So an active worker is asked to take
    // the page over now.
    registration?.active?.postMessage({ type: 'trapez-claim' })

    // The worker that is active may be older than that question. A browser
    // fetches a new worker after an ordinary page load, never after a forced
    // reload, so a tab left open across an update and then force-reloaded
    // still has the old one, which does not know what is being asked of it.
    // Found on the test instance after an update. Fetching the current
    // worker now replaces it, and a new worker takes pages over as it
    // starts. When the active one is current this costs one request.
    void registration?.update?.().catch(() => {})
  })

  if (tookOver) {
    forgetReload()
    return null
  }

  // Asked, and still not in charge. An ordinary reload is, so try one —
  // once. Only when there is an active worker to hand the page to: on a
  // first visit that ran out of time, a reload would only start over.
  if (registration?.active && reloadOnce()) return new Promise(() => {})
  return 'refused'
}

/**
 * Makes sure the worker is in charge of this page before a password goes out.
 *
 * Normally it already is, and this answers at once. When it is not, the
 * sign-in would go straight to the server and the token would come back to
 * the page; noticing that afterwards is too late to keep the token out of
 * it. So this tries what starting up tries, and says no if that fails.
 */
export async function ensureSessionWorker(): Promise<SessionWorkerProblem | null> {
  if (sessionWorkerInCharge()) return null
  const problem = await startSessionWorker()
  if (problem) return problem
  return sessionWorkerInCharge() ? null : 'refused'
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
