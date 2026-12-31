import { useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import SearchPanel from './SearchPanel'
import { usePaletteAction } from '../palette/paletteContext'

/**
 * Search, as a magnifier beside the workspace's name at the top of the
 * channel list.
 *
 * It is about the whole workspace rather than one channel, which is why it
 * sits here rather than in the header of a conversation. It used to have a
 * row of its own, as a wide field-shaped button; as a magnifier it takes no
 * room from the list, and sits inside its navigation landmark instead of a
 * region made for it.
 *
 * A bell for notifications sat beside it until the two things it did were
 * taken apart: the desktop notifications, which are about the account, went
 * to the profile dialog, and muting went to a bell beside the name of the
 * conversation it mutes (`ChannelBell`).
 */
export default function ChannelToolbar() {
  const { t } = useLingui()
  const [showSearch, setShowSearch] = useState(false)
  // What quick access was given, when it was the one that opened search.
  const [searchFor, setSearchFor] = useState('')

  // Ctrl+K used to open search directly. It opens quick access now, which
  // offers what was typed as a search whenever nothing else fits, so
  // Ctrl+K, a word and Enter still searches for the word.
  usePaletteAction({
    id: 'search',
    label: t`Search messages`,
    labelFor: (query) => t`Search messages for “${query}”`,
    scope: 'workspace',
    run: (query) => { setSearchFor(query); setShowSearch(true) },
  })

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        onClick={() => { setSearchFor(''); setShowSearch(true) }}
        aria-label={t`Search messages`}
        title={t`Search messages`}
        className="rounded-md p-1.5 text-gray-200 transition-colors hover:bg-gray-700 hover:text-white"
      >
        <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
        </svg>
      </button>

      {showSearch && <SearchPanel initialTerm={searchFor} onClose={() => setShowSearch(false)} />}
    </div>
  )
}
