import { FormEvent, useEffect, useState } from 'react'
import { t as tNow } from '@lingui/core/macro'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import type { CreatedChannel, DirectoryListing, ListedOrClosed, PublicRoom } from '../../types/matrix'
import Toggle from '../ui/Toggle'
import Dialog from '../../a11y/Dialog'
import { localpartOf } from '@trapez-project/matrix-core'
import { plainError } from '../../utils/plainError'

/**
 * Finding a channel, or making one.
 *
 * Two tabs, and the browse tab is the one that opens — looking before
 * creating is the behaviour that keeps a server from filling up with three
 * channels about the same thing. A new channel is invite-only unless the
 * switch is turned on, which is the right default for a product that sells
 * confidentiality.
 *
 * A private channel is encrypted unless somebody says otherwise, and the
 * switch says what turning it off buys — search works in a channel the server
 * can read. The question is only asked once, here: a room cannot be encrypted
 * after it exists, and switching it on later would leave everything said
 * before the switch in plaintext on the server with nothing to show where the
 * line is.
 *
 * A public channel is not offered encryption at all. It would protect nothing
 * from the people it lets in — anybody may join and is handed the keys from
 * then on — while costing search and link previews for everybody.
 *
 * **A public channel the server will not list.** Being open to anybody and
 * being findable are two different things on a Matrix server: the list under
 * Browse Channels is the server's directory, and an administrator decides who
 * may put a channel there. On the test instance nobody may. The channel was
 * created, its creator saw it here — this list also shows channels you are
 * in — and nobody else could find it, with nothing on any screen to say why.
 *
 * A public channel nobody can find is not public, and not secret either: it
 * is hidden, and nobody asks for that. So such a channel is made invite-only
 * as it is created (core's `createChannel` does that), and the dialog says
 * so instead of closing. A listing that only failed leaves the channel
 * public and offers to try again; a second try follows the same rule.
 * Channels made public before this, and left unlisted, are marked in the
 * list, with a button for whoever may list them.
 */

/** A public channel just created, and what became of listing it. */
interface Outcome {
  name: string
  roomId: string
  listing: DirectoryListing
  isPublic: boolean
}

