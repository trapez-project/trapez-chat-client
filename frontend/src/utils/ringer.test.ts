// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createRinger,
  forgetSharedAudio,
  primeAudioOnGesture,
  ringCycle,
  RING_BEEP_MS,
  RING_CYCLE_MS,
  RING_GAP_MS,
  RING_TONES,
  RING_VOLUME,
  type RingerAudio,
} from './ringer'

/** A sound card that writes down what it was asked to play. */
function fakeAudio(state = 'running') {
  const started: { hz: number; at: number; stopAt: number }[] = []
  const gains: { value: number; connectedTo: unknown[]; disconnected: boolean }[] = []
  let resumed = 0
  const destination = { name: 'speakers' } as unknown as AudioNode
  const audio: RingerAudio & {
    started: typeof started
    gains: typeof gains
    resumed: number
    state: string
  } = {
    currentTime: 0,
    state,
    started,
    gains,
    get resumed() {
      return resumed
    },
    resume: async () => {
      resumed += 1
    },
    destination,
    createGain: () => {
      const record = { value: 1, connectedTo: [] as unknown[], disconnected: false }
      gains.push(record)
      const node = {
        gain: {
          get value() {
            return record.value
          },
          set value(v: number) {
            record.value = v
          },
        },
        connect: (to: unknown) => {
          record.connectedTo.push(to)
        },
        disconnect: () => {
          record.disconnected = true
        },
      }
      return node as unknown as GainNode
    },
    createOscillator: () => {
      const note = { hz: 0, at: 0, stopAt: 0 }
      return {
        type: '',
        frequency: {
          set value(hz: number) {
            note.hz = hz
          },
        },
        connect: () => {},
        start: (at = 0) => {
          note.at = at
          started.push(note)
        },
        stop: (at: number) => {
          note.stopAt = at
        },
      } as unknown as OscillatorNode
    },
  }
  return audio
}

/** The gain node a ring goes through on its way to the speakers. */
function masterOf(audio: ReturnType<typeof fakeAudio>) {
  return audio.gains.find((gain) => gain.connectedTo.includes(audio.destination))
}

describe('the shape of one ring', () => {
  it('is two tones, the second after the first has finished', () => {
    const cycle = ringCycle()
    expect(cycle).toHaveLength(2)
    expect(cycle[0]).toEqual({ at: 0, hz: RING_TONES[0] })
    expect(cycle[1]).toEqual({ at: RING_BEEP_MS + RING_GAP_MS, hz: RING_TONES[1] })
  })

  it('fits inside its own cycle, so one ring never overlaps the next', () => {
    const last = ringCycle()[1]
    expect(last.at + RING_BEEP_MS).toBeLessThan(RING_CYCLE_MS)
  })

  it('is quiet enough not to startle somebody wearing headphones', () => {
    expect(RING_VOLUME).toBeLessThan(0.3)
  })
})

describe('the ringer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('asks for no sound card until a call actually comes in', () => {
    const make = vi.fn(() => fakeAudio())
    createRinger(make)
    expect(make).not.toHaveBeenCalled()
  })

  it('rings at once rather than waiting out the first cycle', () => {
    const audio = fakeAudio()
    const ringer = createRinger(() => audio)
    ringer.start()
    expect(audio.started).toHaveLength(2)
    expect(audio.started.map((note) => note.hz)).toEqual([...RING_TONES])
  })

  it('keeps ringing until it is told to stop', () => {
    const audio = fakeAudio()
    const ringer = createRinger(() => audio)
    ringer.start()
    vi.advanceTimersByTime(RING_CYCLE_MS * 3)
    expect(audio.started).toHaveLength(8)
    expect(ringer.ringing).toBe(true)
  })

  it('falls silent on stop at once, not at the end of the tone it was playing', () => {
    const audio = fakeAudio()
    const ringer = createRinger(() => audio)
    ringer.start()
    ringer.stop()
    const sofar = audio.started.length
    vi.advanceTimersByTime(RING_CYCLE_MS * 3)
    expect(audio.started).toHaveLength(sofar)
    expect(masterOf(audio)?.disconnected).toBe(true)
    expect(ringer.ringing).toBe(false)
  })

  it('leaves the sound card open for the next call, which on a phone could not reopen it', () => {
    const audio = fakeAudio()
    const ringer = createRinger(() => audio)
    ringer.start()
    ringer.stop()
    ringer.start()
    expect(audio.started).toHaveLength(4)
    expect(ringer.ringing).toBe(true)
  })

  it('does not ring twice over itself when the same call is announced again', () => {
    const audio = fakeAudio()
    const ringer = createRinger(() => audio)
    ringer.start()
    ringer.start()
    vi.advanceTimersByTime(RING_CYCLE_MS)
    expect(audio.started).toHaveLength(4)
  })

  it('wakes a context the browser suspended until somebody clicked', () => {
    const audio = fakeAudio()
    const ringer = createRinger(() => audio)
    ringer.start()
    expect(audio.resumed).toBe(1)
  })

  it('still counts as ringing where the browser gives out no sound at all', () => {
    const ringer = createRinger(() => null)
    ringer.start()
    expect(ringer.ringing).toBe(true)
    expect(() => ringer.stop()).not.toThrow()
  })

  it('survives a sound card that fails halfway through a ring', () => {
    const audio = fakeAudio()
    audio.createOscillator = () => {
      throw new Error('no')
    }
    const ringer = createRinger(() => audio)
    expect(() => ringer.start()).not.toThrow()
    expect(ringer.ringing).toBe(true)
  })

  it('stops cleanly when it was never started', () => {
    const ringer = createRinger(() => fakeAudio())
    expect(() => ringer.stop()).not.toThrow()
  })
})

