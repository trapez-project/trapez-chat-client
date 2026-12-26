import type { SessionStore } from '@trapez-project/matrix-core'

/**
 * The browser's own storage, as a `SessionStore`.
 *
 * This adapter is the whole reason `src/matrix/session.ts` takes a store
 * rather than using `localStorage` itself: the archivar signs in from Node,
 * where there is no such thing.
 *
 * Nothing secret goes in here. The access token used to, and any script on
 * the page could read it; it now lives in a service worker and is written
 * down nowhere. What is left is which server, which account, which device —
 * and the library has no function that could put a credential beside them.
 * See `doc/security.md`.
 */
export const browserStore: SessionStore = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
  remove: (key) => localStorage.removeItem(key),
}
