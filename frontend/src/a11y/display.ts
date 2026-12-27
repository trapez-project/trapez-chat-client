/**
 * How the client is drawn: contrast, the size of the controls, and the size
 * of the text.
 *
 * Three plain settings, and presets on top of them. A preset is a way of
 * choosing — "high contrast, large text" sets three values in one go — but it
 * is never stored. Only the three values are.
 *
 * **Contrast follows the device unless somebody chooses.** A phone or a
 * computer whose person has switched on "Increase contrast" tells every web
 * page so (`prefers-contrast: more`), and Trapez listens: out of the box the
 * contrast setting is `device`, and high contrast comes on and goes off with
 * the device's own switch. Choosing Standard or High here overrides that, on
 * every device of the account, until somebody chooses "Same as this device"
 * again. What is stored is still only what the screen does — `device`,
 * `standard` or `high` — and the device's answer itself is never stored,
 * because it is a fact about one machine and not a choice.
 *
 * **Why the values and not the preset.** These settings are kept in the
 * account, as `chat.trapez.display` account data, so that a phone and a laptop
 * signed in to the same account look the same. Account data lies unencrypted
 * in the homeserver's database, where an administrator can read it. A stored
 * "low-vision mode: on" says something about a person's health, which the GDPR
 * protects as a special category (Art. 9). "High contrast, text at 150%" says
 * what the screen looks like — something plenty of people choose for glare, a
 * projector or a long day — and nothing about why.
 *
 * Each value is also kept in this browser, so that the page is drawn right
 * from its very first frame, before there is a session to read the account
 * from — the sign-in screen included. The account wins whenever it has an
 * answer.
 *
 * Nothing here touches React: the page applies the stored value in `main.tsx`
 * before the first render, which is what keeps a large-text user from seeing
 * the small page flash past on every load.
 */

import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'

/** The text sizes on offer, in percent of the browser's own size. */
export const TEXT_SCALES = [100, 125, 150, 175, 200] as const
export type TextScale = (typeof TEXT_SCALES)[number]

/**
 * Whether the screen is drawn in high contrast: near-black on white and
 * near-white on black, firm lines, no shadows. `device` does what the phone
 * or computer asks for, which is the default.
 */
export type ContrastChoice = 'device' | 'standard' | 'high'

export interface DisplaySettings {
  contrast: ContrastChoice
  /** More room in and around every button, field and row. */
  largeControls: boolean
  textScale: TextScale
}

export const DEFAULT_DISPLAY: DisplaySettings = { contrast: 'device', largeControls: false, textScale: 100 }

export interface DisplayPreset {
  id: string
  /** Translated where it is shown: a module-level constant cannot know the language yet. */
  label: MessageDescriptor
  description: MessageDescriptor
  settings: DisplaySettings
}

/**
 * Ways of choosing several settings at once. Named for what the screen will
 * look like, not for whom it suits: the choice is about the screen, and a
 * label such as "low vision" would invite the very conclusion that storing
 * plain values is meant to avoid.
 */
export const DISPLAY_PRESETS: readonly DisplayPreset[] = [
  {
    id: 'standard',
    label: msg`Standard`,
    description: msg`How Trapez looks out of the box. Contrast follows this device.`,
    settings: DEFAULT_DISPLAY,
  },
  {
    id: 'large-text',
    label: msg`Large text`,
    description: msg`Text at 150%. Contrast follows this device.`,
    settings: { contrast: 'device', largeControls: false, textScale: 150 },
  },
  {
    id: 'high-contrast-large',
    label: msg`High contrast, large text`,
    description: msg`High contrast, large controls and text at 150%.`,
    settings: { contrast: 'high', largeControls: true, textScale: 150 },
  },
]

/** The preset these settings amount to, if any: a hand-tuned mix has none. */
export function matchingPreset(settings: DisplaySettings): DisplayPreset | undefined {
  return DISPLAY_PRESETS.find((preset) => sameDisplay(preset.settings, settings))
}

/** The account data event the settings travel in. */
export const DISPLAY_EVENT = 'chat.trapez.display'

/** Where this browser keeps its copy. */
export const DISPLAY_KEY = 'trapez.display'

