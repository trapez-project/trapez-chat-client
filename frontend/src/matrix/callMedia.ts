import {
  BaseKeyProvider,
  ConnectionError,
  ConnectionErrorReason,
  ConnectionState,
  Room as LivekitRoom,
  RoomEvent,
  createKeyMaterialFromBuffer,
  isE2EESupported,
  Track,
  type LocalTrack,
  type LocalVideoTrack,
  type RemoteTrack,
  type RemoteTrackPublication,
  type RemoteParticipant,
  type Participant,
} from 'livekit-client'
import { blurProcessor, canBlur } from '../utils/backgroundBlur'
import { NOTHING_REMEMBERED, switchToRemembered, type RememberedDevices } from '../utils/callDevices'
import { CallError, type CallKeySource, type CallProblem, type MediaPresence } from './rtc'

/**
 * Whether a join was turned away because the media server had just closed the
 * call's room.
 *
 * The token service opens a call's room when it hands out a pass, and the
 * media server closes the room once it has been empty for its departure
 * timeout (twenty seconds by default). A join that lands in that second — "we
 * got cut off, call me again" is about that long — carries a pass for a room
 * that has just gone, and the server says exactly that: 404, *requested room
 * does not exist*. Asking the token service again opens the room afresh.
 */
export function roomHadJustClosed(error: unknown): boolean {
  const cause = error instanceof CallError ? error.cause : error
  return (
    cause instanceof ConnectionError &&
    cause.status === 404 &&
    cause.message.includes('requested room does not exist')
  )
}

/**
 * What a failed connection to the media server comes to for the person.
 *
 * Only a server that gave no answer "could not be reached". One that answered
 * and said no — a pass it would not take, a room that had gone, a version that
 * does not speak this protocol — was reachable, and calling it unreachable
 * sends whoever reads the message to the network and the firewall for nothing.
 */
export function connectProblem(cause: unknown): CallProblem {
  if (!(cause instanceof ConnectionError)) return 'connection'
  switch (cause.reason) {
    case ConnectionErrorReason.NotAllowed:
    case ConnectionErrorReason.ServiceNotFound:
      return 'media-refused'
    default:
      return 'connection'
  }
}

/**
 * The audio half of a call: the connection to the media server.
 *
 * Everything here needs a browser — a microphone, a peer connection, an
 * `<audio>` element. `rtc.ts` is the half that does not, and the two meet in
 * `useCall`. Keeping them apart is what lets the Matrix side be tested
 * without a sound card.
 *
 * The interface exists so that the call hook and the call interface can be
 * tested against something that answers without opening a socket. See
 * `src/test/fakeCallMedia.ts`.
 */

export type CallStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed'

/** Which of somebody's two possible pictures is meant. */
export type VideoSource = 'camera' | 'screen'

/** A microphone or a camera the person can pick. */
export interface DeviceChoice {
  deviceId: string
  label: string
}

export interface CallMediaState {
  status: CallStatus
  /** Whether our own microphone is off. */
  muted: boolean
  /**
   * What the media server sees of each participant, by the identity the
   * homeserver derived for them. `rtc.ts` joins this to the Matrix side.
   */
  people: ReadonlyMap<string, MediaPresence>
  microphones: readonly DeviceChoice[]
  /** The microphone in use, or `null` while the browser's default is. */
  microphoneId: string | null
  /** Whether our own camera is on and sending. */
  cameraOn: boolean
  /** Whether we are showing our screen. */
  sharingScreen: boolean
  cameras: readonly DeviceChoice[]
  /** The camera in use, or `null` while the browser's default is. */
  cameraId: string | null
  /** This browser can blur the background of our camera. Known once a call is up. */
  blurAvailable: boolean
  /**
   * Our camera's background is blurred: a fact while the camera is on, and
   * while it is off a promise that it will start blurred.
   */
  blurred: boolean
  /** The blur is being set up: its files loading, its first frame not yet drawn. */
  blurStarting: boolean
  /**
   * This machine was found too slow to blur: frames held the page for a
   * quarter of a second and more. Not offered again, and the camera that
   * was blurred was turned off rather than shown without it.
   */
  blurTooSlow: boolean
  /**
   * The browser is refusing to play sound until the person asks it to.
   *
   * Joining a call is a button press, which is normally enough for a browser
   * to allow playback. It is not always — Safari in particular — and a call
   * where nobody can hear anything and nothing says why is the worst
   * possible failure, so the interface is told and can offer the button.
   */
  audioBlocked: boolean
  /**
   * The call is end-to-end encrypted: what we send is encrypted with our own
   * key, and what arrives is opened with the sender's. Each person's media
   * says whether it actually is, in `people`.
   */
  encrypted: boolean
}

