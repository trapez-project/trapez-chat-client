import {
  IDLE_STATE,
  type CallMedia,
  type CallMediaState,
  type VideoSource,
} from '../matrix/callMedia'
import { CallError, type CallKeySource, type MediaPresence } from '../matrix/rtc'
import { NOTHING_REMEMBERED, type RememberedDevices } from '../utils/callDevices'

/** A person doing nothing in particular, with whatever the test cares about. */
export function mediaPresence(overrides: Partial<MediaPresence> = {}): MediaPresence {
  return { muted: false, encrypted: true, speaking: false, camera: false, sharing: false, ...overrides }
}

/**
 * A media connection that answers without a microphone or a socket.
 *
 * The call hook and the call interface both have to be testable, and neither
 * of them should need a sound card to be. This stands in for
 * `LivekitCallMedia`, remembers what it was asked to do, and lets a test
 * push state in as if the media server had said something.
 */
export class FakeCallMedia implements CallMedia {
  private state: CallMediaState = IDLE_STATE
  private listeners = new Set<() => void>()

  /** What the test can check afterwards. */
  readonly connects: { url: string; token: string; keys?: CallKeySource }[] = []
  disconnects = 0
  startAudioCalls = 0
  container: HTMLElement | null = null
  /** Set to make every `connect` fail, as a server that refuses would. */
  failConnect: Error | null = null
  /** Failures for the next connects, one each, used before `failConnect`. */
  failNextConnects: Error[] = []
  /** Set to make switching the camera on fail, as a machine without one does. */
  failCamera: Error | null = null
  /** Set to answer the browser's picker with "no", as a person may. */
  declineScreenShare = false
  /** Set to make sharing the screen fail outright. */
  failScreenShare: Error | null = null
  /** Set to make the blur fail to start, as a browser without WebGL would. */
  failBlur: Error | null = null
  /** Set to make choosing a microphone or a camera fail, as one that is busy elsewhere does. */
  failSelectDevice: Error | null = null
  /** What `preferDevices` was last told: the devices chosen on this device before. */
  preferred: RememberedDevices = NOTHING_REMEMBERED
  /** Every `setBlur` call, in order. */
  readonly blurCalls: boolean[] = []
  /** What each `<video>` was told to draw, as `source:identity`. */
  readonly videoAttached = new Map<HTMLVideoElement, string>()

  getState(): CallMediaState {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Pushes state in, as the media server would. */
  emit(changes: Partial<CallMediaState>): void {
    this.state = { ...this.state, ...changes }
    for (const listener of this.listeners) listener()
  }

  /**
   * Says that somebody is in the call, and what they are doing.
   *
   * Takes only the part that the test cares about: a call where everything
   * else is at rest is what almost every test wants, and spelling the rest
   * out means every test has to be edited the next time somebody can do
   * something new in a call.
   */
  sees(identity: string, presence: Partial<MediaPresence>): void {
    this.emit({
      people: new Map([...this.state.people, [identity, mediaPresence(presence)]]),
    })
  }

  /** Set to play a browser that cannot encrypt a call. */
  encryptionUnsupported = false

  canEncrypt(): boolean {
    return !this.encryptionUnsupported
  }

  async connect(url: string, token: string, keys?: CallKeySource): Promise<void> {
    this.connects.push({ url, token, keys })
    this.emit({ encrypted: keys !== undefined })
    const failure = this.failNextConnects.shift() ?? this.failConnect
    if (failure !== null) {
      this.emit({ status: 'failed' })
      throw failure
    }
    this.emit({ status: 'connected' })
  }

  async disconnect(): Promise<void> {
    this.disconnects += 1
    this.emit(IDLE_STATE)
  }

  async setMuted(muted: boolean): Promise<void> {
    this.emit({ muted })
  }

  async selectMicrophone(deviceId: string): Promise<void> {
    if (this.failSelectDevice !== null) throw this.failSelectDevice
    this.emit({ microphoneId: deviceId })
  }

  async setCameraEnabled(on: boolean): Promise<void> {
    if (this.failCamera !== null) {
      const failure = this.failCamera
      this.emit({ cameraOn: false })
      throw failure
    }
    this.emit({ cameraOn: on })
  }

  async selectCamera(deviceId: string): Promise<void> {
    if (this.failSelectDevice !== null) throw this.failSelectDevice
    this.emit({ cameraId: deviceId })
  }

  preferDevices(devices: RememberedDevices): void {
    this.preferred = devices
  }

  forbidBlur(): void {
    this.forbidden = true
    this.emit({ blurAvailable: false, blurred: false, blurTooSlow: true })
  }

  /** Whether `forbidBlur` was called, and not taken back since. */
  forbidden = false

  allowBlur(): void {
    this.forbidden = false
    this.emit({ blurAvailable: true, blurTooSlow: false })
  }

  async setBlur(on: boolean): Promise<void> {
    this.blurCalls.push(on)
    if (on && this.forbidden) throw new CallError('blur-too-slow')
    if (on && this.failBlur !== null) {
      const failure = this.failBlur
      this.emit({ blurred: false })
      throw failure
    }
    this.emit({ blurred: on })
  }

  async setScreenShareEnabled(on: boolean): Promise<boolean> {
    if (this.declineScreenShare) {
      this.emit({ sharingScreen: false })
      return false
    }
    if (this.failScreenShare !== null) {
      const failure = this.failScreenShare
      this.emit({ sharingScreen: false })
      throw failure
    }
    this.emit({ sharingScreen: on })
    return on
  }

  attachVideo(identity: string, source: VideoSource, element: HTMLVideoElement): () => void {
    this.videoAttached.set(element, `${source}:${identity}`)
    return () => {
      this.videoAttached.delete(element)
    }
  }

  async startAudio(): Promise<void> {
    this.startAudioCalls += 1
    this.emit({ audioBlocked: false })
  }

  setAudioContainer(container: HTMLElement | null): void {
    this.container = container
  }
}
