import { IDLE_STATE, type CallMedia, type CallMediaState } from '../matrix/callMedia'
import type { MediaPresence } from '../matrix/rtc'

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
  readonly connects: { url: string; token: string }[] = []
  disconnects = 0
  startAudioCalls = 0
  container: HTMLElement | null = null
  /** Set to make the next `connect` fail, as a server that refuses would. */
  failConnect: Error | null = null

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

  /** Says that somebody is in the call, and what they are doing. */
  sees(identity: string, presence: MediaPresence): void {
    this.emit({ people: new Map([...this.state.people, [identity, presence]]) })
  }

  async connect(url: string, token: string): Promise<void> {
    this.connects.push({ url, token })
    if (this.failConnect !== null) {
      const failure = this.failConnect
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
    this.emit({ microphoneId: deviceId })
  }

  async startAudio(): Promise<void> {
    this.startAudioCalls += 1
    this.emit({ audioBlocked: false })
  }

  setAudioContainer(container: HTMLElement | null): void {
    this.container = container
  }
}
