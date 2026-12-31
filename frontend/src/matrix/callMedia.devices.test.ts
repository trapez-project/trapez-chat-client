import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LivekitCallMedia } from './callMedia'

/**
 * The microphone and the camera chosen on this device last time, against a
 * stand-in for LiveKit's room.
 *
 * What matters is an order a browser test cannot see: that the remembered
 * microphone is set before any microphone is opened, so that the built-in
 * one is not opened first and swapped out a moment later; and that a
 * remembered camera is only noted, never opened, because a call starts with
 * the camera off.
 */

const { FakeRoom, steps, browser } = vi.hoisted(() => {
  /** Everything that happened to devices, in order. */
  const steps: string[] = []
  type Device = { deviceId: string; label: string }
  /** What the browser lists, and what happens once the microphone is allowed. */
  const browser = {
    devices: { audioinput: [] as Device[], videoinput: [] as Device[] },
    onMicrophoneAllowed: null as (() => void) | null,
    failSwitch: null as Error | null,
  }

  class FakeParticipant {
    identity = 'me'
    isMicrophoneEnabled = false
    isSpeaking = false
    isCameraEnabled = false
    isScreenShareEnabled = false
    // Not an encrypted call: nothing here is about encryption.
    trackPublications = new Map()
    isEncrypted = false
    constructor(private room: FakeRoom) {}
    getTrackPublication() {
      return undefined
    }
    async setMicrophoneEnabled(on: boolean) {
      if (on) steps.push(`microphone opened: ${this.room.active.audioinput}`)
      this.isMicrophoneEnabled = on
      browser.onMicrophoneAllowed?.()
    }
    async setCameraEnabled(on: boolean) {
      if (on) steps.push(`camera opened: ${this.room.active.videoinput}`)
      this.isCameraEnabled = on
    }
    /** The blurred camera's way in: opened by us, with the device we name. */
    async createTracks(options: { video: unknown }) {
      steps.push(`camera opened for the blur: ${JSON.stringify(options.video)}`)
      return [{ kind: 'video', setProcessor: async () => {}, stop: () => {} }]
    }
    async publishTrack() {
      this.isCameraEnabled = true
    }
  }

  class FakeRoom {
    static instances: FakeRoom[] = []
    static async getLocalDevices(kind: 'audioinput' | 'videoinput') {
      return browser.devices[kind]
    }
    /** What LiveKit would open for each kind: its own default until told otherwise. */
    active = { audioinput: 'default', videoinput: 'default' }
    remoteParticipants = new Map()
    localParticipant = new FakeParticipant(this)
    canPlaybackAudio = true
    constructor() {
      FakeRoom.instances.push(this)
    }
    on() {
      return this
    }
    async connect() {}
    async disconnect() {}
    async switchActiveDevice(kind: 'audioinput' | 'videoinput', deviceId: string, exact = true) {
      if (browser.failSwitch) throw browser.failSwitch
      steps.push(`${kind} set to ${deviceId}${exact ? ', exactly' : ''}`)
      this.active[kind] = deviceId
      return true
    }
  }

  return { FakeRoom, steps, browser }
})

vi.mock('livekit-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('livekit-client')>()
  return { ...actual, Room: FakeRoom }
})

vi.mock('../utils/backgroundBlur', () => ({
  canBlur: async () => true,
  blurProcessor: async () => ({ name: 'blur' }),
}))

const named = (...ids: string[]) => ids.map((deviceId) => ({ deviceId, label: deviceId }))

beforeEach(() => {
  FakeRoom.instances = []
  steps.length = 0
  browser.devices = { audioinput: named('default', 'laptop'), videoinput: named('built-in') }
  browser.onMicrophoneAllowed = null
  browser.failSwitch = null
})

