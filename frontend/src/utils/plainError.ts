/**
 * What went wrong, in words a person can act on.
 *
 * The Matrix SDK builds its error messages for developers:
 * `MatrixError: [403] Invalid username or password. (https://matrix.example.org/_matrix/client/v3/login)`.
 * Shown as it stands, that puts an HTTP status, the word "MatrixError" and an
 * API address in front of somebody who only wanted to sign in. This turns an
 * error into one plain sentence:
 *
 * - a known Matrix error code gets a sentence of its own, which the caller can
 *   replace for what it was doing ("The username or password is wrong" rather
 *   than "You are not allowed to do that");
 * - an unknown code falls back to the server's own explanation, without the
 *   status, the class name and the address;
 * - a request that never reached the server says so, and names the server;
 * - a server that failed says it was the server;
 * - an error Trapez raised itself already speaks plainly and is passed on.
 *
 * Every sentence is said in the language Trapez speaks at the moment it is
 * asked for. The caller's `fallback` and `words` are its own, already
 * translated where it wrote them.
 */

import { i18n, type MessageDescriptor } from '@lingui/core'
import { msg, plural, t } from '@lingui/core/macro'

/** A sentence per Matrix error code, for whatever the caller was doing. */
export type ErrorWords = Partial<Record<string, string>>

/**
 * What each code means when the caller has nothing more specific to say.
 * Descriptors rather than strings: this table is built when the module loads,
 * before anybody has chosen a language.
 */
const GENERAL: Partial<Record<string, MessageDescriptor>> = {
  M_FORBIDDEN: msg`The server did not allow that.`,
  M_UNKNOWN_TOKEN: msg`Your session has ended. Sign in again.`,
  M_MISSING_TOKEN: msg`Your session has ended. Sign in again.`,
  M_USER_DEACTIVATED: msg`This account has been deactivated.`,
  M_USER_IN_USE: msg`That username is taken. Try another one.`,
  M_INVALID_USERNAME: msg`A username can only use lower-case letters, digits and the characters . _ = - /`,
  M_WEAK_PASSWORD: msg`This server wants a stronger password. Try a longer one.`,
  M_NOT_FOUND: msg`The server could not find that.`,
  M_TOO_LARGE: msg`That is larger than this server accepts.`,
  M_GUEST_ACCESS_FORBIDDEN: msg`This needs an account on the server.`,
  M_RESOURCE_LIMIT_EXCEEDED: msg`The server has reached a limit its administrator set. Ask them to look at it.`,
}

interface ErrorLike {
  name?: unknown
  message?: unknown
  errcode?: unknown
  httpStatus?: unknown
  data?: { error?: unknown; retry_after_ms?: unknown }
}

function hostOf(homeserver: string | undefined): string | undefined {
  if (!homeserver) return undefined
  try {
    return new URL(homeserver).host
  } catch {
    return homeserver
  }
}

/** Whole seconds to wait, or `null` when the server named no time. */
function seconds(ms: unknown): number | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null
  return Math.ceil(ms / 1000)
}

/** A request that failed on the way, rather than being answered with an error. */
function unreachable(error: ErrorLike): boolean {
  if (error.name === 'ConnectionError') return true
  // What `fetch` throws when it gets no answer at all, in each browser's words.
  return (
    error.name === 'TypeError' &&
    typeof error.message === 'string' &&
    /fetch|network|load failed/i.test(error.message)
  )
}

/**
 * One sentence for `error`.
 *
 * `fallback` is said when nothing better is known. `words` replaces the
 * general sentence for a code with one about what the caller was doing.
 * `homeserver` lets a connection failure name the server it could not reach.
 */
export function plainError(
  error: unknown,
  fallback: string,
  { words = {}, homeserver }: { words?: ErrorWords; homeserver?: string } = {},
): string {
  if (typeof error !== 'object' || error === null) return fallback
  const e = error as ErrorLike

  if (unreachable(e)) {
    const server = hostOf(homeserver)
    return server
      ? t`Trapez could not reach ${server}. Check the address and your connection, then try again.`
      : t`Trapez could not reach the server. Check the address and your connection, then try again.`
  }

  // A bare code as the whole message is a code all the same, and is never
  // what a person should be shown.
  const code =
    typeof e.errcode === 'string'
      ? e.errcode
      : typeof e.message === 'string' && /^M_[A-Z_]+$/.test(e.message)
        ? e.message
        : undefined
  if (code === 'M_LIMIT_EXCEEDED') {
    const wait = seconds(e.data?.retry_after_ms)
    return wait
      ? t`Too many attempts. Try again in ${plural(wait, { one: 'a second', other: '# seconds' })}.`
      : t`Too many attempts. Wait a moment, then try again.`
  }
  const specific = code ? words[code] : undefined
  if (specific) return specific
  const general = code ? GENERAL[code] : undefined
  if (general) return i18n._(general)

  if (typeof e.httpStatus === 'number' && e.httpStatus >= 500) {
    return t`The server ran into a problem. Try again in a moment.`
  }

  // The server's own explanation, without what the SDK wraps around it.
  const said = e.data?.error
  if (code && typeof said === 'string' && said.trim()) return said.trim()

  // An error Trapez raised itself, with a message written for people.
  if (
    !code &&
    e.httpStatus === undefined &&
    typeof e.message === 'string' &&
    e.message.trim() &&
    !e.message.startsWith('MatrixError')
  ) {
    return e.message
  }

  return fallback
}
