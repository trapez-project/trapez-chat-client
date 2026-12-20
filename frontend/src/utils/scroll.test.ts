import { describe, expect, it } from 'vitest'
import { anchoredScrollTop, isAtBottom, isNearTop } from './scroll'

/**
 * Written before `scroll.ts` existed.
 *
 * Three numbers decide whether loading older messages feels like loading
 * older messages or like being thrown out of the conversation. They are
 * arithmetic, they have edges, and they are impossible to debug by eye in a
 * browser — the page has already moved by the time you see it.
 */

describe('anchoredScrollTop', () => {
  it('keeps the same content under the cursor when older messages are prepended', () => {
    // 800px of history arrives above where the reader is. To stay looking at
    // the same message, the scroll position has to move down by exactly that.
    expect(anchoredScrollTop({ scrollTop: 120, scrollHeight: 1_000 }, 1_800)).toBe(920)
  })

  it('changes nothing when nothing was prepended', () => {
    expect(anchoredScrollTop({ scrollTop: 120, scrollHeight: 1_000 }, 1_000)).toBe(120)
  })

  it('holds the very top of the list in place too', () => {
    // scrollTop 0 is the case that looks right in a quick test and is wrong:
    // leaving it at 0 shows the oldest message just fetched, not the one the
    // reader was looking at.
    expect(anchoredScrollTop({ scrollTop: 0, scrollHeight: 400 }, 1_200)).toBe(800)
  })

  it('never asks for a negative position, however the heights are measured', () => {
    // A list that shrank — a redaction landing in the same tick — would
    // otherwise produce a negative scrollTop, which browsers clamp silently
    // and which would hide the arithmetic error rather than show it.
    expect(anchoredScrollTop({ scrollTop: 10, scrollHeight: 1_000 }, 500)).toBe(0)
  })
})

describe('isNearTop', () => {
  it('is true at the very top', () => {
    expect(isNearTop({ scrollTop: 0 }, 150)).toBe(true)
  })

  it('is true within the threshold, so the fetch starts before the reader arrives', () => {
    expect(isNearTop({ scrollTop: 149 }, 150)).toBe(true)
  })

  it('is false beyond it', () => {
    expect(isNearTop({ scrollTop: 151 }, 150)).toBe(false)
  })
})

describe('isAtBottom', () => {
  const view = (scrollTop: number) => ({ scrollTop, scrollHeight: 1_000, clientHeight: 400 })

  it('is true when the last message is on screen', () => {
    expect(isAtBottom(view(600), 80)).toBe(true)
  })

  it('is true just inside the slack, so one line of text does not count as scrolling away', () => {
    expect(isAtBottom(view(530), 80)).toBe(true)
  })

  it('is false once the reader has scrolled up to read something', () => {
    // This is the whole point: a client that scrolls to the bottom on every
    // arriving message tears the page away from somebody reading history.
    expect(isAtBottom(view(100), 80)).toBe(false)
  })

  it('is true for a conversation shorter than the window', () => {
    expect(isAtBottom({ scrollTop: 0, scrollHeight: 300, clientHeight: 400 }, 80)).toBe(true)
  })
})
