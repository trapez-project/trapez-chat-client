import { useId, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import Dialog from '../a11y/Dialog'
import type { ExportFormat } from '../matrix/exportHistory'
import type { MatrixRoom } from '../types/matrix'
import { saveFile } from '../utils/saveFile'
import { plainError } from '../utils/plainError'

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
  const [open, setOpen] = useState(false)
  const [format, setFormat] = useState<ExportFormat>('html')
  const [status, setStatus] = useState<Status>({ state: 'idle' })
  const ids = useId()
  const busy = status.state === 'loading'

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
      setStatus({ state: 'failed', reason: plainError(error, 'The history could not be exported.') })
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Export history"
        title="Export history"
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
            Export the history of {room.name}
          </h2>
          <p className="mt-1 text-xs text-gray-300">
            Every message you can read here, from the first one, saved as a file on this device.
            Pictures and files are listed by name, not included.
          </p>
          {room.encrypted && (
            <p className="mt-2 rounded-md bg-gray-700 px-3 py-2 text-xs text-gray-100">
              This conversation is encrypted. The file holds it in plain text: keep it as carefully
              as the conversation itself.
            </p>
          )}

          <fieldset className="mt-3" disabled={busy}>
            <legend className="text-sm font-medium text-white">Format</legend>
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
                A page to read
                <span className="block text-xs text-gray-300">Opens in any browser, also without Trapez (HTML)</span>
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
                Data for other programs
                <span className="block text-xs text-gray-300">Every message with its sender, time and thread (JSON)</span>
              </span>
            </label>
          </fieldset>

          <p role="status" className="mt-3 min-h-5 text-xs text-gray-200">
            {status.state === 'loading' &&
              (status.messages === 0 ? 'Loading the history…' : `Loading the history… ${status.messages} messages so far`)}
            {status.state === 'saved' &&
              `Saved ${status.messages} ${status.messages === 1 ? 'message' : 'messages'} as ${status.fileName}.` +
                (status.complete ? '' : ' The server gave no older messages, so the file starts later than the conversation.')}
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
              {status.state === 'saved' ? 'Close' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => void run()}
              disabled={busy}
              className="rounded-md bg-purple-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-purple-500 disabled:opacity-50"
            >
              {busy ? 'Exporting…' : 'Export'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
