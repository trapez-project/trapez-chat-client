import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import { plural, t } from '@lingui/core/macro'
import { jumpToMessage } from '../utils/jumpToMessage'
import type { MatrixMessage } from '../types/matrix'
import { useMatrix } from '../hooks/useMatrix'
import { useCurrentRoom } from '../hooks/useCurrentRoom'
import { useAttachmentUrl } from '../hooks/useAttachmentUrl'
import { firstLinkIn, linksIn, webAddress } from '../utils/links'
import { messageLink, messageLinkElsewhere, openMessageLinkHere, ownLinkFragment } from '../utils/permalink'
import { copyText } from '../utils/clipboard'
import { useReadAloud } from '../a11y/readAloud'
import { spokenMessage } from '../a11y/speech'
import { formatSize, saveAttachment } from '../utils/saveAttachment'
import { fetchedWhole, typeToOpen } from '../matrix/attachmentData'
import { shownSize, type Size } from '../utils/zoom'
import ImageViewer from './ImageViewer'
import UnreadableMessage from './UnreadableMessage'
import { isRemoved } from '../matrix/messages'
import { POLL_ENTRY } from '../matrix/polls'
import PollCard from './PollCard'
import type { ReactionGroup } from '../matrix/messages'
import { toggleCheckbox } from '../utils/markdown'
import AuthImg from './AuthImg'
import EmojiPicker from './EmojiPicker'
import UrlPreview from './UrlPreview'
import EventSourceDialog from './EventSourceDialog'
import SchedulePicker from './SchedulePicker'
import { useCodeCopyButtons } from '../hooks/useCodeCopyButtons'
import { initialsOf } from '../utils/names'


function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

// ── File attachment renderers ────────────────────────────────────────────────

/**
 * Says so under a file that lies readable on the server although its room is
 * encrypted.
 *
 * Trapez itself sent files like that before it encrypted them, and any client
 * may still do it. Such a file stays readable to the server, and to every
 * server that fetched it, whatever the room's padlock says — and the only one
 * who can tell is the client, which sees `url` where an encrypted file has
 * `file`. Saying nothing would let the padlock speak for it.
 */
function StoredReadable({ message }: { message: MatrixMessage }) {
  const room = useCurrentRoom()
  if (room?.encrypted !== true || !message.fileUrl || message.fileEncryption) return null
  return (
    <p className="mt-1 text-xs text-amber-800">
      <Trans>This file was stored unencrypted: the server can read it.</Trans>
    </p>
  )
}

/**
 * The size of the copy a picture in a message is shown from: twice the
 * widest it is drawn (`max-w-sm`, 384 CSS pixels), for screens with two
 * device pixels to one. Scaled to fit, so a wide picture stays wide.
 */
const PICTURE_SIZE = 768

/** The most room a picture takes in a message: `max-w-sm` wide, `max-h-80` high. */
const PICTURE_FRAME: Size = { width: 384, height: 320 }

/**
 * A picture in a message: whole, in its own shape, at its own size or
 * smaller, in a frame as large as the picture itself. Pressed, it opens
 * larger, to be zoomed (see `ImageViewer`).
 *
 * The frame is drawn at its final size before the picture arrives when the
 * message says how large the picture is (`info.w` and `info.h`, which Trapez
 * and most other apps send), so that the conversation does not jump when it
 * does. Grey only while there is nothing yet to show.
 */
