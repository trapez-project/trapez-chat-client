import { useId, useMemo, useState } from 'react'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import { t as tNow } from '@lingui/core/macro'
import { useMatrix } from '../hooks/useMatrix'
import Dialog from '../a11y/Dialog'
import { usePaletteAction } from '../palette/paletteContext'
import { filesOfKind, type ChannelFile, type FileKind } from '../matrix/channelFiles'
import { formatSize, saveAttachment } from '../utils/saveAttachment'
import { typeToOpen } from '../matrix/attachmentData'
import { plainError } from '../utils/plainError'
import type { MatrixRoom } from '../types/matrix'

type Shown = FileKind | 'all'

/** The last look further back, and how many files there were before it. */
type Looked = { state: 'idle' } | { state: 'looked'; before: number } | { state: 'failed' }

/**
 * Every file shared in a conversation, in one place: the channel and its
 * threads, newest first, with a choice of pictures, videos, audio or other
 * files.
 *
 * It lists what is loaded of the conversation, and says so. Further back is a
 * press away, a stretch at a time: a conversation of some years would
 * otherwise be fetched whole before anything showed, for the sake of a file
 * from last week. Each press goes back until it finds another file or the
 * start, through the same door as scrolling up, so the conversation on screen
 * holds what this list does.
 *
 * Nothing here is new to the server or to anybody in the room: it is the
 * room's own messages, read again.
 */
