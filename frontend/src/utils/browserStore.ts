import type { SessionStore } from '@trapez-project/matrix-core'

/**
 * The browser's own storage, as a `SessionStore`.
 *
 * This adapter is the whole reason `src/matrix/session.ts` takes a store
 * rather than using `localStorage` itself: the archivar signs in from Node,
 * where there is no such thing.
 *
 * `localStorage` is also the wrong place for an access token — any script on
 * the page can read it — and moving it is on the roadmap for M3. Keeping the
 * storage behind this interface is what will make that a change in one file.
 */
export const browserStore: SessionStore = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
  remove: (key) => localStorage.removeItem(key),
}