/** What the person is told about a public channel that did not simply get listed. */
function outcomeWords({ name, listing, isPublic }: Outcome): { title: string; body: string } {
  if (listing === 'listed') {
    return {
      title: tNow`#${name} is listed in Browse Channels`,
      body: tNow`Everybody on this server can now find it and join it.`,
    }
  }
  if (listing === 'failed') {
    return {
      title: tNow`#${name} is ready, but it is not listed yet`,
      body: tNow`It could not be listed in Browse Channels just now, so others cannot find it there yet.`,
    }
  }
  if (!isPublic) {
    return {
      title: tNow`#${name} is invite-only`,
      body: tNow`This server does not let channels be listed in Browse Channels. A public channel that nobody can find would only be a hidden one, so #${name} now lets in only the people you invite: use the invite button in the channel header. It is not encrypted, like every channel created public, and a channel cannot be encrypted later. If it should be, create a private channel instead.`,
    }
  }
  return {
    title: tNow`#${name} is ready, but it is not listed`,
    body: tNow`This server does not let channels be listed in Browse Channels, and it would not make #${name} invite-only either. Anybody who knows its address can join it, but nobody can find it. Your administrator can allow listing.`,
  }
}
export default function JoinOrCreateModal({
  onClose, onCreate, onList, onRetryListing, onJoin, fetchPublicRooms,
}: {
  onClose: () => void
  onCreate: (
    name: string,
    topic: string | undefined,
    isPublic: boolean,
    federate: boolean,
    encrypted: boolean,
  ) => Promise<CreatedChannel | null>
  /** Asks for a channel the person is in to be listed for everybody. */
  onList: (roomId: string) => Promise<DirectoryListing>
  /** Asks again for the channel just created, under the rule creation follows. */
  onRetryListing: (roomId: string) => Promise<ListedOrClosed>
  onJoin: (roomId: string) => Promise<void>
  fetchPublicRooms: () => Promise<PublicRoom[]>
}) {
  const { t } = useLingui()
  const [tab, setTab] = useState<'browse' | 'create'>('browse')

  // Browse state
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([])
  const [loadingRooms, setLoadingRooms] = useState(true)
  const [roomsError, setRoomsError] = useState('')
  const [joiningId, setJoiningId] = useState<string | null>(null)
  const [listingId, setListingId] = useState<string | null>(null)
  const [listNotice, setListNotice] = useState<{ roomId: string; text: string } | null>(null)

  // Create state
  const [channelName, setChannelName] = useState('')
  const [topic, setTopic] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [federate, setFederate] = useState(true)
  const [encrypted, setEncrypted] = useState(true)
  const [createError, setCreateError] = useState('')
  const [joinFailure, setJoinFailure] = useState<{ roomId: string; text: string } | null>(null)
  const [creating, setCreating] = useState(false)
  // A public channel that was created but not simply listed: the form gives
  // way to saying what it is now, because closing the dialog would leave the
  // person believing that everybody can find it.
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [retrying, setRetrying] = useState(false)

  // The asking, apart from the resetting: the first load starts from the
  // state's own initial values, so the effect below needs no setState of its
  // own, and only a reload has something to reset.
  function fetchRooms() {
    fetchPublicRooms()
      .then(setPublicRooms)
      .catch((err: unknown) =>
        setRoomsError(plainError(err, t`The list of channels could not be loaded.`)),
      )
      .finally(() => setLoadingRooms(false))
  }

  function loadRooms() {
    setLoadingRooms(true)
    setRoomsError('')
    fetchRooms()
  }

  useEffect(() => { fetchRooms() }, [fetchPublicRooms]) // eslint-disable-line react-hooks/exhaustive-deps

  const nameTrimmed = channelName.trim().replace(/^#+/, '')
  // Compute the alias the server would assign (mirrors createChannel logic in MatrixContext)
  const computedAlias = nameTrimmed.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '')
  const duplicate = nameTrimmed
    ? publicRooms.find((r) => {
        if (r.name.toLowerCase() === nameTrimmed.toLowerCase()) return true
        // Also match against the stored alias localpart (e.g. "#general:localhost" → "general")
        const storedAlias = r.alias ? localpartOf(r.alias) : undefined
        return !!storedAlias && storedAlias === computedAlias
      })
    : undefined
  // Named for the translator, who sees `{duplicateName}` rather than `{0}`.
  const duplicateName = duplicate?.name ?? ''

  async function handleJoin(roomId: string) {
    setJoiningId(roomId)
    try {
      await onJoin(roomId)
      onClose()
    } catch (err: unknown) {
      console.error('Join failed:', err)
      setJoiningId(null)
      // Said on the row, rather than the button quietly turning back into
      // "Join" as if nothing had been tried.
      setJoinFailure({
        roomId,
        text: plainError(err, t`You could not join this channel. Try again.`, {
          words: { M_FORBIDDEN: t`This channel takes members by invitation only.` },
        }),
      })
    }
  }

  async function handleRetry() {
    if (!outcome || retrying) return
    setRetrying(true)
    const again = await onRetryListing(outcome.roomId)
    setRetrying(false)
    setOutcome({ ...outcome, ...again })
  }

  async function handleList(roomId: string) {
    setListingId(roomId)
    setListNotice(null)
    const listing = await onList(roomId)
    setListingId(null)
    if (listing === 'listed') {
      loadRooms()
      return
    }
    setListNotice({
      roomId,
      text: listing === 'not-allowed'
        ? t`This server does not let channels be listed. Your administrator can allow it.`
        : t`It could not be listed just now. Try again in a moment.`,
    })
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!nameTrimmed || creating || duplicate) return
    setCreateError('')
    setCreating(true)
    try {
      const created = await onCreate(
        nameTrimmed, topic.trim() || undefined, isPublic, federate, !isPublic && encrypted,
      )
      const listing = created?.listing
      if (created && (listing === 'not-allowed' || listing === 'failed')) {
        setOutcome({ name: nameTrimmed, roomId: created.roomId, listing, isPublic: created.isPublic })
        setCreating(false)
        return
      }
      onClose()
    } catch (err: unknown) {
      const { errcode } = (err ?? {}) as { errcode?: string }
      // The address is taken, by a channel this list cannot show — most
      // likely a public one the server would not list, and the person on the
      // phone the day this was found was trying to make it a second time.
      setCreateError(
        errcode === 'M_ROOM_IN_USE'
          ? t`A channel called #${nameTrimmed} already exists on this server, but it is not listed, so it does not show up in Browse Channels. Ask somebody in it to invite you.`
          : plainError(err, t`The channel could not be created.`),
      )
      setCreating(false)
    }
  }

  return (
    <Dialog
      onClose={onClose}
      label={t`Channels`}
      panelClassName="flex w-md max-w-full flex-col rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
    >
      <>
        {/* Tab bar */}
        {/*
          Real tabs, as on the login screen. Besides telling a screen reader
          where it is, it removes an ambiguity: the submit button at the bottom
          of the create form also says "Create Channel", so without distinct
          roles two controls share one name.

          `aria-controls` and the matching `tabpanel` were missing: a tab that
          names no panel leaves a screen-reader user to guess that the thing
          below it is what the tab switched.
        */}
        <div role="tablist" aria-label={t`Browse or create a channel`}
             className="flex border-b border-gray-700">
          {(['browse', 'create'] as const).map((which) => (
            <button
              key={which}
              type="button"
              role="tab"
              id={`channel-tab-${which}`}
              aria-selected={tab === which}
              aria-controls="channel-panel"
              onClick={() => setTab(which)}
              className={`flex-1 py-3 text-sm font-medium transition-colors ${
                tab === which
                  ? 'border-b-2 border-purple-500 text-white'
                  : 'text-gray-300 hover:text-white'
              }`}
            >
              {which === 'browse' ? <Trans>Browse Channels</Trans> : <Trans>Create Channel</Trans>}
            </button>
          ))}
        </div>

        {/* Browse tab */}
        {tab === 'browse' && (
          <div className="flex flex-col"
               id="channel-panel" role="tabpanel" aria-labelledby="channel-tab-browse">
            {loadingRooms ? (
              <div className="flex items-center justify-center py-12 text-sm text-gray-400 animate-pulse">
                <Trans>Loading channels…</Trans>
              </div>
            ) : roomsError ? (
              <p className="px-6 py-4 text-sm text-red-400">{roomsError}</p>
            ) : publicRooms.length === 0 ? (
              <p className="px-6 py-6 text-sm text-gray-400"><Trans>No public channels found.</Trans></p>
            ) : (
              <ul className="max-h-80 divide-y divide-gray-700/50 overflow-y-auto">
                {publicRooms.map((room) => {
                  // Named for the translator, who sees `{roomName}` rather than `{0}`.
                  const roomName = room.name
                  return (
                    <li key={room.roomId} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm font-medium text-white">
                          {room.isPrivate ? (
                            <svg aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                            </svg>
                          ) : (
                            <span aria-hidden="true" className="text-gray-400">#</span>
                          )}
                          <span className="truncate">{room.name}</span>
                        </p>
                        {room.topic && (
                          <p className="truncate text-xs text-gray-400">{room.topic}</p>
                        )}
                        <p className="text-xs text-gray-400">
                          <Plural value={room.memberCount} one="# member" other="# members" />
                          {room.isPrivate && <span className="ml-1"><Trans>· private</Trans></span>}
                          {room.unlisted && (
                            <span className="ml-1"><Trans>· not listed, so others cannot find it here</Trans></span>
                          )}
                        </p>
                        {joinFailure?.roomId === room.roomId && (
                          <p role="alert" className="mt-1 text-xs text-red-300">{joinFailure.text}</p>
                        )}
                        {listNotice?.roomId === room.roomId && (
                          <p role="status" className="mt-1 text-xs text-amber-300">{listNotice.text}</p>
                        )}
                      </div>
                      {room.unlisted && room.canList && (
                        <button
                          type="button"
                          onClick={() => handleList(room.roomId)}
                          disabled={listingId !== null}
                          aria-label={t`List ${roomName} in Browse Channels`}
                          className="shrink-0 rounded-md px-2.5 py-1 text-xs font-medium text-purple-300 ring-1 ring-purple-500/60 hover:bg-purple-500/10 disabled:opacity-50 transition-colors"
                        >
                          {listingId === room.roomId ? '…' : <Trans>List</Trans>}
                        </button>
                      )}
                      {room.alreadyJoined ? (
                        <span className="shrink-0 rounded-full bg-gray-700 px-2.5 py-1 text-xs text-gray-300">
                          <Trans>Joined</Trans>
                        </span>
                      ) : (
                        <button
                          onClick={() => handleJoin(room.roomId)}
                          disabled={joiningId !== null}
                          // Every row's button says "Join". On their own they
                          // are a list of identical controls; the name has to
                          // say which channel, because a screen reader reads the
                          // button without the row around it.
                          aria-label={t`Join ${roomName}`}
                          className="shrink-0 rounded-md bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-500 disabled:opacity-50 transition-colors"
                        >
                          {joiningId === room.roomId ? '…' : <Trans>Join</Trans>}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="flex items-center justify-between border-t border-gray-700/50 px-4 py-3">
              <button
                onClick={loadRooms}
                disabled={loadingRooms}
                className="rounded-md px-3 py-1.5 text-xs text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors disabled:opacity-40"
              >
                {loadingRooms ? <Trans>Refreshing…</Trans> : <Trans>↻ Refresh</Trans>}
              </button>
              <button
                onClick={onClose}
                className="rounded-md px-4 py-2 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors"
              >
                <Trans>Close</Trans>
              </button>
            </div>
          </div>
        )}

        {/* Create tab */}
        {tab === 'create' && outcome && (
          <div className="space-y-3 p-6"
               id="channel-panel" role="tabpanel" aria-labelledby="channel-tab-create">
            <div role="status">
              <p className="text-sm font-medium text-white">{outcomeWords(outcome).title}</p>
              <p className="mt-2 text-sm text-gray-300">{outcomeWords(outcome).body}</p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              {/* Only a listing that failed is worth asking again: a refusal
                  will be refused again until the administrator changes it. */}
              {outcome.listing === 'failed' && (
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={retrying}
                  className="rounded-md px-4 py-2 text-sm font-medium text-gray-300 hover:bg-gray-700 transition-colors disabled:opacity-50"
                >
                  {retrying ? <Trans>Trying…</Trans> : <Trans>Try again</Trans>}
                </button>
              )}
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-500 transition-colors"
              >
                <Trans>Done</Trans>
              </button>
            </div>
          </div>
        )}
        {tab === 'create' && !outcome && (
          <form onSubmit={handleCreate} className="space-y-4 p-6"
                id="channel-panel" role="tabpanel" aria-labelledby="channel-tab-create">
            <div>
              {/*
                `htmlFor` and a matching id, which were missing. axe did not
                notice, because the placeholder supplies a fallback name — the
                exact gap doc/accessibility.md names. A placeholder is not a
                label: it disappears the moment anything is typed, and a voice
                control user cannot address a field by text that is no longer
                there.
              */}
              <label htmlFor="create-channel-name" className="mb-1.5 block text-xs font-medium text-gray-300">
                <Trans>Channel name</Trans>
              </label>
              <div
                className={`flex items-center rounded-md bg-gray-700 px-3 ring-1 transition-colors ${
                  duplicate
                    ? 'ring-red-500'
                    : 'ring-gray-600 focus-within:ring-purple-500'
                }`}
              >
                <span aria-hidden="true" className="mr-1 text-sm text-gray-300">#</span>
                <input
                  id="create-channel-name"
                  autoFocus
                  value={channelName}
                  onChange={(e) => { setChannelName(e.target.value); setCreateError('') }}
                  placeholder={t`general`}
                  disabled={creating}
                  aria-describedby={duplicate ? 'create-channel-duplicate' : undefined}
                  aria-invalid={duplicate ? true : undefined}
                  className="flex-1 bg-transparent py-2 text-sm text-white placeholder-gray-300 outline-hidden disabled:opacity-50"
                />
              </div>
              {duplicate && (
                <p id="create-channel-duplicate" className="mt-1 text-xs text-red-400">
                  {duplicate.alreadyJoined
                    ? <Trans>A channel “#{duplicateName}” already exists and you are a member — switch to it in the sidebar.</Trans>
                    : <Trans>A channel “#{duplicateName}” already exists — use Browse Channels to join it.</Trans>}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="create-channel-topic" className="mb-1.5 block text-xs font-medium text-gray-300">
                <Trans>Topic <span className="text-gray-400">(optional)</span></Trans>
              </label>
              <input
                id="create-channel-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={t`What's this channel about?`}
                disabled={creating}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 transition-colors disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-between rounded-md bg-gray-700/50 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-white"><Trans>Public channel</Trans></p>
                <p id="create-channel-public-hint" className="text-xs text-gray-300">
                  {isPublic ? <Trans>Anyone on this server can join</Trans> : <Trans>Currently private — invite-only</Trans>}
                </p>
              </div>
              <Toggle on={isPublic} label={t`Public channel`}
                      describedBy="create-channel-public-hint"
                      onChange={() => setIsPublic((v) => !v)} />
            </div>

            {!isPublic && (
              <div className="flex items-center justify-between rounded-md bg-gray-700/50 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-white"><Trans>End-to-end encrypted</Trans></p>
                  <p id="create-channel-encrypted-hint" className="text-xs text-gray-300">
                    {encrypted
                      ? <Trans>The server cannot read this channel — and cannot search it either</Trans>
                      : <Trans>The server can read this channel, so searching it works</Trans>}
                  </p>
                </div>
                <Toggle on={encrypted} label={t`End-to-end encrypted`}
                        describedBy="create-channel-encrypted-hint"
                        onChange={() => setEncrypted((v) => !v)} />
              </div>
            )}

            <div className="flex items-center justify-between rounded-md bg-gray-700/50 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-white"><Trans>Open to other servers</Trans></p>
                <p id="create-channel-federate-hint" className="text-xs text-gray-300">
                  {federate
                    ? <Trans>People on other servers can be invited</Trans>
                    : <Trans>Only people on this server, and that cannot be changed later</Trans>}
                </p>
              </div>
              <Toggle on={federate} label={t`Open to other servers`}
                      describedBy="create-channel-federate-hint"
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
                <Trans>Cancel</Trans>
              </button>
              <button
                type="submit"
                disabled={!nameTrimmed || !!duplicate || creating}
                className="rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
              >
                {creating ? <Trans>Creating…</Trans> : <Trans>Create Channel</Trans>}
              </button>
            </div>
          </form>
        )}
      </>
    </Dialog>
  )
}