describe('reaching for the browser\'s own sound card', () => {
  afterEach(() => {
    forgetSharedAudio()
    delete (window as unknown as { AudioContext?: unknown }).AudioContext
    delete (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext
  })

  it('does not throw where the browser offers no audio at all', () => {
    // jsdom has no AudioContext, which is also the state of a browser old
    // enough or locked down enough to withhold one.
    const ringer = createRinger()
    expect(() => ringer.start()).not.toThrow()
    expect(ringer.ringing).toBe(true)
    ringer.stop()
  })

  it('takes the prefixed one where that is all there is', () => {
    const made: unknown[] = []
    class Fake {
      constructor() {
        made.push(this)
      }
      currentTime = 0
      state = 'running'
      destination = {}
      resume = async () => {}
      createOscillator = () => {
        throw new Error('enough: being constructed is the point')
      }
      createGain = () => ({}) as GainNode
    }
    ;(window as unknown as { webkitAudioContext: unknown }).webkitAudioContext = Fake
    const ringer = createRinger()
    ringer.start()
    expect(made).toHaveLength(1)
    ringer.stop()
  })

  it('carries on where the browser refuses to hand one out', () => {
    ;(window as unknown as { AudioContext: unknown }).AudioContext = class {
      constructor() {
        throw new Error('no audio for you')
      }
    }
    const ringer = createRinger()
    expect(() => ringer.start()).not.toThrow()
    expect(ringer.ringing).toBe(true)
  })
})

describe('one sound card for the whole page', () => {
  afterEach(() => {
    forgetSharedAudio()
    delete (window as unknown as { AudioContext?: unknown }).AudioContext
  })

  it('is shared by every ringer, so the one a tap woke up is the one that rings', () => {
    const made: unknown[] = []
    ;(window as unknown as { AudioContext: unknown }).AudioContext = class {
      constructor() {
        made.push(this)
        return fakeAudio()
      }
    }
    const first = createRinger()
    first.start()
    first.stop()
    const second = createRinger()
    second.start()
    second.stop()
    expect(made).toHaveLength(1)
  })
})

describe('waking the sound card while somebody touches the page', () => {
  it.each(['pointerup', 'touchend', 'click', 'keydown', 'pointerdown'])(
    'wakes a suspended context on %s',
    (type) => {
      const audio = fakeAudio('suspended')
      const page = new EventTarget()
      primeAudioOnGesture(page, () => audio)
      page.dispatchEvent(new Event(type))
      expect(audio.resumed).toBe(1)
    },
  )

  it('plays a note nobody can hear while the finger is still down', () => {
    const audio = fakeAudio('suspended')
    const page = new EventTarget()
    primeAudioOnGesture(page, () => audio)
    page.dispatchEvent(new Event('touchend'))
    expect(audio.started).toHaveLength(1)
    const hush = audio.gains.find((gain) => gain.connectedTo.includes(audio.destination))
    expect(hush?.value).toBe(0)
  })

  it('leaves a running context alone, so a tap costs nothing once sound is allowed', () => {
    const audio = fakeAudio('running')
    const page = new EventTarget()
    primeAudioOnGesture(page, () => audio)
    page.dispatchEvent(new Event('click'))
    expect(audio.resumed).toBe(0)
    expect(audio.started).toHaveLength(0)
  })

  it('tries again on a later tap, for a phone that came back from the lock screen', () => {
    const audio = fakeAudio('suspended')
    const page = new EventTarget()
    primeAudioOnGesture(page, () => audio)
    page.dispatchEvent(new Event('touchend'))
    audio.state = 'interrupted'
    page.dispatchEvent(new Event('touchend'))
    expect(audio.resumed).toBe(2)
  })

  it('stops listening when told to', () => {
    const audio = fakeAudio('suspended')
    const page = new EventTarget()
    const stop = primeAudioOnGesture(page, () => audio)
    stop()
    page.dispatchEvent(new Event('click'))
    expect(audio.resumed).toBe(0)
  })

  it('does nothing where the browser has no sound to give', () => {
    const page = new EventTarget()
    primeAudioOnGesture(page, () => null)
    expect(() => page.dispatchEvent(new Event('click'))).not.toThrow()
  })

  it('still wakes the context when the silent note cannot be made', () => {
    const audio = fakeAudio('suspended')
    audio.createOscillator = () => {
      throw new Error('no')
    }
    const page = new EventTarget()
    primeAudioOnGesture(page, () => audio)
    expect(() => page.dispatchEvent(new Event('click'))).not.toThrow()
    expect(audio.resumed).toBe(1)
  })
})
