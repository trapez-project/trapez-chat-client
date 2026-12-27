import { useEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import NotificationMenu from './NotificationMenu'
import SearchPanel from './SearchPanel'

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
  const [showNotifications, setShowNotifications] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // Ctrl+K, the shortcut every chat application has had for a decade. Cmd+K
  // on a Mac, where Ctrl+K is "delete to end of line" in every text field.
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'k' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        setShowSearch(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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
        onClick={() => setShowSearch(true)}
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
          <NotificationMenu onClose={() => setShowNotifications(false)} />
        )}
      </div>

      {showSearch && <SearchPanel onClose={() => setShowSearch(false)} />}
    </section>
  )
}
