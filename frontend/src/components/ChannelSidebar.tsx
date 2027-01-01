import { useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import type { MatrixRoom } from '../types/matrix'
import ProfileModal from './ProfileModal'
import ChannelToolbar from './ChannelToolbar'
import { usePaletteAction } from '../palette/paletteContext'
import SectionHeader from './sidebar/SectionHeader'
import ChannelItem from './sidebar/ChannelItem'
import DmItem from './sidebar/DmItem'
import SelfItem from './sidebar/SelfItem'
import BuildLine from './sidebar/BuildLine'
import NewDmForm from './sidebar/NewDmForm'
import LeaveRoomModal from './modals/LeaveRoomModal'
import JoinOrCreateModal from './modals/JoinOrCreateModal'
import AddUserToGroupDmModal from './modals/AddUserToGroupDmModal'
import ConvertGroupDmModal from './modals/ConvertGroupDmModal'
import { displayNameFor, handleOf } from '../utils/names'
import { plainError } from '../utils/plainError'

export default function ChannelSidebar({ onRoomSelect, onOpenWorkspace }: { onRoomSelect?: () => void; onOpenWorkspace?: () => void }) {
  const {
    rooms, dmRooms, spaces,
    currentRoomId, selectedSpaceId,
    currentUserId,
    selectRoom, createDm, openSelfRoom, createGroupDm, addUserToGroupDm, convertGroupDmToChannel,
    createChannel, listChannel, listOrClose, fetchPublicRooms, joinChannel,
    presence, federatedInvites, acceptInvite, declineInvite,
    leaveRoom,
    displayName,
    getRoomMembers,
    unreadCountFor,
    mutedRoomIds,
    synced,
  } = useMatrix()
  const { t } = useLingui()
  // The one Trapez opens. Any more that other apps made are listed below it.
  const selfRoom = dmRooms.find((room) => room.isSelf)

  const [showDmForm, setShowDmForm] = useState(false)
  const [selfProblem, setSelfProblem] = useState('')
  const [showJoinOrCreate, setShowJoinOrCreate] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  // Which part of the profile dialog quick access asked for, if any.
  const [profileSection, setProfileSection] = useState<'notifications' | undefined>(undefined)
  const [addUserRoom, setAddUserRoom] = useState<MatrixRoom | null>(null)
  const [convertRoom, setConvertRoom] = useState<MatrixRoom | null>(null)
  const [roomToLeave, setRoomToLeave] = useState<MatrixRoom | null>(null)

  usePaletteAction({
    id: 'join-or-create',
    label: t`Browse or create a channel`,
    keywords: t`new join find`,
    scope: 'workspace',
    run: () => setShowJoinOrCreate(true),
  })
  usePaletteAction({
    id: 'new-dm',
    label: t`New direct message`,
    keywords: t`conversation person write`,
    scope: 'workspace',
    run: () => setShowDmForm(true),
  })
  async function openSelf() {
    setSelfProblem('')
    try {
      if (selfRoom) selectRoom(selfRoom.roomId)
      else await openSelfRoom()
      setShowDmForm(false)
      onRoomSelect?.()
    } catch (error) {
      setSelfProblem(plainError(error, t`Your note could not be opened. Try again.`))
    }
  }
  // Once it exists, quick access lists it among the conversations.
  usePaletteAction(synced && !selfRoom ? {
    id: 'note-to-self',
    label: t`Note to self`,
    keywords: t`myself memo remember`,
    scope: 'workspace',
    run: () => void openSelf(),
  } : null)
  usePaletteAction({
    id: 'profile',
    label: t`Profile Settings`,
    keywords: t`name picture avatar`,
    scope: 'workspace',
    run: () => { setProfileSection(undefined); setShowProfile(true) },
  })
  // The desktop notifications are a section of the profile dialog now. They
  // used to be a panel of their own, and quick access found them by this
  // name; it still does, and opens the dialog with the focus on them.
  usePaletteAction({
    id: 'notifications',
    label: t`Notification settings`,
    keywords: t`desktop sound browser alert`,
    scope: 'workspace',
    run: () => { setProfileSection('notifications'); setShowProfile(true) },
  })

  const workspaceName =
    selectedSpaceId
      ? (spaces.find((s) => s.roomId === selectedSpaceId)?.name ?? t`Workspace`)
      : 'Trapez'

  const userDisplayName = displayNameFor(displayName, currentUserId, t`you`)

  return (
    <>
      {/* Named, because this screen has three landmarks and "complementary"
          on its own says nothing about which one you have landed in. */}
      <nav aria-label={t`Channels and conversations`}
           className="flex h-full w-full flex-col bg-gray-800 sidebar-scroll overflow-y-auto">
        {/* Workspace header */}
        <div className="relative flex h-12 shrink-0 items-center gap-2 border-b border-gray-700 px-3">
          {/* Apps/grid button — opens workspace drawer on small screens */}
          <button
            onClick={onOpenWorkspace}
            title={t`Workspaces`}
            aria-label={t`Workspaces`}
            className="lg:hidden shrink-0 rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-700 hover:text-gray-200"
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          {/* The top of the heading hierarchy once you are signed in: the
              workspace you are looking at. The section headings under it are
              level two, which is what a screen reader's heading list needs in
              order to be worth opening. */}
          {/* The name is also the way back to the start page: what the
              conversation area shows while nothing is open. */}
          <h1 className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => { selectRoom(null); onRoomSelect?.() }}
              aria-label={t`${workspaceName}, start page`}
              title={t`Start page`}
              className="block max-w-full truncate rounded-md px-1 py-0.5 text-left font-semibold text-white transition-colors hover:bg-gray-700"
            >
              {workspaceName}
            </button>
          </h1>
          <ChannelToolbar />
        </div>

        <div className="flex-1 overflow-y-auto sidebar-scroll py-2">
          {federatedInvites.length > 0 && (
            <>
              <SectionHeader label={t`Invitations`} />
              {federatedInvites.map((invite) => {
                // Named for the translator, who sees `{roomName}` rather than `{0}`.
                const roomName = invite.roomName
                const inviter = handleOf(invite.inviterId, currentUserId)
                return (
                <div key={invite.roomId} className="mx-3 my-1 rounded-lg bg-gray-700 p-2 text-xs">
                  <p className="truncate font-medium text-white">{invite.roomName}</p>
                  <p className="truncate text-gray-300"><Trans>from {inviter}</Trans></p>
                  <div className="mt-2 flex gap-1">
                    {/* Several invitations mean several "Accept" buttons.
                        Read out of the row they sit in, they are identical. */}
                    <button
                      onClick={() => acceptInvite(invite.roomId)}
                      aria-label={t`Accept the invitation to ${roomName}`}
                      className="min-h-6 flex-1 rounded-sm bg-purple-600 py-1 text-white hover:bg-purple-500 transition-colors"
                    >
                      <Trans>Accept</Trans>
                    </button>
                    <button
                      onClick={() => declineInvite(invite.roomId)}
                      aria-label={t`Decline the invitation to ${roomName}`}
                      className="min-h-6 flex-1 rounded-sm bg-gray-600 py-1 text-gray-200 hover:bg-gray-500 transition-colors"
                    >
                      <Trans>Decline</Trans>
                    </button>
                  </div>
                </div>
                )
              })}
            </>
          )}

          <SectionHeader label={t`Channels`} addLabel={t`New channel`}
                         onAdd={() => setShowJoinOrCreate(true)} />

          {rooms.length === 0 ? (
            <p className="px-3 py-2 text-xs text-gray-400"><Trans>No channels yet</Trans></p>
          ) : (
            rooms.map((room) => (
              <ChannelItem
                key={room.roomId}
                room={room}
                selected={room.roomId === currentRoomId}
                // The open conversation is being read: its count belongs to
                // the line inside it, not to the list.
                unread={room.roomId === currentRoomId ? 0 : unreadCountFor(room.roomId)}
                muted={mutedRoomIds.includes(room.roomId)}
                onLeave={() => setRoomToLeave(room)}
                onClick={() => { selectRoom(room.roomId); onRoomSelect?.() }}
              />
            ))
          )}

          <SectionHeader
            label={t`Direct messages`}
            addLabel={t`New direct message`}
            onAdd={() => setShowDmForm((v) => !v)}
          />

          {showDmForm && (
            <NewDmForm
              onClose={() => setShowDmForm(false)}
              onCreate={createDm}
              onCreateGroup={createGroupDm}
            />
          )}

          {/* Not before the first sync: until then one that exists is not known. */}
          {synced && (
            <SelfItem
              selected={selfRoom !== undefined && selfRoom.roomId === currentRoomId}
              unread={selfRoom && selfRoom.roomId !== currentRoomId ? unreadCountFor(selfRoom.roomId) : 0}
              problem={selfProblem}
              onClick={() => void openSelf()}
            />
          )}

          {dmRooms.filter((room) => room !== selfRoom).map((room) => (
            <DmItem
              key={room.roomId}
              room={room}
              selected={room.roomId === currentRoomId}
              unread={room.roomId === currentRoomId ? 0 : unreadCountFor(room.roomId)}
              muted={mutedRoomIds.includes(room.roomId)}
              presenceStatus={room.dmPeerUserId ? presence[room.dmPeerUserId] : undefined}
              onAddUser={room.isGroupDm ? () => setAddUserRoom(room) : undefined}
              onConvert={room.isGroupDm ? () => setConvertRoom(room) : undefined}
              onLeave={() => setRoomToLeave(room)}
              onClick={() => { selectRoom(room.roomId); setShowDmForm(false); onRoomSelect?.() }}
            />
          ))}

          {/* Current user footer — mirrors DM entry layout */}
          <div className="flex items-center gap-2 border-t border-gray-700/60 px-3 py-1">
            <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 rounded-full bg-green-500" title={t`Online`} />
            <span className="min-w-0 flex-1 truncate text-sm text-gray-300">{userDisplayName}</span>
            <button
              onClick={() => { setProfileSection(undefined); setShowProfile(true) }}
              title={t`Profile Settings`}
              aria-label={t`Profile Settings`}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-700 hover:text-gray-200"
            >
              <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </div>
        <BuildLine />
      </nav>

      {showJoinOrCreate && (
        <JoinOrCreateModal
          onClose={() => setShowJoinOrCreate(false)}
          onCreate={createChannel}
          onList={listChannel}
          onRetryListing={listOrClose}
          onJoin={joinChannel}
          fetchPublicRooms={fetchPublicRooms}
        />
      )}

      {showProfile && <ProfileModal section={profileSection} onClose={() => setShowProfile(false)} />}

      {roomToLeave && (
        <LeaveRoomModal
          room={roomToLeave}
          memberCount={getRoomMembers(roomToLeave.roomId).length}
          onClose={() => setRoomToLeave(null)}
          onConfirm={async () => {
            await leaveRoom(roomToLeave.roomId)
            setRoomToLeave(null)
          }}
        />
      )}

      {addUserRoom && (
        <AddUserToGroupDmModal
          roomName={addUserRoom.name}
          onClose={() => setAddUserRoom(null)}
          onAdd={(input) => addUserToGroupDm(addUserRoom.roomId, input)}
        />
      )}

      {convertRoom && (
        <ConvertGroupDmModal
          roomName={convertRoom.name}
          onClose={() => setConvertRoom(null)}
          onConvert={(name) => convertGroupDmToChannel(convertRoom.roomId, name)}
        />
      )}
    </>
  )
}
