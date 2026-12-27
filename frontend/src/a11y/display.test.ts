// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_DISPLAY,
  DISPLAY_KEY,
  DISPLAY_PRESETS,
  applyDisplay,
  deviceWantsMoreContrast,
  highContrastOn,
  loadDisplay,
  matchingPreset,
  parseDisplay,
  saveDisplay,
  toContent,
} from './display'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value
    },
  }
}

const strong = { contrast: 'high', largeControls: true, textScale: 150 } as const

describe('what is stored', () => {
  it('says what the screen looks like, and nothing about why', () => {
    // The point of the format: an administrator reading account data learns
    // a contrast and a size, not a name that hints at somebody's eyesight.
    expect(toContent(strong)).toEqual({ contrast: 'high', controls: 'large', text_scale: 150 })
    // And no preset travels with them, whichever one was used to choose.
    for (const preset of DISPLAY_PRESETS) {
      expect(Object.keys(toContent(preset.settings)).sort()).toEqual(['contrast', 'controls', 'text_scale'])
    }
  })

  it('reads back what this client writes', () => {
    expect(parseDisplay(toContent(strong))).toEqual(strong)
    expect(parseDisplay(toContent(DEFAULT_DISPLAY))).toEqual(DEFAULT_DISPLAY)
  })

  it('falls back to the default for nothing at all', () => {
    expect(parseDisplay(undefined)).toEqual(DEFAULT_DISPLAY)
    expect(parseDisplay(null)).toEqual(DEFAULT_DISPLAY)
    expect(parseDisplay('large')).toEqual(DEFAULT_DISPLAY)
  })

  it('keeps the fields it understands when another is odd', () => {
    // A size this version does not offer must not take the contrast with it.
    expect(parseDisplay({ contrast: 'high', controls: 'large', text_scale: 130 })).toEqual({
      ...strong,
      textScale: 100,
    })
    expect(parseDisplay({ contrast: 'extreme', text_scale: 200 })).toEqual({
      contrast: 'device',
      largeControls: false,
      textScale: 200,
    })
  })
})

describe('presets', () => {
  it('are found again from the settings they set', () => {
    for (const preset of DISPLAY_PRESETS) expect(matchingPreset(preset.settings)).toBe(preset)
  })

  it('are distinct, and a hand-tuned mix matches none', () => {
    const keys = DISPLAY_PRESETS.map((p) => JSON.stringify(p.settings))
    expect(new Set(keys).size).toBe(keys.length)
    expect(matchingPreset({ contrast: 'high', largeControls: false, textScale: 200 })).toBeUndefined()
    // Contrast chosen as Standard by hand is not the Standard preset, which
    // leaves contrast to the device.
    expect(matchingPreset({ ...DEFAULT_DISPLAY, contrast: 'standard' })).toBeUndefined()
  })

  it('are named for the look, not for a need', () => {
    for (const preset of DISPLAY_PRESETS) expect(preset.label.message).not.toMatch(/vision|blind|impair/i)
  })
})

describe('contrast', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('follows the device out of the box, and a choice made here wins', () => {
    expect(DEFAULT_DISPLAY.contrast).toBe('device')
    expect(highContrastOn('device', true)).toBe(true)
    expect(highContrastOn('device', false)).toBe(false)
    expect(highContrastOn('standard', true)).toBe(false)
    expect(highContrastOn('high', false)).toBe(true)
  })

  it('is stored as the choice, never as what the device said', () => {
    expect(toContent(DEFAULT_DISPLAY).contrast).toBe('device')
    expect(parseDisplay({ contrast: 'standard' }).contrast).toBe('standard')
    expect(parseDisplay({ contrast: 'device' }).contrast).toBe('device')
    // Written before there was a choice to make, or by a client that does
    // not know the field: the device decides.
    expect(parseDisplay({ text_scale: 125 }).contrast).toBe('device')
  })

  it("asks the device, and takes no answer for a no", () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-contrast: more)' }))
    expect(deviceWantsMoreContrast()).toBe(true)
    vi.stubGlobal('matchMedia', undefined)
    expect(deviceWantsMoreContrast()).toBe(false)
    vi.stubGlobal('matchMedia', () => {
      throw new Error('not supported')
    })
    expect(deviceWantsMoreContrast()).toBe(false)
  })
})

describe('applyDisplay', () => {
  const root = document.documentElement
  afterEach(() => applyDisplay(root, DEFAULT_DISPLAY))

  it('marks the page for the styles and sizes the text', () => {
    applyDisplay(root, strong)
    expect(root.dataset.contrast).toBe('high')
    expect(root.dataset.controls).toBe('large')
    expect(root.style.fontSize).toBe('150%')
    expect(root.style.getPropertyValue('--text-scale')).toBe('1.5')
  })

  it('draws high contrast when the device asks and nothing else was chosen', () => {
    applyDisplay(root, DEFAULT_DISPLAY, true)
    expect(root.dataset.contrast).toBe('high')
    applyDisplay(root, { ...DEFAULT_DISPLAY, contrast: 'standard' }, true)
    expect(root.dataset.contrast).toBeUndefined()
  })

  it('leaves the page as the browser drew it by default', () => {
    applyDisplay(root, { contrast: 'high', largeControls: true, textScale: 200 })
    applyDisplay(root, DEFAULT_DISPLAY)
    expect(root.dataset.contrast).toBeUndefined()
    expect(root.dataset.controls).toBeUndefined()
    // Empty, not "100%": the browser's own size and anything the person set
    // in it stay in charge.
    expect(root.style.fontSize).toBe('')
    expect(root.style.getPropertyValue('--text-scale')).toBe('')
  })
})

describe('the browser copy', () => {
  it('is read back as it was saved', () => {
    const storage = memoryStorage()
    saveDisplay(storage, strong)
    expect(JSON.parse(storage.data[DISPLAY_KEY])).toEqual(toContent(strong))
    expect(loadDisplay(storage)).toEqual(strong)
  })

  it('is the default when missing, broken, or not allowed', () => {
    expect(loadDisplay(memoryStorage())).toEqual(DEFAULT_DISPLAY)
    expect(loadDisplay(memoryStorage({ [DISPLAY_KEY]: '{not json' }))).toEqual(DEFAULT_DISPLAY)
    expect(loadDisplay(undefined)).toEqual(DEFAULT_DISPLAY)
    const refusing = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(loadDisplay(refusing)).toEqual(DEFAULT_DISPLAY)
    expect(() => saveDisplay(refusing, DEFAULT_DISPLAY)).not.toThrow()
  })
})
