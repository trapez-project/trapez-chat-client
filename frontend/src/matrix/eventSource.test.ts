import { describe, expect, it } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { KEY_LEFT_OUT, eventSource, withoutFileKeys } from './eventSource'

const key = { kty: 'oct', key_ops: ['encrypt', 'decrypt'], alg: 'A256CTR', k: 'c2VjcmV0', ext: true }

function clientWith(event: {
  wire: Record<string, unknown>
  clear?: Record<string, unknown>
} | null): MatrixClient {
  return {
    getRoom: (roomId: string) => roomId !== '!room:example.org' ? null : {
      findEventById: (id: string) => (event && id === '$e' ? {
        event: event.wire,
        isEncrypted: () => event.clear !== undefined,
        getEffectiveEvent: () => ({ ...event.wire, ...event.clear }),
      } : undefined),
    },
  } as unknown as MatrixClient
}

describe('withoutFileKeys', () => {
  it('leaves out the key of a file and of a preview picture, and nothing else', () => {
    const content = {
      body: 'plan.png',
      file: { url: 'mxc://example.org/a', key, iv: 'aXY', hashes: { sha256: 'aGFzaA' }, v: 'v2' },
      'com.beeper.linkpreviews': [{ matched_url: 'https://x.example', 'beeper:image:encryption': { key } }],
    }
    const shown = withoutFileKeys(content)
    expect(shown.file.key.k).toBe(KEY_LEFT_OUT)
    expect(shown['com.beeper.linkpreviews'][0]['beeper:image:encryption'].key.k).toBe(KEY_LEFT_OUT)
    expect(shown.file.iv).toBe('aXY')
    expect(shown.file.key.alg).toBe('A256CTR')
    expect(JSON.stringify(shown)).not.toContain('c2VjcmV0')
    // The original is not touched: it is what the timeline still draws from.
    expect(content.file.key.k).toBe('c2VjcmV0')
  })

  it('leaves a field called k alone where it is not a key', () => {
    expect(withoutFileKeys({ k: 'value', nested: { k: 1 } })).toEqual({ k: 'value', nested: { k: 1 } })
  })
})

describe('eventSource', () => {
  it('shows an event of an open room as it is', () => {
    const wire = { type: 'm.room.message', event_id: '$e', content: { body: 'hello' } }
    expect(eventSource(clientWith({ wire }), '!room:example.org', '$e')).toEqual({ shown: wire })
  })

  it('shows an encrypted event both as this device reads it and as the server holds it', () => {
    const wire = { type: 'm.room.encrypted', event_id: '$e', content: { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'AwgA' } }
    const clear = { type: 'm.room.message', content: { body: 'hello', file: { url: 'mxc://example.org/a', key } } }
    const source = eventSource(clientWith({ wire, clear }), '!room:example.org', '$e')
    expect(source?.stored).toEqual(wire)
    expect(source?.shown.type).toBe('m.room.message')
    expect(JSON.stringify(source)).not.toContain('c2VjcmV0')
  })

  it('is null for an event or a room this client does not have', () => {
    expect(eventSource(clientWith(null), '!room:example.org', '$e')).toBeNull()
    expect(eventSource(clientWith(null), '!other:example.org', '$e')).toBeNull()
  })
})
