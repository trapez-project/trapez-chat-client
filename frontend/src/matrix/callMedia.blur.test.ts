import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Track } from 'livekit-client'
import { LivekitCallMedia } from './callMedia'
import { CallError } from './rtc'

/**
 * Blurring the camera, against a stand-in for LiveKit's room.
 *
 * What matters here is an order, and a browser test cannot see it: whether
 * a picture went out before the blur was on it. A person who turns the blur
 * on before the camera does so because the room behind them is nobody's
 * business, and one unblurred frame breaks that.
 */

const { FakeRoom, steps, blur } = vi.hoisted(() => {
  /** Everything that happened to cameras, in order. */
  const steps: string[] = []
  const blur = {
    fail: null as Error | null,
    made: 0,
    available: true,
    /** What the last processor would call on finding this machine too slow. */
    onSlow: null as (() => void) | null,
  }

  class FakeCamera {
    kind = 'video'
    source = 'camera'
    processor: unknown = null
    stopped = false
    async setProcessor(processor: unknown) {
      if (blur.fail) throw blur.fail
      steps.push('blur on')
      this.processor = processor
    }
    async stopProcessor() {
      steps.push('blur off')
      this.processor = null
    }
    stop() {
      steps.push('camera stopped')
      this.stopped = true
    }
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
    camera: FakeCamera | null = null
    cameraMuted = false
    getTrackPublication(source: string) {
      if (source !== 'camera' || this.camera === null) return undefined
      return { isMuted: this.cameraMuted, track: this.camera }
    }
    async setMicrophoneEnabled(on: boolean) {
      this.isMicrophoneEnabled = on
    }
    /** LiveKit's own: a new camera, unblurred, or the muted one unmuted. */
    async setCameraEnabled(on: boolean) {
      if (on && this.camera === null) {
        this.camera = new FakeCamera()
        steps.push('camera published')
      } else if (this.camera !== null) {
        steps.push(on ? 'camera unmuted' : 'camera muted')
      }
      this.cameraMuted = !on
      this.isCameraEnabled = on
    }
    async createTracks() {
      steps.push('camera opened')
      return [new FakeCamera()]
    }
    async publishTrack(track: FakeCamera) {
      steps.push('camera published')
      this.camera = track
      this.cameraMuted = false
      this.isCameraEnabled = true
    }
    async unpublishTrack(track: FakeCamera, stop: boolean) {
      steps.push('camera unpublished')
      if (stop) track.stop()
      this.camera = null
      this.isCameraEnabled = false
    }
  }

  class FakeRoom {
    static instances: FakeRoom[] = []
    static async getLocalDevices() {
      return []
    }
    remoteParticipants = new Map()
    localParticipant = new FakeParticipant()
    canPlaybackAudio = true
    constructor() {
      FakeRoom.instances.push(this)
    }
    on() {
      return this
    }
    async connect() {}
    async disconnect() {}
  }

  return { FakeRoom, steps, blur }
})

vi.mock('livekit-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('livekit-client')>()
  return { ...actual, Room: FakeRoom }
})

vi.mock('../utils/backgroundBlur', () => ({
  canBlur: async () => blur.available,
  blurProcessor: async (onSlow: () => void) => {
    blur.made += 1
    blur.onSlow = onSlow
    return { name: 'blur' }
  },
}))

async function inACall() {
  const media = new LivekitCallMedia()
  await media.connect('wss://sfu.example.org', 'token')
  steps.length = 0
  return { media, me: FakeRoom.instances[FakeRoom.instances.length - 1].localParticipant }
}

beforeEach(() => {
  FakeRoom.instances = []
  steps.length = 0
  blur.fail = null
  blur.made = 0
  blur.available = true
  blur.onSlow = null
})

describe('a camera turned on with the blur already chosen', () => {
  it('is published only once the blur is on it', async () => {
    const { media } = await inACall()
    await media.setBlur(true)
    await media.setCameraEnabled(true)

    expect(steps).toEqual(['camera opened', 'blur on', 'camera published'])
    expect(media.getState()).toMatchObject({ cameraOn: true, blurred: true, blurStarting: false })
  })

  it('is never published when the blur cannot start, and says it was the blur', async () => {
    const { media } = await inACall()
    await media.setBlur(true)
    blur.fail = new Error('no WebGL')

    const failure = await media.setCameraEnabled(true).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(CallError)
    expect((failure as CallError).problem).toBe('no-blur')
    expect(steps).toEqual(['camera opened', 'camera stopped'])
    expect(media.getState()).toMatchObject({ cameraOn: false, blurred: false, blurStarting: false })
  })

  it('stays off once on a machine that cannot blur, and then shows the camera as it is', async () => {
    // A wish kept on this device from a day it had a graphics card.
    blur.available = false
    const media = new LivekitCallMedia()
    await media.setBlur(true)
    await media.connect('wss://sfu.example.org', 'token')
    steps.length = 0

    await expect(media.setCameraEnabled(true)).rejects.toMatchObject({ problem: 'no-blur' })
    expect(steps).toEqual([])
    expect(media.getState()).toMatchObject({ cameraOn: false, blurred: false, blurAvailable: false })

    await media.setCameraEnabled(true)
    expect(steps).toEqual(['camera published'])
  })

  it('keeps the choice from before the call', async () => {
    const media = new LivekitCallMedia()
    await media.setBlur(true)
    await media.connect('wss://sfu.example.org', 'token')
    expect(media.getState().blurred).toBe(true)
    steps.length = 0
    await media.setCameraEnabled(true)
    expect(steps).toEqual(['camera opened', 'blur on', 'camera published'])
  })
})