function ImageAttachment({ message }: { message: MatrixMessage }) {
  const { t } = useLingui()
  const image = useAttachmentUrl(message, PICTURE_SIZE)
  const [natural, setNatural] = useState<Size | null>(null)
  const [viewing, setViewing] = useState(false)
  const name = message.fileName ?? t`Image`
  const shown = shownSize(natural ?? { width: message.imageWidth, height: message.imageHeight }, PICTURE_FRAME)
  const sized = shown ? { width: shown.width, aspectRatio: `${shown.width} / ${shown.height}` } : undefined

  return (
    // As wide as the picture, so that a small one does not sit in a wide
    // grey box; never so narrow that the file's name has no room.
    <div className="mt-1.5 w-fit min-w-40 max-w-sm overflow-hidden rounded-lg border border-gray-200">
      <div className="flex justify-center">
        {image.url ? (
          <button
            type="button"
            onClick={() => setViewing(true)}
            aria-label={t`Open ${name}`}
            title={t`Open larger`}
            className="block max-w-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-600"
          >
            <img
              src={image.url}
              alt={name}
              onLoad={(e) => {
                const { naturalWidth: width, naturalHeight: height } = e.currentTarget
                if (width && height) setNatural({ width, height })
              }}
              className="block max-w-full object-contain"
              style={sized ?? { maxHeight: PICTURE_FRAME.height }}
            />
          </button>
        ) : image.failed ? (
          <p className="px-3 py-6 text-xs text-gray-600"><Trans>The image could not be loaded.</Trans></p>
        ) : (
          <div aria-hidden="true" className="max-w-full bg-gray-100" style={sized ?? { width: 160, height: 96 }} />
        )}
      </div>
      <div className="flex items-center justify-between px-2 py-1 text-xs text-gray-500">
        <span className="truncate">{message.fileName}</span>
        {message.fileSize != null && <span className="ml-2 shrink-0">{formatSize(message.fileSize)}</span>}
      </div>
      {viewing && image.url && (
        <ImageViewer
          message={message}
          src={image.url}
          whole={fetchedWhole(message, PICTURE_SIZE)}
          onClose={() => setViewing(false)}
        />
      )}
    </div>
  )
}

/**
 * A recording or a video is fetched when somebody presses play, not when its
 * message is shown.
 *
 * Fetched on sight, every video scrolled past was downloaded whole, on a
 * phone over mobile data as well, whether or not anybody watched it. The
 * homeserver cannot send part of a file (Synapse answers no range requests),
 * and an encrypted file can only be checked once all of it is there, so the
 * whole file is fetched either way; the button decides only whether it is
 * fetched at all. It says how big the file is, which is what somebody on a
 * metered connection wants to know before pressing it.
 *
 * Once it has arrived it plays, since pressing was asking for that. A
 * browser that refuses to start sound after a wait leaves the controls on
 * screen, and a second press plays it.
 */
function PlayOnPress({ message, kind }: { message: MatrixMessage; kind: 'audio' | 'video' }) {
  const { t } = useLingui()
  const [wanted, setWanted] = useState(false)
  const media = useAttachmentUrl(wanted ? message : { fileUrl: undefined })
  const element = useRef<HTMLMediaElement | null>(null)
  const nameId = useId()

  useEffect(() => {
    if (!media.url) return
    try {
      void element.current?.play()?.catch(() => {})
    } catch {
      // No playback here (a test's DOM): the controls are there to press.
    }
  }, [media.url])

  const size = message.fileSize != null ? formatSize(message.fileSize) : null
  const video = kind === 'video'

  let body: React.ReactNode
  if (media.url) {
    body = video
      ? <video ref={(el) => { element.current = el }} controls src={media.url} className="max-h-64 w-full" aria-describedby={nameId} />
      : <audio ref={(el) => { element.current = el }} controls src={media.url} className="w-full" aria-describedby={nameId} />
  } else if (media.failed) {
    body = (
      <p role="alert" className={`p-2 text-xs ${video ? 'text-gray-200' : 'text-red-700'}`}>
        {video ? <Trans>The video could not be loaded.</Trans> : <Trans>The recording could not be loaded.</Trans>}
      </p>
    )
  } else if (wanted) {
    body = (
      <p role="status" className={`p-2 text-xs ${video ? 'text-gray-200' : 'text-gray-600'}`}>
        {video ? <Trans>Loading video…</Trans> : <Trans>Loading audio…</Trans>}
      </p>
    )
  } else {
    body = (
      <button
        type="button"
        onClick={() => setWanted(true)}
        aria-describedby={nameId}
        className={
          video
            ? 'flex h-24 w-full items-center justify-center gap-2 text-sm font-medium text-white transition-colors hover:bg-white/10'
            : 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium text-gray-800 transition-colors hover:bg-gray-200'
        }
      >
        <svg aria-hidden="true" className={video ? 'h-8 w-8' : 'h-5 w-5 text-purple-600'} viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5.14v13.72a1 1 0 001.5.86l11-6.86a1 1 0 000-1.72l-11-6.86A1 1 0 008 5.14z" />
        </svg>
        <span>
          {video ? t`Play video` : t`Play recording`}
          {size !== null && <>{' '}<span className={`ml-1 text-xs font-normal ${video ? 'text-gray-300' : 'text-gray-600'}`}>{size}</span></>}
        </span>
      </button>
    )
  }

  return (
    <div className={
      video
        ? 'mt-1.5 max-w-sm overflow-hidden rounded-lg border border-gray-200 bg-black'
        : 'mt-1.5 max-w-sm rounded-lg border border-gray-200 bg-gray-50 p-1'
    }>
      {body}
      <p id={nameId} className={`truncate px-2 py-1 text-xs ${video ? 'bg-white text-gray-600' : 'text-gray-600'}`}>
        {message.fileName}
      </p>
    </div>
  )
}

