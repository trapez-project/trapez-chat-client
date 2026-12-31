/**
 * The microphone and the camera last chosen in a call on this device.
 *
 * A laptop with a headset and a camera on the monitor would otherwise start
 * every call on the built-in pair, and the person chose the same two again in
 * every call. So the choice made in the call's picker is kept, and the next
 * call starts on it when it is plugged in.
 *
 * In `localStorage`, under the account, and deleted when that account signs
 * out here. Never in the account's data on the server: a browser's device id
 * names nothing on any other device, and what the server can read stays
 * neutral. `doc/security.md` lists it among the things kept in the browser,
 * and `doc/calls.md` says how a call uses it.
 */

/** By the browser's ids for them; `null` is the browser's default. */
export interface RememberedDevices {
  microphoneId: string | null
  cameraId: string | null
}

export const NOTHING_REMEMBERED: RememberedDevices = { microphoneId: null, cameraId: null }

const PREFIX = 'trapez.call.devices.v1:'

function keyFor(userId: string): string {
  return PREFIX + userId
}

/**
 * The device a call should switch to: the remembered one, if it is plugged
 * in and nothing has been chosen in this call yet.
 *
 * `inUse` is what the call says it is using, `null` while that is the
 * browser's default. Anything else is a choice already made: in this call's
 * picker, which outranks the one made last time, or the remembered device
 * itself, already switched to. `null` means leave things as they are, and
 * that is also the answer for a device that is not plugged in. The browser
 * then picks as it did before anything was remembered, and the memory
 * stays, for the day the device is back.
 */
export function switchToRemembered(
  remembered: string | null,
  inUse: string | null,
  present: readonly { deviceId: string }[],
): string | null {
  if (inUse !== null || remembered === null || remembered === '') return null
  return present.some((device) => device.deviceId === remembered) ? remembered : null
}

function idOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/** What is remembered for `userId`; nothing when nothing is, or it cannot be read. */
export function readRememberedDevices(userId: string, storage: Storage | undefined): RememberedDevices {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(keyFor(userId)) ?? 'null')
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return NOTHING_REMEMBERED
    const { microphoneId, cameraId } = parsed as Record<string, unknown>
    return { microphoneId: idOrNull(microphoneId), cameraId: idOrNull(cameraId) }
  } catch {
    return NOTHING_REMEMBERED
  }
}

/**
 * Keeps a device chosen in a call, and answers with everything now
 * remembered. An empty id is the picker's *Default*: that kind is
 * forgotten, and with both forgotten nothing is left behind.
 */
export function rememberDevice(
  userId: string,
  kind: keyof RememberedDevices,
  deviceId: string,
  storage: Storage | undefined,
): RememberedDevices {
  const next = { ...readRememberedDevices(userId, storage), [kind]: idOrNull(deviceId) }
  try {
    if (next.microphoneId === null && next.cameraId === null) storage?.removeItem(keyFor(userId))
    else storage?.setItem(keyFor(userId), JSON.stringify(next))
  } catch {
    // A browser that keeps nothing starts the next call on its default,
    // as before. The call this was chosen in is unharmed.
  }
  return next
}

/** Deletes what is remembered for `userId`, on signing out. */
export function forgetRememberedDevices(userId: string, storage: Storage | undefined): void {
  try {
    storage?.removeItem(keyFor(userId))
  } catch {
    // Nothing to delete where nothing could be written.
  }
}