describe('the blur changed while the camera is off', () => {
  it('drops the muted camera, so the next one starts blurred rather than restarting bare', async () => {
    const { media, me } = await inACall()
    await media.setCameraEnabled(true)
    await media.setCameraEnabled(false)
    expect(me.cameraMuted).toBe(true)
    steps.length = 0

    await media.setBlur(true)
    await media.setCameraEnabled(true)

    expect(steps).toEqual(['camera unpublished', 'camera stopped', 'camera opened', 'blur on', 'camera published'])
  })
})

describe('the blur changed while the camera is on', () => {
  it('goes on and comes off the running camera', async () => {
    const { media } = await inACall()
    await media.setCameraEnabled(true)
    steps.length = 0

    await media.setBlur(true)
    expect(media.getState().blurred).toBe(true)
    await media.setBlur(false)
    expect(media.getState().blurred).toBe(false)

    expect(steps).toEqual(['blur on', 'blur off'])
  })

  it('leaves the camera as it was when the blur cannot start, and forgets the wish', async () => {
    const { media } = await inACall()
    await media.setCameraEnabled(true)
    steps.length = 0
    blur.fail = new Error('no WebGL')

    await expect(media.setBlur(true)).rejects.toMatchObject({ problem: 'no-blur' })

    expect(media.getState()).toMatchObject({ cameraOn: true, blurred: false, blurStarting: false })
    expect(steps).toEqual([])
  })
})

describe('a machine too slow to blur', () => {
  it('turns the blurred camera off rather than sending it bare, and stops offering the blur', async () => {
    const { media, me } = await inACall()
    await media.setBlur(true)
    await media.setCameraEnabled(true)
    steps.length = 0

    blur.onSlow?.()

    await vi.waitFor(() => expect(media.getState().cameraOn).toBe(false))
    expect(steps).toEqual(['camera unpublished', 'camera stopped'])
    expect(me.camera).toBeNull()
    expect(media.getState()).toMatchObject({ blurred: false, blurAvailable: false, blurTooSlow: true })
  })

  it('then shows the camera as it is, and refuses the blur', async () => {
    const { media } = await inACall()
    await media.setBlur(true)
    await media.setCameraEnabled(true)
    blur.onSlow?.()
    await vi.waitFor(() => expect(media.getState().cameraOn).toBe(false))
    steps.length = 0

    await expect(media.setBlur(true)).rejects.toMatchObject({ problem: 'blur-too-slow' })
    await media.setCameraEnabled(true)
    expect(steps).toEqual(['camera published'])
    expect(media.getState().blurred).toBe(false)
  })

  it('is not offered the blur in the next call either', async () => {
    const media = new LivekitCallMedia()
    media.forbidBlur()
    await media.connect('wss://sfu.example.org', 'token')
    await media.disconnect()
    await media.connect('wss://sfu.example.org', 'token')

    // The check that would say yes is not even asked.
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(media.getState()).toMatchObject({ blurAvailable: false, blurTooSlow: true })
  })

  it('can be taken back, and then the browser is asked again', async () => {
    const { media } = await inACall()
    media.forbidBlur()
    expect(media.getState()).toMatchObject({ blurAvailable: false, blurTooSlow: true })

    media.allowBlur()

    await vi.waitFor(() => expect(media.getState()).toMatchObject({ blurAvailable: true, blurTooSlow: false }))
    await media.setBlur(true)
    expect(media.getState().blurred).toBe(true)
  })
})

it('says the browser can blur once the call is up', async () => {
  const { media } = await inACall()
  await vi.waitFor(() => expect(media.getState().blurAvailable).toBe(true))
  // The kind the room's own track has, so the helper that finds it is honest.
  expect(Track.Kind.Video).toBe('video')
})