/** The shape on the wire: snake case, the way Matrix spells its own content. */
export interface DisplayContent {
  contrast?: ContrastChoice
  controls?: 'standard' | 'large'
  text_scale?: number
}

export function toContent(settings: DisplaySettings): DisplayContent {
  return {
    contrast: settings.contrast,
    controls: settings.largeControls ? 'large' : 'standard',
    text_scale: settings.textScale,
  }
}

/**
 * Reads settings from anything at all: account data written by an older or
 * newer client, a hand-edited value, or nothing. What cannot be understood
 * falls back to the default, field by field, so that one odd value does not
 * throw away the others.
 */
export function parseDisplay(raw: unknown): DisplaySettings {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_DISPLAY
  const content = raw as Record<string, unknown>
  const scale = content.text_scale
  return {
    // Anything else, the field missing included, follows the device.
    contrast: content.contrast === 'high' || content.contrast === 'standard' ? content.contrast : 'device',
    largeControls: content.controls === 'large',
    textScale: TEXT_SCALES.includes(scale as TextScale) ? (scale as TextScale) : DEFAULT_DISPLAY.textScale,
  }
}

export function sameDisplay(a: DisplaySettings, b: DisplaySettings): boolean {
  return a.contrast === b.contrast && a.largeControls === b.largeControls && a.textScale === b.textScale
}

/** The question a device answers yes to when its person wants more contrast. */
export const MORE_CONTRAST = '(prefers-contrast: more)'

/**
 * Whether this device asks for more contrast right now. No answer — an old
 * browser, or a test without `matchMedia` — counts as no.
 */
export function deviceWantsMoreContrast(): boolean {
  try {
    return globalThis.matchMedia?.(MORE_CONTRAST).matches ?? false
  } catch {
    return false
  }
}

/** Whether high contrast is on, given the setting and what the device asks for. */
export function highContrastOn(contrast: ContrastChoice, deviceWantsMore: boolean): boolean {
  return contrast === 'high' || (contrast === 'device' && deviceWantsMore)
}

/**
 * Draws the page with these settings.
 *
 * The text size goes on the root element as a percentage, so that it
 * multiplies whatever size the person has already set in the browser instead
 * of replacing it. Everything in the client is measured in rem, so text,
 * padding and the panels grow with it — the padding and panels at half the
 * rate, which `index.css` explains.
 *
 * Contrast and controls are data attributes; `index.css` says what each one
 * changes. The contrast attribute says what is drawn, after the device has
 * had its say, so the stylesheet has one rule to follow and not two.
 */
export function applyDisplay(root: HTMLElement, settings: DisplaySettings, deviceWantsMore = false): void {
  if (highContrastOn(settings.contrast, deviceWantsMore)) root.dataset.contrast = 'high'
  else delete root.dataset.contrast
  if (settings.largeControls) root.dataset.controls = 'large'
  else delete root.dataset.controls
  if (settings.textScale === 100) {
    root.style.fontSize = ''
    root.style.removeProperty('--text-scale')
  } else {
    root.style.fontSize = `${settings.textScale}%`
    // For the spacing, which grows more slowly than the text; see index.css.
    root.style.setProperty('--text-scale', String(settings.textScale / 100))
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

/** This browser's copy, or the default where there is none or no storage. */
export function loadDisplay(storage: Pick<Storage, 'getItem'> | undefined): DisplaySettings {
  try {
    const raw = storage?.getItem(DISPLAY_KEY)
    return raw ? parseDisplay(JSON.parse(raw)) : DEFAULT_DISPLAY
  } catch {
    // Storage switched off, or a value that is not JSON. Neither is worth
    // refusing to draw the page over.
    return DEFAULT_DISPLAY
  }
}

export function saveDisplay(storage: Store | undefined, settings: DisplaySettings): void {
  try {
    storage?.setItem(DISPLAY_KEY, JSON.stringify(toContent(settings)))
  } catch {
    // A full or forbidden storage costs the next page load its first frame,
    // nothing more: the account still has the setting.
  }
}

/** `localStorage`, where the browser lets us have it. */
export function browserStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}
