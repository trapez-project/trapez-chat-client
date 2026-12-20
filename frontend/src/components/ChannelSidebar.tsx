import { FormEvent, useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import type { MatrixRoom, PresenceStatus, PublicRoom } from '../types/matrix'
import ProfileModal from './ProfileModal'

function SectionHeader({ label, onAdd, addLabel }: {
  label: string
  onAdd?: () => void
  /** What the add button does, in words. Required whenever onAdd is given. */
  addLabel?: string
}) {
  return (
    <div className="mt-4 mb-1 flex items-center justify-between px-3">
      <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</span>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          title={addLabel}
          // The button's text is "+", and text content beats `title` when a
          // browser works out an accessible name — so without this it is
          // announced as "plus button". The title alone is not enough.
          aria-label={addLabel}
          className="flex h-4 w-4 items-center justify-center rounded-sm text-gray-500 hover:bg-gray-700 hover:text-gray-300 transition-colors text-sm leading-none"
        >
          +
        </button>
      )}
    </div>
  )
}

function ChannelItem({ room, selected, onLeave, onClick }: {
  room: MatrixRoom
  selected: boolean
  onLeave?: () => void
  onClick: () => void
}) {
  return (
    <div className={`group flex w-full items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors ${
      selected
        ? 'bg-gray-600 text-white font-medium'
        : 'text-gray-400 hover:bg-gray-700 hover:text-gray-200'
    }`}>
      <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        {room.isPrivate ? (
          <svg className="h-3.5 w-3.5 shrink-0 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        ) : (
          <span className="shrink-0 text-gray-500">#</span>
        )}
        <span className="truncate">{room.name}</span>
      </button>
      <button
        onClick={onLeave}
        title="Leave channel"
        className="shrink-0 rounded-sm p-0.5 text-gray-600 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-gray-600 hover:text-gray-300"
      >
        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}

function DmItem({ room, selected, presenceStatus, onAddUser, onConvert, onLeave, onClick }: {
  room: MatrixRoom
  selected: boolean
  presenceStatus: PresenceStatus | undefined
  onAddUser?: () => void
  onConvert?: () => void
  onLeave?: () => void
  onClick: () => void
}) {
  const dotColor =
    presenceStatus === 'online' ? 'bg-green-500' :
    presenceStatus === 'unavailable' ? 'bg-red-400' :
    'bg-gray-500'
  const dotTitle =
    presenceStatus === 'online' ? 'Online' :
    presenceStatus === 'unavailable' ? 'Away' :
    'Offline'

  return (
    <div className={`group flex w-full items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors ${
      selected ? 'bg-gray-600 text-white font-medium' : 'text-gray-400 hover:bg-gray-700 hover:text-gray-200'
    }`}>
      <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        {room.isGroupDm ? (
          <svg className="h-3 w-3 shrink-0 text-gray-500" fill="currentColor" viewBox="0 0 20 20">
            <path d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v1h8v-1zM6 8a2 2 0 11-4 0 2 2 0 014 0zM16 18v-1a4 4 0 00-.777-2.338A5.985 5.985 0 0118 15v1h-2zM4.777 14.662A4 4 0 004 17v1H2v-1a5.985 5.985 0 012.777-2.338z" />
          </svg>
        ) : (
          <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${dotColor}`} title={dotTitle} />
        )}
        <span className="truncate">{room.name}</span>
      </button>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        {room.isGroupDm && (
          <>
            <button
              onClick={onAddUser}
              title="Add user (creates a new conversation to preserve history)"
              className="rounded-sm p-0.5 text-gray-500 hover:bg-gray-600 hover:text-gray-200"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
            </button>
            <button
              onClick={onConvert}
              title="Convert to named channel"
              className="rounded-sm p-0.5 text-gray-500 hover:bg-gray-600 hover:text-gray-200"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 20l4-16m2 16l4-16M6 9h14M4 15h14" />
              </svg>
            </button>
          </>
        )}
        <button
          onClick={onLeave}
          title="Leave conversation"
          className="rounded-sm p-0.5 text-gray-600 hover:bg-gray-600 hover:text-gray-300"
        >
          <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  )
}

function NewDmForm({ onClose, onCreate, onCreateGroup }: {
  onClose: () => void
  onCreate: (input: string) => Promise<void>
  onCreateGroup: (inputs: string[]) => Promise<void>
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const names = value.split(',').map((s) => s.trim()).filter(Boolean)
  const isGroup = names.length > 1

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!names.length || loading) return
    setError('')
    setLoading(true)
    try {
      if (isGroup) {
        await onCreateGroup(names)
      } else {
        await onCreate(names[0])
      }
      onClose()
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'User not found')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-3 my-1">
      <form onSubmit={handleSubmit} className="flex gap-1">
        <input
          autoFocus
          value={value}
          onChange={(e) => { setValue(e.target.value); setError('') }}
          onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
          placeholder="alice  or  alice, karl"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={loading}
          className="min-w-0 flex-1 rounded-sm bg-gray-700 px-2 py-1 text-xs text-white placeholder-gray-500 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!names.length || loading}
          // Without this the button is announced as "right arrow": text content
          // wins over `title`, and an arrow glyph says nothing about what the
          // button does.
          aria-label={isGroup ? 'Start group conversation' : 'Start conversation'}
          className="shrink-0 rounded-sm bg-purple-600 px-2 py-1 text-xs text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
        >
          {loading ? '…' : '→'}
        </button>
      </form>
      {isGroup && !error && (
        <p className="mt-1 text-xs text-gray-500">Group conversation with {names.length} people</p>
      )}
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  )
}

function Toggle({ on, onChange, label }: {
  on: boolean
  onChange: () => void
  /** What this switch controls, in words. It has no visible text of its own. */
  label: string
}) {
  return (
    <button
      type="button"
      // A switch, not a button: without the role and the state, a screen
      // reader announces an unnamed button and never says whether it is on.
      // The visible text sits beside the control, not inside it, so the name
      // has to be given here.
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-hidden ${
        on ? 'bg-purple-600' : 'bg-gray-600'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          on ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

function LeaveRoomModal({ room, memberCount, onClose, onConfirm }: {
  room: MatrixRoom
  memberCount: number
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleLeave() {
    setLoading(true)
    try { await onConfirm() } finally { setLoading(false) }
  }

  const isLastMember = memberCount <= 1
  const isGroupDm = room.isGroupDm
  const isDm = !!room.dmPeerUserId && !isGroupDm
  const isAnyDm = isDm || isGroupDm

  let hint: string
  if (isGroupDm) {
    hint = 'This conversation is hidden from your sidebar — history is preserved. Starting a new group chat with the same people will bring it straight back.'
  } else if (isDm) {
    hint = 'This conversation is hidden from your sidebar — history is preserved. Starting a new direct message with this person will bring it straight back.'
  } else if (room.isPrivate) {
    hint = isLastMember
      ? 'You are the last member. The channel will become inaccessible — nobody will be able to invite others back without server admin access.'
      : 'You\'ll need to be re-invited by a channel member to return.'
  } else {
    hint = 'You can rejoin anytime from Browse Channels.'
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 text-sm font-semibold text-white">
          {isAnyDm ? 'Hide' : 'Leave'} {isGroupDm ? 'conversation' : isDm ? 'direct message' : room.isPrivate ? 'private channel' : 'channel'}?
        </h3>
        <p className="mb-1 text-sm text-gray-300 font-medium truncate">
          {isGroupDm ? room.name : `#${room.name}`}
        </p>
        <p className="mb-4 text-xs text-gray-400">{hint}</p>
        {isLastMember && room.isPrivate && !isAnyDm && (
          <p className="mb-3 rounded-md bg-red-900/40 px-3 py-2 text-xs text-red-300">
            Warning: this action cannot be undone without server admin access.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={loading}
            className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleLeave}
            disabled={loading}
            className="rounded-md bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-40 transition-colors"
          >
            {loading ? (isAnyDm ? 'Hiding…' : 'Leaving…') : (isAnyDm ? 'Hide' : 'Leave')}
          </button>
        </div>
      </div>
    </div>
  )
}

function JoinOrCreateModal({ onClose, onCreate, onJoin, fetchPublicRooms }: {
  onClose: () => void
  onCreate: (name: string, topic: string | undefined, isPublic: boolean, federate: boolean) => Promise<void>
  onJoin: (roomId: string) => Promise<void>
  fetchPublicRooms: () => Promise<PublicRoom[]>
}) {
  const [tab, setTab] = useState<'browse' | 'create'>('browse')

  // Browse state
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([])
  const [loadingRooms, setLoadingRooms] = useState(true)
  const [roomsError, setRoomsError] = useState('')
  const [joiningId, setJoiningId] = useState<string | null>(null)

  // Create state
  const [channelName, setChannelName] = useState('')
  const [topic, setTopic] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [federate, setFederate] = useState(true)
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function loadRooms() {
    setLoadingRooms(true)
    setRoomsError('')
    fetchPublicRooms()
      .then(setPublicRooms)
      .catch((err: unknown) =>
        setRoomsError((err as { message?: string })?.message ?? 'Failed to load channels'),
      )
      .finally(() => setLoadingRooms(false))
  }

  useEffect(() => { loadRooms() }, [fetchPublicRooms]) // eslint-disable-line react-hooks/exhaustive-deps

  const nameTrimmed = channelName.trim().replace(/^#+/, '')
  // Compute the alias the server would assign (mirrors createChannel logic in MatrixContext)
  const computedAlias = nameTrimmed.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '')
  const duplicate = nameTrimmed
    ? publicRooms.find((r) => {
        if (r.name.toLowerCase() === nameTrimmed.toLowerCase()) return true
        // Also match against the stored alias localpart (e.g. "#general:localhost" → "general")
        const storedAlias = r.alias?.split(':')[0].replace(/^#/, '')
        return !!storedAlias && storedAlias === computedAlias
      })
    : undefined

  async function handleJoin(roomId: string) {
    setJoiningId(roomId)
    try {
      await onJoin(roomId)
      onClose()
    } catch (err: unknown) {
      console.error('Join failed:', err)
      setJoiningId(null)
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!nameTrimmed || creating || duplicate) return
    setCreateError('')
    setCreating(true)
    try {
      await onCreate(nameTrimmed, topic.trim() || undefined, isPublic, federate)
      onClose()
    } catch (err: unknown) {
      setCreateError((err as { message?: string })?.message ?? 'Failed to create channel')
      setCreating(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={onClose}
    >
      <div
        className="flex w-md flex-col rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Tab bar */}
        {/*
          Real tabs, as on the login screen. Besides telling a screen reader
          where it is, it removes an ambiguity: the submit button at the bottom
          of the create form also says "Create Channel", so without distinct
          roles two controls share one name.
        */}
        <div role="tablist" aria-label="Browse or create a channel"
             className="flex border-b border-gray-700">
          {(['browse', 'create'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`flex-1 py-3 text-sm font-medium transition-colors ${
                tab === t
                  ? 'border-b-2 border-purple-500 text-white'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {t === 'browse' ? 'Browse Channels' : 'Create Channel'}
            </button>
          ))}
        </div>

        {/* Browse tab */}
        {tab === 'browse' && (
          <div className="flex flex-col">
            {loadingRooms ? (
              <div className="flex items-center justify-center py-12 text-sm text-gray-400 animate-pulse">
                Loading channels…
              </div>
            ) : roomsError ? (
              <p className="px-6 py-4 text-sm text-red-400">{roomsError}</p>
            ) : publicRooms.length === 0 ? (
              <p className="px-6 py-6 text-sm text-gray-500">No public channels found.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-gray-700/50 overflow-y-auto">
                {publicRooms.map((room) => (
                  <li key={room.roomId} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-medium text-white">
                        {room.isPrivate ? (
                          <svg className="h-3.5 w-3.5 shrink-0 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                          </svg>
                        ) : (
                          <span className="text-gray-500">#</span>
                        )}
                        <span className="truncate">{room.name}</span>
                      </p>
                      {room.topic && (
                        <p className="truncate text-xs text-gray-400">{room.topic}</p>
                      )}
                      <p className="text-xs text-gray-600">
                        {room.memberCount} member{room.memberCount !== 1 ? 's' : ''}
                        {room.isPrivate && <span className="ml-1 text-gray-700">· private</span>}
                      </p>
                    </div>
                    {room.alreadyJoined ? (
                      <span className="shrink-0 rounded-full bg-gray-700 px-2.5 py-1 text-xs text-gray-400">
                        Joined
                      </span>
                    ) : (
                      <button
                        onClick={() => handleJoin(room.roomId)}
                        disabled={joiningId !== null}
                        className="shrink-0 rounded-md bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-500 disabled:opacity-50 transition-colors"
                      >
                        {joiningId === room.roomId ? '…' : 'Join'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center justify-between border-t border-gray-700/50 px-4 py-3">
              <button
                onClick={loadRooms}
                disabled={loadingRooms}
                className="rounded-md px-3 py-1.5 text-xs text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors disabled:opacity-40"
              >
                {loadingRooms ? 'Refreshing…' : '↻ Refresh'}
              </button>
              <button
                onClick={onClose}
                className="rounded-md px-4 py-2 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Create tab */}
        {tab === 'create' && (
          <form onSubmit={handleCreate} className="space-y-4 p-6">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-400">
                Channel name
              </label>
              <div
                className={`flex items-center rounded-md bg-gray-700 px-3 ring-1 transition-colors ${
                  duplicate
                    ? 'ring-red-500'
                    : 'ring-gray-600 focus-within:ring-purple-500'
                }`}
              >
                <span className="mr-1 text-sm text-gray-500">#</span>
                <input
                  autoFocus
                  value={channelName}
                  onChange={(e) => { setChannelName(e.target.value); setCreateError('') }}
                  placeholder="general"
                  disabled={creating}
                  className="flex-1 bg-transparent py-2 text-sm text-white placeholder-gray-500 outline-hidden disabled:opacity-50"
                />
              </div>
              {duplicate && (
                <p className="mt-1 text-xs text-red-400">
                  {duplicate.alreadyJoined
                    ? <>A channel &ldquo;#{duplicate.name}&rdquo; already exists and you&rsquo;re a member — switch to it in the sidebar.</>
                    : <>A channel &ldquo;#{duplicate.name}&rdquo; already exists — use Browse Channels to join it.</>}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-400">
                Topic <span className="text-gray-600">(optional)</span>
              </label>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="What's this channel about?"
                disabled={creating}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-500 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 transition-colors disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-between rounded-md bg-gray-700/50 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-white">Public channel</p>
                <p className="text-xs text-gray-500">
                  {isPublic ? 'Anyone on this server can join' : 'Currently private — invite-only'}
                </p>
              </div>
              <Toggle on={isPublic} label="Public channel"
                      onChange={() => setIsPublic((v) => !v)} />
            </div>

            <div className="flex items-center justify-between rounded-md bg-gray-700/50 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-white">Federated</p>
                <p className="text-xs text-gray-500">
                  {federate ? 'Visible to other Matrix servers' : 'Restricted to this server only'}
                </p>
              </div>
              <Toggle on={federate} label="Federated"
                      onChange={() => setFederate((v) => !v)} />
            </div>

            {createError && <p className="text-xs text-red-400">{createError}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={creating}
                className="rounded-md px-4 py-2 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!nameTrimmed || !!duplicate || creating}
                className="rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
              >
                {creating ? 'Creating…' : 'Create Channel'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

function AddUserToGroupDmModal({ roomName, onClose, onAdd }: {
  roomName: string
  onClose: () => void
  onAdd: (userInput: string) => Promise<void>
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const input = value.trim()
    if (!input || loading) return
    setError('')
    setLoading(true)
    try {
      await onAdd(input)
      onClose()
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to add user')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 text-sm font-semibold text-white">Add someone to this conversation</h3>
        <p className="mb-3 text-xs text-gray-400">
          Adding a user creates a <strong className="text-gray-300">new conversation</strong> with everyone. The original conversation with <span className="text-gray-300">{roomName}</span> stays intact so no one loses access to past messages.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            autoFocus
            value={value}
            onChange={(e) => { setValue(e.target.value); setError('') }}
            placeholder="username or @user:server"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={loading}
            className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-500 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
          />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!value.trim() || loading}
              className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
            >
              {loading ? 'Creating…' : 'Start new conversation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ConvertGroupDmModal({ roomName, onClose, onConvert }: {
  roomName: string
  onClose: () => void
  onConvert: (name: string) => Promise<void>
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = value.trim()
    if (!name || loading) return
    setError('')
    setLoading(true)
    try {
      await onConvert(name)
      onClose()
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to convert')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-1 text-sm font-semibold text-white">Convert to a named channel</h3>
        <p className="mb-3 text-xs text-gray-400">
          Give this group conversation (<span className="text-gray-300">{roomName}</span>) a permanent name. It will move to your channels list.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center rounded-md bg-gray-700 px-3 ring-1 ring-gray-600 focus-within:ring-purple-500">
            <span className="mr-1 text-sm text-gray-500">#</span>
            <input
              autoFocus
              value={value}
              onChange={(e) => { setValue(e.target.value); setError('') }}
              placeholder="channel-name"
              disabled={loading}
              className="flex-1 bg-transparent py-2 text-sm text-white placeholder-gray-500 outline-hidden disabled:opacity-50"
            />
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!value.trim() || loading}
              className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
            >
              {loading ? 'Converting…' : 'Create channel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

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
