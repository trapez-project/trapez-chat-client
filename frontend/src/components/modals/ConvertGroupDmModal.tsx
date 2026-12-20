import { FormEvent, useEffect, useState } from 'react'

/**
 * Turning a group conversation into a named channel.
 */
export default function ConvertGroupDmModal({ roomName, onClose, onConvert }: {
  roomName: string
  onClose: () => void
  onConvert: (name: string) => Promise<void>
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
    const name = value.trim()
    if (!name || loading) return
    setError('')
    setLoading(true)
    try {
      await onConvert(name)
      onClose()
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to convert')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 text-sm font-semibold text-white">Convert to a named channel</h3>
        <p className="mb-3 text-xs text-gray-400">
          Give this group conversation (<span className="text-gray-300">{roomName}</span>) a permanent name. It will move to your channels list.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center rounded-md bg-gray-700 px-3 ring-1 ring-gray-600 focus-within:ring-purple-500">
            <span className="mr-1 text-sm text-gray-500">#</span>
            <input
              autoFocus
              value={value}
              onChange={(e) => { setValue(e.target.value); setError('') }}
              placeholder="channel-name"
              disabled={loading}
              className="flex-1 bg-transparent py-2 text-sm text-white placeholder-gray-500 outline-hidden disabled:opacity-50"
            />
          </div>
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
              {loading ? 'Converting…' : 'Create channel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
