import { useLayoutEffect, type RefObject } from 'react'

/**
 * Where a panel opened from the channel header goes, and how big it may get.
 *
 * On a wider screen it hangs below the header's group of settings, at its
 * right edge, and is never taller than the window: with large text a panel
 * can be longer than the screen, and then it scrolls inside itself instead of
 * running off the bottom of the conversation, which would cut it off.
 *
 * How much room is left below the header depends on how tall the header is,
 * and that is not a constant: it wraps onto more lines with large text, a
 * topic, or one more button. It used to be assumed to be under 8rem, which at
 * 200% text on a laptop was true by a few pixels — one button more (the bell
 * that mutes a channel) and the Display panel ran off the bottom. So the
 * header says where it ends, in `--header-bottom` (`useHeaderBottom`), and the
 * panel takes what is left below that. Without it, as in a test with no
 * layout, the old assumption stands.
 *
 * On a phone it is a sheet over the whole screen with a small margin. Hung
 * from the header, it started wherever the header ended — on a phone with
 * large text, half-way down — and had half a screen left to be in.
 *
 * Only placement and size: each panel keeps its own colours and padding.
 */
export const HEADER_PANEL =
  'absolute right-0 top-full mt-1 w-80 max-h-[calc(100dvh_-_var(--header-bottom,7rem)_-_1rem)] overflow-y-auto ' +
  'max-sm:fixed max-sm:inset-x-3 max-sm:top-3 max-sm:mt-0 max-sm:w-auto max-sm:max-h-[calc(100dvh-1.5rem)]'

/**
 * Keeps `--header-bottom` on the header at the distance from the top of the
 * window to its lower edge, for the panels that hang from it.
 *
 * Measured again whenever the header changes size, whenever the column it is
 * in does (a notice above it pushes it down), and when the window does.
 */
export function useHeaderBottom(headerRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const header = headerRef.current
    if (!header || typeof ResizeObserver === 'undefined') return
    const update = () => {
      header.style.setProperty('--header-bottom', `${Math.ceil(header.getBoundingClientRect().bottom)}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(header)
    if (header.parentElement) observer.observe(header.parentElement)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [headerRef])
}
