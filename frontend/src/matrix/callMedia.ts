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

/** A microphone the person can pick. */
export interface MicrophoneChoice {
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
  microphones: readonly MicrophoneChoice[]
  /** The microphone in use, or `null` while the browser's default is. */
  microphoneId: string | null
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

/** The real thing: a LiveKit room, wrapped so the rest of the client sees it as state. */
export class LivekitCallMedia implements CallMedia {
  private room: LivekitRoom | null = null
  private state: CallMediaState = IDLE_STATE
  private listeners = new Set<() => void>()
  private container: HTMLElement | null = null
  /** The elements we created, so that detaching takes exactly them away. */
  private attached = new Map<RemoteTrack, HTMLMediaElement[]>()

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
      // No video in this client yet, so nothing to adapt or simulcast. Both
      // get switched on with the camera, not before.
      adaptiveStream: false,
      dynacast: false,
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
      .on(RoomEvent.AudioPlaybackStatusChanged, () => {
        this.update({ audioBlocked: !room.canPlaybackAudio })
      })
      .on(RoomEvent.MediaDevicesChanged, () => {
        void this.refreshMicrophones()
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
      await this.refreshMicrophones()
    }
  }

  async disconnect(): Promise<void> {
    const room = this.room
    this.room = null
    for (const track of [...this.attached.keys()]) this.detach(track)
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
    if (track.kind !== Track.Kind.Audio) return
    const element = track.attach()
    this.attached.set(track, [element])
    this.container?.append(element)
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
      })
    }
    add(room.localParticipant)
    for (const participant of room.remoteParticipants.values()) add(participant)
    this.update({ people })
  }

  private async refreshMicrophones(): Promise<void> {
    try {
      const devices = await LivekitRoom.getLocalDevices('audioinput')
      this.update({
        microphones: devices.map((device, index) => ({
          deviceId: device.deviceId,
          // Before permission is granted the browser hands out empty labels.
          // A list of blanks helps nobody; number them instead.
          label: device.label === '' ? `Microphone ${index + 1}` : device.label,
        })),
      })
    } catch {
      // Not being able to list the microphones does not stop the call. The
      // one in use is whichever the browser chose, and that still works.
      this.update({ microphones: [] })
    }
  }
}
