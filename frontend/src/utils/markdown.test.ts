// @vitest-environment jsdom
//
// These tests guard the only boundary between other people's messages and this
// client's DOM. Every message any user receives — including from a federated
// server nobody here controls — passes through toHtml() or sanitizeHtml() and is
// then injected with dangerouslySetInnerHTML.
//
// If a test in the "escaping hostile input" block ever fails, that is a security
// bug, not a broken test. Do not relax the expectation to make it pass.

import { describe, it, expect } from 'vitest'
import { toHtml, sanitizeHtml, toggleCheckbox } from './markdown'

/** Parse rendered output so tests can assert on what the browser would build. */
function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

/** The checkboxes the user actually sees, in the order they see them. */
function renderedCheckboxes(markdown: string): boolean[] {
  const doc = parse(toHtml(markdown))
  return Array.from(doc.querySelectorAll('input[type="checkbox"]')).map((el) =>
    el.hasAttribute('checked'),
  )
}

describe('toHtml — escaping hostile input', () => {
  it('strips script elements', () => {
    const html = toHtml('<script>alert(1)</script>')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('alert(1)')
  })

  it('strips event handler attributes', () => {
    const html = toHtml('<img src=x onerror="alert(1)">')
    expect(html.toLowerCase()).not.toContain('onerror')
  })

  it('removes javascript: links', () => {
    const html = toHtml('[click me](javascript:alert(1))')
    expect(html.toLowerCase()).not.toContain('javascript:')
  })

  it('removes data: URLs that could carry markup', () => {
    const html = toHtml('[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)')
    expect(html.toLowerCase()).not.toContain('data:text/html')
  })

  it('strips iframes', () => {
    const html = toHtml('<iframe src="https://evil.example"></iframe>')
    expect(html).not.toContain('<iframe')
  })

  it('strips svg, which can carry script', () => {
    const html = toHtml('<svg><script>alert(1)</script></svg>')
    expect(html).not.toContain('<svg')
    expect(html).not.toContain('<script')
  })

  it('strips style elements and style attributes', () => {
    const html = toHtml('<style>body{display:none}</style><p style="position:fixed">x</p>')
    expect(html).not.toContain('<style')
    expect(html).not.toContain('position:fixed')
  })

  it('strips form controls that could phish', () => {
    const html = toHtml('<form action="https://evil.example"><input name="password"></form>')
    expect(html).not.toContain('<form')
  })

  // The link renderer interpolates href and title into an HTML string by hand,
  // before DOMPurify sees it. A quote in the title would break out of the
  // attribute if DOMPurify did not re-parse afterwards. It does — this test is
  // here so that stays true.
  it('survives a quote smuggled through a link title', () => {
    const html = toHtml('[x](https://example.com "a\\" onmouseover=\\"alert(1)")')
    expect(html.toLowerCase()).not.toContain('onmouseover')
  })

  it('does not let a code block smuggle markup', () => {
    // highlight.js splits the escaped tag across spans, so assert on the parsed
    // document rather than on the string: what matters is that nothing runs.
    const doc = parse(toHtml('```\n<script>alert(1)</script>\n```'))
    expect(doc.querySelector('script')).toBeNull()
    expect(doc.body.textContent).toContain('<script>alert(1)</script>')
  })

  it('leaves no executable element behind for any of the payloads above', () => {
    const payloads = [
      '<script>alert(1)</script>',
      '<img src=x onerror="alert(1)">',
      '[x](javascript:alert(1))',
      '<iframe src="https://evil.example"></iframe>',
      '<svg onload="alert(1)"><script>alert(1)</script></svg>',
      '<object data="evil.swf"></object>',
      '<embed src="evil.swf">',
      '<base href="https://evil.example/">',
      '<link rel="stylesheet" href="https://evil.example/x.css">',
      '<math><mtext><script>alert(1)</script></mtext></math>',
      '<a href="vbscript:alert(1)">x</a>',
    ]
    for (const payload of payloads) {
      const doc = parse(toHtml(payload))
      expect(doc.querySelector('script, iframe, object, embed, base, link, style'), payload).toBeNull()
      // No element may carry an inline event handler.
      for (const el of Array.from(doc.querySelectorAll('*'))) {
        for (const attr of Array.from(el.attributes)) {
          expect(attr.name.toLowerCase().startsWith('on'), `${payload} → ${attr.name}`).toBe(false)
        }
      }
      // No link may point at a scheme that executes.
      for (const a of Array.from(doc.querySelectorAll('a'))) {
        const href = (a.getAttribute('href') ?? '').toLowerCase().replace(/\s/g, '')
        expect(href.startsWith('javascript:'), payload).toBe(false)
        expect(href.startsWith('vbscript:'), payload).toBe(false)
        expect(href.startsWith('data:text/html'), payload).toBe(false)
      }
    }
  })
})

