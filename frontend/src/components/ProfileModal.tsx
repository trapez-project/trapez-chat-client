import { ChangeEvent, useEffect, useRef, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import AuthImg from './AuthImg'

function initials(name: string) {
  return (name || '?')
    .split(/[\s_@:-]/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export default function ProfileModal({ onClose }: { onClose: () => void }) {
  const { displayName, avatarUrl, updateProfile, currentUserId } = useMatrix()

  const [name, setName] = useState(displayName ?? '')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fallbackInitials = initials(
    name || currentUserId?.split(':')[0].replace('@', '') || '?',
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file.')
      return
    }
    setAvatarFile(file)
    const reader = new FileReader()
    reader.onload = (ev) => setAvatarPreview(ev.target?.result as string)
    reader.readAsDataURL(file)
    setError('')
  }

  async function handleSave() {
    const trimmed = name.trim()
    if (!trimmed || saving) return
    setError('')
    setSaving(true)
    try {
      await updateProfile(trimmed, avatarFile ?? undefined)
      onClose()
    } catch (err) {
      setError((err as { message?: string })?.message ?? 'Failed to save profile.')
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onMouseDown={onClose}
    >
      <div
        className="flex w-96 flex-col rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-white">Profile Settings</h2>
          <button
            onClick={onClose}
            className="text-lg leading-none text-gray-500 transition-colors hover:text-gray-300"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-6">
          {/* Avatar picker */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="group relative flex-shrink-0"
              title="Change avatar"
            >
              <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-purple-600 text-xl font-bold text-white ring-2 ring-gray-700">
                {fallbackInitials}
                {(avatarPreview || avatarUrl) && (
                  <div className="absolute inset-0">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Preview" className="h-full w-full object-cover" />
                    ) : (
                      <AuthImg mxcUrl={avatarUrl ?? undefined} size={128} className="h-full w-full object-cover" alt="Avatar" />
                    )}
                  </div>
                )}
              </div>
              {/* Hover overlay */}
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
            </button>
            <p className="text-xs text-gray-500">Click to upload a picture</p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Display name */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-400">
              Display name
            </label>
            <input
              autoFocus
              value={name}
              onChange={(e) => { setName(e.target.value); setError('') }}
              placeholder="Your name"
              disabled={saving}
              className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-500 outline-none ring-1 ring-gray-600 transition-colors focus:ring-purple-500 disabled:opacity-50"
            />
            <p className="mt-1 text-xs text-gray-600">
              Login name:{' '}
              <span className="font-mono text-gray-500">{currentUserId}</span>
            </p>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 border-t border-gray-700 px-4 py-3">
          <button
            onClick={onClose}
            disabled={saving}
            className="rounded-md px-4 py-2 text-sm text-gray-400 transition-colors hover:bg-gray-700 hover:text-gray-200 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!name.trim() || saving}
            className="rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