function VideoAttachment({ message }: { message: MatrixMessage }) {
  return <PlayOnPress message={message} kind="video" />
}

function AudioAttachment({ message }: { message: MatrixMessage }) {
  return <PlayOnPress message={message} kind="audio" />
}

function FileAttachment({ message }: { message: MatrixMessage }) {
  const { mxcToHttp } = useMatrix()
  const { t } = useLingui()
  const [downloading, setDownloading] = useState(false)

  async function handleDownload() {
    if (!message.fileUrl) return
    setDownloading(true)
    try {
      await saveAttachment(message, message.fileName ?? t`file`, mxcToHttp)
    } finally {
      setDownloading(false)
    }
  }

  // Said as it will happen: a PDF or a text file opens in a tab, anything else is saved.
  const opens = typeToOpen(message.mimeType) !== null

  return (
    <button
      onClick={handleDownload}
      disabled={downloading}
      className="mt-1.5 flex max-w-xs items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-left transition-colors hover:bg-gray-100 disabled:opacity-60"
    >
      {/* File icon */}
      <svg className="h-8 w-8 shrink-0 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-gray-800">{message.fileName}</p>
        <p className="text-xs text-gray-400">
          {message.mimeType ?? t`File`}
          {message.fileSize != null && ` · ${formatSize(message.fileSize)}`}
        </p>
      </div>
      <span className="shrink-0 text-xs text-purple-600">
        {downloading ? '…' : opens ? t`Open` : t`Download`}
      </span>
    </button>
  )
}

// ── The controls on a message ────────────────────────────────────────────────

/** The display name this room knows a sender by, falling back to their id. */
function nameFor(userId: string, messages: MatrixMessage[]): string {
  return messages.find((m) => m.sender === userId)?.senderDisplayName ?? userId
}

/**
 * What a screen reader hears on a reaction.
 *
 * An icon button carrying only an emoji is announced as "button", which tells
 * somebody using a screen reader nothing at all. This says what the reaction
 * is, how many people sent it, who they were, and what pressing it does.
 */
function reactionLabel(group: ReactionGroup, people: string[]): string {
  const firstThree = people.slice(0, 3).join(', ')
  const others = people.length - 3
  const who = others <= 0
    ? firstThree
    : t`${firstThree} and ${plural(others, { one: '# more', other: '# more' })}`
  const emoji = group.key
  const count = group.count
  // Two whole sentences rather than one with the action pasted in: the part
  // that addresses the reader is the part German says differently to "Sie"
  // and to "du".
  return group.mineEventId
    ? t`${emoji}, ${plural(count, { one: '# person', other: '# people' })}: ${who}. Remove your reaction`
    : t`${emoji}, ${plural(count, { one: '# person', other: '# people' })}: ${who}. React with this too`
}

