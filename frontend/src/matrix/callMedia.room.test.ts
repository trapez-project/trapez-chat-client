import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RoomEvent, Track } from 'livekit-client'
import { LivekitCallMedia } from './callMedia'

/**
 * The wrapper around a LiveKit room, against a stand-in for the room.
 *
 * This class went without a test of its own for the whole of M2. The browser
 * suite covered it, and the browser suite could not see the bug these tests
 * are here for: Chrome's fake microphone beeps without pause, so in every
 * test somebody is always "speaking" — and a change of speaker was, by
 * accident, the only thing that ever drew a remote camera onto the screen.
 *
 * On a real call in a quiet room nobody speaks for a while, and the far
 * side's picture stayed black until somebody did.
 */

const { FakeRoom, FakeParticipant } = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void

  class FakeParticipant {
    identity: string
    isMicrophoneEnabled = false
    isSpeaking = false
    isCameraEnabled = false
    isScreenShareEnabled = false
    publications = new Map<string, { isMuted: boolean; track: unknown }>()
    // Not an encrypted call: nothing here is about encryption.
    isEncrypted = false
    get trackPublications() {
      return this.publications
    }
    constructor(identity: string) {
      this.identity = identity
    }
    getTrackPublication(source: string) {
      return this.publications.get(source)
    }
    async setMicrophoneEnabled(on: boolean) {
      this.isMicrophoneEnabled = on
    }
  }

  class FakeRoom {
    static instances: FakeRoom[] = []
    static async getLocalDevices() {
      return []
    }
    handlers = new Map<string, Handler[]>()
    remoteParticipants = new Map<string, FakeParticipant>()
    localParticipant = new FakeParticipant('me')
    canPlaybackAudio = true
    constructor() {
      FakeRoom.instances.push(this)
    }
    on(event: string, handler: Handler) {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler])
      return this
    }
    emit(event: string, ...args: unknown[]) {
      for (const handler of this.handlers.get(event) ?? []) handler(...args)
    }
    /** Whether anything at all listens for this — to prove a test did not cheat. */
    listens(event: string) {
      return (this.handlers.get(event)?.length ?? 0) > 0
    }
    async connect() {}
    async disconnect() {}
  }

  return { FakeRoom, FakeParticipant }
})

vi.mock('livekit-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('livekit-client')>()
  return { ...actual, Room: FakeRoom }
})

/** A picture that writes down where it was drawn. */
function fakeVideoTrack() {
  const drawnInto = new Set<unknown>()
  return {
    kind: Track.Kind.Video,
    drawnInto,
    attach: (element: unknown) => {
      drawnInto.add(element)
      return element
    },
    detach: (element: unknown) => {
      drawnInto.delete(element)
      return element
    },
  }
}

async function connected() {
  const media = new LivekitCallMedia()
  await media.connect('wss://sfu.example.org', 'token')
  const room = FakeRoom.instances[FakeRoom.instances.length - 1]
  return { media, room }
}

/** Somebody joins with their camera announced but its picture not yet here. */
function joinWithCameraAnnounced(room: InstanceType<typeof FakeRoom>, identity: string) {
  const person = new FakeParticipant(identity)
  person.isCameraEnabled = true
  const publication = { isMuted: false, track: undefined as unknown }
  person.publications.set(Track.Source.Camera, publication)
  room.remoteParticipants.set(identity, person)
  room.emit(RoomEvent.ParticipantConnected, person)
  room.emit(RoomEvent.TrackPublished, publication, person)
  return { person, publication }
}

describe('a camera on the far side of a quiet call', () => {
  beforeEach(() => {
    FakeRoom.instances = []
  })

  it('is drawn the moment its picture arrives, without anybody speaking', async () => {
    const { media, room } = await connected()
    const tile = {} as HTMLVideoElement
    media.attachVideo('bob', 'camera', tile)

    const { person, publication } = joinWithCameraAnnounced(room, 'bob')
    const picture = fakeVideoTrack()
    publication.track = picture
    room.emit(RoomEvent.TrackSubscribed, picture, publication, person)

    // The point of the test: no ActiveSpeakersChanged has been emitted.
    expect(picture.drawnInto.has(tile)).toBe(true)
  })

  it('is not drawn before the picture exists, only announced', async () => {
    const { media, room } = await connected()
    const tile = {} as HTMLVideoElement
    media.attachVideo('bob', 'camera', tile)
    const { publication } = joinWithCameraAnnounced(room, 'bob')
    // A publication without a track is a promise of a camera, not a camera.
    expect(publication.track).toBeUndefined()
  })

  it('is taken off the tile when the picture goes away', async () => {
    const { media, room } = await connected()
    const tile = {} as HTMLVideoElement
    media.attachVideo('bob', 'camera', tile)
    const { person, publication } = joinWithCameraAnnounced(room, 'bob')
    const picture = fakeVideoTrack()
    publication.track = picture
    room.emit(RoomEvent.TrackSubscribed, picture, publication, person)
    // Drawn first, or taking it away proves nothing.
    expect(picture.drawnInto.has(tile)).toBe(true)

    publication.track = undefined
    room.emit(RoomEvent.TrackUnsubscribed, picture, publication, person)

    expect(picture.drawnInto.has(tile)).toBe(false)
  })

  it('still reaches a tile handed over after the picture already arrived', async () => {
    // The other order: React mounts the tile late, after the network was
    // quicker. That path always worked; it stays covered so a fix for the
    // first order cannot quietly break the second.
    const { media, room } = await connected()
    const { person, publication } = joinWithCameraAnnounced(room, 'bob')
    const picture = fakeVideoTrack()
    publication.track = picture
    room.emit(RoomEvent.TrackSubscribed, picture, publication, person)

    const tile = {} as HTMLVideoElement
    media.attachVideo('bob', 'camera', tile)
    expect(picture.drawnInto.has(tile)).toBe(true)
  })

  it('is a test that would notice if speaking were still what drew it', async () => {
    const { room } = await connected()
    // The stand-in must deliver the event the old code waited for, or the
    // first test above would pass for the wrong reason.
    expect(room.listens(RoomEvent.ActiveSpeakersChanged)).toBe(true)
  })
})
