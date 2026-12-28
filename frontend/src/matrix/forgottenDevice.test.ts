import { afterEach, describe, expect, it, vi } from 'vitest'

const authedFetch = vi.fn()
vi.mock('./sessionWorker', () => ({ authedFetch: (...args: unknown[]) => authedFetch(...args) }))

const { serverHasDeviceKeys } = await import('./forgottenDevice')

function answers(status: number, body: unknown) {
  authedFetch.mockResolvedValueOnce({ ok: status >= 200 && status < 300, json: () => Promise.resolve(body) })
}

/**
 * Asking the homeserver whether it still has this device's keys. Only a clear
 * "no" may lead to deleting anything, so every way of not knowing has to come
 * back as `null`.
 */
describe('serverHasDeviceKeys', () => {
  afterEach(() => authedFetch.mockReset())

  it('asks about this one device, through the worker that holds the token', async () => {
    answers(200, { device_keys: { '@alice:example.org': { DEVICE: { keys: {} } } } })

    await expect(serverHasDeviceKeys('https://matrix.example.org/', '@alice:example.org', 'DEVICE')).resolves.toBe(true)

    const [url, init] = authedFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://matrix.example.org/_matrix/client/v3/keys/query')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ device_keys: { '@alice:example.org': ['DEVICE'] } })
  })

  it('says no when the server answers without the device', async () => {
    // What a wiped server says about a device id it has just made afresh.
    answers(200, { device_keys: { '@alice:example.org': {} } })

    await expect(serverHasDeviceKeys('https://matrix.example.org', '@alice:example.org', 'DEVICE')).resolves.toBe(false)
  })

  it('says no when the server knows nothing about the account at all', async () => {
    answers(200, { device_keys: {} })

    await expect(serverHasDeviceKeys('https://matrix.example.org', '@alice:example.org', 'DEVICE')).resolves.toBe(false)
  })

  it('does not know when the server refuses, answers nonsense or cannot be reached', async () => {
    answers(500, {})
    await expect(serverHasDeviceKeys('https://matrix.example.org', '@alice:example.org', 'DEVICE')).resolves.toBeNull()

    answers(200, { failures: {} })
    await expect(serverHasDeviceKeys('https://matrix.example.org', '@alice:example.org', 'DEVICE')).resolves.toBeNull()

    authedFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(serverHasDeviceKeys('https://matrix.example.org', '@alice:example.org', 'DEVICE')).resolves.toBeNull()
  })
})
