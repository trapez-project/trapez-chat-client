import { FormEvent, KeyboardEvent, useRef, useState } from 'react'
import { applyInline, type FormatAction } from '../utils/formatting'

interface Props {
  placeholder?: string
  onSend: (body: string) => Promise<void>
  onFile?: (file: File) => Promise<void>
}

interface ToolbarButton {
  action: FormatAction
  title: string
  label: string
}

const TOOLBAR: ToolbarButton[] = [
  { action: 'bold',      title: 'Bold (Ctrl+B)',         label: 'B' },
  { action: 'italic',    title: 'Italic (Ctrl+I)',        label: 'I' },
  { action: 'strike',    title: 'Strikethrough',          label: 'S' },
  { action: 'code',      title: 'Inline code',            label: '</>' },
  { action: 'codeblock', title: 'Code block',             label: '{}' },
  { action: 'quote',     title: 'Quote',                  label: '❝' },
  { action: 'ul',        title: 'Unordered list',         label: '•—' },
  { action: 'ol',        title: 'Ordered list',           label: '1.' },
]

export default function MessageInput({ placeholder = 'Send a message…', onSend, onFile }: Props) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function submit() {
    const sent = text
    const body = sent.trim()
    if (!body || sending) return
    setSending(true)
    try {
      await onSend(body)
      // Only if nothing new has been typed in the meantime. The box stays
      // usable during the send, so somebody quick can be two words into the
      // next message by the time this runs, and clearing it would throw those
      // words away.
      setText((current) => (current === sent ? '' : current))
    } finally {
      setSending(false)
    }
  }

  function handleKey(e: KeyboardEvent<HTMLTextAreaElement>) {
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
    <div className="px-4 py-2">
      {/* Formatting toolbar */}
      <div className="mb-1 flex items-center gap-0.5">
        {TOOLBAR.map((btn) => (
          <button
            key={btn.action}
            type="button"
            onClick={() => applyFormat(btn.action)}
            title={btn.title}
            // The label is the glyph — "B", "</>", "❝" — and text content
            // wins over `title`, so without a name here a screen reader
            // announces the decoration instead of the action. The glyph stays
            // at the front of the name because WCAG 2.5.3 asks that a
            // control's visible text be part of the name it is addressed by:
            // a plain "Inline code" on a button showing "</>" is a mismatch,
            // and the accessibility gate says so.
            aria-label={`${btn.label} ${btn.title}`}
            tabIndex={-1}
            className={`flex h-7 min-w-[28px] items-center justify-center rounded bg-gray-300 px-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-400 hover:text-gray-900 active:bg-gray-500 ${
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
              title="Attach file"
              className="shrink-0 rounded-xl p-2 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 active:bg-gray-300 disabled:opacity-40"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
            </button>
            <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
          </>
        )}

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKey}
          placeholder={uploading ? 'Uploading…' : placeholder}
          rows={1}
          // Deliberately not disabled while a message is on its way. A browser
          // blurs an element it disables, so a box that locks itself for the
          // length of a round trip loses the focus and swallows whatever is
          // typed next — and restoring the focus afterwards leaves a gap just
          // as long. `submit` refuses a second send on its own, which is the
          // protection that was wanted; disabling the box was never it.
          disabled={uploading}
          className="flex-1 resize-none rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 outline-hidden focus:border-purple-400 focus:ring-1 focus:ring-purple-400 disabled:opacity-60 max-h-40 overflow-y-auto"
          style={{ minHeight: '42px' }}
        />
        <button
          type="submit"
          disabled={!text.trim() || busy}
          className="shrink-0 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {sending ? '…' : 'Send'}
        </button>
      </form>
    </div>
  )
}
