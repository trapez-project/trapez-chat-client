import { useEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import Toggle from './ui/Toggle'
import type { PrivacySwitch } from '../hooks/useReadState'
import { HEADER_PANEL } from './ui/headerPanel'
import PreviewDomainsSettings from './PreviewDomainsSettings'
import { getAppConfig, type AppConfig } from '../appConfig'
import { usePaletteAction } from '../palette/paletteContext'

/**
 * The two switches a works council asks about.
 *
 * Read receipts and presence say when somebody read a message and when they
 * were at their desk. Which of them a person may change is not this
 * component's decision — the operator writes it in `config.json` and
 * `resolvePolicy` works it out. All that happens here is drawing what was
 * decided:
 *
 * - a switch the operator left to the person is a switch;
 * - a switch the operator forced on is shown and locked, with a line saying
 *   who decided, because somebody whose read receipts are being sent should
 *   be able to find that out;
 * - a switch the operator forced off is not here at all.
 *
 * Below them, while link previews are switched on, the list of domains whose
 * previews load without asking — see `PreviewDomainsSettings`. While they
 * are off, a sentence saying so, and that previews which come inside a
 * message still appear. The button appears whenever there is one of these
 * to show.
 */

function SettingRow({
  title,
  description,
  setting,
}: {
  title: string
  description: string
  setting: PrivacySwitch
}) {
  const { t } = useLingui()
  return (
    <div className="flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-white">{title}</p>
        <p className="mt-0.5 text-xs text-gray-300">{description}</p>
        {!setting.changeable && (
          <p className="mt-1 text-xs text-gray-300">
            <Trans>Set by your administrator. You cannot change this here.</Trans>
          </p>
        )}
      </div>
      {setting.changeable ? (
        <Toggle on={setting.enabled} onChange={() => setting.set(!setting.enabled)} label={title} />
      ) : (
        // Not a disabled switch: a control that cannot be operated should not
        // be in the tab order pretending otherwise. The state is said in
        // words instead, which is also what a screen reader reads out.
        <span className="shrink-0 rounded-md bg-gray-700 px-2 py-1 text-xs text-gray-200">
          {setting.enabled ? t`On` : t`Off`}
        </span>
      )}
    </div>
  )
}

export default function PrivacySettings() {
  const { t } = useLingui()
  const { readReceiptsSetting: readReceipts, presenceSetting: presence } = useMatrix()
  const [previews, setPreviews] = useState<AppConfig['urlPreview'] | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    getAppConfig().then((cfg) => setPreviews(cfg.urlPreview))
  }, [])
  const dialogRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  // Opening moves the focus into the panel, as a click does.
  usePaletteAction({
    id: 'privacy',
    label: t`Privacy settings`,
    keywords: t`read receipts presence online link previews`,
    scope: 'workspace',
    run: () => setOpen(true),
  })

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Opening with the keyboard has to put the focus inside, and closing has to
  // give it back — otherwise the next Tab starts from the top of the page.
  //
  // `hasOpened` is not ceremony: without it this effect also runs on the
  // first render, and the client would steal the focus to a Privacy button
  // the moment anybody loads a page.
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

  const switches = readReceipts.shown || presence.shown
  const previewList = previews?.enabled === true
  // Said rather than left out: a preview that came inside somebody's message
  // still appears where this server fetches none, and without a word here
  // that looks like the setting not working.
  const previewsOff = previews?.enabled === false
  if (!switches && !previewList && !previewsOff) return null

  return (
    // Not positioned: the panel hangs from the header's group of settings.
    <div>
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t`Privacy settings`}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 3l7 3v5c0 4.4-3 8.3-7 10-4-1.7-7-5.6-7-10V6l7-3z"
          />
        </svg>
        <span className="hidden sm:inline"><Trans>Privacy</Trans></span>
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label={t`Privacy settings`}
          tabIndex={-1}
          className={`${HEADER_PANEL} z-40 rounded-xl bg-gray-800 p-4 shadow-2xl ring-1 ring-gray-700 focus:outline-hidden`}
        >
          <h2 className="text-sm font-semibold text-white"><Trans>Privacy</Trans></h2>
          <p className="mt-1 text-xs text-gray-300">
            <Trans>What this client tells the server about you.</Trans>
          </p>

          <div className="mt-2 divide-y divide-gray-700">
            {readReceipts.shown && (
              <SettingRow
                title={t`Send read receipts`}
                description={t`Other people in a channel can see that you have read their message.`}
                setting={readReceipts}
              />
            )}
            {presence.shown && (
              <SettingRow
                title={t`Show when I am online`}
                description={t`Other people can see whether you are at your desk.`}
                setting={presence}
              />
            )}
          </div>

          {switches && (
            <p className="mt-3 text-xs text-gray-300">
              <Trans>
                These switches control this app. Another app signed in to the same account, Element for
                instance, has its own.
              </Trans>
            </p>
          )}

          {previewsOff && (
            <section aria-labelledby="privacy-previews-off" className={switches ? 'mt-3 border-t border-gray-700 py-3' : 'py-3'}>
              <h3 id="privacy-previews-off" className="text-sm font-medium text-white"><Trans>Link previews</Trans></h3>
              <p className="mt-0.5 text-xs text-gray-300">
                <Trans>
                  Your server fetches no link previews, so a link shows none, and you cannot add one to a
                  message you write. A preview that comes inside somebody&apos;s message was fetched by
                  their server, and is shown with their name under it.
                </Trans>
              </p>
            </section>
          )}

          {previewList && (
            <div className={switches ? 'mt-3 border-t border-gray-700' : ''}>
              <PreviewDomainsSettings
                adminDomains={previews.domains}
                openRoomsAutomatic={previews.openRooms === 'automatic'}
              />
            </div>
          )}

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
