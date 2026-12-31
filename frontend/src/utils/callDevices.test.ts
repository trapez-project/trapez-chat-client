import { beforeEach, describe, expect, it } from 'vitest'
import {
  NOTHING_REMEMBERED,
  forgetRememberedDevices,
  readRememberedDevices,
  rememberDevice,
  switchToRemembered,
} from './callDevices'

const ME = '@anna:example.org'
const KEY = `trapez.call.devices.v1:${ME}`

/** A Storage of its own, as the browser's would be. */
function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() { return items.size },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => { items.delete(key) },
    setItem: (key, value) => { items.set(key, String(value)) },
  }
}

/** A browser that refuses to keep anything: private mode, or storage switched off. */
function refusingStorage(): Storage {
  const refuse = () => {
    throw new DOMException('denied', 'SecurityError')
  }
  return { length: 0, clear: refuse, getItem: refuse, key: refuse, removeItem: refuse, setItem: refuse }
}

const plugged = (...ids: string[]) => ids.map((deviceId) => ({ deviceId }))

describe('which remembered device a call switches to', () => {
  it('the one remembered, when it is plugged in and nothing else is in use', () => {
    expect(switchToRemembered('headset', null, plugged('default', 'headset'))).toBe('headset')
  })

  it('none when it is not plugged in, so the browser picks as it always did', () => {
    expect(switchToRemembered('headset', null, plugged('default', 'laptop'))).toBeNull()
  })

  it('none when the browser lists nothing it would name', () => {
    // Safari before anything is allowed, or a list that could not be had.
    expect(switchToRemembered('headset', null, [])).toBeNull()
  })

  it('none when nothing is remembered', () => {
    expect(switchToRemembered(null, null, plugged('headset'))).toBeNull()
    expect(switchToRemembered('', null, plugged('', 'headset'))).toBeNull()
  })

  it('none once a device has been chosen in this call, the default included', () => {
    // The person's choice now outranks the one they made last time; and
    // once the remembered one is in use, there is nothing left to switch.
    expect(switchToRemembered('headset', 'laptop', plugged('headset', 'laptop'))).toBeNull()
    expect(switchToRemembered('headset', '', plugged('headset'))).toBeNull()
    expect(switchToRemembered('headset', 'headset', plugged('headset'))).toBeNull()
  })
})

describe('the devices remembered on this device', () => {
  let storage: Storage
  beforeEach(() => {
    storage = memoryStorage()
  })

  it('are nothing until something is chosen', () => {
    expect(readRememberedDevices(ME, storage)).toEqual(NOTHING_REMEMBERED)
  })

  it('keep the microphone and the camera chosen, each on its own', () => {
    expect(rememberDevice(ME, 'microphoneId', 'headset', storage)).toEqual({ microphoneId: 'headset', cameraId: null })
    expect(rememberDevice(ME, 'cameraId', 'usb-camera', storage)).toEqual({ microphoneId: 'headset', cameraId: 'usb-camera' })
    expect(readRememberedDevices(ME, storage)).toEqual({ microphoneId: 'headset', cameraId: 'usb-camera' })

    // Another microphone replaces the first and leaves the camera alone.
    rememberDevice(ME, 'microphoneId', 'laptop', storage)
    expect(readRememberedDevices(ME, storage)).toEqual({ microphoneId: 'laptop', cameraId: 'usb-camera' })
  })

  it('are kept per account', () => {
    rememberDevice(ME, 'microphoneId', 'headset', storage)
    expect(readRememberedDevices('@bob:example.org', storage)).toEqual(NOTHING_REMEMBERED)
    expect(storage.getItem(KEY)).not.toBeNull()
  })

  it('forget a device when the browser default is chosen instead, and leave nothing behind when both are', () => {
    rememberDevice(ME, 'microphoneId', 'headset', storage)
    rememberDevice(ME, 'cameraId', 'usb-camera', storage)

    expect(rememberDevice(ME, 'microphoneId', '', storage)).toEqual({ microphoneId: null, cameraId: 'usb-camera' })
    rememberDevice(ME, 'cameraId', '', storage)

    expect(readRememberedDevices(ME, storage)).toEqual(NOTHING_REMEMBERED)
    expect(storage.length).toBe(0)
  })

  it('are deleted on signing out, and only that account\'s', () => {
    rememberDevice(ME, 'microphoneId', 'headset', storage)
    rememberDevice('@bob:example.org', 'cameraId', 'usb-camera', storage)

    forgetRememberedDevices(ME, storage)

    expect(readRememberedDevices(ME, storage)).toEqual(NOTHING_REMEMBERED)
    expect(readRememberedDevices('@bob:example.org', storage)).toEqual({ microphoneId: null, cameraId: 'usb-camera' })
  })

  it('survive a damaged entry by remembering nothing from it', () => {
    storage.setItem(KEY, 'not json')
    expect(readRememberedDevices(ME, storage)).toEqual(NOTHING_REMEMBERED)

    storage.setItem(KEY, JSON.stringify({ microphoneId: 42, cameraId: 'usb-camera' }))
    expect(readRememberedDevices(ME, storage)).toEqual({ microphoneId: null, cameraId: 'usb-camera' })

    storage.setItem(KEY, JSON.stringify(['headset']))
    expect(readRememberedDevices(ME, storage)).toEqual(NOTHING_REMEMBERED)
  })

  it('cost a call nothing in a browser that keeps nothing', () => {
    const refusing = refusingStorage()
    expect(readRememberedDevices(ME, refusing)).toEqual(NOTHING_REMEMBERED)
    // What was chosen still holds for the call it was chosen in.
    expect(rememberDevice(ME, 'microphoneId', 'headset', refusing)).toEqual({ microphoneId: 'headset', cameraId: null })
    expect(() => forgetRememberedDevices(ME, refusing)).not.toThrow()

    expect(readRememberedDevices(ME, undefined)).toEqual(NOTHING_REMEMBERED)
  })
})
