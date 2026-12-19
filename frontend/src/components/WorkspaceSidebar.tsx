import { useEffect, useRef, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import AuthImg from './AuthImg'
import ProfileModal from './ProfileModal'

const WORKSPACE_COLORS = [
  'bg-purple-600',
  'bg-blue-600',
  'bg-green-600',
  'bg-orange-500',
  'bg-pink-600',
  'bg-teal-600',
]

export default function WorkspaceSidebar() {
  const { spaces, selectedSpaceId, selectSpace, currentUserId, avatarUrl, displayName, logout } = useMatrix()

  const [showMenu, setShowMenu] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showMenu) return
    function onMousedown(e: MouseEvent) {
      const t = e.target as Node
      if (!buttonRef.current?.contains(t) && !popupRef.current?.contains(t)) {
        setShowMenu(false)
      }
    }
    document.addEventListener('mousedown', onMousedown)
    return () => document.removeEventListener('mousedown', onMousedown)
  }, [showMenu])

  const userInitial = currentUserId?.split(':')[0].replace('@', '').slice(0, 1).toUpperCase() ?? '?'
  const userDisplayName = displayName ?? currentUserId?.split(':')[0].replace('@', '') ?? ''

  return (
    <>
      <nav className="flex h-full w-16 flex-col items-center gap-2 bg-gray-900 py-3 sidebar-scroll overflow-y-auto shrink-0">
        {/* "All channels" home */}
        <button
          onClick={() => selectSpace(null)}
          title="All channels"
          className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-bold transition-all ${
            selectedSpaceId === null
              ? 'bg-white text-gray-900 rounded-2xl'
              : 'bg-gray-700 text-white hover:bg-gray-600 hover:rounded-2xl'
          }`}
        >
          ☁
        </button>

        <div className="my-1 h-px w-8 bg-gray-700" />

        {/* Space list */}
        {spaces.map((space, i) => (
          <button
            key={space.roomId}
            onClick={() => selectSpace(space.roomId)}
            title={space.name}
            className={`group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white transition-all ${
              WORKSPACE_COLORS[i % WORKSPACE_COLORS.length]
            } ${
              selectedSpaceId === space.roomId
                ? 'rounded-2xl ring-2 ring-white ring-offset-2 ring-offset-gray-900'
                : 'hover:rounded-2xl'
            }`}
          >
            {space.name.slice(0, 2).toUpperCase()}
            <span className="pointer-events-none absolute left-14 z-50 hidden whitespace-nowrap rounded-md bg-black px-2 py-1 text-xs text-white group-hover:block">
              {space.name}
            </span>
          </button>
        ))}

        {/* Add space placeholder */}
        <button
          title="Add workspace (coming soon)"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-700 text-xl text-gray-400 hover:bg-gray-600 hover:text-white hover:rounded-2xl transition-all"
        >
          +
        </button>

        {/* Spacer */}
        <div className="flex-1" />

        {/* User avatar button */}
        <button
          ref={buttonRef}
          onClick={() => setShowMenu((v) => !v)}
          title={userDisplayName || currentUserId || ''}
          // Without this the button is announced as its own initial — "A" — which
          // tells a screen-reader user nothing about what pressing it does.
          aria-label="Your account"
          aria-haspopup="menu"
          aria-expanded={showMenu}
          className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-purple-600 text-sm font-bold text-white transition-all hover:rounded-2xl"
        >
          {userInitial}
          {avatarUrl && (
            <span className="absolute inset-0">
              <AuthImg mxcUrl={avatarUrl} size={40} className="h-full w-full object-cover" alt={userDisplayName} />
            </span>
          )}
        </button>
      </nav>

      {/* Popup rendered with fixed positioning to escape the nav's overflow context */}
      {showMenu && (
        <div
          ref={popupRef}
          className="fixed bottom-3 left-16 z-9999 w-52 overflow-hidden rounded-xl bg-gray-900 shadow-2xl ring-1 ring-gray-700"
        >
          <div className="border-b border-gray-700 px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-white">{userDisplayName}</p>
            <p className="truncate text-xs text-gray-500">{currentUserId}</p>
          </div>
          <button
            onClick={() => { setShowProfile(true); setShowMenu(false) }}
            className="flex w-full items-center gap-2.5 px-3 py-2.5 text-sm text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
          >
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Profile Settings
          </button>
          <div className="border-t border-gray-700" />
          <button
            onClick={() => { logout(); setShowMenu(false) }}
            className="flex w-full items-center gap-2.5 px-3 py-2.5 text-sm text-red-400 transition-colors hover:bg-gray-700 hover:text-red-300"
          >
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            Log out
          </button>
        </div>
      )}

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
    </>
  )
}
