import { useEffect, useRef, useState, type RefObject } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import AuthImg from './AuthImg'
import ProfileModal from './ProfileModal'
import SignOutDialog from './SignOutDialog'
import { useRovingFocus } from '../a11y/useRovingFocus'
import { displayNameFor, initialsOf } from '../utils/names'

const WORKSPACE_COLORS = [
  'bg-purple-600',
  'bg-blue-600',
  'bg-green-600',
  'bg-orange-500',
  'bg-pink-600',
  'bg-teal-600',
]

export default function WorkspaceSidebar() {
  const { spaces, selectedSpaceId, selectSpace, currentUserId, avatarUrl, displayName } = useMatrix()
  const { t } = useLingui()

  const [showMenu, setShowMenu] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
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
    // Escape and Tab both close the menu, which is what the ARIA menu pattern
    // asks for and what anyone who has used a desktop menu expects. Without
    // it the only way out from the keyboard was to tab through the menu into
    // the page behind, leaving a menu open that nothing was pointing at.
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        setShowMenu(false)
        buttonRef.current?.focus()
      } else if (e.key === 'Tab') {
        setShowMenu(false)
      }
    }
    document.addEventListener('mousedown', onMousedown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMousedown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [showMenu])

  const userDisplayName = displayNameFor(displayName, currentUserId)
  const userInitial = initialsOf(userDisplayName).slice(0, 1)

  return (
    <>
      {/* One of three landmarks on this screen, so it needs a name of its own:
          "navigation" three times over tells nobody where they are. */}
      <nav aria-label={t`Workspaces`}
           className="flex h-full w-16 flex-col items-center gap-2 bg-gray-900 py-3 sidebar-scroll overflow-y-auto shrink-0">
        {/* "All channels" home. Leaving a space closes whatever was open in
            it (see `selectSpace`), so this is also the way to the start page,
            and its name says so. */}
        <button
          onClick={() => selectSpace(null)}
          title={t`All channels and the start page`}
          // The visible text is a cloud. Text content wins over `title`, so
          // without this the button is announced as the glyph.
          aria-label={t`All channels and the start page`}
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
            // The visible text is the first two letters of the name, and the
            // tooltip beside it repeats the whole name — so the computed name
            // was "EN Engineering". Saying it once is enough.
            aria-label={space.name}
            aria-current={selectedSpaceId === space.roomId ? 'true' : undefined}
            className={`group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white transition-all ${
              WORKSPACE_COLORS[i % WORKSPACE_COLORS.length]
            } ${
              selectedSpaceId === space.roomId
                ? 'rounded-2xl ring-2 ring-white ring-offset-2 ring-offset-gray-900'
                : 'hover:rounded-2xl'
            }`}
          >
            {space.name.slice(0, 2).toUpperCase()}
            <span aria-hidden="true" className="pointer-events-none absolute left-14 z-50 hidden whitespace-nowrap rounded-md bg-black px-2 py-1 text-xs text-white group-hover:block group-focus-visible:block">
              {space.name}
            </span>
          </button>
        ))}

        {/* Add space placeholder */}
        {/*
          `disabled`, because it is one: it has no handler and adding a
          workspace is not built. A control that takes the focus, announces
          itself as a button and then does nothing is worse for someone using
          a keyboard than one that is plainly unavailable.
        */}
        <button
          disabled
          title={t`Add workspace (coming soon)`}
          aria-label={t`Add workspace (coming soon)`}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-700 text-xl text-gray-300 transition-all"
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
          aria-label={t`Your account`}
          aria-haspopup="menu"
          aria-expanded={showMenu}
          className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-purple-600 text-sm font-bold text-white transition-all hover:rounded-2xl"
        >
          {userInitial}
          {avatarUrl && (
            <span className="absolute inset-0">
              {/* Decorative: the button already says what it is. */}
              <AuthImg mxcUrl={avatarUrl} size={40} className="h-full w-full object-cover" alt="" />
            </span>
          )}
        </button>
      </nav>

      {/* Popup rendered with fixed positioning to escape the nav's overflow context */}
      {showMenu && (
        <AccountMenu
          popupRef={popupRef}
          userDisplayName={userDisplayName}
          currentUserId={currentUserId}
          // The focus goes back to the account button *before* the dialog is
          // rendered. Otherwise the dialog would remember a menu item as the
          // thing to hand the focus back to — and that item is removed in the
          // same update, so closing the dialog would drop the focus onto the
          // document body with nothing to show for it.
          onProfile={() => { buttonRef.current?.focus(); setShowProfile(true); setShowMenu(false) }}
          // Not straight out: the dialog first makes sure this device's keys
          // are in the backup, and asks when they cannot be.
          onLogout={() => { buttonRef.current?.focus(); setSigningOut(true); setShowMenu(false) }}
        />
      )}

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
      {signingOut && <SignOutDialog onClose={() => setSigningOut(false)} />}
    </>
  )
}

/**
 * The menu behind the avatar.
 *
 * Its own component rather than a block inside the sidebar, because
 * `useRovingFocus` sets up when it mounts: left where it was, the hook ran
 * once with the sidebar — at which point there was no menu to arrange — and
 * never again.
 */
function AccountMenu({ popupRef, userDisplayName, currentUserId, onProfile, onLogout }: {
  popupRef: RefObject<HTMLDivElement | null>
  userDisplayName: string
  currentUserId: string | null
  onProfile: () => void
  onLogout: () => void
}) {
  const { containerRef, onKeyDown } = useRovingFocus<HTMLDivElement>({
    orientation: 'vertical',
    focusFirstOnMount: true,
  })

  return (
    <div
      ref={popupRef}
      className="fixed bottom-3 left-16 z-9999 w-52 overflow-hidden rounded-xl bg-gray-900 shadow-2xl ring-1 ring-gray-700"
    >
      {/*
        Who you are sits *outside* the menu, with the menu named after it.
        Inside, `role="menu"` may only hold menu items and separators; two
        paragraphs of text among them is a structure assistive technology is
        entitled to make nothing of.
      */}
      <div id="account-menu-heading" className="border-b border-gray-700 px-3 py-2.5">
        <p className="truncate text-xs font-semibold text-white">{userDisplayName}</p>
        <p className="truncate text-xs text-gray-400">{currentUserId}</p>
      </div>
      <div
        ref={containerRef}
        onKeyDown={onKeyDown}
        role="menu"
        aria-labelledby="account-menu-heading"
      >
        <button
          data-roving-item
          role="menuitem"
          onClick={onProfile}
          className="flex w-full items-center gap-2.5 px-3 py-2.5 text-sm text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
        >
          <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <Trans>Profile Settings</Trans>
        </button>
        <div role="separator" className="border-t border-gray-700" />
        <button
          data-roving-item
          role="menuitem"
          onClick={onLogout}
          className="flex w-full items-center gap-2.5 px-3 py-2.5 text-sm text-red-400 transition-colors hover:bg-gray-700 hover:text-red-300"
        >
          <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          <Trans>Log out</Trans>
        </button>
      </div>
    </div>
  )
}
