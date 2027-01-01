import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import Dialog from '../a11y/Dialog'
import { useMatrix } from '../hooks/useMatrix'
import { usePaletteActions, type PaletteAction } from '../palette/paletteContext'
import { ranked } from '../utils/matching'
import type { MatrixRoom } from '../types/matrix'

/** Enough to find a room by a few letters, not so many that the list scrolls. */
const ROOMS_SHOWN = 8

/**
 * Quick access, on Ctrl+K (Cmd+K on a Mac): go to a conversation, or open
 * one of the panels, by typing a few letters of its name.
 *
 * It used to be the shortcut for search, and search is still one Enter
 * away: what was typed is offered as a search whenever nothing better fits.
 */
export default function CommandPalette() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        setOpen((wasOpen) => !wasOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!open) return null
  return (
    <Palette
      onClose={() => setOpen(false)}
      onChoose={(act) => {
        // Closed first, all the way: closing hands the focus back to where
        // it was, and the panel an action opens has to be able to take it
        // after that rather than lose it to the hand-back.
        flushSync(() => setOpen(false))
        act()
      }}
    />
  )
}

type Entry =
  | { kind: 'room'; key: string; room: MatrixRoom }
  | { kind: 'action'; key: string; action: PaletteAction }

interface Group {
  key: string
  title: string
  entries: Entry[]
}

function Palette({ onClose, onChoose }: { onClose: () => void; onChoose: (act: () => void) => void }) {
  const { t, i18n } = useLingui()
  const { rooms, dmRooms, currentRoomId, selectRoom, unreadCountFor } = useMatrix()
  const actions = usePaletteActions()
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const optionId = (index: number) => `${listId}-option-${index}`

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const typed = query.trim()
  // `#general` is how a channel is written, so the `#` is no part of what to look for.
  const roomQuery = typed.replace(/^#/, '')
  const elsewhere = [...rooms, ...dmRooms].filter((room) => room.roomId !== currentRoomId)
  // With nothing typed, where something new is waiting comes first.
  const offered = roomQuery
    ? elsewhere
    : [...elsewhere].sort((a, b) => Number(unreadCountFor(b.roomId) > 0) - Number(unreadCountFor(a.roomId) > 0))
  const roomHits = ranked(roomQuery, offered, (room) => room.name).slice(0, ROOMS_SHOWN)

  const byLabel = (a: PaletteAction, b: PaletteAction) => a.label.localeCompare(b.label, i18n.locale)
  // While nothing is typed, what has just happened stands above everything.
  const upFront = typed ? [] : actions.filter((action) => action.prominent).sort(byLabel)
  const fitting = (scope: PaletteAction['scope']) =>
    ranked(
      typed,
      actions
        .filter((action) => action.scope === scope && !action.labelFor && !upFront.includes(action))
        .sort(byLabel),
      (action) => action.label,
      (action) => action.keywords ?? '',
    )
  // Search and the like use what was typed, so they fit whatever it is.
  const usingQuery = actions.filter((action) => action.labelFor).sort(byLabel)

  const asEntries = (list: PaletteAction[]): Entry[] =>
    list.map((action): Entry => ({ kind: 'action', key: action.id, action }))
  const groups: Group[] = [
    { key: 'now', title: t`Just arrived`, entries: asEntries(upFront) },
    {
      key: 'rooms',
      title: t`Conversations`,
      entries: roomHits.map((room): Entry => ({ kind: 'room', key: room.roomId, room })),
    },
    { key: 'here', title: t`In this conversation`, entries: asEntries(fitting('conversation')) },
    { key: 'everywhere', title: t`Actions`, entries: asEntries([...fitting('workspace'), ...usingQuery]) },
  ].filter((group) => group.entries.length > 0)
  const flat = groups.flatMap((group) => group.entries)
  // Where each group starts in `flat`, for the options' positions.
  const starts = groups.map((_, g) => groups.slice(0, g).reduce((sum, group) => sum + group.entries.length, 0))
  const active = Math.min(highlighted, flat.length - 1)

  function choose(entry: Entry) {
    if (entry.kind === 'room') onChoose(() => selectRoom(entry.room.roomId))
    else onChoose(() => entry.action.run(typed))
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (flat.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlighted((active + 1) % flat.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlighted((active - 1 + flat.length) % flat.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(flat[active])
    }
  }

  function describe(entry: Entry) {
    if (entry.kind === 'action') {
      const label = entry.action.labelFor && typed ? entry.action.labelFor(typed) : entry.action.label
      return { label, detail: null }
    }
    const { room } = entry
    const unread = unreadCountFor(room.roomId)
    const kind = room.isSelf
      ? t`Only you`
      : room.dmPeerUserId
      ? t`Direct message`
      : room.isGroupDm
        ? t`Group conversation`
        : t`Channel`
    const isChannel = !room.dmPeerUserId && !room.isGroupDm && !room.isSelf
    return {
      label: isChannel ? `#${room.name}` : room.name,
      detail: unread > 0 ? (
        <>
          {kind}, <Plural value={unread} one="# new message" other="# new messages" />
        </>
      ) : kind,
    }
  }

  return (
    <Dialog
      label={t`Quick access`}
      onClose={onClose}
      panelClassName="mt-[10vh] flex max-h-[70vh] w-full max-w-lg flex-col self-start overflow-hidden rounded-xl bg-gray-800 shadow-2xl ring-1 ring-gray-700"
    >
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={flat.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={flat.length > 0 ? optionId(active) : undefined}
        aria-label={t`Go to a conversation or find an action`}
        placeholder={t`Go to a conversation or find an action…`}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setHighlighted(0) }}
        onKeyDown={onKeyDown}
        className="w-full border-b border-gray-700 bg-transparent px-4 py-3 text-base text-white placeholder-gray-400 outline-hidden"
      />
      <div id={listId} role="listbox" aria-label={t`Results`} className="min-h-0 flex-1 overflow-y-auto py-1">
        {groups.map((group, g) => (
          <div key={group.key} role="group" aria-labelledby={`${listId}-${group.key}`}>
            <div id={`${listId}-${group.key}`} role="presentation" className="px-4 pb-1 pt-2 text-xs font-semibold text-gray-300">
              {group.title}
            </div>
            {group.entries.map((entry, e) => {
              const at = starts[g] + e
              const { label, detail } = describe(entry)
              const isActive = at === active
              return (
                <div
                  key={entry.key}
                  id={optionId(at)}
                  role="option"
                  aria-selected={isActive}
                  // The focus stays in the field, where the typing is.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(entry)}
                  onMouseMove={() => setHighlighted(at)}
                  className={`flex cursor-pointer items-baseline justify-between gap-3 px-4 py-1.5 text-sm ${
                    isActive ? 'bg-purple-600 text-white' : 'text-gray-100'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {detail && (
                    <span className={`shrink-0 text-xs ${isActive ? 'text-purple-100' : 'text-gray-300'}`}>{detail}</span>
                  )}
                </div>
              )
            })}
          </div>
        ))}
        {flat.length === 0 && (
          <p role="status" className="px-4 py-3 text-sm text-gray-300">
            <Trans>Nothing fits “{typed}”.</Trans>
          </p>
        )}
      </div>
      <p className="border-t border-gray-700 px-4 py-2 text-xs text-gray-300">
        <Trans>Arrow keys to choose, Enter to open, Escape to close.</Trans>
      </p>
    </Dialog>
  )
}
