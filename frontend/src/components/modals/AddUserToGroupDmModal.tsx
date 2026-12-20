import { FormEvent, useEffect, useState } from 'react'

/**
 * Adding someone to a group conversation.
 *
 * This creates a *new* conversation rather than inviting into the existing
 * one, so nobody loses access to what was said before they arrived and the
 * newcomer does not gain access to it.
 */
export default function AddUserToGroupDmModal({ roomName, onClose, onAdd }: {
  roomName: string
  onClose: () => void
  onAdd: (userInput: string) => Promise<void>
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const input = value.trim()
    if (!input || loading) return
    setError('')
    setLoading(true)
    try {
      await onAdd(input)
      onClose()
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to add user')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 text-sm font-semibold text-white">Add someone to this conversation</h3>
        <p className="mb-3 text-xs text-gray-400">
          Adding a user creates a <strong className="text-gray-300">new conversation</strong> with everyone. The original conversation with <span className="text-gray-300">{roomName}</span> stays intact so no one loses access to past messages.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            autoFocus
            value={value}
            onChange={(e) => { setValue(e.target.value); setError('') }}
            placeholder="username or @user:server"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={loading}
            className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-500 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
          />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!value.trim() || loading}
              className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
            >
              {loading ? 'Creating…' : 'Start new conversation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
