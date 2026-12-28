import { useEffect, useId, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import LanguageSelect from './LanguageSelect'
import {
  DISPLAY_PRESETS,
  TEXT_SCALES,
  matchingPreset,
  type ContrastChoice,
  type TextScale,
} from '../a11y/display'
import Toggle from './ui/Toggle'
import { HEADER_PANEL } from './ui/headerPanel'
import { usePaletteAction } from '../palette/paletteContext'

/**
 * How Trapez looks and which language it speaks: contrast, the size of the
 * controls and of the text, with presets that set those three at once, and
 * the language above them.
 *
 * A preset is only a way of choosing. What is saved to the account is the
 * three values, never the name of the preset, for the reason given in
 * `a11y/display.ts`.
 *
 * Built like the privacy panel beside it — a button in the channel header,
 * a small dialog, Escape closes it, and the focus goes in and comes back.
 * Every change shows at once, so the right size is found by looking rather
 * than by guessing.
 */
export default function DisplaySettings() {
  const { display, setDisplay, deviceMoreContrast } = useMatrix()
  const { t, i18n } = useLingui()
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  // Opening moves the focus into the panel, as a click does.
  usePaletteAction({
    id: 'display',
    label: t`Display settings`,
    keywords: t`theme contrast text size dark light`,
    scope: 'workspace',
    run: () => setOpen(true),
  })
  const ids = useId()
  const preset = matchingPreset(display)

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // See PrivacySettings: without `hasOpened` the first render would pull the
  // focus to this button on every page load.
  const hasOpened = useRef(false)
  useEffect(() => {
    if (open) {
      hasOpened.current = true
      // Without `preventScroll` the browser scrolls the conversation to
      // bring the panel into view, and the header goes off the top with it.
      dialogRef.current?.focus({ preventScroll: true })
    } else if (hasOpened.current) {
      openerRef.current?.focus({ preventScroll: true })
    }
  }, [open])

  // Not positioned itself: the panel hangs from the header's group of
  // settings, as the comment there explains.
  return (
    <div>
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t`Display settings`}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
      >
        <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7S2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        {/* The word on wider screens; on a phone the eye alone, so that the
            header does not take half the screen. The name stays either way. */}
        <span className="hidden sm:inline"><Trans>Display</Trans></span>
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label={t`Display settings`}
          tabIndex={-1}
          className={`${HEADER_PANEL} z-40 rounded-xl bg-gray-800 p-4 shadow-2xl ring-1 ring-gray-700 focus:outline-hidden`}
        >
          <h2 className="text-sm font-semibold text-white"><Trans>Display</Trans></h2>
          <p className="mt-1 text-xs text-gray-300">
            <Trans>Saved to your account, so every device you sign in on looks the same.</Trans>
          </p>

          <div className="mt-3 flex items-center gap-3">
            <LanguageSelect
              labelClassName="min-w-0 flex-1 text-sm font-medium text-white"
              selectClassName="rounded-md bg-gray-700 px-2 py-1 text-sm text-white ring-1 ring-gray-600"
            />
          </div>

          {/* Buttons that say whether they are pressed, rather than radio
              buttons: a mix tuned by hand matches no preset, and a radio group
              with nothing selected reads as a form left unfinished. */}
          <div role="group" aria-label={t`Presets`} className="mt-3 flex flex-wrap gap-2">
            {DISPLAY_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={preset?.id === p.id}
                aria-describedby={`${ids}-${p.id}`}
                onClick={() => setDisplay(p.settings)}
                className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                  preset?.id === p.id
                    ? 'bg-purple-600 font-medium text-white'
                    : 'bg-gray-700 text-gray-100 hover:bg-gray-600'
                }`}
              >
                {i18n._(p.label)}
              </button>
            ))}
            {/* Outside the buttons, or they would be part of each name. Hidden,
                because a description is still read from a hidden element and
                a screen reader browsing the dialog should not meet the same
                sentences a second time as loose text. */}
            {DISPLAY_PRESETS.map((p) => (
              <span key={p.id} id={`${ids}-${p.id}`} hidden>
                {i18n._(p.description)}
              </span>
            ))}
          </div>

          <div className="mt-2 divide-y divide-gray-700">
            {/* Three choices, not a switch: out of the box Trapez does what
                the device asks for, and a switch could not say "as the
                device says" — nor offer the way back to it. */}
            <div className="py-3">
              <div className="flex items-center gap-3">
                <label htmlFor={`${ids}-contrast`} className="min-w-0 flex-1 text-sm font-medium text-white">
                  <Trans>Contrast</Trans>
                </label>
                <select
                  id={`${ids}-contrast`}
                  value={display.contrast}
                  aria-describedby={`${ids}-contrast-note`}
                  onChange={(e) => setDisplay({ contrast: e.target.value as ContrastChoice })}
                  className="rounded-md bg-gray-700 px-2 py-1 text-sm text-white ring-1 ring-gray-600"
                >
                  <option value="device">{t`Same as this device`}</option>
                  <option value="standard">{t`Standard`}</option>
                  <option value="high">{t`High`}</option>
                </select>
              </div>
              <p id={`${ids}-contrast-note`} className="mt-1 text-xs text-gray-300">
                <Trans>High contrast is black on white and white on black, with firm lines.</Trans>
                {display.contrast === 'device' &&
                  ' ' + (deviceMoreContrast
                    ? t`This device asks for more contrast, so it is on.`
                    : t`This device does not ask for more contrast, so it is off.`)}
              </p>
            </div>

            <div className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white"><Trans>Large controls</Trans></p>
                <p id={`${ids}-controls`} className="mt-0.5 text-xs text-gray-300">
                  <Trans>More room in and around every button and field.</Trans>
                </p>
              </div>
              <Toggle
                on={display.largeControls}
                onChange={() => setDisplay({ largeControls: !display.largeControls })}
                label={t`Large controls`}
                describedBy={`${ids}-controls`}
              />
            </div>

            <div className="flex items-center gap-3 py-3">
              <label htmlFor={`${ids}-text-size`} className="min-w-0 flex-1 text-sm font-medium text-white">
                <Trans>Text size</Trans>
              </label>
              <select
                id={`${ids}-text-size`}
                value={display.textScale}
                onChange={(e) => setDisplay({ textScale: Number(e.target.value) as TextScale })}
                className="rounded-md bg-gray-700 px-2 py-1 text-sm text-white ring-1 ring-gray-600"
              >
                {TEXT_SCALES.map((scale) => (
                  <option key={scale} value={scale}>
                    {scale === 100 ? t`100% (standard)` : `${scale}%`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-1.5 text-sm text-gray-200 transition-colors hover:bg-gray-700 hover:text-white"
            >
              <Trans>Close</Trans>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
