import { useEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import NotificationMenu from './NotificationMenu'
import SearchPanel from './SearchPanel'
import { usePaletteAction } from '../palette/paletteContext'

/**
 * The row above the channel list: search, and notification settings.
 *
 * Both are about the whole workspace rather than one channel, which is why
 * they sit here rather than in the header of a conversation.
 *
 * It is a named region of its own rather than part of the channel list's
 * `nav`, because that `nav` is opened and closed inside `ChannelSidebar`,
 * which is not this package's file. A control that belongs to no landmark is
 * one a screen reader can only reach by walking the whole page, so a region
 * here is the honest minimum; folding these two buttons into the navigation
 * beside them would be better still, and is one line for whoever owns both.
 */
export default function ChannelToolbar() {
  const { notificationMode, mutedRoomIds } = useMatrix()
  const { t } = useLingui()
  const [showSearch, setShowSearch] = useState(false)
  // What quick access was given, when it was the one that opened search.
  const [searchFor, setSearchFor] = useState('')
  const [showNotifications, setShowNotifications] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const notificationsButtonRef = useRef<HTMLButtonElement>(null)

  // Ctrl+K used to open search directly. It opens quick access now, which
  // offers what was typed as a search whenever nothing else fits, so
  // Ctrl+K, a word and Enter still searches for the word.
  usePaletteAction({
    id: 'search',
    label: t`Search messages`,
    labelFor: (query) => t`Search messages for “${query}”`,
    scope: 'workspace',
    run: (query) => { setSearchFor(query); setShowSearch(true) },
  })
  usePaletteAction({
    id: 'notifications',
    label: t`Notification settings`,
    keywords: t`mute sound desktop`,
    scope: 'workspace',
    run: () => {
      // The menu does not take the focus itself; its button is next to it.
      notificationsButtonRef.current?.focus()
      setShowNotifications(true)
    },
  })

  useEffect(() => {
    if (!showNotifications) return
    function onMouseDown(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setShowNotifications(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [showNotifications])

  const notificationsOn = notificationMode !== 'none'

  return (
    <section
      aria-label={t`Search and notifications`}
      className="flex shrink-0 items-center gap-1 border-b border-gray-700 bg-gray-800 px-3 py-2"
    >
      <button
        type="button"
        onClick={() => { setSearchFor(''); setShowSearch(true) }}
        className="flex flex-1 items-center gap-2 rounded-md bg-gray-700 px-3 py-1.5 text-sm text-gray-200 transition-colors hover:bg-gray-600 hover:text-white"
      >
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
        </svg>
        <Trans>Search messages</Trans>
      </button>

      <div ref={menuRef} className="relative">
        <button
          type="button"
          ref={notificationsButtonRef}
          onClick={() => setShowNotifications((open) => !open)}
          aria-expanded={showNotifications}
          aria-label={
            notificationsOn ? t`Notifications, on` : t`Notifications, off`
          }
          className="rounded-md p-1.5 text-gray-200 transition-colors hover:bg-gray-700 hover:text-white"
        >
          <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9" />
          </svg>
          {mutedRoomIds.length > 0 && <span className="sr-only"><Trans>Some channels are muted</Trans></span>}
        </button>

        {showNotifications && (
          // Only Escape closes it this way, and the focus may be inside it:
          // without this it would fall to the page as the menu goes.
          <NotificationMenu onClose={() => { setShowNotifications(false); notificationsButtonRef.current?.focus() }} />
        )}
      </div>

      {showSearch && <SearchPanel initialTerm={searchFor} onClose={() => setShowSearch(false)} />}
    </section>
  )
}
