import { useSyncExternalStore } from 'react'

/**
 * A screen too small for the call to share it with the conversation.
 *
 * Narrow — a phone held upright — or low — the same phone turned on its
 * side, where it is wide enough and has the height of a toolbar. On either,
 * the call bar above the conversation was a jumble of wrapped buttons over a
 * sliver of video: found on an iPhone, held both ways. There the call takes
 * the whole screen instead, and can be made small again.
 *
 * A tablet, either way round, and a laptop with a short window are not
 * compact: they have room for both.
 */
export const COMPACT_SCREEN = '(max-width: 639px), (max-height: 479px)'

function query(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(COMPACT_SCREEN)
    : null
}

function subscribe(onChange: () => void): () => void {
  const list = query()
  if (list === null) return () => {}
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}

export function useCompactScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => query()?.matches ?? false,
    () => false,
  )
}
