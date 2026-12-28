import { authedFetch } from './sessionWorker'

/**
 * Whether the homeserver still has this device's encryption keys — `null`
 * when it could not be asked.
 *
 * A browser keeps which device it was, and signs in as that device again so
 * that its keys and its verification survive a sign-in. That goes wrong when
 * the server has forgotten the device in the meantime: it was wiped, put back
 * from an older backup, or the device was signed out from somewhere else. The
 * server then makes a new device under the old id, with no keys, and the
 * encryption engine in this browser, finding its keys already marked as
 * uploaded, never uploads them again. Nobody can encrypt to the device, it
 * cannot read anything new, and the rooms kept from the old server are still
 * on screen. Found on the test instance after a wipe, where the fix was to
 * clear the site's data by hand.
 *
 * Asked before anything is opened, so that the answer can still decide what
 * to open. `false` is the only answer that leads anywhere: a server that
 * could not be reached says nothing about what it remembers, and deleting
 * somebody's keys on a guess would be worse than the problem.
 */
export async function serverHasDeviceKeys(
  homeserver: string,
  userId: string,
  deviceId: string,
): Promise<boolean | null> {
  try {
    const response = await authedFetch(`${homeserver.replace(/\/+$/, '')}/_matrix/client/v3/keys/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_keys: { [userId]: [deviceId] } }),
    })
    if (!response.ok) return null
    const body = (await response.json()) as { device_keys?: Record<string, Record<string, unknown> | undefined> }
    if (typeof body.device_keys !== 'object' || body.device_keys === null) return null
    return body.device_keys[userId]?.[deviceId] !== undefined
  } catch {
    return null
  }
}
