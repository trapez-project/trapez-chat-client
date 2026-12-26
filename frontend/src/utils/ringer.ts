/**
 * The sound a call makes while it is waiting to be picked up.
 *
 * Trapez rang silently until a call was tried on two real devices: a green
 * bar appeared at the top of the window and nothing else happened. A ring you
 * only notice if you are already looking at the window is not a ring, and
 * "ringing" is the word both the roadmap and this client used for it.
 *
 * The tone is generated rather than played from a file. Shipping an audio
 * asset would mean a licence to track, bytes in the image, and a request to
 * account for in a product whose promise is that nothing is fetched from
 * anywhere; two oscillators cost none of that. It is deliberately plain —
 * two alternating tones, like a desk telephone — because a ring is a signal,
 * not a composition, and whoever hears it twenty times a day should not come
 * to resent it.
 */

/** The alternating tones of one ring, in hertz. */
export const RING_TONES = [880, 660] as const
/** How long each tone sounds. */
export const RING_BEEP_MS = 380
/** The silence between the two tones of one ring. */
export const RING_GAP_MS = 120
/** How often the pair repeats, from the start of one to the start of the next. */
export const RING_CYCLE_MS = 2600
/** How loud, as a gain. Well below 1: this arrives unasked for. */
export const RING_VOLUME = 0.12

/** One ring, as the moments its tones begin. */
export interface RingBeep {
  /** Milliseconds from the start of the cycle. */
  at: number
  hz: number
}

/**
 * The shape of a single ring.
 *
 * Split out from the playing so that the pattern can be checked without a
 * sound card, and changed without touching the audio code.
 */
export function ringCycle(): RingBeep[] {
  return RING_TONES.map((hz, index) => ({
    at: index * (RING_BEEP_MS + RING_GAP_MS),
    hz,
  }))
}

/** What the ringer needs from the browser, so a test can stand in for it. */
export interface RingerAudio {
  /** Seconds, as `AudioContext.currentTime` counts them. */
  readonly currentTime: number
  readonly state: string
  resume(): Promise<void>
  close(): Promise<void>
  createOscillator(): OscillatorNode
  createGain(): GainNode
  readonly destination: AudioNode
}

export interface Ringer {
  /** Begin, or carry on if already ringing. Safe to call twice. */
  start(): void
  /** Stop and release the sound card. Safe to call when not ringing. */
  stop(): void
  /** Whether a sound is being made right now. */
  readonly ringing: boolean
}

type AudioFactory = () => RingerAudio | null

function defaultAudio(): RingerAudio | null {
  const Ctor =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext)
  if (Ctor === undefined) return null
  try {
    return new Ctor() as unknown as RingerAudio
  } catch {
    // A browser that will not give out an audio context at all. The call
    // still rings on screen and in a notification; it simply does so quietly.
    return null
  }
}

/**
 * A ringer.
 *
 * Nothing is created until the first `start`, so a client that never receives
 * a call never asks the browser for a sound card.
 *
 * **On a browser that refuses to make a sound.** Until somebody has clicked
 * something, an audio context begins suspended and `resume` is refused. That
 * is not an error worth reporting: a person who has not touched the page is
 * not sitting in front of it either, and the notification and the bar are
 * still there when they come back. The ringer says it is ringing in that
 * case, because as far as the rest of the client is concerned it is.
 */
export function createRinger(makeAudio: AudioFactory = defaultAudio): Ringer {
  let audio: RingerAudio | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let ringing = false

  const playCycle = (): void => {
    if (audio === null) return
    const start = audio.currentTime
    for (const beep of ringCycle()) {
      let oscillator: OscillatorNode
      let gain: GainNode
      try {
        oscillator = audio.createOscillator()
        gain = audio.createGain()
      } catch {
        return
      }
      oscillator.type = 'sine'
      oscillator.frequency.value = beep.hz
      gain.gain.value = RING_VOLUME
      oscillator.connect(gain)
      gain.connect(audio.destination)
      const at = start + beep.at / 1000
      oscillator.start(at)
      oscillator.stop(at + RING_BEEP_MS / 1000)
    }
  }

  return {
    get ringing() {
      return ringing
    },

    start(): void {
      if (ringing) return
      ringing = true
      audio ??= makeAudio()
      if (audio === null) return
      // Suspended until the person has interacted with the page. Asking is
      // free, and the answer does not change what happens next.
      void audio.resume().catch(() => {})
      playCycle()
      timer = setInterval(playCycle, RING_CYCLE_MS)
    },

    stop(): void {
      ringing = false
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      const closing = audio
      audio = null
      if (closing !== null) void closing.close().catch(() => {})
    },
  }
}
