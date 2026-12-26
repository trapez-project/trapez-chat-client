import {
  ConnectionState,
  Room as LivekitRoom,
  RoomEvent,
  Track,
  type RemoteTrack,
  type RemoteTrackPublication,
  type RemoteParticipant,
  type Participant,
} from 'livekit-client'
import { CallError, type MediaPresence } from './rtc'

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
  /**
   * The browser is refusing to play sound until the person asks it to.
   *
   * Joining a call is a button press, which is normally enough for a browser
   * to allow playback. It is not always — Safari in particular — and a call
   * where nobody can hear anything and nothing says why is the worst
   * possible failure, so the interface is told and can offer the button.
   */
  audioBlocked: boolean
}

export interface CallMedia {
  getState(): CallMediaState
  /** Tells the caller when `getState` would answer differently. */
  subscribe(listener: () => void): () => void
  connect(url: string, token: string): Promise<void>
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
  audioBlocked: false,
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
 */
async function listDevices(
  kind: 'audioinput' | 'videoinput',
  fallbackName: string,
): Promise<DeviceChoice[]> {
  try {
    const devices = await LivekitRoom.getLocalDevices(kind)
    return devices.map((device, index) => ({
      deviceId: device.deviceId,
      // Before permission is granted the browser hands out empty labels. A
      // list of blanks helps nobody; number them instead.
      label: device.label === '' ? `${fallbackName} ${index + 1}` : device.label,
    }))
  } catch {
    return []
  }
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
export class LivekitCallMedia implements CallMedia {
  private room: LivekitRoom | null = null
  private state: CallMediaState = IDLE_STATE
  private listeners = new Set<() => void>()
  private container: HTMLElement | null = null
  /** The elements we created, so that detaching takes exactly them away. */
  private attached = new Map<RemoteTrack, HTMLMediaElement[]>()
  /** Where each `<video>` wants its picture from. Filled by `attachVideo`. */
  private videoTargets = new Map<HTMLVideoElement, { identity: string; source: VideoSource }>()
  /** What is currently drawn into each of them, so a change can be undone. */
  private videoAttached = new Map<HTMLVideoElement, Track>()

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

  async connect(url: string, token: string): Promise<void> {
    if (this.room !== null) await this.disconnect()

    const room = new LivekitRoom({
      // Both exist for video and cost nothing in a call that has none.
      // `adaptiveStream` asks the server only for the resolution an element
      // is actually showing, so a face in a 160-pixel tile is not sent as
      // 720p; `dynacast` stops sending a layer nobody is looking at. Without
      // them a call with eight cameras saturates a domestic line.
      adaptiveStream: true,
      dynacast: true,
    })
    this.room = room
    this.update({ ...IDLE_STATE, status: 'connecting' })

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
      throw new CallError('connection', { cause })
    }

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
    }
  }

  async disconnect(): Promise<void> {
    const room = this.room
    this.room = null
    for (const track of [...this.attached.keys()]) this.detach(track)
    for (const [element, track] of this.videoAttached) track.detach(element)
    this.videoAttached.clear()
    if (room !== null) await room.disconnect()
    this.update(IDLE_STATE)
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
      await room.switchActiveDevice('audioinput', deviceId)
      this.update({ microphoneId: deviceId })
    } catch (cause) {
      throw new CallError('no-microphone', { cause })
    }
  }

  async setCameraEnabled(on: boolean): Promise<void> {
    const room = this.room
    if (room === null) return
    try {
      await room.localParticipant.setCameraEnabled(on)
      this.update({ cameraOn: on })
    } catch (cause) {
      // Unlike the microphone this is never fatal to a call: the person
      // carries on in sound only, which is what they had a moment ago.
      this.update({ cameraOn: false })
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

  async selectCamera(deviceId: string): Promise<void> {
    const room = this.room
    if (room === null) return
    try {
      await room.switchActiveDevice('videoinput', deviceId)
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
