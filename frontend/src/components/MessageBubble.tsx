import { useEffect, useRef, useState } from 'react'
import type { MatrixMessage } from '../types/matrix'
import { useMatrix } from '../hooks/useMatrix'
import { toggleCheckbox } from '../utils/markdown'
import AuthImg from './AuthImg'
import UrlPreview from './UrlPreview'

const URL_RE = /https?:\/\/[^\s<>"']+/g

function initials(name: string) {
  return name.split(/[\s_-]/).map((p) => p[0]).join('').toUpperCase().slice(0, 2)
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Fetches a file with auth headers and returns a blob URL — used for video/audio
function useAuthUrl(mxcUrl: string | undefined) {
  const { mxcToHttp, getAccessToken } = useMatrix()
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const ref = useRef<string | null>(null)

  useEffect(() => {
    if (!mxcUrl) return
    const httpUrl = mxcToHttp(mxcUrl)
    if (!httpUrl) return
    const token = getAccessToken()
    let cancelled = false
    fetch(httpUrl, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.blob() })
      .then((blob) => {
        if (cancelled) return
        if (ref.current) URL.revokeObjectURL(ref.current)
        const u = URL.createObjectURL(blob)
        ref.current = u
        setBlobUrl(u)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [mxcUrl, mxcToHttp, getAccessToken])

  useEffect(() => () => { if (ref.current) URL.revokeObjectURL(ref.current) }, [])
  return blobUrl
}

// Download a file with auth headers and trigger a browser save dialog
async function downloadFile(
  mxcUrl: string,
  filename: string,
  mimeType: string | undefined,
  mxcToHttp: (u: string) => string | null,
  getAccessToken: () => string | null,
) {
  const url = mxcToHttp(mxcUrl)
  if (!url) return
  const token = getAccessToken()
  const r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  const blob = await r.blob()
  const objectUrl = URL.createObjectURL(blob)

  // PDFs: open in new tab so the browser PDF viewer handles it
  if (mimeType === 'application/pdf' || mimeType?.startsWith('text/')) {
    window.open(objectUrl, '_blank')
  } else {
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = filename
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000)
}

// ── File attachment renderers ────────────────────────────────────────────────

function ImageAttachment({ message }: { message: MatrixMessage }) {
  return (
    <div className="mt-1.5 max-w-sm overflow-hidden rounded-lg border border-gray-200">
      <div
        className="relative bg-gray-100"
        style={{ maxHeight: 320 }}
      >
        <AuthImg
          mxcUrl={message.fileUrl}
          size={600}
          className="block max-h-80 w-auto max-w-full object-contain"
          alt={message.fileName ?? 'image'}
        />
      </div>
      <div className="flex items-center justify-between px-2 py-1 text-xs text-gray-500">
        <span className="truncate">{message.fileName}</span>
        {message.fileSize != null && <span className="ml-2 flex-shrink-0">{formatSize(message.fileSize)}</span>}
      </div>
    </div>
  )
}

function VideoAttachment({ message }: { message: MatrixMessage }) {
  const blobUrl = useAuthUrl(message.fileUrl)
  return (
    <div className="mt-1.5 max-w-sm overflow-hidden rounded-lg border border-gray-200 bg-black">
      {blobUrl
        ? <video controls src={blobUrl} className="max-h-64 w-full" preload="metadata" />
        : <div className="flex h-24 items-center justify-center text-xs text-gray-400">Loading video…</div>
      }
      <div className="px-2 py-1 text-xs text-gray-500">{message.fileName}</div>
    </div>
  )
}

function AudioAttachment({ message }: { message: MatrixMessage }) {
  const blobUrl = useAuthUrl(message.fileUrl)
  return (
    <div className="mt-1.5 max-w-sm rounded-lg border border-gray-200 bg-gray-50 p-2">
      {blobUrl
        ? <audio controls src={blobUrl} className="w-full" />
        : <p className="text-xs text-gray-400">Loading audio…</p>
      }
      <p className="mt-1 truncate text-xs text-gray-500">{message.fileName}</p>
    </div>
  )
}

function FileAttachment({ message }: { message: MatrixMessage }) {
  const { mxcToHttp, getAccessToken } = useMatrix()
  const [downloading, setDownloading] = useState(false)

  async function handleDownload() {
    if (!message.fileUrl) return
    setDownloading(true)
    try {
      await downloadFile(message.fileUrl, message.fileName ?? 'file', message.mimeType, mxcToHttp, getAccessToken)
    } finally {
      setDownloading(false)
    }
  }

  const isPdf = message.mimeType === 'application/pdf'

  return (
    <button
      onClick={handleDownload}
      disabled={downloading}
      className="mt-1.5 flex max-w-xs items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-left transition-colors hover:bg-gray-100 disabled:opacity-60"
    >
      {/* File icon */}
      <svg className="h-8 w-8 flex-shrink-0 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-gray-800">{message.fileName}</p>
        <p className="text-xs text-gray-400">
          {message.mimeType ?? 'File'}
          {message.fileSize != null && ` · ${formatSize(message.fileSize)}`}
        </p>
      </div>
      <span className="flex-shrink-0 text-xs text-purple-600">
        {downloading ? '…' : isPdf ? 'Open' : 'Download'}
      </span>
    </button>
  )
}

// ── Main bubble ──────────────────────────────────────────────────────────────

interface Props {
  message: MatrixMessage
  isThread?: boolean
}

export default function MessageBubble({ message, isThread = false }: Props) {
  const { openThread, messages, sendEdit } = useMatrix()

  function handleProseClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement
    if (target.tagName !== 'INPUT' || (target as HTMLInputElement).type !== 'checkbox') return
    e.preventDefault()
    const container = e.currentTarget
    const checkboxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    const idx = checkboxes.indexOf(target as HTMLInputElement)
    if (idx === -1) return
    const newBody = toggleCheckbox(message.body, idx)
    sendEdit(message.roomId, message.eventId, newBody).catch(console.error)
  }

  const rootMsg = !isThread && message.threadRootEventId
    ? messages.find((m) => m.eventId === message.threadRootEventId)
    : undefined
  const isChannelThreadReply = !isThread && !!message.threadRootEventId

  // Extract first URL from plain-text body for link preview (text messages only)
  const firstUrl = message.msgtype === 'm.text'
    ? (message.body.match(URL_RE) ?? [])[0]
    : undefined

  return (
    <div className="group flex gap-3 px-4 py-1.5 hover:bg-gray-50 rounded-lg">
      {/* Avatar */}
      <div className="relative mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple-600 text-xs font-bold text-white">
        {initials(message.senderDisplayName)}
        {message.senderAvatarUrl && (
          <div className="absolute inset-0">
            <AuthImg mxcUrl={message.senderAvatarUrl} size={64} className="h-full w-full object-cover" alt={message.senderDisplayName} />
          </div>
        )}
      </div>

      {/* Content */}
      <div className={`min-w-0 flex-1 ${isChannelThreadReply ? 'border-l-2 border-gray-400 pl-2' : ''}`}>
        {/* Thread context header */}
        {isChannelThreadReply && (
          <button
            onClick={() => openThread(message.threadRootEventId!)}
            className="mb-1 flex w-full items-center gap-1.5 text-left"
          >
            <svg className="h-3 w-3 flex-shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
            </svg>
            <span className="truncate text-xs text-gray-400">
              {rootMsg ? (
                <>
                  <span className="font-medium text-gray-500">{rootMsg.senderDisplayName}</span>
                  {': '}
                  <span className="italic">
                    {rootMsg.body.length > 60 ? `${rootMsg.body.slice(0, 60)}…` : rootMsg.body}
                  </span>
                </>
              ) : (
                <span className="italic">thread reply</span>
              )}
            </span>
          </button>
        )}

        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold text-gray-900">{message.senderDisplayName}</span>
          <span className="text-xs text-gray-400">{formatTime(message.timestamp)}</span>
        </div>

        {/* Message body — text, file, image, video, audio */}
        {message.msgtype === 'm.text' && (
          message.formattedBody
            ? (
              <div
                className="prose-msg text-sm text-gray-800 break-words"
                dangerouslySetInnerHTML={{ __html: message.formattedBody }}
                onClick={handleProseClick}
              />
            )
            : <p className="text-sm text-gray-800 break-words whitespace-pre-wrap">{message.body}</p>
        )}
        {message.msgtype === 'm.image' && <ImageAttachment message={message} />}
        {message.msgtype === 'm.video' && <VideoAttachment message={message} />}
        {message.msgtype === 'm.audio' && <AudioAttachment message={message} />}
        {message.msgtype === 'm.file' && <FileAttachment message={message} />}

        {/* URL preview — first URL in text messages */}
        {firstUrl && <UrlPreview url={firstUrl} />}

        {/* Thread reply count */}
        {!isThread && !isChannelThreadReply && message.replyCount > 0 && (
          <button
            onClick={() => openThread(message.eventId)}
            className="mt-1 flex items-center gap-1 text-xs font-medium text-purple-600 hover:text-purple-500 hover:underline"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6m-6 4h10M5 20l-2 2V6a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H7l-2 2z" />
            </svg>
            {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
          </button>
        )}
      </div>

      {/* Hover actions */}
      {!isThread && !isChannelThreadReply && (
        <div className="hidden group-hover:flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => openThread(message.eventId)}
            title="Reply in thread"
            className="rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700 text-xs"
          >
            ↩ Thread
          </button>
        </div>
      )}
    </div>
  )
}
