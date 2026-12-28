import { useEffect, useRef, useState } from 'react'
import { search } from 'node-emoji'
import { Trans, useLingui } from '@lingui/react/macro'

/**
 * Picking an emoji, without asking anybody for it.
 *
 * `doc/admin-configuration.md` promises that Trapez makes no request to any
 * outside service — no CDN, no font service, no telemetry — and an emoji
 * picker is the classic place that promise quietly breaks: most of them fetch
 * a sprite sheet or a JSON catalogue from somewhere.
 *
 * This one cannot. An emoji here is a Unicode code point drawn by the
 * operating system's own font, and the names come from `node-emoji`, which is
 * already a dependency and ships its catalogue in the bundle. Nothing is
 * fetched at runtime, so nothing can be fetched from a third party. Keep it
 * that way: an image URL in this file would make that page untrue.
 */

/**
 * The ones people actually reach for, in the order they reach for them.
 *
 * Written out rather than derived, because "the first twelve emoji in the
 * catalogue" is not a sensible quick list and because these are the labels a
 * screen reader will announce.
 */
const QUICK: { emoji: string; name: string }[] = [
  { emoji: '👍', name: 'thumbs up' },
  { emoji: '👎', name: 'thumbs down' },
  { emoji: '✅', name: 'done' },
  { emoji: '👀', name: 'looking at it' },
  { emoji: '🎉', name: 'celebration' },
  { emoji: '❤️', name: 'heart' },
  { emoji: '😄', name: 'smile' },
  { emoji: '🙏', name: 'thank you' },
  { emoji: '🚀', name: 'rocket' },
  { emoji: '🔥', name: 'fire' },
  { emoji: '🤔', name: 'thinking' },
  { emoji: '😢', name: 'sad' },
]

/** How many search hits to draw. Enough to find one, few enough to scan. */
const MOST_RESULTS = 48

function humanise(name: string): string {
  return name.replace(/[_-]+/g, ' ')
}

interface Props {
  /** Called with the emoji itself — never a shortcode. */
  onPick: (emoji: string) => void
  onClose: () => void
  /** The emoji you have already reacted with, drawn as pressed. */
  mine?: string[]
}

export default function EmojiPicker({ onPick, onClose, mine = [] }: Props) {
  const { t } = useLingui()
  const [term, setTerm] = useState('')
  const boxRef = useRef<HTMLDivElement>(null)

  // Escape closes it, wherever the focus happens to be inside.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    const box = boxRef.current
    box?.addEventListener('keydown', onKey)
    return () => box?.removeEventListener('keydown', onKey)
  }, [onClose])

  const trimmed = term.trim()
  const results = trimmed
    ? search(trimmed).slice(0, MOST_RESULTS).map((hit) => ({
      emoji: hit.emoji,
      name: humanise(hit.name),
    }))
    : QUICK

  return (
    <div
      ref={boxRef}
      role="dialog"
      aria-label={t`Pick an emoji`}
      className="absolute right-0 top-7 z-30 w-64 rounded-lg border border-gray-200 bg-white p-2 shadow-lg"
    >
      <input
        autoFocus
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        aria-label={t`Search emoji`}
        placeholder={t({
          message: 'Search emoji',
          comment: 'The emoji names searched are English ones (from node-emoji): say so where the language is not English',
        })}
        className="mb-2 w-full rounded-md border border-gray-300 px-2 py-1 text-sm text-gray-800 placeholder-gray-600 outline-hidden focus:border-purple-500"
      />

      {results.length === 0 ? (
        <p className="px-1 py-2 text-xs text-gray-600">
          <Trans>No emoji matches “{trimmed}”.</Trans>
        </p>
      ) : (
        <ul className="flex max-h-48 flex-wrap gap-1 overflow-y-auto">
          {results.map(({ emoji, name }) => (
            <li key={`${emoji}-${name}`}>
              <button
                type="button"
                onClick={() => onPick(emoji)}
                aria-label={name}
                aria-pressed={mine.includes(emoji)}
                className={`flex h-8 w-8 items-center justify-center rounded-md text-lg hover:bg-gray-100 ${
                  mine.includes(emoji) ? 'bg-purple-50 ring-1 ring-purple-500' : ''
                }`}
              >
                <span aria-hidden="true">{emoji}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
