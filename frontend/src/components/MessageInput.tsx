import { FormEvent, KeyboardEvent, useRef, useState } from 'react'

interface Props {
  placeholder?: string
  onSend: (body: string) => Promise<void>
  onFile?: (file: File) => Promise<void>
}

type FormatAction = 'bold' | 'italic' | 'strike' | 'code' | 'codeblock' | 'quote' | 'ul' | 'ol'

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

function wrap(text: string, before: string, after: string, placeholder: string) {
  return text.length ? { text: before + text + after, selStart: before.length, selEnd: before.length + text.length }
    : { text: before + placeholder + after, selStart: before.length, selEnd: before.length + placeholder.length }
}

function applyInline(selected: string, action: FormatAction) {
  switch (action) {
    case 'bold':      return wrap(selected, '**', '**', 'bold text')
    case 'italic':    return wrap(selected, '*', '*', 'italic text')
    case 'strike':    return wrap(selected, '~~', '~~', 'strikethrough')
    case 'code':      return wrap(selected, '`', '`', 'code')
    case 'codeblock': return wrap(selected, '```\n', '\n```', 'code block')
    case 'quote':     return wrap(selected, '> ', '', 'quoted text')
    case 'ul':        return wrap(selected, '- ', '', 'list item')
    case 'ol':        return wrap(selected, '1. ', '', 'list item')
  }
}

export default function MessageInput({ placeholder = 'Send a message…', onSend, onFile }: Props) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function submit() {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    try {
      await onSend(body)
      setText('')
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
              className="flex-shrink-0 rounded-xl p-2 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 active:bg-gray-300 disabled:opacity-40"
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
          disabled={busy}
          className="flex-1 resize-none rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400 disabled:opacity-60 max-h-40 overflow-y-auto"
          style={{ minHeight: '42px' }}
        />
        <button
          type="submit"
          disabled={!text.trim() || busy}
          className="flex-shrink-0 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {sending ? '…' : 'Send'}
        </button>
      </form>
    </div>
  )
}
