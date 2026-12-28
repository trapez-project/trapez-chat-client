import { useId, useState } from 'react'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import Dialog from '../a11y/Dialog'
import type { ExportFormat } from '../matrix/exportHistory'
import type { MatrixRoom } from '../types/matrix'
import { saveFile } from '../utils/saveFile'
import { plainError } from '../utils/plainError'
import { usePaletteAction } from '../palette/paletteContext'

type Status =
  | { state: 'idle' }
  | { state: 'loading'; messages: number }
  | { state: 'saved'; fileName: string; complete: boolean; messages: number }
  | { state: 'failed'; reason: string }

/**
 * Saving a conversation as a file: a button in the channel header and the
 * dialog it opens.
 *
 * The dialog says what the file will hold before anything is made — every
 * message the person can read, from the first, and in an encrypted room in
 * plain text — and then says what it did, including when the history stopped
 * short of the beginning. Loading a long history takes a while, so the count
 * of messages loaded so far is kept on screen and in a status line.
 */
export default function ExportHistory({ room }: { room: MatrixRoom }) {
  const { exportHistory, displayName, currentUserId } = useMatrix()
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  usePaletteAction({
    id: 'export',
    label: t`Export history`,
    keywords: t`download save file`,
    scope: 'conversation',
    run: () => setOpen(true),
  })
  const [format, setFormat] = useState<ExportFormat>('html')
  const [status, setStatus] = useState<Status>({ state: 'idle' })
  const ids = useId()
  const busy = status.state === 'loading'
  const roomName = room.name
  const loaded = status.state === 'loading' ? status.messages : 0

  function close() {
    if (busy) return
    setOpen(false)
    setStatus({ state: 'idle' })
  }

  async function run() {
    setStatus({ state: 'loading', messages: 0 })
    const me = currentUserId ?? ''
    const exportedBy = displayName && displayName !== me ? `${displayName} (${me})` : me
    try {
      const file = await exportHistory(room, format, exportedBy, (messages) =>
        setStatus({ state: 'loading', messages }),
      )
      saveFile(file.fileName, file.content, file.mimeType)
      setStatus({ state: 'saved', fileName: file.fileName, complete: file.complete, messages: file.messages })
    } catch (error) {
      setStatus({ state: 'failed', reason: plainError(error, t`The history could not be exported.`) })
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t`Export history`}
        title={t`Export history`}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
      >
        <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" />
        </svg>
      </button>

      {open && (
        <Dialog
          onClose={close}
          labelledBy={`${ids}-title`}
          panelClassName="w-96 max-w-[90vw] max-h-[90dvh] overflow-y-auto rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
        >
          <h2 id={`${ids}-title`} className="text-sm font-semibold text-white">
            <Trans>Export the history of {roomName}</Trans>
          </h2>
          <p className="mt-1 text-xs text-gray-300">
            <Trans>Every message you can read here, from the first one, saved as a file on this device.
            Pictures and files are listed by name, not included.</Trans>
          </p>
          {room.encrypted && (
            <p className="mt-2 rounded-md bg-gray-700 px-3 py-2 text-xs text-gray-100">
              <Trans>This conversation is encrypted. The file holds it in plain text: keep it as carefully
              as the conversation itself.</Trans>
            </p>
          )}

          <fieldset className="mt-3" disabled={busy}>
            <legend className="text-sm font-medium text-white"><Trans>Format</Trans></legend>
            <label className="mt-2 flex items-start gap-2 text-sm text-gray-100">
              <input
                type="radio"
                name={`${ids}-format`}
                value="html"
                checked={format === 'html'}
                onChange={() => setFormat('html')}
                className="mt-1 accent-purple-500"
              />
              <span>
                <Trans>A page to read</Trans>
                <span className="block text-xs text-gray-300"><Trans>Opens in any browser, also without Trapez (HTML)</Trans></span>
              </span>
            </label>
            <label className="mt-2 flex items-start gap-2 text-sm text-gray-100">
              <input
                type="radio"
                name={`${ids}-format`}
                value="json"
                checked={format === 'json'}
                onChange={() => setFormat('json')}
                className="mt-1 accent-purple-500"
              />
              <span>
                <Trans>Data for other programs</Trans>
                <span className="block text-xs text-gray-300"><Trans>Every message with its sender, time and thread (JSON)</Trans></span>
              </span>
            </label>
          </fieldset>

          <p role="status" className="mt-3 min-h-5 text-xs text-gray-200">
            {status.state === 'loading' &&
              (loaded === 0 ? (
                <Trans>Loading the history…</Trans>
              ) : (
                <Plural
                  value={loaded}
                  one="Loading the history… # message so far"
                  other="Loading the history… # messages so far"
                />
              ))}
            {status.state === 'saved' && (
              <>
                <SavedLine messages={status.messages} fileName={status.fileName} />
                {!status.complete && (
                  <>
                    {' '}
                    <Trans>The server gave no older messages, so the file starts later than the conversation.</Trans>
                  </>
                )}
              </>
            )}
          </p>
          {status.state === 'failed' && (
            <p role="alert" className="mt-1 text-xs text-red-300">
              {status.reason}
            </p>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={close}
              disabled={busy}
              className="rounded-md px-3 py-1.5 text-sm text-gray-200 transition-colors hover:bg-gray-700 hover:text-white disabled:opacity-50"
            >
              {status.state === 'saved' ? t`Close` : t`Cancel`}
            </button>
            <button
              type="button"
              onClick={() => void run()}
              disabled={busy}
              className="rounded-md bg-purple-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-purple-500 disabled:opacity-50"
            >
              {busy ? t`Exporting…` : t`Export`}
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

/** "Saved 12 messages as …", with the file's name a translator can place. */
function SavedLine({ messages, fileName }: { messages: number; fileName: string }) {
  return (
    <Plural value={messages} one={`Saved # message as ${fileName}.`} other={`Saved # messages as ${fileName}.`} />
  )
}
