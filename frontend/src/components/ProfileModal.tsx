import { ChangeEvent, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import AuthImg from './AuthImg'
import Dialog from '../a11y/Dialog'
import { localpartOf } from '@trapez-project/matrix-core'
import { displayNameFor, initialsOf } from '../utils/names'
import { plainError } from '../utils/plainError'
import NotificationSettings from './NotificationSettings'

/**
 * The person's own settings: their picture and name, which others see, and
 * the desktop notifications for the whole account.
 *
 * The picture and the name are saved together by *Save*. The notifications
 * take effect the moment a button is pressed, as they did in the panel they
 * came from — the browser's permission prompt cannot wait for a save.
 */
export default function ProfileModal({ onClose, section }: {
  onClose: () => void
  /** Opened from quick access for the notifications: the focus goes there. */
  section?: 'notifications'
}) {
  const { displayName, avatarUrl, updateProfile, currentUserId } = useMatrix()
  const { t } = useLingui()

  const [name, setName] = useState(displayName ?? '')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const signInName = currentUserId ? localpartOf(currentUserId) : ''
  const fallbackInitials = initialsOf(displayNameFor(name, currentUserId, '?'))

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError(t`Please select an image file.`)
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
      setError(
        plainError(err, t`Your profile could not be saved.`, {
          words: { M_TOO_LARGE: t`That picture is larger than this server accepts. Try a smaller one.` },
        }),
      )
      setSaving(false)
    }
  }

  return (
    <Dialog
      onClose={onClose}
      labelledBy="profile-title"
      // `max-h-full` and a body that scrolls: with the notifications in it,
      // the dialog is taller than a phone held sideways, and the backdrop
      // centres it, so its top would be cut off with no way to reach it.
      panelClassName="flex max-h-full w-96 max-w-full flex-col rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-700 px-4 py-3">
        <h2 id="profile-title" className="text-sm font-semibold text-white"><Trans>Profile Settings</Trans></h2>
        <button
          onClick={onClose}
          // The visible glyph is "✕", and text content beats everything else
          // when a browser works out an accessible name: without this the
          // button is announced as "multiplication x". The 24×24 box is the
          // minimum target size of WCAG 2.5.8; the glyph alone was 10px.
          aria-label={t`Close`}
          className="flex h-6 w-6 items-center justify-center rounded-md text-lg leading-none text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
        >
          ✕
        </button>
      </div>

      {/* Body */}
      <div className="min-h-0 space-y-5 overflow-y-auto p-6">
        {/* Avatar picker */}
        <div className="flex flex-col items-center gap-2">
          {/*
            One button, and its visible words are its name. The first attempt
            put `aria-label="Change picture"` on a button whose visible text
            was the person's initials; WCAG 2.5.3 asks that a control's
            visible text be part of the name it is addressed by, so that
            someone driving the screen by voice can say what they see. "AL" is
            not "Change picture", and the gate said so. Marking the initials
            decorative was not enough on its own, so the label moved inside the
            button: the circle is decoration, the words under it are the name.
          */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="group flex flex-col items-center gap-2 rounded-lg p-1"
          >
            <span aria-hidden="true" className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-purple-600 text-xl font-bold text-white ring-2 ring-gray-700">
              {fallbackInitials}
              {(avatarPreview || avatarUrl) && (
                <span className="absolute inset-0">
                  {avatarPreview ? (
                    <img src={avatarPreview} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <AuthImg mxcUrl={avatarUrl ?? undefined} size={128} className="h-full w-full object-cover" alt="" />
                  )}
                </span>
              )}
              {/* Hover overlay */}
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </span>
            </span>
            <span className="text-xs text-gray-400 transition-colors group-hover:text-gray-200"><Trans>Change picture</Trans></span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            // `tabIndex={-1}` and `aria-hidden` because the visible button
            // above opens it. A hidden file input left in the tab order is a
            // stop with nothing to see and nothing to do.
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        {/* Display name */}
        <div>
          <label htmlFor="profile-display-name" className="mb-1.5 block text-xs font-medium text-gray-300">
            <Trans>Display name</Trans>
          </label>
          <input
            id="profile-display-name"
            autoFocus={section === undefined}
            value={name}
            onChange={(e) => { setName(e.target.value); setError('') }}
            placeholder={t`Your name`}
            disabled={saving}
            aria-describedby={currentUserId ? 'profile-login-name' : undefined}
            className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 transition-colors focus:ring-purple-500 disabled:opacity-50"
          />
          {/* It said "Login name" and showed the full id, which is not what
              anybody types to sign in. The two are different things with
              different uses: one is for signing in, the other is what a
              partner on another server needs in order to invite you. */}
          {currentUserId && (
            <p id="profile-login-name" className="mt-1 text-xs text-gray-400">
              <Trans>
                You sign in as <span className="font-mono text-gray-300">{signInName}</span>. Someone on
                another server invites you as <span className="font-mono text-gray-300">{currentUserId}</span>.
              </Trans>
            </p>
          )}
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}

        <div className="border-t border-gray-700 pt-5">
          <NotificationSettings autoFocus={section === 'notifications'} />
        </div>
      </div>

      {/* Footer */}
      <div className="flex justify-end gap-2 border-t border-gray-700 px-4 py-3">
        <button
          onClick={onClose}
          disabled={saving}
          className="rounded-md px-4 py-2 text-sm text-gray-400 transition-colors hover:bg-gray-700 hover:text-gray-200 disabled:opacity-50"
        >
          <Trans>Cancel</Trans>
        </button>
        <button
          onClick={handleSave}
          disabled={!name.trim() || saving}
          className="rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
        >
          {saving ? t`Saving…` : t`Save`}
        </button>
      </div>
    </Dialog>
  )
}