export interface CallMedia {
  getState(): CallMediaState
  /** Tells the caller when `getState` would answer differently. */
  subscribe(listener: () => void): () => void
  /**
   * Joins the media server. With `keys`, the call is end-to-end encrypted:
   * nothing goes out unencrypted, and nothing is played that the keys do
   * not open.
   */
  connect(url: string, token: string, keys?: CallKeySource): Promise<void>
  /** Whether this browser can encrypt a call end to end. */
  canEncrypt(): boolean
  disconnect(): Promise<void>
  setMuted(muted: boolean): Promise<void>
  selectMicrophone(deviceId: string): Promise<void>
  setCameraEnabled(on: boolean): Promise<void>
  /**
   * Starts or stops showing our screen.
   *
   * Returns whether it is on afterwards, because turning it on is a question
   * the browser asks the person, and "no" is an ordinary answer rather than
   * a failure.
   */
  setScreenShareEnabled(on: boolean): Promise<boolean>
  selectCamera(deviceId: string): Promise<void>
  /**
   * The microphone and the camera chosen on this device last time, used again
   * where they are plugged in. Only a preference: one that is missing leaves
   * the browser's default, and nothing is turned on for it. A device chosen
   * in the call outranks it.
   *
   * May be called outside a call; it is kept for the next one.
   */
  preferDevices(devices: RememberedDevices): void
  /**
   * Blurs the background of our camera, or stops.
   *
   * With the camera off this records the wish, and the camera then starts
   * blurred: it is published only once the blur is in place, so nobody
   * receives an unblurred frame. If the blur cannot start, the camera stays
   * off. With the camera on, the picture changes where it is.
   *
   * May be called outside a call; the wish is kept for the next one.
   */
  setBlur(on: boolean): Promise<void>
  /** This device was found too slow to blur before: do not offer it, nor use it. */
  forbidBlur(): void
  /**
   * Takes back `forbidBlur`, for a machine that may have changed — a new
   * graphics driver, another dock. Asks again whether this browser can blur.
   */
  allowBlur(): void
  /**
   * Draws somebody's camera into this element for as long as it is wanted.
   *
   * Imperative, and deliberately so. A video track is a browser object, and
   * handing one out through state would drag it through `rtc.ts`, which has
   * to run in Node. The caller gets a function that takes the picture away
   * again, which is exactly what a React effect wants to return.
   *
   * It is safe to call before the track exists: the element is remembered and
   * filled when the picture arrives.
   */
  attachVideo(identity: string, source: VideoSource, element: HTMLVideoElement): () => void
  /** Lets sound through after the browser blocked it. Needs a user action. */
  startAudio(): Promise<void>
  /** Where the `<audio>` elements of the other people are put. */
  setAudioContainer(container: HTMLElement | null): void
}

export const IDLE_STATE: CallMediaState = {
  status: 'idle',
  muted: false,
  people: new Map(),
  microphones: [],
  microphoneId: null,
  cameraOn: false,
  sharingScreen: false,
  cameras: [],
  cameraId: null,
  blurAvailable: false,
  blurred: false,
  blurStarting: false,
  blurTooSlow: false,
  audioBlocked: false,
  encrypted: false,
}

/** Our camera's track, if there is one, whether it is sending or not. */
function cameraTrack(room: LivekitRoom): LocalVideoTrack | null {
  const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track
  return track?.kind === Track.Kind.Video ? (track as LocalVideoTrack) : null
}

/** How a LiveKit connection state reads in the interface. */
export function statusOf(state: ConnectionState): CallStatus {
  switch (state) {
    case ConnectionState.Connecting:
      return 'connecting'
    case ConnectionState.Connected:
      return 'connected'
    case ConnectionState.Reconnecting:
    case ConnectionState.SignalReconnecting:
      return 'reconnecting'
    case ConnectionState.Disconnected:
      return 'idle'
  }
}

