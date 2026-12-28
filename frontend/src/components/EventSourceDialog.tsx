import { useEffect, useId, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import Dialog from '../a11y/Dialog'
import { useMatrix } from '../hooks/useMatrix'
import { KEY_LEFT_OUT } from '../matrix/eventSource'
import { copyText } from '../utils/clipboard'

/**
 * The raw event behind a message — "View source" — for somebody looking for
 * a fault, or wanting to see what the server actually holds.
 *
 * In an encrypted room both halves are shown: the event as this device reads
 * it, and the encrypted envelope the server stores. The second is the claim
 * in doc/encryption.md made visible, and it is the half a support ticket
 * usually needs. File keys are left out of both (see `withoutFileKeys`).
 */
export default function EventSourceDialog({ roomId, eventId, onClose }: {
  roomId: string
  eventId: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const { eventSource } = useMatrix()
  const [source] = useState(() => eventSource(roomId, eventId))
  const ids = useId()
  const keysLeftOut = source !== null && JSON.stringify(source).includes(`"${KEY_LEFT_OUT}"`)

  return (
    <Dialog
      onClose={onClose}
      labelledBy={`${ids}-title`}
      panelClassName="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      <h2 id={`${ids}-title`} className="text-sm font-semibold text-white"><Trans>Message source</Trans></h2>
      <p className="mt-1 truncate font-mono text-xs text-gray-300">{eventId}</p>

      {source === null ? (
        <p className="mt-3 text-sm text-gray-200">
          <Trans>This message is no longer loaded on this device. Scroll to it and try again.</Trans>
        </p>
      ) : (
        <div className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <SourceBlock
            title={source.stored ? t`As this device reads it, decrypted` : t`As the server holds it`}
            value={source.shown}
          />
          {source.stored && (
            <SourceBlock title={t`As the server holds it, encrypted`} value={source.stored} />
          )}
          {keysLeftOut && (
            <p className="text-xs text-gray-300">
              <Trans>
                The keys to its files are left out: whoever has a key and the file can open it, and source
                like this gets copied into tickets.
              </Trans>
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-3 py-1.5 text-sm text-gray-200 transition-colors hover:bg-gray-700 hover:text-white"
        >
          <Trans>Close</Trans>
        </button>
      </div>
    </Dialog>
  )
}

function SourceBlock({ title, value }: { title: string; value: Record<string, unknown> }) {
  const { t } = useLingui()
  const ids = useId()
  const text = JSON.stringify(value, null, 2)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)

  useEffect(() => {
    if (copied === null) return
    const timer = window.setTimeout(() => setCopied(null), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  return (
    <section aria-labelledby={`${ids}-title`}>
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${ids}-title`} className="text-xs font-medium text-gray-200">{title}</h3>
        <button
          type="button"
          onClick={() => void copyText(text).then((ok) => setCopied(ok ? 'yes' : 'no'))}
          className="rounded-md px-2 py-1 text-xs text-gray-200 ring-1 ring-gray-600 transition-colors hover:bg-gray-700 hover:text-white"
        >
          {copied === 'yes' ? t`Copied` : copied === 'no' ? t`Could not copy` : t`Copy`}
        </button>
      </div>
      {/* Focusable, so that a keyboard can scroll a long event sideways. */}
      <pre
        tabIndex={0}
        aria-labelledby={`${ids}-title`}
        className="mt-1 max-h-72 overflow-auto rounded-md bg-gray-900 p-3 font-mono text-xs leading-relaxed text-gray-100"
      >
        {text}
      </pre>
      <span role="status" className="sr-only">
        {copied === 'yes' ? t`Copied` : copied === 'no' ? t`Could not copy` : ''}
      </span>
    </section>
  )
}
