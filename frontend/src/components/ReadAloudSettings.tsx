import { useEffect, useId, useRef, useState } from 'react'
import { useLingui, Trans } from '@lingui/react/macro'
import { useReadAloud } from '../a11y/readAloud'
import Toggle from './ui/Toggle'
import { HEADER_PANEL } from './ui/headerPanel'
import { usePaletteAction } from '../palette/paletteContext'

/**
 * Reading aloud: the switch for new messages, the voice, its speed and pitch,
 * and a way to stop.
 *
 * Built like the privacy panel beside it: a button in the channel header that
 * opens a small dialog, Escape closes it, and the focus goes in and comes back.
 * While anything is being read, a Stop button stands next to it, so that
 * stopping never means finding the message that is being read.
 */
export default function ReadAloudSettings() {
  const readAloud = useReadAloud()
  const { settings, update, voices, speaking } = readAloud
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  const ids = useId()
  const { t, i18n } = useLingui()
  // Opening moves the focus into the panel, as a click does.
  usePaletteAction({
    id: 'read-aloud',
    label: t`Read-aloud settings`,
    keywords: t`speech voice speak`,
    scope: 'workspace',
    run: () => setOpen(true),
  })
  // "1.5" in English, "1,5" in German: a number written the way the page's
  // language writes it, here and in what a screen reader says for the slider.
  const oneDecimal = (value: number): string =>
    i18n.number(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const rate = oneDecimal(settings.rate)

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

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

  if (!readAloud.available) return null

  return (
    // Not positioned: the panel hangs from the header's group of settings.
    <div className="flex items-center gap-1">
      {speaking && (
        <button
          type="button"
          onClick={readAloud.stop}
          className="rounded-md bg-purple-600 px-2 py-1 text-xs font-medium text-white transition-colors hover:bg-purple-700"
        >
          <Trans>Stop reading</Trans>
        </button>
      )}
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t`Read-aloud settings`}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"
          />
        </svg>
        <span className="hidden sm:inline">
          <Trans>Read aloud</Trans>
        </span>
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label={t`Read-aloud settings`}
          tabIndex={-1}
          className={`${HEADER_PANEL} z-40 rounded-xl bg-gray-800 p-4 shadow-2xl ring-1 ring-gray-700 focus:outline-hidden`}
        >
          <h2 className="text-sm font-semibold text-white">
            <Trans>Read aloud</Trans>
          </h2>
          <p className="mt-1 text-xs text-gray-300">
            <Trans>Any message can be read out from its own row of buttons. Your browser does the
            speaking, on this device.</Trans>
          </p>

          <div className="mt-2 divide-y divide-gray-700">
            <div className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white">
                  <Trans>Read new messages aloud</Trans>
                </p>
                <p id={`${ids}-continuous`} className="mt-0.5 text-xs text-gray-300">
                  <Trans>Messages arriving in the channel you have open are read out, one after the
                  other. Your own are not.</Trans>
                </p>
              </div>
              <Toggle
                on={settings.continuous}
                onChange={() => update({ continuous: !settings.continuous })}
                label={t`Read new messages aloud`}
                describedBy={`${ids}-continuous`}
              />
            </div>

            <div className="py-3">
              <label htmlFor={`${ids}-voice`} className="text-sm font-medium text-white">
                <Trans>Voice</Trans>
              </label>
              <select
                id={`${ids}-voice`}
                value={settings.voiceURI ?? ''}
                onChange={(e) => update({ voiceURI: e.target.value || null })}
                className="mt-1 w-full rounded-md bg-gray-700 px-2 py-1.5 text-sm text-white"
              >
                <option value="">{t`The device's default`}</option>
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </div>

            <div className="py-3">
              <label htmlFor={`${ids}-rate`} className="flex justify-between text-sm font-medium text-white">
                <span>
                  <Trans>Speed</Trans>
                </span>
                <span className="font-normal text-gray-300">{rate}×</span>
              </label>
              <input
                id={`${ids}-rate`}
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={settings.rate}
                aria-valuetext={t`${rate} times normal speed`}
                onChange={(e) => update({ rate: Number(e.target.value) })}
                className="mt-1 w-full accent-purple-500"
              />
            </div>

            <div className="py-3">
              <label htmlFor={`${ids}-pitch`} className="flex justify-between text-sm font-medium text-white">
                <span>
                  <Trans>Pitch</Trans>
                </span>
                <span className="font-normal text-gray-300">{oneDecimal(settings.pitch)}</span>
              </label>
              <input
                id={`${ids}-pitch`}
                type="range"
                min={0.5}
                max={1.5}
                step={0.1}
                value={settings.pitch}
                onChange={(e) => update({ pitch: Number(e.target.value) })}
                className="mt-1 w-full accent-purple-500"
              />
            </div>
          </div>

          <p className="mt-1 text-xs text-gray-300">
            <Trans>Only voices installed on this device are offered. Voices that would send the text to
            a speech service on the internet are left out.</Trans>
          </p>

          <div className="mt-3 flex justify-between">
            <button
              type="button"
              onClick={() => readAloud.read('sample', t`This is how Trapez reads a message to you.`)}
              className="rounded-md px-3 py-1.5 text-sm text-gray-200 transition-colors hover:bg-gray-700 hover:text-white"
            >
              <Trans>Try it</Trans>
            </button>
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
