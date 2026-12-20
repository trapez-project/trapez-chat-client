import { useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import type { MatrixRoom } from '../types/matrix'
import ProfileModal from './ProfileModal'
import SectionHeader from './sidebar/SectionHeader'
import ChannelItem from './sidebar/ChannelItem'
import DmItem from './sidebar/DmItem'
import NewDmForm from './sidebar/NewDmForm'
import LeaveRoomModal from './modals/LeaveRoomModal'
import JoinOrCreateModal from './modals/JoinOrCreateModal'
import AddUserToGroupDmModal from './modals/AddUserToGroupDmModal'
import ConvertGroupDmModal from './modals/ConvertGroupDmModal'

export default function ChannelSidebar({ onRoomSelect, onOpenWorkspace }: { onRoomSelect?: () => void; onOpenWorkspace?: () => void }) {
  const {
    rooms, dmRooms, spaces,
    currentRoomId, selectedSpaceId,
    currentUserId,
    selectRoom, createDm, createGroupDm, addUserToGroupDm, convertGroupDmToChannel,
    createChannel, fetchPublicRooms, joinChannel,
    presence, federatedInvites, acceptInvite, declineInvite,
    leaveRoom,
    displayName,
    getRoomMembers,
  } = useMatrix()

  const [showDmForm, setShowDmForm] = useState(false)
  const [showJoinOrCreate, setShowJoinOrCreate] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [addUserRoom, setAddUserRoom] = useState<MatrixRoom | null>(null)
  const [convertRoom, setConvertRoom] = useState<MatrixRoom | null>(null)
  const [roomToLeave, setRoomToLeave] = useState<MatrixRoom | null>(null)

  const workspaceName =
    selectedSpaceId
      ? (spaces.find((s) => s.roomId === selectedSpaceId)?.name ?? 'Workspace')
      : 'Trapez'

  const userDisplayName =
    displayName ?? currentUserId?.split(':')[0].replace('@', '') ?? 'you'

  return (
    <>
      <aside className="flex h-full w-full flex-col bg-gray-800 sidebar-scroll overflow-y-auto">
        {/* Workspace header */}
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-gray-700 px-3">
          {/* Apps/grid button — opens workspace drawer on small screens */}
          <button
            onClick={onOpenWorkspace}
            title="Workspaces"
            className="lg:hidden shrink-0 rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-700 hover:text-gray-200"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <span className="truncate font-semibold text-white">{workspaceName}</span>
        </div>

        <div className="flex-1 overflow-y-auto sidebar-scroll py-2">
          {federatedInvites.length > 0 && (
            <>
              <SectionHeader label="Invitations" />
              {federatedInvites.map((invite) => (
                <div key={invite.roomId} className="mx-3 my-1 rounded-lg bg-gray-700 p-2 text-xs">
                  <p className="truncate font-medium text-white">{invite.roomName}</p>
                  <p className="truncate text-gray-400">from {invite.inviterId}</p>
                  <div className="mt-2 flex gap-1">
                    <button
                      onClick={() => acceptInvite(invite.roomId)}
                      className="flex-1 rounded-sm bg-purple-600 py-1 text-white hover:bg-purple-500 transition-colors"
                    >
                      Accept
                    </button>
                    <button
                      onClick={() => declineInvite(invite.roomId)}
                      className="flex-1 rounded-sm bg-gray-600 py-1 text-gray-300 hover:bg-gray-500 transition-colors"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}

          <SectionHeader label="Channels" addLabel="New channel"
                         onAdd={() => setShowJoinOrCreate(true)} />

          {rooms.length === 0 ? (
            <p className="px-3 py-2 text-xs text-gray-600">No channels yet</p>
          ) : (
            rooms.map((room) => (
              <ChannelItem
                key={room.roomId}
                room={room}
                selected={room.roomId === currentRoomId}
                onLeave={() => setRoomToLeave(room)}
                onClick={() => { selectRoom(room.roomId); onRoomSelect?.() }}
              />
            ))
          )}

          <SectionHeader
            label="Direct messages"
            addLabel="New direct message"
            onAdd={() => setShowDmForm((v) => !v)}
          />

          {showDmForm && (
            <NewDmForm
              onClose={() => setShowDmForm(false)}
              onCreate={createDm}
              onCreateGroup={createGroupDm}
            />
          )}

          {dmRooms.map((room) => (
            <DmItem
              key={room.roomId}
              room={room}
              selected={room.roomId === currentRoomId}
              presenceStatus={room.dmPeerUserId ? presence[room.dmPeerUserId] : undefined}
              onAddUser={room.isGroupDm ? () => setAddUserRoom(room) : undefined}
              onConvert={room.isGroupDm ? () => setConvertRoom(room) : undefined}
              onLeave={() => setRoomToLeave(room)}
              onClick={() => { selectRoom(room.roomId); setShowDmForm(false); onRoomSelect?.() }}
            />
          ))}

          {/* Current user footer — mirrors DM entry layout */}
          <div className="flex items-center gap-2 border-t border-gray-700/60 px-3 py-1">
            <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-green-500" title="Online" />
            <span className="min-w-0 flex-1 truncate text-sm text-gray-400">{userDisplayName}</span>
            <button
              onClick={() => setShowProfile(true)}
              title="Profile Settings"
              className="shrink-0 rounded-md p-1.5 text-gray-600 transition-colors hover:bg-gray-700 hover:text-gray-300"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {showJoinOrCreate && (
        <JoinOrCreateModal
          onClose={() => setShowJoinOrCreate(false)}
          onCreate={createChannel}
          onJoin={joinChannel}
          fetchPublicRooms={fetchPublicRooms}
        />
      )}

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}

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
