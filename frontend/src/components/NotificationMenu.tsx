import { useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import Toggle from './ui/Toggle'

/**
 * Switching desktop notifications on, and quietening a channel.
 *
 * **Why the browser is only asked here.** A permission prompt that appears on
 * page load, before anybody has said they want notifications, is the reason
 * browsers now bury the feature: the answer to a question nobody asked is
 * "block", and it is permanent. So the request is made from this panel, after
 * somebody has opened it and pressed a button that says what it will do.
 *
 * Nothing registers a push gateway. The notification is raised by this tab
 * from the sync it is already running — `doc/admin-configuration.md` promises
 * that Trapez contacts no external service, and that promise is not worth
 * spending on a convenience.
 */
export default function NotificationMenu({ onClose }: { onClose: () => void }) {
  const {
    notificationPermission,
    notificationMode,
    enableNotifications,
    disableNotifications,
    mutedRoomIds,
    setRoomMuted,
    currentRoomId,
    rooms,
    dmRooms,
  } = useMatrix()

  const [refused, setRefused] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const room =
    rooms.find((r) => r.roomId === currentRoomId) ??
    dmRooms.find((r) => r.roomId === currentRoomId)
  const isMuted = currentRoomId ? mutedRoomIds.includes(currentRoomId) : false
  const on = notificationMode !== 'none'

  async function turnOn(mode: 'all' | 'mentions') {
    const answer = await enableNotifications(mode)
    setRefused(answer !== 'granted')
  }

  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="absolute right-0 top-full z-40 mt-1 w-72 rounded-xl bg-gray-800 p-3 shadow-2xl ring-1 ring-gray-700"
    >
      <h2 className="mb-2 text-sm font-semibold text-white">Desktop notifications</h2>

      {notificationPermission === 'unsupported' ? (
        <p className="text-xs text-gray-200">
          This browser cannot show desktop notifications.
        </p>
      ) : (
        <>
          {!on && (
            <div className="space-y-2">
              <p className="text-xs text-gray-200">
                Trapez will ask the browser for permission when you choose one of
                these. Nothing is sent anywhere: the notification comes from this
                tab.
              </p>
              <button
                type="button"
                onClick={() => turnOn('all')}
                className="w-full rounded-md bg-purple-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-500"
              >
                Notify me about every message
              </button>
              <button
                type="button"
                onClick={() => turnOn('mentions')}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 transition-colors hover:bg-gray-600"
              >
                Only when I am mentioned
              </button>
            </div>
          )}

          {on && (
            <div className="space-y-2">
              <p className="text-xs text-gray-200">
                {notificationMode === 'all'
                  ? 'You are notified about every message.'
                  : 'You are notified only when somebody mentions you.'}
              </p>
              <button
                type="button"
                onClick={() => turnOn(notificationMode === 'all' ? 'mentions' : 'all')}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 transition-colors hover:bg-gray-600"
              >
                {notificationMode === 'all'
                  ? 'Only when I am mentioned'
                  : 'Notify me about every message'}
              </button>
              <button
                type="button"
                onClick={disableNotifications}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 transition-colors hover:bg-gray-600"
              >
                Turn notifications off
              </button>
            </div>
          )}

          {refused && notificationPermission === 'denied' && (
            <p className="mt-2 text-xs text-red-300">
              The browser is blocking notifications for this site. Allow them in the
              address bar, then try again.
            </p>
          )}
        </>
      )}

      {room && currentRoomId && (
        <div className="mt-3 border-t border-gray-700 pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate text-sm text-gray-100">Mute {room.name}</span>
            <Toggle
              on={isMuted}
              onChange={() => setRoomMuted(currentRoomId, !isMuted)}
              label={`Mute ${room.name}`}
            />
          </div>
          <p className="mt-1 text-xs text-gray-300">
            Muting writes a push rule on your account, so it holds on every device
            you sign in from.
          </p>
        </div>
      )}
    </div>
  )
}
