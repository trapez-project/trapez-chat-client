// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { useRef } from 'react'
import { useHeaderBottom } from './headerPanel'

/**
 * The header says where it ends, so the panels hanging from it can take the
 * room that is left below it.
 *
 * jsdom lays nothing out, so the header's position and the observer are
 * stood in for. What the browser then does with the number is the browser
 * suite's to show (`display.spec.ts`: at 200% on a laptop, the Display panel
 * is whole).
 */
let observed: { callback: ResizeObserverCallback; targets: Element[]; disconnected: boolean }[] = []

class FakeResizeObserver {
  entry: (typeof observed)[number]
  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, targets: [], disconnected: false }
    observed.push(this.entry)
  }
  observe(target: Element) { this.entry.targets.push(target) }
  unobserve() {}
  disconnect() { this.entry.disconnected = true }
}

function Header({ bottom }: { bottom: { value: number } }) {
  const ref = useRef<HTMLDivElement>(null)
  useHeaderBottom(ref)
  return (
    <div>
      <div
        data-testid="header"
        ref={(el) => {
          ref.current = el
          if (el) el.getBoundingClientRect = () => ({ bottom: bottom.value } as DOMRect)
        }}
      />
    </div>
  )
}

afterEach(() => {
  observed = []
  vi.unstubAllGlobals()
})

describe('useHeaderBottom', () => {
  it('puts where the header ends on it, and follows it as it grows', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const bottom = { value: 120.2 }
    const { getByTestId } = render(<Header bottom={bottom} />)
    const header = getByTestId('header')

    // Rounded up: a panel a fraction of a pixel too tall is still cut off.
    expect(header.style.getPropertyValue('--header-bottom')).toBe('121px')

    // Large text wraps the header onto another line.
    bottom.value = 293
    act(() => observed[0].callback([], observed[0] as unknown as ResizeObserver))
    expect(header.style.getPropertyValue('--header-bottom')).toBe('293px')
  })

  it('watches the column it is in as well, which moves it without resizing it', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const { getByTestId } = render(<Header bottom={{ value: 48 }} />)
    const header = getByTestId('header')

    expect(observed[0].targets).toEqual([header, header.parentElement])
  })

  it('stops watching when the header goes', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const { unmount } = render(<Header bottom={{ value: 48 }} />)

    unmount()

    expect(observed[0].disconnected).toBe(true)
  })

  it('leaves the panels their old allowance where nothing can be measured', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const { getByTestId } = render(<Header bottom={{ value: 48 }} />)

    expect(getByTestId('header').style.getPropertyValue('--header-bottom')).toBe('')
  })
})
