import { FormEvent, KeyboardEvent, useLayoutEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import { completeMention, mentionCandidates, mentionQueryAt } from '@trapez-project/matrix-core'
import { handleOf } from '../utils/names'
import { useRovingFocus } from '../a11y/useRovingFocus'
import { applyInline, type FormatAction } from '../utils/formatting'
import type { RoomMember } from '../types/matrix'
import type { OutgoingPreview } from '../matrix/messages'
import ComposerPreview, { type ComposerPreviewHandle } from './ComposerPreview'
import SchedulePicker from './SchedulePicker'
import { commandsMatching, parseCommand, type CommandName, type CommandSpec } from '../utils/slashCommands'
import type { CommandOutcome } from '../hooks/useSlashCommands'

interface Props {
  placeholder?: string
  /** Sends the message, with the link preview chosen under the box, if one was. */
  onSend: (body: string, preview?: OutgoingPreview) => Promise<void>
  /**
   * Offer a preview of the first link before it is sent. Needs the
   * application behind the box, so it is off when the box stands alone.
   */
  previews?: boolean
  onFile?: (file: File) => Promise<void>
  /** Who can be mentioned. Nobody, when the box is rendered on its own. */
  members?: RoomMember[]
  /** Who is signed in, so that they are not offered their own name. */
  myUserId?: string | null
  /** Say that somebody is typing. */
  onTyping?: (typing: boolean) => void
  /** Who else is typing, by the name the room knows them under. */
  typingNames?: string[]
  /**
   * Carries out `/me`, `/topic` and the rest. Without it, a slash is just a
   * character and the text is sent as typed.
   */
  onCommand?: (name: CommandName, args: string) => Promise<CommandOutcome>
  /** Opens the dialog that starts a poll. No button without it. */
  onPoll?: () => void
  /**
   * Hands the message to the server to send at `sendAt`. No "Send later"
   * button without it: the server cannot, or the box stands alone.
   */
  onSchedule?: (body: string, sendAt: number, preview?: OutgoingPreview) => Promise<void>
  /** Whether the conversation is encrypted, for what "Send later" says. */
  encrypted?: boolean
  /** Whether nobody else is here: no commands that need somebody, no word of others. */
  onlyMe?: boolean
  /**
   * Text to put in the box, such as a scheduled message taken back to be
   * changed. A new `id` puts it in again, even when the text is the same.
   */
  draft?: { text: string; id: number }
}

/** A line under the box about the last command: what happened, or why not. */
interface Notice {
  ok: boolean
  text: string
}

interface ToolbarButton {
  action: FormatAction
  /** What the button does, translated where it is shown. */
  title: MessageDescriptor
  /** The glyph on it, the same in every language. */
  label: string
}

const TOOLBAR: ToolbarButton[] = [
  { action: 'bold',      title: msg`Bold (Ctrl+B)`,      label: 'B' },
  { action: 'italic',    title: msg`Italic (Ctrl+I)`,    label: 'I' },
  { action: 'strike',    title: msg`Strikethrough`,      label: 'S' },
  { action: 'code',      title: msg`Inline code`,        label: '</>' },
  { action: 'codeblock', title: msg`Code block`,         label: '{}' },
  { action: 'quote',     title: msg`Quote`,              label: '❝' },
  { action: 'ul',        title: msg`Unordered list`,     label: '•—' },
  { action: 'ol',        title: msg`Ordered list`,       label: '1.' },
]

export default function MessageInput({
  placeholder: givenPlaceholder,
  onSend,
  onFile,
  members = [],
  myUserId = null,
  onTyping = () => {},
  typingNames = [],
  previews = false,
  onCommand,
  onPoll,
  onSchedule,
  encrypted = false,
  onlyMe = false,
  draft,
}: Props) {
  const { t, i18n } = useLingui()
  const placeholder = givenPlaceholder ?? t`Send a message…`
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null)
  const [highlighted, setHighlighted] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  // Escape closes the list of commands until the text changes again.
  const [commandsClosed, setCommandsClosed] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  // The draft last put in the box, so that each is put in once.
  const [draftShown, setDraftShown] = useState<number | null>(null)
  if (draft && draft.id !== draftShown) {
    setDraftShown(draft.id)
    setText(draft.text)
    setNotice(null)
  }
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pendingCaret = useRef<number | null>(null)
  // Counts what is typed, so that a send landing late can tell the same
  // words typed again from words never touched since (see `clearIfUntouched`).
  const typed = useRef(0)
  const previewHandle = useRef<ComposerPreviewHandle>(null)
  // One tab stop for the eight formatting buttons, with the arrow keys
  // moving between them. They used to carry `tabIndex={-1}`, which suits a
  // mouse and strands a keyboard: the row could not be reached at all.
  const { containerRef: toolbarRef, onKeyDown: onToolbarKey } =
    useRovingFocus<HTMLDivElement>()

  // Named, so that a translator sees `{firstTyping}` rather than `{0}`.
  const [firstTyping, secondTyping] = typingNames
  const candidates = mention
    ? mentionCandidates(members, mention.query, { exclude: myUserId ?? undefined })
    : []
  const showMentions = candidates.length > 0
  const commands = onCommand && !commandsClosed && !showMentions ? commandsMatching(text, { onlyMe }) : []
  const showCommands = commands.length > 0
  // The list shrinks as letters are typed, so the highlight can point past
  // its end; it is read through this, never through `highlighted` itself.
  const commandIndex = showCommands ? Math.min(highlighted, commands.length - 1) : 0

  /** Re-reads whether the cursor is inside a name being typed. */
  function refreshMention(value: string, caret: number | null) {
    const found = caret === null ? null : mentionQueryAt(value, caret)
    setMention(found)
    setHighlighted(0)
  }

  /**
   * Puts the cursor where a completion left it, before anything else can run.
   *
   * Not `requestAnimationFrame`, which is what the formatting buttons use.
   * The next thing after picking a name is almost always the next word, and
   * a frame is long enough for several characters to arrive and be inserted
   * at the position the cursor had *before* the completion. That produced
   * `@Bob  you thereare` — not often, but often enough to fail a test on a
   * loaded machine, which is what a race looks like from the outside.
   */
  useLayoutEffect(() => {
    const caret = pendingCaret.current
    if (caret === null) return
    pendingCaret.current = null
    const ta = textareaRef.current
    if (!ta) return
    ta.focus()
    ta.setSelectionRange(caret, caret)
  }, [text])

  function pickMention(member: RoomMember) {
    const ta = textareaRef.current
    if (!ta || !mention) return
    const result = completeMention(text, mention.start, ta.selectionStart, member)
    pendingCaret.current = result.caret
    setText(result.text)
    setMention(null)
  }

  /** Fills in a command from the list, ready for what goes after it. */
  function pickCommand(command: CommandSpec) {
    const filled = `/${command.name} `
    pendingCaret.current = filled.length
    setText(filled)
    setHighlighted(0)
  }

  /**
   * Empties the box after a send, if it still holds what was sent and nothing
   * has been typed since.
   *
   * The text alone is not enough to tell. Somebody who sends "ok" and types
   * "ok" again while the first is on its way would have the second wiped
   * when the first lands, and the same with a second `/call` typed while the
   * first was joining: the browser test for that went red now and then, with
   * an empty box and no answer.
   */
  function clearIfUntouched(sent: string, typedAtSend: number) {
    if (typed.current !== typedAtSend) return
    setText((current) => (current === sent ? '' : current))
  }

  async function submit() {
    const sent = text
    const typedAtSend = typed.current
    const trimmed = sent.trim()
    if (!trimmed || sending) return
    const parsed = onCommand ? parseCommand(trimmed) : { kind: 'text' as const, body: trimmed }
    // Said under the box, and the box keeps the text: a typo in a command
    // name is fixed in a moment, and retyping it all would not be.
    if (parsed.kind === 'unknown') {
      const name = parsed.name
      setNotice({ ok: false, text: t`There is no command /${name}. To send this as a message, start it with //.` })
      return
    }
    if (parsed.kind === 'missing') {
      setNotice({ ok: false, text: i18n._(parsed.hint) })
      return
    }
    setSending(true)
    setMention(null)
    setNotice(null)
    onTyping(false)
    try {
      if (parsed.kind === 'command' && onCommand) {
        const outcome = await onCommand(parsed.name, parsed.args)
        if (outcome.say) setNotice({ ok: outcome.ok, text: outcome.say })
        if (!outcome.ok) return
        clearIfUntouched(sent, typedAtSend)
        return
      }
      const body = parsed.kind === 'text' ? parsed.body : trimmed
      const preview = previewHandle.current?.outgoing
      await (preview ? onSend(body, preview) : onSend(body))
      previewHandle.current?.reset()
      // Only if nothing new has been typed in the meantime. The box stays
      // usable during the send, so somebody quick can be two words into the
      // next message by the time this runs, and clearing it would throw those
      // words away.
      clearIfUntouched(sent, typedAtSend)
    } finally {
      setSending(false)
    }
  }

  /**
   * What "Send later" would send: the text as written, when it is a message.
   * A command (`/topic`, `/invite`) does its work now or not at all.
   */
  function schedulable(): string | null {
    const trimmed = text.trim()
    if (!trimmed) return null
    const parsed = onCommand ? parseCommand(trimmed) : { kind: 'text' as const, body: trimmed }
    return parsed.kind === 'text' ? parsed.body : null
  }

  async function schedule(sendAt: number) {
    const sent = text
    const typedAtSend = typed.current
    const body = schedulable()
    if (!onSchedule || body === null) return
    const preview = previewHandle.current?.outgoing
    await (preview ? onSchedule(body, sendAt, preview) : onSchedule(body, sendAt))
    previewHandle.current?.reset()
    onTyping(false)
    clearIfUntouched(sent, typedAtSend)
    const when = i18n.date(new Date(sendAt), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    })
    setNotice({ ok: true, text: t`Scheduled for ${when}. It is listed above the box until it is sent.` })
  }

  function handleKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    // While the mention list is open it owns the arrow keys, Enter and Tab.
    // Enter especially: picking the name somebody is halfway through typing
    // is never "send this half-written message".
    if (showMentions) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlighted((i) => (i + 1) % candidates.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlighted((i) => (i - 1 + candidates.length) % candidates.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        pickMention(candidates[highlighted])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setMention(null)
        return
      }
    }

    // The same for the list of commands, with one difference: Enter on a
    // command already typed out in full sends it, so `/shrug` and Enter
    // shrugs rather than asking to be confirmed a second time.
    if (showCommands) {
      const current = commands[commandIndex]
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlighted((commandIndex + 1) % commands.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlighted((commandIndex - 1 + commands.length) % commands.length)
        return
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && text !== `/${current.name}`)) {
        e.preventDefault()
        pickCommand(current)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setCommandsClosed(true)
        return
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); return }
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'b') { e.preventDefault(); applyFormat('bold') }
      if (e.key === 'i') { e.preventDefault(); applyFormat('italic') }
    }
  }

  function handleSubmit(e: FormEvent) { e.preventDefault(); submit() }

  function applyFormat(action: FormatAction) {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const selected = text.slice(start, end)
    const result = applyInline(selected, action)

    const newText = text.slice(0, start) + result.text + text.slice(end)
    setText(newText)
    // Restore cursor after React re-render
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(start + result.selStart, start + result.selEnd)
    })
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !onFile) return
    e.target.value = ''  // reset so the same file can be re-selected
    setUploading(true)
    try { await onFile(file) } finally { setUploading(false) }
  }

  const busy = sending || uploading

  return (
    <div className="relative px-4 py-2">
      {/* Who else is writing. `m.typing` is ephemeral, so this is only ever
          about the present moment — there is nothing to restore on a reload.
          A polite live region: worth hearing, never worth interrupting. */}
      {typingNames.length > 0 && (
        <p className="mb-1 truncate text-xs text-gray-600" aria-live="polite">
          {typingNames.length === 1
            ? t`${firstTyping} is typing…`
            : typingNames.length === 2
              ? t`${firstTyping} and ${secondTyping} are typing…`
              : t`Several people are typing…`}
        </p>
      )}

      {/* The people this `@` could mean. */}
      {showMentions && (
        <ul
          id="mention-candidates"
          role="listbox"
          aria-label={t`People you can mention`}
          className="absolute bottom-full left-4 right-4 z-30 mb-1 max-h-48 overflow-y-auto rounded-xl bg-gray-800 py-1 shadow-2xl ring-1 ring-gray-700"
        >
          {candidates.map((member, index) => (
            <li
              key={member.userId}
              id={`mention-${member.userId}`}
              role="option"
              aria-selected={index === highlighted}
              // A pointer press must not take the focus out of the box: the
              // cursor position is what the completion is measured from.
              onMouseDown={(e) => { e.preventDefault(); pickMention(member) }}
              onMouseEnter={() => setHighlighted(index)}
              className={`cursor-pointer px-3 py-1.5 text-sm ${
                index === highlighted ? 'bg-purple-600 text-white' : 'text-gray-100'
              }`}
            >
              {member.displayName}
              <span className="ml-2 text-xs text-gray-300">{handleOf(member.userId, myUserId)}</span>
            </li>
          ))}
        </ul>
      )}

      {/* The commands this `/` could start. */}
      {showCommands && (
        <ul
          id="command-candidates"
          role="listbox"
          aria-label={t`Commands`}
          className="absolute bottom-full left-4 right-4 z-30 mb-1 max-h-60 overflow-y-auto rounded-xl bg-gray-800 py-1 shadow-2xl ring-1 ring-gray-700"
        >
          {commands.map((command, index) => (
            <li
              key={command.name}
              id={`command-${command.name}`}
              role="option"
              aria-selected={index === commandIndex}
              onMouseDown={(e) => { e.preventDefault(); pickCommand(command) }}
              onMouseEnter={() => setHighlighted(index)}
              className={`cursor-pointer px-3 py-1.5 text-sm ${
                index === commandIndex ? 'bg-purple-600 text-white' : 'text-gray-100'
              }`}
            >
              <span className="font-mono">/{command.name}</span>
              {command.argument && (
                <span className={`ml-1 ${index === commandIndex ? 'text-purple-100' : 'text-gray-300'}`}>
                  {i18n._(command.argument)}
                </span>
              )}
              <span className={`block text-xs ${index === commandIndex ? 'text-purple-100' : 'text-gray-300'}`}>
                {i18n._(command.description)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Formatting toolbar */}
      <div
        ref={toolbarRef}
        onKeyDown={onToolbarKey}
        role="toolbar"
        aria-label={t`Formatting`}
        aria-orientation="horizontal"
        className="mb-1 flex flex-wrap items-center gap-0.5"
      >
        {TOOLBAR.map((btn) => (
          <button
            key={btn.action}
            type="button"
            onClick={() => applyFormat(btn.action)}
            title={i18n._(btn.title)}
            // The label is the glyph — "B", "</>", "❝" — and text content
            // wins over `title`, so without a name here a screen reader
            // announces the decoration instead of the action. The glyph stays
            // at the front of the name because WCAG 2.5.3 asks that a
            // control's visible text be part of the name it is addressed by:
            // a plain "Inline code" on a button showing "</>" is a mismatch,
            // and the accessibility gate says so.
            aria-label={`${btn.label} ${i18n._(btn.title)}`}
            // `useRovingFocus` writes `tabIndex` on these itself; setting it
            // here as well would hand the row its eight tab stops back on the
            // next render.
            data-roving-item
            className={`flex h-7 min-w-7 items-center justify-center rounded bg-gray-300 px-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-400 hover:text-gray-900 active:bg-gray-500 ${
              btn.action === 'bold' ? 'font-bold' :
              btn.action === 'italic' ? 'italic' :
              btn.action === 'strike' ? 'line-through' : ''
            }`}
          >
            {btn.label}
          </button>
        ))}
      </div>

      {/* Textarea + send row */}
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        {/* Attachment button */}
        {onFile && (
          <>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              title={t`Attach file`}
              className="shrink-0 rounded-xl p-2 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 active:bg-gray-300 disabled:opacity-40"
            >
              <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
            </button>
            <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
          </>
        )}
        {onPoll && (
          <button
            type="button"
            onClick={onPoll}
            disabled={busy}
            aria-label={t`Start a poll`}
            title={t`Start a poll`}
            className="shrink-0 rounded-xl p-2 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 active:bg-gray-300 disabled:opacity-40"
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h16M7 16V10m5 6V5m5 11v-4" />
            </svg>
          </button>
        )}

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => {
            typed.current += 1
            setText(e.target.value)
            setNotice(null)
            setCommandsClosed(false)
            refreshMention(e.target.value, e.target.selectionStart)
            // The room hears about this at most once every few seconds —
            // `useTyping` decides, not this component.
            onTyping(e.target.value.length > 0)
          }}
          // Moving the cursor with the arrow keys or the mouse can take it
          // into — or out of — a name that is half typed.
          onSelect={(e) => {
            const ta = e.currentTarget
            refreshMention(ta.value, ta.selectionStart)
          }}
          onBlur={() => setMention(null)}
          onKeyDown={handleKey}
          placeholder={uploading ? t`Uploading…` : placeholder}
          // Named outright rather than through the placeholder, which some
          // screen readers skip and which changes to "Uploading…".
          aria-label={placeholder}
          rows={1}
          // Deliberately not `aria-expanded`: that attribute belongs to a
          // `combobox`, and a `textbox` carrying it is a hard accessibility
          // failure. The list announces itself through `aria-controls` and
          // `aria-activedescendant`, which a textbox does support, and both
          // are absent while there is no list to point at.
          aria-autocomplete="list"
          aria-controls={
            showMentions ? 'mention-candidates' : showCommands ? 'command-candidates' : undefined
          }
          aria-activedescendant={
            showMentions
              ? `mention-${candidates[highlighted]?.userId}`
              : showCommands
                ? `command-${commands[commandIndex].name}`
                : undefined
          }
          aria-describedby={notice ? 'composer-notice' : undefined}
          // Deliberately not disabled while a message is on its way. A browser
          // blurs an element it disables, so a box that locks itself for the
          // length of a round trip loses the focus and swallows whatever is
          // typed next — and restoring the focus afterwards leaves a gap just
          // as long. `submit` refuses a second send on its own, which is the
          // protection that was wanted; disabling the box was never it.
          disabled={uploading}
          className="min-w-0 flex-1 resize-none rounded-xl border border-gray-300 bg-white px-3 py-2.5 sm:px-4 text-sm text-gray-900 placeholder-gray-500 outline-hidden focus:border-purple-400 focus:ring-1 focus:ring-purple-400 disabled:opacity-60 max-h-40 overflow-y-auto"
          style={{ minHeight: '42px' }}
        />
        {onSchedule && (
          <button
            type="button"
            onClick={() => setScheduling(true)}
            disabled={schedulable() === null || busy}
            aria-label={t`Send later`}
            title={t`Send later`}
            className="shrink-0 rounded-xl p-2.5 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 active:bg-gray-300 disabled:opacity-40"
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </button>
        )}
        <button
          type="submit"
          disabled={!text.trim() || busy}
          className="shrink-0 rounded-xl bg-purple-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors sm:px-4"
        >
          {sending ? (
            '…'
          ) : (
            // An arrow on a phone, the word on wider screens: with large text
            // the word took the width the message box needed. Named "Send"
            // either way.
            <>
              <svg aria-hidden="true" className="h-5 w-5 sm:hidden" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
              <span className="sr-only sm:not-sr-only"><Trans>Send</Trans></span>
            </>
          )}
        </button>
      </form>
      {/* What the last command did, or why it did not. A refusal is an
          alert because the text is still in the box waiting to be fixed. */}
      {notice && (
        <p
          id="composer-notice"
          role={notice.ok ? 'status' : 'alert'}
          className={`mt-1 text-xs ${notice.ok ? 'text-gray-600' : 'text-red-700'}`}
        >
          {notice.text}
        </p>
      )}
      {previews && <ComposerPreview text={text} handle={previewHandle} />}
      {scheduling && (
        <SchedulePicker
          encrypted={encrypted}
          onlyMe={onlyMe}
          onSchedule={schedule}
          onClose={() => {
            setScheduling(false)
            textareaRef.current?.focus()
          }}
        />
      )}
    </div>
  )
}
