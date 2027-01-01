import { useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { usePaletteAction } from '../palette/paletteContext'
import BellIcon from './ui/BellIcon'

/**
 * The bell beside a conversation's name: mutes it, or unmutes it.
 *
 * It used to be the last line of a panel opened from a bell at the top of the
 * channel list, under the desktop notifications, and it applied to whichever
 * conversation happened to be open. In testing it was not found, and the link
 * to the open channel came as a surprise. Here it is next to the name it is
 * about and can be about nothing else; the notifications for the whole
 * account went to the profile dialog.
 *
 * Muting is the push rule `setRoomMuted` writes, so it holds on every device
 * the person signs in from, and a muted room rings quietly rather than not at
 * all (`CallInvite`).
 *
 * The words say what pressing does and change with the state, so there is no
 * `aria-pressed` on top of them: "Unmute this channel, pressed" says both at
 * once. The call bar's Mute and Unmute work the same way.
 *
 * Give it the room as its `key`, so that a failure is not still on screen
 * beside the next conversation's name.
 */
export default function ChannelBell({ roomId }: { roomId: string }) {
  const { mutedRoomIds, setRoomMuted, dmRooms } = useMatrix()
  const { t } = useLingui()
  const [failed, setFailed] = useState(false)
  const muted = mutedRoomIds.includes(roomId)
  // A direct message is a conversation, not a channel, here as everywhere else.
  const conversation = dmRooms.some((room) => room.roomId === roomId)
  const label = conversation
    ? (muted ? t`Unmute this conversation` : t`Mute this conversation`)
    : (muted ? t`Unmute this channel` : t`Mute this channel`)

  function toggle() {
    setFailed(false)
    setRoomMuted(roomId, !muted).catch(() => setFailed(true))
  }

  usePaletteAction({
    id: 'mute',
    label,
    keywords: t`notifications bell quiet silence`,
    scope: 'conversation',
    run: toggle,
  })

  return (
    <div className="flex shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        title={label}
        className="flex shrink-0 items-center rounded-md px-2 py-1 text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
      >
        <BellIcon off={muted} />
      </button>
      {/* Below the bell and over the messages, so the header does not jump.
          The bell has gone back to what is true, so its own words say what
          to press to try again. Placed from the left edge of the name
          (`ChatArea` makes that group the reference), so that it is on screen
          whether the name is short or fills a phone. */}
      {failed && (
        <p
          role="alert"
          className="absolute left-0 top-full z-20 mt-1 w-64 rounded-md bg-red-900 px-2 py-1 text-xs text-red-50 shadow-lg"
        >
          {muted
            ? t`Could not unmute. Check your connection and try again.`
            : t`Could not mute. Check your connection and try again.`}
        </p>
      )}
    </div>
  )
}