/**
 * The devices of one kind, named so that a person can choose between them.
 *
 * Not being able to list them does not stop a call: the one in use is
 * whichever the browser picked, and that still works. So a failure here is an
 * empty list and no picker, not an error.
 *
 * Listing never asks for permission. LiveKit does, by default: when the
 * browser hands out devices without names, it opens the device for a moment
 * to get them. For the cameras that meant every call opened the camera as it
 * connected, a voice call too. Safari asked for the camera at the start of
 * every call, and Chrome, where the camera had never been allowed, asked for
 * it and lit the camera's lamp for a call that was only ever going to be
 * heard. The names come once a device is actually used: turning the camera
 * on lists them again.
 */
async function listDevices(
  kind: 'audioinput' | 'videoinput',
  fallbackName: string,
): Promise<DeviceChoice[]> {
  try {
    return choicesFrom(await LivekitRoom.getLocalDevices(kind, false), fallbackName)
  } catch {
    return []
  }
}

/**
 * What the browser listed, as a person can choose from it.
 *
 * Before permission is granted the browser hands out empty labels. A list of
 * blanks helps nobody; they are numbered instead. Safari goes further and
 * hands out entries with no id at all, which name nothing that could be
 * chosen, and those are left out.
 */
export function choicesFrom(
  devices: Pick<MediaDeviceInfo, 'deviceId' | 'label'>[],
  fallbackName: string,
): DeviceChoice[] {
  return devices
    .filter((device) => device.deviceId !== '')
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label === '' ? `${fallbackName} ${index + 1}` : device.label,
    }))
}

/**
 * Asks LiveKit for a device; `''` is the picker's *Default*.
 *
 * A device is insisted on, as LiveKit does by default. Asked for less firmly,
 * Chromium treats it as a suggestion and may open its own default instead,
 * and the picker would then name a device that is not the one in use.
 *
 * The default cannot be asked for that way: an empty id insisted on matches no
 * device, and the browser refuses it outright, so choosing *Default* used to
 * fail. It is asked for as LiveKit asks for it when nobody has chosen: by the
 * name Chromium gives its default, not insisted on, which the other browsers
 * take as no wish at all.
 */
function switchTo(room: LivekitRoom, kind: 'audioinput' | 'videoinput', deviceId: string): Promise<boolean> {
  return deviceId === '' ? room.switchActiveDevice(kind, 'default', false) : room.switchActiveDevice(kind, deviceId)
}

/**
 * Whether the person closed the browser's picker instead of choosing.
 *
 * Browsers disagree about which of the two names they use, and neither is
 * reliably a `DOMException`, so this looks at the name and nothing else.
 */
function wasDeclined(cause: unknown): boolean {
  const name = (cause as { name?: unknown })?.name
  return name === 'NotAllowedError' || name === 'AbortError'
}

/** One of a participant's pictures, if there is one to draw right now. */
function trackOf(room: LivekitRoom, identity: string, source: VideoSource): Track | undefined {
  const participant =
    room.localParticipant.identity === identity
      ? room.localParticipant
      : [...room.remoteParticipants.values()].find((one) => one.identity === identity)
  const publication = participant?.getTrackPublication(
    source === 'camera' ? Track.Source.Camera : Track.Source.ScreenShare,
  )
  // A publication exists from the moment somebody announces a camera, which
  // is before the picture arrives and still after they switch it off.
  if (publication?.isMuted !== false) return undefined
  return publication.track
}

/** The real thing: a LiveKit room, wrapped so the rest of the client sees it as state. */
/**
 * Hands the keys the Matrix SDK delivers to LiveKit's encryption.
 *
 * One key per person and not one for the call: each encrypts with a key of
 * their own, which the SDK replaces when somebody leaves, so somebody who has
 * left cannot open what is said after. Hence no shared key, no ratcheting of
 * LiveKit's own (the SDK decides when a key changes), and room for every key
 * index the SDK can use.
 */
class MatrixKeyProvider extends BaseKeyProvider {
  constructor() {
    super({ sharedKey: false, ratchetWindowSize: 0, keyringSize: 256 })
  }