describe('toHtml — rendering the things people actually type', () => {
  it('links an address typed with www. to https, and leaves a bare domain as text', () => {
    expect(toHtml('see www.ebay.de')).toContain('<a href="https://www.ebay.de"')
    expect(toHtml('see www.ebay.de')).toContain('>www.ebay.de</a>')
    expect(toHtml('see https://www.ebay.de')).toContain('<a href="https://www.ebay.de"')
    expect(toHtml('see ebay.de')).not.toContain('<a')
  })

  it('renders emphasis', () => {
    expect(toHtml('**bold**')).toContain('<strong>bold</strong>')
    expect(toHtml('*italic*')).toContain('<em>italic</em>')
    expect(toHtml('~~gone~~')).toContain('<del>gone</del>')
  })

  it('renders inline code without highlighting it', () => {
    expect(toHtml('`x = 1`')).toContain('<code>x = 1</code>')
  })

  it('wraps fenced code blocks and labels the language', () => {
    const html = toHtml('```python\nprint(1)\n```')
    expect(html).toContain('hljs-wrapper')
    expect(html).toContain('hljs-lang-label')
    expect(html).toContain('python')
  })

  it('falls back to auto-detection for an unknown language', () => {
    const html = toHtml('```klingon\nnuqneH\n```')
    expect(html).toContain('hljs-wrapper')
    expect(html).not.toContain('hljs-lang-label')
  })

  it('opens links in a new tab without leaking the referrer', () => {
    const html = toHtml('[x](https://example.com)')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('replaces emoji shortcodes', () => {
    expect(toHtml(':smile:')).toContain('😄')
  })

  it('leaves an unknown shortcode alone', () => {
    expect(toHtml(':not_a_real_emoji_name:')).toContain(':not_a_real_emoji_name:')
  })

  it('does not mangle a bare colon or a time', () => {
    expect(toHtml('meet at 14:30')).toContain('14:30')
  })

  it('makes a link of a web address typed into a message', () => {
    // Every colon used to be a place an emoji might start, and that cut
    // `https` off from `://`: no address anybody typed became a link.
    expect(toHtml('see https://example.com/a#b')).toContain('<a href="https://example.com/a#b"')
  })

  it('makes a link of an address with a port and colons, next to an emoji', () => {
    const html = toHtml(':smile: http://localhost:5173/#/room/!abc:example.org/%24def')
    expect(html).toContain('😄')
    expect(html).toContain('<a href="http://localhost:5173/#/room/!abc:example.org/%24def"')
  })

  it('still finds a shortcode that follows a time', () => {
    expect(toHtml('at 10:30:smile:')).toContain('😄')
  })

  it('renders tables', () => {
    const html = toHtml('| a | b |\n|---|---|\n| 1 | 2 |')
    expect(html).toContain('<table>')
    expect(html).toContain('<th>')
  })

  it('renders task list checkboxes', () => {
    const html = toHtml('- [ ] todo\n- [x] done')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('checked')
  })

  it('treats a single newline as a line break, the way chat users expect', () => {
    expect(toHtml('one\ntwo')).toContain('<br>')
  })

  it('handles an empty message without throwing', () => {
    expect(() => toHtml('')).not.toThrow()
  })
})

describe('sanitizeHtml', () => {
  it('keeps formatting that Matrix clients legitimately send', () => {
    const html = sanitizeHtml('<p><strong>hi</strong> <em>there</em></p>')
    expect(html).toContain('<strong>hi</strong>')
    expect(html).toContain('<em>there</em>')
  })

  it('removes script from formatted_body', () => {
    expect(sanitizeHtml('<p>hi</p><script>alert(1)</script>')).not.toContain('<script')
  })

  it('removes event handlers from formatted_body', () => {
    expect(sanitizeHtml('<p onclick="alert(1)">hi</p>').toLowerCase()).not.toContain('onclick')
  })
})

describe('toggleCheckbox', () => {
  it('ticks an unticked box', () => {
    expect(toggleCheckbox('- [ ] milk', 0)).toBe('- [x] milk')
  })

  it('unticks a ticked box', () => {
    expect(toggleCheckbox('- [x] milk', 0)).toBe('- [ ] milk')
  })

  it('accepts an uppercase X', () => {
    expect(toggleCheckbox('- [X] milk', 0)).toBe('- [ ] milk')
  })

  it('toggles only the box at the given index', () => {
    const md = '- [ ] a\n- [ ] b\n- [ ] c'
    expect(toggleCheckbox(md, 1)).toBe('- [ ] a\n- [x] b\n- [ ] c')
  })

  it('counts indented boxes in the same sequence as the renderer', () => {
    const md = '- [ ] a\n  - [ ] b\n- [ ] c'
    expect(toggleCheckbox(md, 1)).toBe('- [ ] a\n  - [x] b\n- [ ] c')
  })

  it('accepts * and + as list markers', () => {
    expect(toggleCheckbox('* [ ] a', 0)).toBe('* [x] a')
    expect(toggleCheckbox('+ [ ] a', 0)).toBe('+ [x] a')
  })

  it('leaves the text unchanged when the index does not exist', () => {
    const md = '- [ ] a'
    expect(toggleCheckbox(md, 5)).toBe(md)
  })

  it('does not treat a mid-line bracket pair as a checkbox', () => {
    // A task list item has to start a line. marked agrees, so the regex and the
    // renderer stay in step.
    const md = 'see [1] and - [ ] not a checkbox'
    expect(toggleCheckbox(md, 0)).toBe(md)
  })

  it('does not touch surrounding text', () => {
    const md = 'Shopping:\n- [ ] milk\n\nThanks!'
    expect(toggleCheckbox(md, 0)).toBe('Shopping:\n- [x] milk\n\nThanks!')
  })
})

describe('toggleCheckbox agrees with the renderer about which box is which', () => {
  // MessageBubble hands toggleCheckbox the index of the checkbox the user
  // clicked, counted in DOM order. toggleCheckbox counts regex matches in the
  // source. If the two ever disagree, clicking one box ticks a different one —
  // silently, and in someone else's shopping list or release checklist.
  const cases: Array<[string, string]> = [
    ['a flat list', '- [ ] a\n- [ ] b\n- [ ] c'],
    ['a nested list', '- [ ] a\n  - [ ] b\n    - [ ] c'],
    ['mixed markers', '- [ ] a\n* [ ] b\n+ [ ] c'],
    ['mixed states', '- [x] a\n- [ ] b\n- [X] c'],
    ['prose between items', '- [ ] a\n\nsome words\n\n- [ ] b'],
    ['a checkbox after a code block', '```\ncode\n```\n\n- [ ] a\n- [ ] b'],
    ['an ordered task list', '1. [ ] a\n2. [ ] b'],
    ['a task list inside a fenced block', '```\n- [ ] not real\n```\n\n- [ ] real'],
    ['a task list inside a quote', '> - [ ] quoted\n\n- [ ] plain'],
  ]

  for (const [name, md] of cases) {
    it(`keeps the indices in step for ${name}`, () => {
      const before = renderedCheckboxes(md)
      if (before.length === 0) return // nothing rendered, nothing to agree about

      for (let i = 0; i < before.length; i++) {
        const after = renderedCheckboxes(toggleCheckbox(md, i))

        expect(after.length, `${name}: toggling box ${i} changed how many boxes render`)
          .toBe(before.length)

        const flipped = after.map((v, j) => v !== before[j])
        expect(flipped, `${name}: toggling box ${i} flipped the wrong box`)
          .toEqual(before.map((_, j) => j === i))
      }
    })
  }
})