/**
 * One control in the hover toolbar.
 *
 * `aria-label` is not optional here and neither is the size: an unnamed icon
 * button is unusable with a screen reader, and WCAG 2.2 asks for a target of
 * at least 24 by 24 CSS pixels, which is why these are 28.
 */
function ActionButton({
  label,
  onClick,
  pressed,
  children,
  ref,
}: {
  label: string
  onClick: () => void
  pressed?: boolean
  children: React.ReactNode
  ref?: React.Ref<HTMLButtonElement>
}) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="flex h-7 w-7 items-center justify-center rounded-sm text-gray-600 transition-colors hover:bg-gray-200 hover:text-gray-900"
    >
      {children}
    </button>
  )
}

function Icon({ d }: { d: string }) {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  )
}

const ICON = {
  react: 'M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  reply: 'M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6',
  thread: 'M7 8h10M7 12h6m-6 4h10M5 20l-2 2V6a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H7l-2 2z',
  edit: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z',
  pin: 'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z',
  speak: 'M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14',
  stop: 'M6 6h12v12H6z',
  remind: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9',
  source: 'M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4',
  link: 'M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1',
  delete:
    'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
}

/**
 * A message's formatted text, with a Copy button on each code block. Its own
 * component so that the buttons come back whenever the text is drawn anew,
 * after an edit box closes as much as after an edit arrives.
 */
function ProseBody({ html, onClick }: { html: string; onClick: (e: React.MouseEvent<HTMLElement>) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useCodeCopyButtons(ref, html)
  return (
    <div
      ref={ref}
      className="prose-msg text-sm text-gray-800 wrap-break-word"
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={onClick}
    />
  )
}

/**
 * A message's text as it came, without formatting — which other Matrix apps
 * send when nothing in it is Markdown — with each web address in it a link,
 * as it would have been with formatting.
 */
function PlainBody({ text, onClick }: { text: string; onClick: (e: React.MouseEvent<HTMLElement>) => void }) {
  return (
    <p className="prose-msg text-sm text-gray-800 wrap-break-word whitespace-pre-wrap" onClick={onClick}>
      <LinkedText text={text} />
    </p>
  )
}

/**
 * `/me waves`, from here or from another Matrix app: said as something the
 * sender does, "Anna waves", with the name leading. Drawn from the plain
 * text, so that the name and the action sit on one line whatever
 * formatting came with it.
 */
function EmoteBody({ sender, text, onClick }: { sender: string; text: string; onClick: (e: React.MouseEvent<HTMLElement>) => void }) {
  return (
    <p className="prose-msg text-sm italic text-gray-800 wrap-break-word whitespace-pre-wrap" onClick={onClick}>
      <span className="font-medium not-italic">{sender}</span> <LinkedText text={text} />
    </p>
  )
}

/** Text with each web address in it a link. */
function LinkedText({ text }: { text: string }) {
  return linksIn(text).map((part, i) => {
    if ('text' in part) return <Fragment key={i}>{part.text}</Fragment>
    const href = webAddress(part.url)
    const shown = part.shown ?? part.url
    if (!href) return <Fragment key={i}>{shown}</Fragment>
    return (
      <a key={i} href={href} target="_blank" rel="noopener noreferrer">
        {shown}
      </a>
    )
  })
}

/**
 * A small box for typing, used for editing a message and for replying to one.
 *
 * Enter sends and Escape gives up, the same two keys as the main message box,
 * because a second set of rules in the same window is a trap.
 */
function Composer({
  label,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  label: string
  initial: string
  submitLabel: string
  onSubmit: (text: string) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initial)

  return (
    <form
      className="mt-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) onSubmit(text)
      }}
    >
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={label}
        rows={2}
        className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm text-gray-800 outline-hidden focus:border-purple-500"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            if (text.trim()) onSubmit(text)
          }
        }}
      />
      <div className="mt-1 flex items-center gap-2">
        <button
          type="submit"
          disabled={!text.trim()}
          className="rounded-md bg-purple-600 px-3 py-1 text-xs font-medium text-white hover:bg-purple-500 disabled:opacity-40"
        >
          {submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1 text-xs text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <Trans>Cancel</Trans>
        </button>
        <span className="text-xs text-gray-600"><Trans>Enter sends, Escape cancels</Trans></span>
      </div>
    </form>
  )
}