  async setParticipantKey(key: Uint8Array<ArrayBuffer>, index: number, identity: string): Promise<void> {
    // LiveKit wants the bytes on their own, not a view that may sit in a
    // larger buffer.
    const bytes = key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength)
    this.onSetEncryptionKey(await createKeyMaterialFromBuffer(bytes), identity, index)
  }
}

export class LivekitCallMedia implements CallMedia {
  private room: LivekitRoom | null = null
  /** Stops following the keys of an encrypted call. */
  private stopKeys: (() => void) | null = null
  private state: CallMediaState = IDLE_STATE
  private listeners = new Set<() => void>()
  private container: HTMLElement | null = null
  /** The elements we created, so that detaching takes exactly them away. */
  private attached = new Map<RemoteTrack, HTMLMediaElement[]>()
  /** Where each `<video>` wants its picture from. Filled by `attachVideo`. */
  private videoTargets = new Map<HTMLVideoElement, { identity: string; source: VideoSource }>()
  /** What is currently drawn into each of them, so a change can be undone. */
  private videoAttached = new Map<HTMLVideoElement, Track>()
  /** Whether the camera is to be blurred. Outlives a call, as the person's choice. */
  private blurWanted = false
  /** Whether this browser can blur, asked once per call as it connects. */
  private blurCheck: Promise<boolean> = Promise.resolve(false)
  /** Found too slow to blur; for good, as far as this object is concerned. */
  private blurTooSlow = false
  /** The devices chosen on this device before. See `preferDevices`. */
  private preferred: RememberedDevices = NOTHING_REMEMBERED

