// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { jumpToMessage } from './jumpToMessage'

beforeAll(() => {
  // jsdom has no layout and therefore no scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { document.body.innerHTML = '' })

function aMessageOnThePage(eventId: string): HTMLElement {
  const element = document.createElement('div')
  element.id = `message-${eventId}`
  element.textContent = 'lunch?'
  document.body.append(element)
  return element
}

describe('jumpToMessage', () => {
  it('scrolls to the message and leaves the focus where it was, by default', () => {
    const element = aMessageOnThePage('$a')
    expect(jumpToMessage('$a')).toBe(true)
    expect(element.scrollIntoView).toHaveBeenCalled()
    expect(element).not.toBe(document.activeElement)
  })

  it('puts the focus on it when asked, focusable only while it has the focus', () => {
    const element = aMessageOnThePage('$a')
    const elsewhere = document.createElement('button')
    document.body.append(elsewhere)

    jumpToMessage('$a', 'smooth', { focus: true })
    expect(document.activeElement).toBe(element)
    expect(element.getAttribute('tabindex')).toBe('-1')

    elsewhere.focus()
    // Not left focusable, where a click would land on it from then on.
    expect(element.hasAttribute('tabindex')).toBe(false)
  })

  it('says so when the message is not on the page', () => {
    expect(jumpToMessage('$gone', 'smooth', { focus: true })).toBe(false)
  })
})
