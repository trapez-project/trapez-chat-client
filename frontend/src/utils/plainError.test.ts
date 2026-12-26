import { describe, expect, it } from 'vitest'
import { plainError } from './plainError'

/** What the SDK throws for an error the server answered with. */
function matrixError(errcode: string, error: string, httpStatus = 400, extra: object = {}) {
  return Object.assign(
    new Error(`MatrixError: [${httpStatus}] ${error} (https://matrix.example.org/_matrix/client/v3/x)`),
    { name: errcode, errcode, httpStatus, data: { errcode, error, ...extra } },
  )
}

describe('plainError', () => {
  it('never shows the SDK wrapping: status, class name or API address', () => {
    const said = plainError(matrixError('M_UNKNOWN_THING', 'Something odd happened.'), 'Failed.')
    expect(said).toBe('Something odd happened.')
    expect(said).not.toMatch(/MatrixError|\[400\]|_matrix/)
  })

  it('says what a known code means', () => {
    expect(plainError(matrixError('M_USER_IN_USE', 'User ID already taken.'), 'Failed.')).toBe(
      'That username is taken. Try another one.',
    )
  })

  it('lets the caller say it for what it was doing', () => {
    const wrongPassword = matrixError('M_FORBIDDEN', 'Invalid username or password', 403)
    expect(
      plainError(wrongPassword, 'Signing in did not work.', {
        words: { M_FORBIDDEN: 'The username or password is wrong.' },
      }),
    ).toBe('The username or password is wrong.')
  })

  it('says how long to wait when the server is limiting attempts', () => {
    expect(plainError(matrixError('M_LIMIT_EXCEEDED', 'Too Many Requests', 429, { retry_after_ms: 4200 }), 'x')).toBe(
      'Too many attempts. Try again in 5 seconds.',
    )
    expect(plainError(matrixError('M_LIMIT_EXCEEDED', 'Too Many Requests', 429), 'x')).toBe(
      'Too many attempts. Wait a moment, then try again.',
    )
  })

  it('names the server it could not reach', () => {
    const offline = Object.assign(new Error('fetch failed: getaddrinfo ENOTFOUND'), { name: 'ConnectionError' })
    expect(plainError(offline, 'x', { homeserver: 'https://matrix.example.org' })).toBe(
      'Trapez could not reach matrix.example.org. Check the address and your connection, then try again.',
    )
  })

  it('recognises a fetch that got no answer, in each browser’s words', () => {
    for (const message of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed']) {
      expect(plainError(new TypeError(message), 'x')).toMatch(/^Trapez could not reach the server\./)
    }
  })

  it('blames the server when the server failed', () => {
    const broken = Object.assign(new Error('MatrixError: [502] Bad Gateway'), { httpStatus: 502, data: {} })
    expect(plainError(broken, 'x')).toBe('The server ran into a problem. Try again in a moment.')
  })

  it('passes on what Trapez itself said', () => {
    expect(plainError(new Error('This browser would not start the part of Trapez that holds your sign-in.'), 'x')).toBe(
      'This browser would not start the part of Trapez that holds your sign-in.',
    )
  })

  it('never shows a bare code that arrived as the whole message', () => {
    expect(plainError(new Error('M_FORBIDDEN'), 'x')).toBe('The server did not allow that.')
    expect(plainError(new Error('M_SOMETHING_NEW'), 'Failed.')).toBe('Failed.')
  })

  it('falls back when there is nothing better to say', () => {
    expect(plainError(undefined, 'Failed to save profile.')).toBe('Failed to save profile.')
    expect(plainError('a string', 'Failed.')).toBe('Failed.')
    expect(plainError(Object.assign(new Error('MatrixError: [400] '), { httpStatus: 400 }), 'Failed.')).toBe('Failed.')
  })
})