  getState(): CallMediaState {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private update(changes: Partial<CallMediaState>): void {
    this.state = { ...this.state, ...changes }
    for (const listener of this.listeners) listener()
  }

  setAudioContainer(container: HTMLElement | null): void {
    if (container === this.container) return
    this.container = container
    if (container === null) return
    // The container can arrive after the tracks did — React renders when it
    // is ready, not when the network is. Anything already attached moves.
    for (const elements of this.attached.values()) {
      for (const element of elements) container.append(element)
    }
  }

  canEncrypt(): boolean {
    return isE2EESupported()
  }

  async connect(url: string, token: string, keys?: CallKeySource): Promise<void> {
    if (this.room !== null) await this.disconnect()

    // The encryption itself runs in a worker of LiveKit's, which encrypts
    // each frame on its way out and opens each on its way in. It is bundled
    // with the client and served by the same server: nothing is loaded from
    // anywhere else, and the page's policy allows workers from itself only.
    // Loaded here, so that a call in a channel without encryption never
    // fetches it.
    const keyProvider = keys === undefined ? null : new MatrixKeyProvider()
    const encryption =
      keyProvider === null
        ? undefined
        : { keyProvider, worker: new (await import('livekit-client/e2ee-worker?worker')).default() }

    const room = new LivekitRoom({
      // In an encrypted channel the call is encrypted too, and not on
      // request: it is what the channel promises.
      encryption,
      // Both exist for video and cost nothing in a call that has none.
      // `adaptiveStream` asks the server only for the resolution an element
      // is actually showing, so a face in a 160-pixel tile is not sent as
      // 720p; `dynacast` stops sending a layer nobody is looking at. Without
      // them a call with eight cameras saturates a domestic line.
      adaptiveStream: true,
      dynacast: true,
    })
    this.room = room
    this.update({ ...this.restingState(), status: 'connecting', encrypted: keyProvider !== null })

    if (keyProvider !== null && keys !== undefined) {
      // Our own key arrives here too, under our own name, and LiveKit uses
      // it to encrypt what we send.
      this.stopKeys = keys.follow((key, index, identity) => {
        void keyProvider.setParticipantKey(key, index, identity)
      })
      // Before connecting, so that the microphone is encrypted from its
      // first frame. Turned on after, the first moments of a call would go
      // out in the clear.
      try {
        await room.setE2EEEnabled(true)
      } catch (cause) {
        // Nothing has been sent yet. Leaving is the only way to keep it so.
        await this.disconnect()
        throw new CallError('cannot-encrypt', { cause })
      }
    }

    room
      .on(RoomEvent.ConnectionStateChanged, (state) => {
        this.update({ status: statusOf(state) })
        this.refreshPeople()
      })
      .on(RoomEvent.ParticipantConnected, () => this.refreshPeople())
      .on(RoomEvent.ParticipantDisconnected, () => this.refreshPeople())
      .on(RoomEvent.ActiveSpeakersChanged, () => this.refreshPeople())
      .on(RoomEvent.TrackMuted, () => this.refreshPeople())
      .on(RoomEvent.TrackUnmuted, () => this.refreshPeople())
      .on(RoomEvent.LocalTrackPublished, () => this.refreshPeople())
      .on(RoomEvent.LocalTrackUnpublished, () => this.refreshPeople())
      .on(RoomEvent.TrackSubscribed, this.onTrackSubscribed)
      .on(RoomEvent.TrackUnsubscribed, this.onTrackUnsubscribed)
      .on(RoomEvent.TrackPublished, () => this.refreshPeople())
      .on(RoomEvent.TrackUnpublished, () => this.refreshPeople())
      .on(RoomEvent.ParticipantEncryptionStatusChanged, () => this.refreshPeople())
      .on(RoomEvent.EncryptionError, (error, participant) => {
        // Usually a key that has not arrived yet: frames that cannot be
        // opened are dropped, never played, and the key follows within a
        // second or two. Kept in the console for whoever has to find out
        // why somebody stays silent.
        console.warn('Call encryption:', participant?.identity ?? 'own media', error)
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => {
        this.update({ audioBlocked: !room.canPlaybackAudio })
      })
      .on(RoomEvent.MediaDevicesChanged, () => {
        void this.refreshDevices()
      })
      .on(RoomEvent.Disconnected, () => {
        this.update({ status: 'idle', people: new Map() })
      })

    try {
      await room.connect(url, token)
    } catch (cause) {
      this.update({ status: 'failed' })
      await this.disconnect()
      throw new CallError(connectProblem(cause), { cause })
    }

    // Loads the blur's own code, not MediaPipe's: that comes when it is used.
    // Asked here, before anybody can reach for the camera, so that a machine
    // that cannot blur well is never offered the switch mid-call.
    this.blurCheck = this.blurTooSlow ? Promise.resolve(false) : canBlur()
    void this.blurCheck.then((available) => {
      if (this.room === room && !this.blurTooSlow) this.update({ blurAvailable: available })
    })

    // The microphone and the camera chosen here last time, where they are
    // plugged in. Set before the microphone is opened, so that it is the only
    // one opened; the camera's is only noted, for when it is turned on.
    await this.useRemembered(room, 'microphoneId', await listDevices('audioinput', 'Microphone'))
    await this.useRemembered(room, 'cameraId', await listDevices('videoinput', 'Camera'))

    try {
      await room.localParticipant.setMicrophoneEnabled(true)
    } catch (cause) {
      // The connection stands and the person is in the call; they simply
      // cannot be heard. Leaving the call up and saying so beats tearing it
      // down, because listening is still worth something.
      this.update({ muted: true })
      throw new CallError('no-microphone', { cause })
    } finally {
      this.update({ audioBlocked: !room.canPlaybackAudio })
      this.refreshPeople()
      await this.refreshDevices()
      // A browser that hands out its devices only once one is allowed, as
      // Safari does on every visit, could not be matched above. Now it can,
      // and the microphone moves if it has to.
      await this.useRemembered(room, 'microphoneId', this.state.microphones)
      await this.useRemembered(room, 'cameraId', this.state.cameras)
    }
  }

  preferDevices(devices: RememberedDevices): void {
    this.preferred = devices
  }

  /**
   * Moves to the device chosen on this device before, where nothing else is
   * in use yet and it is in the list just read (see `switchToRemembered`).
   *
   * Without a track yet, LiveKit only notes the device for the track to come:
   * nothing is opened here. A switch that fails leaves the browser's default,
   * which is what a call had before anything was remembered.
   */
  private async useRemembered(
    room: LivekitRoom,
    key: 'microphoneId' | 'cameraId',
    present: readonly DeviceChoice[],
  ): Promise<void> {
    const deviceId = switchToRemembered(this.preferred[key], this.state[key], present)
    if (deviceId === null) return
    try {
      const switched = await switchTo(room, key === 'microphoneId' ? 'audioinput' : 'videoinput', deviceId)
      if (!switched || this.room !== room) return
      this.update(key === 'microphoneId' ? { microphoneId: deviceId } : { cameraId: deviceId })
    } catch {
      // The browser's default, as before.
    }
  }

  /**
   * The camera about to be opened, from what is plugged in now.
   *
   * The camera noted for it, at the start of the call or in the picker while
   * it was off, is opened as exactly that camera. Unplugged since, it would
   * fail, and the call would say there is no camera while there is one. So a
   * camera that is no longer there gives way to the browser's default, as
   * before anything was remembered, and a remembered one plugged in since is
   * taken up.
   */
  private async pickCamera(room: LivekitRoom): Promise<void> {
    const cameras = await listDevices('videoinput', 'Camera')
    const cameraId = this.state.cameraId
    if (cameraId !== null && !cameras.some((camera) => camera.deviceId === cameraId)) {
      await switchTo(room, 'videoinput', '')
      this.update({ cameraId: null })
    }
    await this.useRemembered(room, 'cameraId', cameras)
  }

  async disconnect(): Promise<void> {
    const room = this.room
    this.room = null
    this.stopKeys?.()
    this.stopKeys = null
    for (const track of [...this.attached.keys()]) this.detach(track)
    for (const [element, track] of this.videoAttached) track.detach(element)
    this.videoAttached.clear()
    if (room !== null) await room.disconnect()
    this.update(this.restingState())
  }

  /** Out of a call: nothing running, but the blur's wish and verdict kept. */
  private restingState(): CallMediaState {
    return { ...IDLE_STATE, blurred: this.blurWanted, blurTooSlow: this.blurTooSlow }
  }

  async setMuted(muted: boolean): Promise<void> {
    const room = this.room
    if (room === null) return
    try {
      await room.localParticipant.setMicrophoneEnabled(!muted)
      this.update({ muted })
    } catch (cause) {
      throw new CallError('no-microphone', { cause })
    } finally {
      this.refreshPeople()
    }
  }

  async selectMicrophone(deviceId: string): Promise<void> {
    const room = this.room
    if (room === null) return
    try {
      await switchTo(room, 'audioinput', deviceId)
      this.update({ microphoneId: deviceId })
    } catch (cause) {
      throw new CallError('no-microphone', { cause })
    }
  }

  async setCameraEnabled(on: boolean): Promise<void> {
    const room = this.room
    if (room === null) return
    try {
      // A camera about to be opened, rather than one turned back on, is
      // picked from what is plugged in now.
      if (on && cameraTrack(room) === null) await this.pickCamera(room)
      if (on && this.blurWanted && cameraTrack(room) === null) {
        // A wish kept from before, on a machine that cannot blur (any more):
        // the camera stays off this once, and the wish goes, so the next
        // press shows the camera as it is, knowingly.
        if (!(await this.blurCheck)) throw this.dropBlur(new Error('This browser cannot blur'))
        await this.startBlurredCamera(room)
      } else {
        await room.localParticipant.setCameraEnabled(on)
      }
      this.update({ cameraOn: on })
    } catch (cause) {
      // Unlike the microphone this is never fatal to a call: the person
      // carries on in sound only, which is what they had a moment ago.
      this.update({ cameraOn: false })
      if (cause instanceof CallError) throw cause
      throw new CallError('no-camera', { cause })
    } finally {
      this.refreshPeople()
      this.syncVideo()
      await this.refreshDevices()
    }
  }

  async setScreenShareEnabled(on: boolean): Promise<boolean> {
    const room = this.room
    if (room === null) return false
    try {
      await room.localParticipant.setScreenShareEnabled(on)
      this.update({ sharingScreen: on })
      return on
    } catch (cause) {
      this.update({ sharingScreen: false })
      // Turning it on opens the browser's own picker, and closing that picker
      // without choosing is how a person says "actually, no". That is an
      // answer, not a fault, and putting an error in front of them for it
      // would be telling them off for changing their mind.
      if (wasDeclined(cause)) return false
      throw new CallError('no-screen', { cause })
    } finally {
      this.refreshPeople()
      this.syncVideo()
    }
  }

  /**
   * A new camera, published only once its picture is blurred.
   *
   * LiveKit's own `setCameraEnabled` can take the processor too, but a camera
   * that cannot be opened and a blur that cannot start then fail alike, and
   * they need different words: one is about the camera, the other about this
   * browser. Doing the three steps here keeps them apart, and keeps the order
   * that matters — the track is not sent anywhere until the processor is on it.
   */
  private async startBlurredCamera(room: LivekitRoom): Promise<void> {
    // Insisted on, as LiveKit insists on the camera it opens unblurred (see
    // `switchTo`); `pickCamera` has just made sure it is plugged in.
    const cameraId = this.state.cameraId
    const tracks: LocalTrack[] = await room.localParticipant.createTracks({
      video: cameraId === null || cameraId === '' ? true : { deviceId: { exact: cameraId } },
    })
    const track = tracks.find((candidate) => candidate.kind === Track.Kind.Video) as LocalVideoTrack | undefined
    if (track === undefined) throw new CallError('no-camera')
    this.update({ blurStarting: true })
    try {
      await track.setProcessor(await blurProcessor(() => void this.tooSlowToBlur()))
    } catch (cause) {
      track.stop()
      throw this.dropBlur(cause)
    } finally {
      this.update({ blurStarting: false })
    }
    await room.localParticipant.publishTrack(track)
  }

  forbidBlur(): void {
    this.blurTooSlow = true
    this.blurWanted = false
    this.blurCheck = Promise.resolve(false)
    this.update({ blurAvailable: false, blurred: false, blurTooSlow: true })
  }

  allowBlur(): void {
    if (!this.blurTooSlow) return
    this.blurTooSlow = false
    this.update({ blurTooSlow: false })
    // Out of a call, the next one asks as it connects.
    const room = this.room
    if (room === null) return
    this.blurCheck = canBlur()
    void this.blurCheck.then((available) => {
      if (this.room === room && !this.blurTooSlow) this.update({ blurAvailable: available })
    })
  }

  /**
   * The blur holds the page too long on this machine.
   *
   * The camera goes off rather than on unblurred: whoever turned the blur on
   * chose not to be seen without it, and that is not ours to undo. The page
   * comes back the moment the processor stops.
   */
  private async tooSlowToBlur(): Promise<void> {
    this.forbidBlur()
    const room = this.room
    const track = room === null ? null : cameraTrack(room)
    if (room === null || track === null) return
    try {
      await room.localParticipant.unpublishTrack(track, true)
    } catch {
      // Not sent any more is not enough: stopped, it takes the processor with it.
      track.stop()
    }
    this.update({ cameraOn: false })
    this.refreshPeople()
    this.syncVideo()
  }

  /** The blur could not be had: the wish goes, and the error says why. */
  private dropBlur(cause: unknown): CallError {
    this.blurWanted = false
    this.update({ blurred: false })
    return new CallError('no-blur', { cause })
  }

  async setBlur(on: boolean): Promise<void> {
    if (on && this.blurTooSlow) throw new CallError('blur-too-slow')
    this.blurWanted = on
    const room = this.room
    const track = room === null ? null : cameraTrack(room)
    if (room === null || track === null) {
      this.update({ blurred: on })
      return
    }
    if (!this.state.cameraOn) {
      // A camera turned off stays published, muted, and turning it on again
      // restarts it as it was. Changed now, it would start with its old
      // setting and only then take the new one — a moment unblurred, if the
      // new one is blurred. So it goes, and the next one starts as wished.
      await room.localParticipant.unpublishTrack(track, true)
      this.update({ blurred: on })
      return
    }
    if (!on) {
      await track.stopProcessor()
      this.update({ blurred: false })
      return
    }
    this.update({ blurStarting: true })
    try {
      await track.setProcessor(await blurProcessor(() => void this.tooSlowToBlur()))
      this.update({ blurred: true })
    } catch (cause) {
      throw this.dropBlur(cause)
    } finally {
      this.update({ blurStarting: false })
    }
  }

  async selectCamera(deviceId: string): Promise<void> {
    const room = this.room
    if (room === null) return
    try {
      await switchTo(room, 'videoinput', deviceId)
      this.update({ cameraId: deviceId })
    } catch (cause) {
      throw new CallError('no-camera', { cause })
    }
  }

  attachVideo(identity: string, source: VideoSource, element: HTMLVideoElement): () => void {
    this.videoTargets.set(element, { identity, source })
    this.syncVideo()
    return () => {
      this.videoTargets.delete(element)
      const track = this.videoAttached.get(element)
      if (track !== undefined) {
        this.videoAttached.delete(element)
        track.detach(element)
      }
    }
  }

  async startAudio(): Promise<void> {
    const room = this.room
    if (room === null) return
    await room.startAudio()
    this.update({ audioBlocked: !room.canPlaybackAudio })
  }

  private readonly onTrackSubscribed = (
    track: RemoteTrack,
    _publication: RemoteTrackPublication,
    _participant: RemoteParticipant,
  ): void => {
    if (track.kind === Track.Kind.Audio) {
      const element = track.attach()
      this.attached.set(track, [element])
      this.container?.append(element)
    }
    // For a picture too, not only for sound. A camera's track arrives here
    // and nowhere else, and this redraw is what puts it on its tile.
    //
    // It used to return early for anything that was not audio. The picture
    // was then subscribed and sat unattached until some unrelated event
    // happened to redraw — in practice, somebody starting to speak. With
    // `adaptiveStream` on, an unattached track is also one the server is told
    // nobody is watching, so it stopped sending it and the tile stayed black
    // rather than catching up. A real call between a laptop and a phone showed
    // a black tile for over two minutes, until somebody said something into
    // the phone and the picture appeared at once. The browser suite never saw
    // it: Chrome's fake microphone beeps without pause, so somebody is always
    // speaking.
    this.refreshPeople()
  }

  private readonly onTrackUnsubscribed = (track: RemoteTrack): void => {
    this.detach(track)
    this.refreshPeople()
  }

  private detach(track: RemoteTrack): void {
    const elements = this.attached.get(track)
    if (elements === undefined) return
    this.attached.delete(track)
    for (const element of elements) {
      track.detach(element)
      element.remove()
    }
  }

  /**
   * Reads the whole room again rather than tracking each change.
   *
   * Seven events can move a person between speaking, muted and gone. Keeping
   * a map in step with all seven is how a participant ends up stuck speaking
   * forever; reading the room is cheap and cannot drift.
   */
  private refreshPeople(): void {
    const room = this.room
    if (room === null) {
      this.update({ people: new Map() })
      return
    }
    const people = new Map<string, MediaPresence>()
    const add = (participant: Participant): void => {
      people.set(participant.identity, {
        muted: !participant.isMicrophoneEnabled,
        // Somebody who sends nothing has nothing to encrypt, and is not a
        // reason to tell the room its call is not private.
        encrypted: participant.trackPublications.size === 0 || participant.isEncrypted,
        speaking: participant.isSpeaking,
        camera: participant.isCameraEnabled,
        sharing: participant.isScreenShareEnabled,
      })
    }
    add(room.localParticipant)
    for (const participant of room.remoteParticipants.values()) add(participant)
    this.update({ people })
    this.syncVideo()
  }

  private async refreshDevices(): Promise<void> {
    this.update({
      microphones: await listDevices('audioinput', 'Microphone'),
      cameras: await listDevices('videoinput', 'Camera'),
    })
  }

  /**
   * Draws the right picture into every element that asked for one.
   *
   * Like `refreshPeople`, this reads the room rather than following each
   * change. A camera can be turned on, off, swapped or republished, and an
   * element can be handed over before the track exists; working out the
   * difference each time is how a tile ends up frozen on somebody who left.
   */
  private syncVideo(): void {
    const room = this.room
    for (const [element, { identity, source }] of this.videoTargets) {
      const wanted = room === null ? undefined : trackOf(room, identity, source)
      const current = this.videoAttached.get(element)
      if (current === wanted) continue
      if (current !== undefined) {
        current.detach(element)
        this.videoAttached.delete(element)
      }
      if (wanted !== undefined) {
        wanted.attach(element)
        this.videoAttached.set(element, wanted)
      }
    }
  }
}