describe('the devices chosen on this device last time', () => {
  it('open the remembered microphone, and no other, when it is plugged in', async () => {
    browser.devices.audioinput = named('default', 'laptop', 'headset')
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: 'headset', cameraId: null })

    await media.connect('wss://sfu.example.org', 'token')

    // Insisted on: asked for less firmly, Chromium opens its own default and
    // the picker would name a microphone that is not the one in use.
    expect(steps).toEqual(['audioinput set to headset, exactly', 'microphone opened: headset'])
    // The picker shows it as the one in use.
    expect(media.getState().microphoneId).toBe('headset')
  })

  it('leave the browser\'s default when the remembered one is unplugged, and are not forgotten', async () => {
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: 'headset', cameraId: null })

    await media.connect('wss://sfu.example.org', 'token')
    expect(steps).toEqual(['microphone opened: default'])
    expect(media.getState().microphoneId).toBeNull()
    await media.disconnect()

    // Plugged in again before the next call.
    steps.length = 0
    browser.devices.audioinput = named('default', 'laptop', 'headset')
    await media.connect('wss://sfu.example.org', 'token')
    expect(steps).toEqual(['audioinput set to headset, exactly', 'microphone opened: headset'])
  })

  it('note the remembered camera without opening it: a call still starts with the camera off', async () => {
    browser.devices.videoinput = named('built-in', 'usb-camera')
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: null, cameraId: 'usb-camera' })

    await media.connect('wss://sfu.example.org', 'token')

    expect(steps.filter((step) => step.startsWith('camera'))).toEqual([])
    expect(media.getState()).toMatchObject({ cameraOn: false, cameraId: 'usb-camera' })

    // Turned on, it is the remembered camera that opens.
    await media.setCameraEnabled(true)
    expect(steps).toContain('camera opened: usb-camera')
  })

  it('catch up once the browser hands out its devices, which Safari does only after the microphone is allowed', async () => {
    // Before anything is allowed, Safari lists entries with no id at all.
    browser.devices.audioinput = [{ deviceId: '', label: '' }]
    browser.onMicrophoneAllowed = () => {
      browser.devices.audioinput = named('default', 'headset')
    }
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: 'headset', cameraId: null })

    await media.connect('wss://sfu.example.org', 'token')

    expect(steps).toEqual(['microphone opened: default', 'audioinput set to headset, exactly'])
    expect(media.getState().microphoneId).toBe('headset')
  })

  it('give way to the default camera when the remembered one is unplugged before the camera is turned on', async () => {
    browser.devices.videoinput = named('built-in', 'usb-camera')
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: null, cameraId: 'usb-camera' })
    await media.connect('wss://sfu.example.org', 'token')
    expect(media.getState().cameraId).toBe('usb-camera')

    // Unplugged during the call. Opened exactly as noted, it would fail, and
    // the call would say there is no camera while there is one.
    browser.devices.videoinput = named('built-in')
    steps.length = 0
    await media.setCameraEnabled(true)

    expect(steps).toEqual(['videoinput set to default', 'camera opened: default'])
    expect(media.getState()).toMatchObject({ cameraOn: true, cameraId: null })
  })

  it('take up a remembered camera plugged in during the call, when the camera is turned on', async () => {
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: null, cameraId: 'usb-camera' })
    await media.connect('wss://sfu.example.org', 'token')
    expect(media.getState().cameraId).toBeNull()

    browser.devices.videoinput = named('built-in', 'usb-camera')
    steps.length = 0
    await media.setCameraEnabled(true)

    expect(steps).toEqual(['videoinput set to usb-camera, exactly', 'camera opened: usb-camera'])
  })

  it('open the remembered camera for the blur too, exactly', async () => {
    browser.devices.videoinput = named('built-in', 'usb-camera')
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: null, cameraId: 'usb-camera' })
    await media.setBlur(true)
    await media.connect('wss://sfu.example.org', 'token')

    await media.setCameraEnabled(true)

    expect(steps).toContain('camera opened for the blur: {"deviceId":{"exact":"usb-camera"}}')
  })

  it('leave the call on the browser\'s default when switching fails', async () => {
    browser.devices.audioinput = named('default', 'headset')
    browser.failSwitch = new Error('NotReadableError')
    const media = new LivekitCallMedia()
    media.preferDevices({ microphoneId: 'headset', cameraId: null })

    await media.connect('wss://sfu.example.org', 'token')

    expect(steps).toEqual(['microphone opened: default'])
    expect(media.getState()).toMatchObject({ muted: false, microphoneId: null })
  })

  it('change nothing when nothing is remembered', async () => {
    const media = new LivekitCallMedia()
    await media.connect('wss://sfu.example.org', 'token')
    expect(steps).toEqual(['microphone opened: default'])
    expect(media.getState()).toMatchObject({ microphoneId: null, cameraId: null })
  })
})

describe('Default, chosen in the picker', () => {
  it('asks for the browser\'s default, not for a device with no id, which every browser refuses', async () => {
    browser.devices.audioinput = named('default', 'headset')
    const media = new LivekitCallMedia()
    await media.connect('wss://sfu.example.org', 'token')
    await media.selectMicrophone('headset')
    steps.length = 0

    await media.selectMicrophone('')
    await media.selectCamera('')

    expect(steps).toEqual(['audioinput set to default', 'videoinput set to default'])
    expect(media.getState()).toMatchObject({ microphoneId: '', cameraId: '' })
  })
})
