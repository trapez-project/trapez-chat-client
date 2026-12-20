import { describe, expect, it } from 'vitest'
import { applyInline, type FormatAction } from './formatting'

/**
 * What these tests are really about is the cursor.
 *
 * Getting the characters right is easy and would be caught the first time
 * anyone used the toolbar. Getting the selection right is not: a toolbar that
 * leaves the cursor one character off is annoying rather than broken, so it
 * survives casual use and is noticed by nobody until it is everybody's
 * problem.
 */

/** The selection the editor would show, read out of the result. */
function selection(result: ReturnType<typeof applyInline>): string {
  return result.text.slice(result.selStart, result.selEnd)
}

const ACTIONS: FormatAction[] = [
  'bold', 'italic', 'strike', 'code', 'codeblock', 'quote', 'ul', 'ol',
]

describe('applyInline', () => {
  describe('with text selected', () => {
    it.each([
      ['bold',      '**hello**'],
      ['italic',    '*hello*'],
      ['strike',    '~~hello~~'],
      ['code',      '`hello`'],
      ['codeblock', '```\nhello\n```'],
      ['quote',     '> hello'],
      ['ul',        '- hello'],
      ['ol',        '1. hello'],
    ] as [FormatAction, string][])('%s wraps it as %s', (action, expected) => {
      expect(applyInline('hello', action).text).toBe(expected)
    })

    it.each(ACTIONS)('%s leaves the original text selected', (action) => {
      // Not the markers — the words. Press bold twice and you should get
      // ****hello****, not ******hello.
      expect(selection(applyInline('hello', action))).toBe('hello')
    })

    it('keeps a multi-line selection intact in a code block', () => {
      const result = applyInline('one\ntwo', 'codeblock')
      expect(result.text).toBe('```\none\ntwo\n```')
      expect(selection(result)).toBe('one\ntwo')
    })
  })

  describe('with nothing selected', () => {
    it.each([
      ['bold',      '**bold text**',        'bold text'],
      ['italic',    '*italic text*',        'italic text'],
      ['strike',    '~~strikethrough~~',    'strikethrough'],
      ['code',      '`code`',               'code'],
      ['codeblock', '```\ncode block\n```', 'code block'],
      ['quote',     '> quoted text',        'quoted text'],
      ['ul',        '- list item',          'list item'],
      ['ol',        '1. list item',         'list item'],
    ] as [FormatAction, string, string][])(
      '%s inserts a placeholder and selects it',
      (action, text, placeholder) => {
        const result = applyInline('', action)
        expect(result.text).toBe(text)
        // Selected, so that typing replaces it rather than appending to it.
        expect(selection(result)).toBe(placeholder)
      },
    )
  })

  describe('the invariant that holds for every action', () => {
    it.each(ACTIONS)('%s never selects outside its own text', (action) => {
      const result = applyInline('something', action)
      expect(result.selStart).toBeGreaterThanOrEqual(0)
      expect(result.selEnd).toBeLessThanOrEqual(result.text.length)
      expect(result.selStart).toBeLessThanOrEqual(result.selEnd)
    })

    it.each(ACTIONS)('%s never produces an empty selection', (action) => {
      // An empty selection would put the cursor somewhere plausible and lose
      // the placeholder the moment the user typed — the failure mode that is
      // hardest to notice and most irritating to live with.
      expect(selection(applyInline('', action)).length).toBeGreaterThan(0)
      expect(selection(applyInline('x', action)).length).toBeGreaterThan(0)
    })

    it.each(ACTIONS)('%s is reversible: the text comes back out', (action) => {
      // Whatever the markers are, the words have to survive them. This is the
      // property a careless change to `wrap` would break.
      expect(selection(applyInline('round trip', action))).toBe('round trip')
    })
  })
})