export default function ChannelFiles({ room }: { room: MatrixRoom }) {
  const { listFiles, loadOlderFiles, canLoadOlder, loadingOlder, messages, mxcToHttp, revealMessage } = useMatrix()
  const { t, i18n } = useLingui()
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState<Shown>('all')
  const [looked, setLooked] = useState<Looked>({ state: 'idle' })
  const [problem, setProblem] = useState<string | null>(null)
  const ids = useId()

  usePaletteAction({
    id: 'files',
    label: t`Files in this conversation`,
    keywords: t`attachments pictures documents downloads`,
    scope: 'conversation',
    run: () => setOpen(true),
  })

  const { files, unreadable } = useMemo(
    () => (open ? listFiles(messages) : { files: [], unreadable: 0 }),
    [open, listFiles, messages],
  )
  const more = looked.state === 'looked' ? files.length - looked.before : 0
  const listed = filesOfKind(files, shown)
  const count = (kind: Shown) => filesOfKind(files, kind).length

  function close() {
    setOpen(false)
    setShown('all')
    setLooked({ state: 'idle' })
    setProblem(null)
  }

  async function lookFurther() {
    if (loadingOlder) return
    setProblem(null)
    const before = files.length
    setLooked((await loadOlderFiles()) ? { state: 'looked', before } : { state: 'failed' })
  }

  async function save(file: ChannelFile) {
    setProblem(null)
    try {
      await saveAttachment(file.message, file.message.fileName ?? tNow`file`, mxcToHttp)
    } catch (error) {
      setProblem(plainError(error, tNow`The file could not be opened. Try again.`))
    }
  }

  async function show(file: ChannelFile) {
    setProblem(null)
    const where = await revealMessage(room.roomId, file.message.eventId)
    if (where === 'channel' || where === 'thread') close()
    else if (where === 'far') setProblem(tNow`That message is further back than could be loaded just now. Try again.`)
    else setProblem(tNow`That message is no longer there.`)
  }

  const kinds: { kind: Shown; label: string }[] = [
    { kind: 'all', label: t`All` },
    { kind: 'image', label: t`Pictures` },
    { kind: 'video', label: t`Videos` },
    { kind: 'audio', label: t`Audio` },
    { kind: 'file', label: t`Other files` },
  ]
  const roomName = room.name

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t`Files in this conversation`}
        title={t`Files in this conversation`}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
      >
        <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
      </button>

      {open && (
        <Dialog
          labelledBy={`${ids}-title`}
          onClose={close}
          panelClassName="flex max-h-[36rem] w-[28rem] max-w-[92vw] flex-col rounded-xl bg-white shadow-2xl ring-1 ring-gray-300"
        >
          <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
            <h2 id={`${ids}-title`} className="text-sm font-semibold text-gray-900">
              <Trans>Files in {roomName}</Trans>
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={t`Close the files`}
              className="rounded-sm px-2 text-lg leading-none text-gray-600 hover:text-gray-900"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <fieldset className="border-b border-gray-200 px-4 py-2">
            <legend className="sr-only"><Trans>Show</Trans></legend>
            <div className="flex flex-wrap gap-1.5">
              {kinds.map(({ kind, label }) => {
                const n = count(kind)
                return (
                  <label
                    key={kind}
                    className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-purple-600 ${
                      shown === kind ? 'border-purple-600 bg-purple-50 text-purple-900' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${ids}-kind`}
                      value={kind}
                      checked={shown === kind}
                      onChange={() => setShown(kind)}
                      className="sr-only"
                    />
                    {label} <span className="text-gray-600">({n})</span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {listed.length > 0 ? (
            <ul className="overflow-y-auto py-1" aria-labelledby={`${ids}-title`}>
              {listed.map((file) => {
                const name = file.message.fileName ?? file.message.body
                const sender = file.message.senderDisplayName || file.message.sender
                const when = i18n.date(new Date(file.message.timestamp), { dateStyle: 'medium', timeStyle: 'short' })
                const opens = typeToOpen(file.message.mimeType) !== null
                return (
                  <li key={file.message.eventId} className="flex gap-3 border-b border-gray-100 px-4 py-2 last:border-b-0">
                    <KindIcon kind={file.kind} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{name}</p>
                      <p className="text-xs text-gray-600">
                        {file.threadRootId ? (
                          <Trans>{sender}, {when}, in a thread</Trans>
                        ) : (
                          <Trans>{sender}, {when}</Trans>
                        )}
                        {file.message.fileSize != null && `, ${formatSize(file.message.fileSize)}`}
                      </p>
                      <div className="mt-1 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => save(file)}
                          aria-label={opens ? t`Open ${name}` : t`Download ${name}`}
                          className="rounded-sm text-xs font-medium text-purple-700 hover:underline"
                        >
                          {opens ? <Trans>Open</Trans> : <Trans>Download</Trans>}
                        </button>
                        <button
                          type="button"
                          onClick={() => show(file)}
                          // The visible words first, then which file: what a
                          // voice-control user says has to be in the name.
                          aria-label={file.threadRootId ? t`Show in the thread: ${name}` : t`Show in the conversation: ${name}`}
                          className="rounded-sm text-xs font-medium text-gray-700 hover:underline"
                        >
                          {file.threadRootId ? <Trans>Show in the thread</Trans> : <Trans>Show in the conversation</Trans>}
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-4 py-4 text-sm text-gray-700">
              {files.length > 0 ? (
                <Trans>None of the files found so far are of this kind.</Trans>
              ) : canLoadOlder ? (
                <Trans>There are no files in the part of the conversation that is loaded.</Trans>
              ) : (
                <Trans>Nobody has shared a file here.</Trans>
              )}
            </p>
          )}

          <div className="space-y-2 border-t border-gray-200 px-4 py-3">
            {unreadable > 0 && (
              <p className="text-xs text-amber-800">
                <Plural
                  value={unreadable}
                  one="# message here could not be decrypted on this device. If it is a file, it is not listed."
                  other="# messages here could not be decrypted on this device. Files among them are not listed."
                />
              </p>
            )}
            {problem && (
              <p role="alert" className="text-xs text-red-700">{problem}</p>
            )}
            <p role="status" className="min-h-4 text-xs text-gray-700">
              {loadingOlder ? (
                <Trans>Looking further back…</Trans>
              ) : more > 0 ? (
                <Plural value={more} one="# more file found." other="# more files found." />
              ) : looked.state === 'failed' ? (
                <Trans>Nothing older could be loaded just now. Try again.</Trans>
              ) : !canLoadOlder ? (
                <Trans>That is every file you can see here, back to the start.</Trans>
              ) : looked.state === 'looked' ? (
                <Trans>No files in that stretch. There is more before it.</Trans>
              ) : null}
            </p>
            {canLoadOlder && (
              <button
                type="button"
                onClick={lookFurther}
                aria-disabled={loadingOlder || undefined}
                className="rounded-md border border-gray-300 px-3 py-1 text-xs font-medium text-gray-800 hover:bg-gray-50 aria-disabled:opacity-60"
              >
                <Trans>Look further back</Trans>
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}

function KindIcon({ kind }: { kind: FileKind }) {
  const paths: Record<FileKind, string> = {
    image: 'M4 16l4.6-4.6a2 2 0 012.8 0L16 16m-2-2l1.6-1.6a2 2 0 012.8 0L20 14M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z',
    video: 'M15 10l4.6-2.3A1 1 0 0121 8.6v6.8a1 1 0 01-1.4.9L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z',
    audio: 'M9 19V6l12-3v13M9 19c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2zm12-3c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2z',
    file: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.6a1 1 0 01.7.3l5.4 5.4a1 1 0 01.3.7V19a2 2 0 01-2 2z',
  }
  return (
    <svg aria-hidden="true" className="mt-0.5 h-6 w-6 shrink-0 text-purple-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d={paths[kind]} />
    </svg>
  )
}
