import { localpartOf, serverOf } from '@trapez-project/matrix-core'

/**
 * How a person is called on screen, and the letters that stand for them.
 *
 * Both rules were written out wherever they were needed: `initials` existed
 * twice, in two components, with two different answers for a name that is
 * missing — one drew a question mark, the other drew an avatar with nothing
 * in it. The display-name rule existed three times with three fallbacks.
 *
 * These are about the screen, not about Matrix, so they stay in the client.
 * Taking an identifier apart is the library's job, and `localpartOf` does it.
 */

const SEPARATORS = /[\s._-]+/
const LOOKS_LIKE_AN_ID = /^[@#!$+][^:]*:/

/**
 * The one or two letters shown when there is no picture.
 *
 * Takes whatever is available — a display name, or a user id when there is no
 * display name — and never comes back empty: an avatar with no letter in it
 * reads as a loading state that never finishes.
 */
export function initialsOf(name: string | null | undefined): string {
  const raw = name ?? ''
  // A user id is a name and a server stuck together. Only the name part says
  // anything about the person — initials taken from the whole thing give
  // "@alice:example.org" the letters AE, where the E is the homeserver.
  const human = LOOKS_LIKE_AN_ID.test(raw) ? localpartOf(raw) : raw
  const parts = human.split(SEPARATORS).filter(Boolean)
  const letters = parts
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
  return letters || '?'
}

/**
 * The name to show for somebody.
 *
 * The name they chose, else the name part of their user id, else whatever the
 * caller wants to say instead — the three call sites wanted `''`, `'you'` and
 * `'?'`, which is why the last one is a parameter rather than a decision made
 * here.
 */
export function displayNameFor(
  displayName: string | null | undefined,
  userId: string | null | undefined,
  fallback = '',
): string {
  if (displayName) return displayName
  if (userId) return localpartOf(userId)
  return fallback
}

/**
 * Which person this is, for when the display name is not enough: in the
 * list of people an `@` could mean, and on an invitation from elsewhere.
 *
 * `@bob:example.org` is an address written for software. Somebody on your own
 * server is `bob`, the name they sign in with and the one colleagues know.
 * Somebody on another server is `bob on partner.example`: there the server is
 * the part that says who they are. Two companies can each have a bob, and an
 * invitation from a stranger should say whose server it comes from.
 *
 * Without your own id to compare with, the server is always named, because
 * saying too much is the safer mistake.
 */
export function handleOf(userId: string, ownUserId?: string | null): string {
  const name = localpartOf(userId)
  const server = serverOf(userId)
  if (!server) return name
  if (ownUserId && serverOf(ownUserId) === server) return name
  return `${name} on ${server}`
}
