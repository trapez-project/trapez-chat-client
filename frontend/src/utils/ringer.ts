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
  /** Optional only so that a stand-in need not have them; every browser does. */
  addEventListener?(type: 'statechange', listener: () => void): void
  removeEventListener?(type: 'statechange', listener: () => void): void
}

/**
 * Whether a ring can be heard right now.
 *
 * - `playing`: ringing, and the browser is letting sound out.
 * - `needs-tap`: ringing, but the browser is holding the sound back until
 *   somebody touches the page — on an iPhone, the state a page falls back
 *   into when nobody has touched it for a while.
 * - `none`: not ringing, or a browser with no sound to give, where a tap
 *   would change nothing.
 */
export type RingSound = 'playing' | 'needs-tap' | 'none'

export interface Ringer {
  /** Begin, or carry on if already ringing. Safe to call twice. */
  start(): void
  /** Stop and release the sound card. Safe to call when not ringing. */
  stop(): void
  /** Whether a sound is being made right now. */
  readonly ringing: boolean
  /** Whether that sound can be heard; see `RingSound`. */
  readonly sound: RingSound
  /**
   * Called whenever `sound` may have changed. Returns the function that stops
   * the calls. Shaped for `useSyncExternalStore`.
   */
  subscribe(listener: () => void): () => void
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
 * Coming back into view is tried as well, though it is not a gesture. A phone
 * puts an idle page to sleep, and when it wakes the page a call may arrive
 * within seconds, before anybody has touched anything — exactly what happened
 * on the test instance. WebKit may refuse a resume at that moment; asking
 * costs nothing, a browser that agrees then rings aloud, and where it refuses
 * the call bar says that a tap is needed.
 *
 * Returns the function that stops listening.
 */
export function primeAudioOnGesture(
  target: EventTarget = window,
  getAudio: AudioFactory = sharedAudio,
  page: (EventTarget & { readonly visibilityState?: string }) | undefined =
    typeof document === 'undefined' ? undefined : document,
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
  const onVisible = (): void => {
    if (page?.visibilityState !== 'visible') return
    const audio = getAudio()
    if (audio === null || audio.state === 'running') return
    void audio.resume().catch(() => {})
  }
  for (const type of GESTURES) {
    target.addEventListener(type, wake, { capture: true, passive: true })
  }
  page?.addEventListener('visibilitychange', onVisible)
  return () => {
    for (const type of GESTURES) target.removeEventListener(type, wake, { capture: true })
    page?.removeEventListener('visibilitychange', onVisible)
  }
}

/**
 * A ringer.
 *
 * Nothing is asked of the browser until the first `start`, so a client that
 * never receives a call never makes the ringer reach for a sound card.
 *
 * **On a browser that holds the sound back.** Until somebody has touched the
 * page, an audio context stays suspended and `resume` is refused. This used
 * to go unreported, on the theory that whoever has not touched the page is
 * not in front of it. On a phone that theory does not hold: the page can be
 * on the screen, in somebody's hand, and still silent. So the ringer keeps
 * ringing as far as the rest of the client is concerned, and `sound` says
 * `needs-tap`, which the call bar turns into one line telling the person that
 * a tap lets the ring play. It also keeps the bar honest on the device: what
 * it shows is the browser's own answer, not ours.
 */
export function createRinger(getAudio: AudioFactory = sharedAudio): Ringer {
  let audio: RingerAudio | null = null
  // Everything one ring plays goes through this, so that stopping can cut it
  // off at once without closing a context the next call still needs.
  let master: GainNode | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let ringing = false
  const listeners = new Set<() => void>()
  const notify = (): void => listeners.forEach((listener) => listener())

  const playCycle = (): void => {
    if (audio === null || master === null) return
    // Not on a context that is holding its sound back. Its clock stands
    // still, so every cycle scheduled meanwhile would be set for the same
    // moment — and would all go off together on the next tap.
    if (audio.state !== 'running') return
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

  const ringFromNow = (): void => {
    if (timer !== undefined) clearInterval(timer)
    playCycle()
    timer = setInterval(playCycle, RING_CYCLE_MS)
  }

  // The moment the browser lets sound out — usually a tap while the call is
  // ringing — the ring starts over at once rather than at the next tick.
  const onStateChange = (): void => {
    if (ringing && audio?.state === 'running') ringFromNow()
    notify()
  }

  return {
    get ringing() {
      return ringing
    },

    get sound(): RingSound {
      if (!ringing || audio === null || master === null) return 'none'
      return audio.state === 'running' ? 'playing' : 'needs-tap'
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    start(): void {
      if (ringing) return
      ringing = true
      audio = getAudio()
      if (audio === null) {
        notify()
        return
      }
      try {
        master = audio.createGain()
        master.connect(audio.destination)
      } catch {
        master = null
        notify()
        return
      }
      audio.addEventListener?.('statechange', onStateChange)
      // Asking is free, and where it is refused the bar says so (`sound`).
      void audio.resume().catch(() => {})
      ringFromNow()
      notify()
    },

    stop(): void {
      ringing = false
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      audio?.removeEventListener?.('statechange', onStateChange)
      try {
        master?.disconnect()
      } catch {
        // Already gone, which is the state stopping was after.
      }
      master = null
      audio = null
      notify()
    },
  }
}
