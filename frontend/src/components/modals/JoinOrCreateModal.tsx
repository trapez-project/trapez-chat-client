import { FormEvent, useEffect, useState } from 'react'
import type { PublicRoom } from '../../types/matrix'
import Toggle from '../ui/Toggle'

/**
 * Finding a channel, or making one.
 *
 * Two tabs, and the browse tab is the one that opens — looking before
 * creating is the behaviour that keeps a server from filling up with three
 * channels about the same thing. A new channel is invite-only unless the
 * switch is turned on, which is the right default for a product that sells
 * confidentiality.
 */
export default function JoinOrCreateModal({ onClose, onCreate, onJoin, fetchPublicRooms }: {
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
