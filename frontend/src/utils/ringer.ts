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

/** `undefined` until first asked for; `null` where the browser has none. */
let shared: RingerAudio | null | undefined

/**
 * The page's one audio context, made the first time anything needs it.
 *
 * **Why one, and kept.** The first ringer made a fresh context for every call
 * and closed it when the call stopped ringing. That works in Chrome, which
 * lets a page make sound once somebody has clicked anything on it, however
 * long ago. WebKit — Safari, and every browser on an iPhone — is stricter: a
 * context starts suspended, and is let out only when it is resumed while the
 * person is touching the page. A context made fresh when a call arrives is
 * made while nobody is touching anything, so on an iPhone it would stay
 * suspended and the call would ring in silence. One context, woken by
 * `primeAudioOnGesture` while somebody is tapping, and still there when the
 * call comes, is the arrangement that works in both.
 *
 * It costs an idle context for the life of the page, which renders silence
 * and nothing else.
 */
export function sharedAudio(): RingerAudio | null {
  if (shared === undefined) shared = defaultAudio()
  return shared
}

/** For tests, which each want a page that has never made a sound. */
export function forgetSharedAudio(): void {
  shared = undefined
}

/**
 * Events during which a browser counts the person as interacting with the
 * page. `pointerup` and `touchend` are the ones a finger on a phone produces;
 * the rest are a mouse and a keyboard.
 */
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const

/**
 * Wake the shared audio context whenever somebody touches the page.
 *
 * Listens on every gesture rather than only the first, because a phone that
 * locks or switches apps hands the page back with its audio interrupted, and
 * the next tap is the next chance to set that right. A context that is
 * already running costs one comparison per tap.
 *
 * The silent note is the old WebKit custom: some versions let a context out
 * only once it has actually played something during a tap, and a note at no
 * volume satisfies that while making no sound.
 *
 * Note what this does not override: an iPhone whose ring switch is set to
 * silent keeps web audio silent, and so keeps a Trapez call silent. That is
 * what the switch is for, and it is not this page's to overrule.
 *
 * Returns the function that stops listening.
 */
export function primeAudioOnGesture(
  target: EventTarget = window,
  getAudio: AudioFactory = sharedAudio,
): () => void {
  const wake = (): void => {
    const audio = getAudio()
    if (audio === null || audio.state === 'running') return
    void audio.resume().catch(() => {})
    try {
      const hush = audio.createGain()
      hush.gain.value = 0
      hush.connect(audio.destination)
      const note = audio.createOscillator()
      note.connect(hush)
      note.start()
      note.stop(audio.currentTime + 0.01)
    } catch {
      // Waking is what mattered; the note was a courtesy to older WebKit.
    }
  }
  for (const type of GESTURES) {
    target.addEventListener(type, wake, { capture: true, passive: true })
  }
  return () => {
    for (const type of GESTURES) target.removeEventListener(type, wake, { capture: true })
  }
}

/**
 * A ringer.
 *
 * Nothing is asked of the browser until the first `start`, so a client that
 * never receives a call never makes the ringer reach for a sound card.
 *
 * **On a browser that refuses to make a sound.** Until somebody has touched
 * the page, an audio context stays suspended and `resume` is refused. That is
 * not an error worth reporting: a person who has not touched the page is not
 * sitting in front of it either, and the notification and the bar are still
 * there when they come back. The ringer says it is ringing in that case,
 * because as far as the rest of the client is concerned it is.
 */
export function createRinger(getAudio: AudioFactory = sharedAudio): Ringer {
  let audio: RingerAudio | null = null
  // Everything one ring plays goes through this, so that stopping can cut it
  // off at once without closing a context the next call still needs.
  let master: GainNode | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let ringing = false

  const playCycle = (): void => {
    if (audio === null || master === null) return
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
      gain.connect(master)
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
      audio = getAudio()
      if (audio === null) return
      // Asking is free, and the answer does not change what happens next.
      void audio.resume().catch(() => {})
      try {
        master = audio.createGain()
        master.connect(audio.destination)
      } catch {
        master = null
        return
      }
      playCycle()
      timer = setInterval(playCycle, RING_CYCLE_MS)
    },

    stop(): void {
      ringing = false
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      try {
        master?.disconnect()
      } catch {
        // Already gone, which is the state stopping was after.
      }
      master = null
      audio = null
    },
  }
}
