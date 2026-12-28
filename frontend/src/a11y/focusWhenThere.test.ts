// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusWhenThere } from './focusWhenThere'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

function button(id: string): HTMLButtonElement {
  const element = document.createElement('button')
  element.id = id
  document.body.append(element)
  return element
}

describe('focusWhenThere', () => {
  it('moves the focus at once when the place is already there', () => {
    const pressed = button('leave')
    const target = button('main')
    pressed.focus()
    focusWhenThere(['main'], pressed)
    expect(document.activeElement).toBe(target)
  })

  it('waits for a place that comes up a moment later, after the button has gone', () => {
    const pressed = button('answer')
    pressed.focus()
    focusWhenThere(['call-mute', 'call-dismiss'], pressed)
    pressed.remove()
    expect(document.activeElement).toBe(document.body)

    vi.advanceTimersByTime(200)
    const later = button('call-dismiss')
    vi.advanceTimersByTime(STEP)
    expect(document.activeElement).toBe(later)
  })

  it('leaves the focus alone once somebody has put it somewhere else', () => {
    const pressed = button('answer')
    const elsewhere = button('composer')
    pressed.focus()
    focusWhenThere(['call-mute'], pressed)
    elsewhere.focus()

    button('call-mute')
    vi.advanceTimersByTime(STEP)
    expect(document.activeElement).toBe(elsewhere)
  })

  it('gives up after a second', () => {
    const pressed = button('answer')
    pressed.focus()
    focusWhenThere(['call-mute'], pressed)
    pressed.remove()
    vi.advanceTimersByTime(1100)

    button('call-mute')
    vi.advanceTimersByTime(STEP)
    expect(document.activeElement).toBe(document.body)
  })
})

const STEP = 60
