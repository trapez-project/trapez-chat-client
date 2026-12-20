import { useCallback, useEffect, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'

/**
 * One tab stop for a group of controls, with the arrow keys moving between
 * them — the "roving tabindex" behind the ARIA menu and toolbar patterns.
 *
 * Why it is worth the code: a row of eight formatting buttons that each take
 * their own tab stop puts eight presses between the message box and the send
 * button. People stop using Tab. The usual fix is `tabIndex={-1}` on all of
 * them, which suits a mouse and strands a keyboard entirely — the buttons are
 * then unreachable. The pattern gives the group a single stop and lets the
 * arrow keys do the rest.
 *
 * Members mark themselves with `data-roving-item`. The hook writes their
 * `tabIndex` directly, so do not also set it in JSX: React would overwrite it
 * on the next render and the group would quietly grow its tab stops back.
 */
export interface RovingFocus<T extends HTMLElement> {
  containerRef: RefObject<T | null>
  onKeyDown: (event: ReactKeyboardEvent) => void
}

const ITEM = '[data-roving-item]:not([disabled])'

export function useRovingFocus<T extends HTMLElement>({
  orientation = 'horizontal',
  focusFirstOnMount = false,
}: {
  orientation?: 'horizontal' | 'vertical'
  /**
   * Focus the first member as soon as the group appears. A menu that has just
   * been opened wants this; a toolbar sitting in the page does not — it would
   * steal the focus from whatever the person was doing.
   */
  focusFirstOnMount?: boolean
} = {}): RovingFocus<T> {
  const containerRef = useRef<T | null>(null)

  const items = useCallback((): HTMLElement[] => {
    const node = containerRef.current
    return node ? Array.from(node.querySelectorAll<HTMLElement>(ITEM)) : []
  }, [])

  const makeActive = useCallback(
    (index: number) => {
      items().forEach((item, i) => {
        item.tabIndex = i === index ? 0 : -1
      })
    },
    [items],
  )

  useEffect(() => {
    makeActive(0)
    if (focusFirstOnMount) items()[0]?.focus()
  }, [makeActive, items, focusFirstOnMount])

  const move = useCallback(
    (delta: number, to?: 'first' | 'last') => {
      const all = items()
      if (all.length === 0) return
      const current = all.indexOf(document.activeElement as HTMLElement)
      const from = current < 0 ? 0 : current
      const next =
        to === 'first' ? 0
        : to === 'last' ? all.length - 1
        : (from + delta + all.length) % all.length
      makeActive(next)
      all[next].focus()
    },
    [items, makeActive],
  )

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      const forward = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown'
      const backward = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp'

      if (event.key === forward) {
        event.preventDefault()
        move(1)
      } else if (event.key === backward) {
        event.preventDefault()
        move(-1)
      } else if (event.key === 'Home') {
        event.preventDefault()
        move(0, 'first')
      } else if (event.key === 'End') {
        event.preventDefault()
        move(0, 'last')
      }
    },
    [orientation, move],
  )

  return { containerRef, onKeyDown }
}
