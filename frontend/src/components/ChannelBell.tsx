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
 */
export default function ChannelBell({ roomId }: { roomId: string }) {
  const { mutedRoomIds, setRoomMuted, dmRooms } = useMatrix()
  const { t } = useLingui()
  const muted = mutedRoomIds.includes(roomId)
  // A direct message is a conversation, not a channel, here as everywhere else.
  const conversation = dmRooms.some((room) => room.roomId === roomId)
  const label = conversation
    ? (muted ? t`Unmute this conversation` : t`Mute this conversation`)
    : (muted ? t`Unmute this channel` : t`Mute this channel`)

  function toggle() {
    void setRoomMuted(roomId, !muted)
  }

  usePaletteAction({
    id: 'mute',
    label,
    keywords: t`notifications bell quiet silence`,
    scope: 'conversation',
    run: toggle,
  })

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="flex shrink-0 items-center rounded-md px-2 py-1 text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-800"
    >
      <BellIcon off={muted} />
    </button>
  )
}
