import { FormEvent, KeyboardEvent, useState } from 'react'

interface Props {
  placeholder?: string
  onSend: (body: string) => Promise<void>
}

export default function MessageInput({ placeholder = 'Send a message…', onSend }: Props) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)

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
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    submit()
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2 px-4 py-3">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKey}
        placeholder={placeholder}
        rows={1}
        disabled={sending}
        className="flex-1 resize-none rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400 disabled:opacity-60 max-h-40 overflow-y-auto"
        style={{ minHeight: '42px' }}
      />
      <button
        type="submit"
        disabled={!text.trim() || sending}
        className="flex-shrink-0 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        Send
      </button>
    </form>
  )
}