// ── Main bubble ──────────────────────────────────────────────────────────────

interface Props {
  message: MatrixMessage
  isThread?: boolean
}

export default function MessageBubble({ message, isThread = false }: Props) {
  const {
    openThread,
    messages,
    sendEdit,
    sendReply,
    reactions,
    replyTargets,
    pinnedEventIds,
    toggleReaction,
    deleteMessage,
    togglePinned,
    canDeleteMessage,
    canPinMessages,
    canSchedule,
    scheduleReminder,
    currentUserId,
  } = useMatrix()
  const { t, i18n } = useLingui()
  const readAloud = useReadAloud()
  const readingThis = readAloud.speaking === message.eventId
  // Named, so that a translator sees `{sender}` rather than `{0}`.
  const sender = message.senderDisplayName

  const [editing, setEditing] = useState(false)
  const [replying, setReplying] = useState(false)
  const [picking, setPicking] = useState(false)
  const reactButtonRef = useRef<HTMLButtonElement>(null)
  /** Closes the picker and hands the focus back, rather than to the page. */
  function stopPicking() {
    setPicking(false)
    reactButtonRef.current?.focus()
  }
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [viewingSource, setViewingSource] = useState(false)
  const [reminding, setReminding] = useState(false)
  /** When the reminder just set will come, said for a while. */
  const [remindedAt, setRemindedAt] = useState<number | null>(null)
  useEffect(() => {
    if (remindedAt === null) return
    const timer = window.setTimeout(() => setRemindedAt(null), 10_000)
    return () => window.clearTimeout(timer)
  }, [remindedAt])
  const reminderTime = remindedAt === null ? '' : i18n.date(new Date(remindedAt), {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  })
  const [linkCopied, setLinkCopied] = useState<'yes' | 'no' | null>(null)
  useEffect(() => {
    if (linkCopied === null) return
    const timer = window.setTimeout(() => setLinkCopied(null), 2000)
    return () => window.clearTimeout(timer)
  }, [linkCopied])

  function handleProseClick(e: React.MouseEvent<HTMLElement>) {
    const target = e.target as HTMLElement
    // A link to a message on this Trapez opens here, not in a second tab of
    // the same client signed in a second time.
    const anchor = target.closest('a')
    if (anchor) {
      const fragment = ownLinkFragment(anchor.href)
      if (fragment) {
        e.preventDefault()
        window.location.hash = fragment
        return
      }
      // A link to a message on another company's Trapez, in a room shared
      // with it, opens here too, where the reader is signed in. With a
      // modifier key the page itself opens, as with any other link.
      const elsewhere = messageLinkElsewhere(anchor.href)
      if (elsewhere && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) {
        e.preventDefault()
        openMessageLinkHere(elsewhere)
      }
      return
    }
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
  const firstUrl = message.msgtype === 'm.text' || message.msgtype === 'm.emote' ? firstLinkIn(message.body) : undefined

  const groups = reactions[message.eventId] ?? []
  const isPinned = pinnedEventIds.includes(message.eventId)
  const isMine = message.sender === currentUserId
  const mayDelete = canDeleteMessage(message.sender)
  // Only text can be edited: an edit replaces a body, and a file message's
  // body is the file's name.
  const mayEdit = isMine && message.msgtype === 'm.text'

  // What this message answers, if it answers one. A thread reply is not a
  // reply in this sense — it has its own header above, and conflating the two
  // is exactly what the thread sidebar exists to avoid.
  const repliedToId = replyTargets[message.eventId]
  const repliedTo = repliedToId
    ? messages.find((m) => m.eventId === repliedToId)
    : undefined
  const repliedSender = repliedTo?.senderDisplayName
  const replyCount = message.replyCount

  /**
   * A message whose content a redaction took away.
   *
   * Drawn rather than hidden. In a room that has to stand up to an audit,
   * "something was here and was removed" is information; a message that
   * silently vanishes looks like a delivery failure.
   */
  if (isRemoved(message)) {
    return (
      <div id={`message-${message.eventId}`} className="flex gap-3 px-4 py-1.5">
        <div className="mt-0.5 h-9 w-9 shrink-0 rounded-full bg-gray-200" aria-hidden="true" />
        <p className="text-sm italic text-gray-600">
          <Trans>
            <span className="not-italic font-medium text-gray-700">{sender}</span> — message deleted
          </Trans>
        </p>
      </div>
    )
  }

  return (
    <div
      id={`message-${message.eventId}`}
      className="group relative flex gap-3 px-4 py-1.5 hover:bg-gray-50 rounded-lg"
    >
      {/* Avatar */}
      <div className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple-600 text-xs font-bold text-white">
        {initialsOf(message.senderDisplayName)}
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
            <svg className="h-3 w-3 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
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
                <span className="italic"><Trans>thread reply</Trans></span>
              )}
            </span>
          </button>
        )}

        {/* What this message replies to — a quote, not a thread */}
        {repliedToId && (
          <button
            type="button"
            onClick={() => jumpToMessage(repliedToId)}
            aria-label={
              repliedSender !== undefined
                ? t`Go to the message from ${repliedSender} that this replies to`
                : t`Go to the message this replies to`
            }
            className="mb-1 flex w-full items-center gap-1.5 rounded-sm text-left hover:underline"
          >
            <span aria-hidden="true" className="shrink-0 text-xs text-gray-600">↳</span>
            <span className="truncate text-xs text-gray-600">
              {repliedTo ? (
                <>
                  <span className="font-medium">{repliedTo.senderDisplayName}</span>
                  {': '}
                  <span className="italic">
                    {repliedTo.body.length > 60 ? `${repliedTo.body.slice(0, 60)}…` : repliedTo.body}
                  </span>
                </>
              ) : (
                <span className="italic"><Trans>a message further up</Trans></span>
              )}
            </span>
          </button>
        )}

        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold text-gray-900">{message.senderDisplayName}</span>
          <span className="text-xs text-gray-500">{formatTime(message.timestamp)}</span>
          {isPinned && (
            <span className="text-xs text-gray-600">
              <span aria-hidden="true">📌</span> <Trans>Pinned</Trans>
            </span>
          )}
        </div>

        {/* Message body — text, file, image, video, audio */}
        {editing ? (
          <Composer
            label={t`Edit message`}
            initial={message.body}
            submitLabel={t`Save`}
            onCancel={() => setEditing(false)}
            onSubmit={(text) => {
              setEditing(false)
              sendEdit(message.roomId, message.eventId, text).catch(console.error)
            }}
          />
        ) : (
          <>
            {message.unreadable && <UnreadableMessage />}
            {message.msgtype === 'm.text' && (
              message.formattedBody
                ? <ProseBody html={message.formattedBody} onClick={handleProseClick} />
                : <PlainBody text={message.body} onClick={handleProseClick} />
            )}
            {message.msgtype === 'm.emote' && (
              <EmoteBody sender={sender} text={message.body} onClick={handleProseClick} />
            )}
            {message.msgtype === 'm.image' && <ImageAttachment message={message} />}
            {message.msgtype === 'm.video' && <VideoAttachment message={message} />}
            {message.msgtype === 'm.audio' && <AudioAttachment message={message} />}
            {message.msgtype === 'm.file' && <FileAttachment message={message} />}
            {message.msgtype === POLL_ENTRY && message.poll && <PollCard pollId={message.eventId} poll={message.poll} />}
            <StoredReadable message={message} />

            {/* URL preview — first URL in text messages */}
            {firstUrl && (
              <UrlPreview url={firstUrl} carried={message.linkPreviews} sender={message.senderDisplayName} />
            )}
          </>
        )}

        {/* Reactions */}
        {groups.length > 0 && (
          <ul className="mt-1 flex flex-wrap gap-1" aria-label={t`Reactions`}>
            {groups.map((group) => {
              const people = group.senders.map((id) =>
                id === currentUserId ? t`you` : nameFor(id, messages))
              return (
                <li key={group.key}>
                  <button
                    type="button"
                    onClick={() => toggleReaction(message.eventId, group.key).catch(console.error)}
                    aria-pressed={!!group.mineEventId}
                    aria-label={reactionLabel(group, people)}
                    title={people.join(', ')}
                    className={`flex h-6 min-w-[2.5rem] items-center justify-center gap-1 rounded-full border px-2 text-xs ${
                      group.mineEventId
                        ? 'border-purple-500 bg-purple-50 text-purple-700'
                        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <span aria-hidden="true">{group.key}</span>
                    <span aria-hidden="true">{group.count}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {/* Replying to this message */}
        {replying && (
          <Composer
            label={t`Reply to ${sender}`}
            initial=""
            submitLabel={t`Reply`}
            onCancel={() => setReplying(false)}
            onSubmit={(text) => {
              setReplying(false)
              sendReply(text, message.eventId).catch(console.error)
            }}
          />
        )}

        {remindedAt !== null && (
          <p role="status" className="mt-1 text-xs text-gray-600">
            <Trans>Reminder set for {reminderTime}. Until then it is listed in your Note to self.</Trans>
          </p>
        )}

        {/* Deleting this message */}
        {confirmingDelete && (
          <div className="mt-1 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-2 py-1.5">
            <p className="text-xs text-red-800">
              <Trans>Delete this message for everyone?</Trans>
              {message.fileUrl && (
                <>
                  {' '}
                  <Trans>The file stays on the server until an administrator removes it.</Trans>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false)
                deleteMessage(message.roomId, message.eventId).catch(console.error)
              }}
              className="ml-auto shrink-0 rounded-md bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-500"
            >
              <Trans>Delete</Trans>
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="shrink-0 rounded-md px-3 py-1 text-xs text-gray-700 hover:bg-gray-100"
            >
              <Trans>Cancel</Trans>
            </button>
          </div>
        )}

        {/* Thread reply count */}
        {!isThread && !isChannelThreadReply && message.replyCount > 0 && (
          <button
            onClick={() => openThread(message.eventId)}
            className="mt-1 flex items-center gap-1 text-xs font-medium text-purple-600 hover:text-purple-500 hover:underline"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6m-6 4h10M5 20l-2 2V6a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H7l-2 2z" />
            </svg>
            <Plural value={replyCount} one="# reply" other="# replies" />
          </button>
        )}
      </div>

      {/*
        What you can do to this message.
        Faded rather than removed from the page: `hidden` would take the
        buttons out of the tab order entirely, so nobody working from the
        keyboard could ever reach them. At zero opacity they stay focusable,
        and `focus-within` brings them back into view as soon as one has the
        focus. The colours are chosen to pass contrast in their own right,
        because the accessibility gate scans them either way.
      */}
      <div className="absolute right-2 -top-3 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-end gap-1 rounded-md border border-gray-200 bg-white p-0.5 opacity-0 shadow-sm transition-opacity focus-within:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100">
        <div className="relative">
          <ActionButton
            ref={reactButtonRef}
            label={t`Add a reaction`}
            pressed={picking}
            onClick={() => setPicking((open) => !open)}
          >
            <Icon d={ICON.react} />
          </ActionButton>
          {picking && (
            <EmojiPicker
              mine={groups.filter((g) => g.mineEventId).map((g) => g.key)}
              onClose={stopPicking}
              onPick={(emoji) => {
                stopPicking()
                toggleReaction(message.eventId, emoji).catch(console.error)
              }}
            />
          )}
        </div>

        {/* A reply is inline in the channel; a thread is the pane beside it.
            Offering a reply from inside a thread would send it to the channel,
            which is the confusion the thread sidebar exists to prevent. */}
        {!isThread && (
          <ActionButton label={t`Reply to this message`} onClick={() => setReplying((open) => !open)}>
            <Icon d={ICON.reply} />
          </ActionButton>
        )}

        {!isThread && !isChannelThreadReply && (
          <ActionButton label={t`Reply in thread`} onClick={() => openThread(message.eventId)}>
            <Icon d={ICON.thread} />
          </ActionButton>
        )}

        {readAloud.available && (
          <ActionButton
            // The name changes and `aria-pressed` stays off: a toggle whose
            // name also changes is read as "Stop reading aloud, pressed",
            // which says the opposite of what pressing it does.
            label={readingThis ? t`Stop reading aloud` : t`Read this message aloud`}
            onClick={() =>
              readingThis ? readAloud.stop() : readAloud.read(message.eventId, spokenMessage(message))
            }
          >
            <Icon d={readingThis ? ICON.stop : ICON.speak} />
          </ActionButton>
        )}

        {/* Copied on this device, and the name says when it worked: there is
            no other sign that anything happened. */}
        <ActionButton
          label={linkCopied === 'yes' ? t`Link copied` : linkCopied === 'no' ? t`Could not copy the link` : t`Copy a link to this message`}
          onClick={() =>
            void copyText(messageLink(message.roomId, message.eventId)).then((ok) => setLinkCopied(ok ? 'yes' : 'no'))
          }
        >
          <Icon d={ICON.link} />
        </ActionButton>

        {/* Not for a message still on its way, which has no address yet. */}
        {canSchedule && !message.eventId.startsWith('~') && (
          <ActionButton label={t`Remind me about this message`} onClick={() => setReminding(true)}>
            <Icon d={ICON.remind} />
          </ActionButton>
        )}

        {mayEdit && (
          <ActionButton label={t`Edit this message`} onClick={() => setEditing((open) => !open)}>
            <Icon d={ICON.edit} />
          </ActionButton>
        )}

        {canPinMessages && (
          <ActionButton
            label={isPinned ? t`Unpin this message` : t`Pin this message`}
            pressed={isPinned}
            onClick={() => togglePinned(message.eventId).catch(console.error)}
          >
            <Icon d={ICON.pin} />
          </ActionButton>
        )}

        {mayDelete && (
          <ActionButton
            label={t`Delete this message`}
            onClick={() => setConfirmingDelete((open) => !open)}
          >
            <Icon d={ICON.delete} />
          </ActionButton>
        )}

        <ActionButton label={t`View the message source`} onClick={() => setViewingSource(true)}>
          <Icon d={ICON.source} />
        </ActionButton>
      </div>

      {reminding && (
        <SchedulePicker
          reminder
          encrypted
          onSchedule={async (sendAt) => {
            await scheduleReminder(message, sendAt)
            setRemindedAt(sendAt)
          }}
          onClose={() => setReminding(false)}
        />
      )}

      {viewingSource && (
        <EventSourceDialog
          roomId={message.roomId}
          eventId={message.eventId}
          onClose={() => setViewingSource(false)}
        />
      )}
    </div>
  )
}
