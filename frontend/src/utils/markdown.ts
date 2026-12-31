import { marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/common'
import { get as emojiGet } from 'node-emoji'

// ── Code block renderer with syntax highlighting ─────────────────────────────
const renderer = new marked.Renderer()

renderer.link = function ({ href, title, text }) {
  const t = title ? ` title="${title}"` : ''
  return `<a href="${href}" target="_blank" rel="noopener noreferrer"${t}>${text}</a>`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
renderer.code = function (token: any) {
  const text: string = token.text ?? ''
  const lang: string = token.lang ?? ''
  const language = lang && hljs.getLanguage(lang) ? lang : undefined
  const highlighted = language
    ? hljs.highlight(text, { language, ignoreIllegals: true }).value
    : hljs.highlightAuto(text).value
  const langLabel = language
    ? `<span class="hljs-lang-label">${language}</span>`
    : ''
  return `<div class="hljs-wrapper">${langLabel}<pre><code class="hljs${language ? ` language-${language}` : ''}">${highlighted}</code></pre></div>`
}

// ── Emoji shortcode extension: :smile: → 😄 ──────────────────────────────────
const emojiExtension = {
  name: 'emoji',
  level: 'inline' as const,
  // Where a shortcode really starts, not at any colon. Pointing at every
  // colon told marked that something might begin inside `https://`; it cut
  // the address off there, and no address anybody typed became a link.
  start(src: string) {
    for (const match of src.matchAll(/:(?=([a-z0-9_+-]+):)/g)) {
      const char = emojiGet(match[1])
      if (char && char !== `:${match[1]}:`) return match.index
    }
    return undefined
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tokenizer(src: string): any {
    const m = /^:([a-z0-9_+-]+):/.exec(src)
    if (m) {
      const char = emojiGet(m[1])
      if (char && char !== m[0]) {
        return { type: 'emoji', raw: m[0], text: char }
      }
    }
    return undefined
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  renderer(token: any): string {
    return token.text as string
  },
}

marked.use({
  extensions: [emojiExtension],
  renderer,
  gfm: true,
  breaks: true,
  // GitHub's Markdown links `www.example.com` to `http://`; the encrypted
  // connection is what a person means, and what the preview of the same
  // address is fetched over (`firstLinkIn` in links.ts).
  walkTokens(token) {
    if (token.type === 'link' && token.raw.startsWith('www.') && token.href.startsWith('http://')) {
      token.href = `https://${token.href.slice('http://'.length)}`
    }
  },
})

// ── DOMPurify allowlist ───────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const PURIFY: any = {
  ALLOWED_TAGS: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'del', 's', 'strike',
    'code', 'pre', 'a', 'ul', 'ol', 'li', 'blockquote',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'hr',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
    'div', 'span',
    'input',
  ],
  ALLOWED_ATTR: ['href', 'target', 'rel', 'title', 'class', 'type', 'checked'],
}

export function toHtml(markdown: string): string {
  return String(DOMPurify.sanitize(marked.parse(markdown) as string, PURIFY))
}

export function sanitizeHtml(html: string): string {
  return String(DOMPurify.sanitize(html, PURIFY))
}

// ── Task list toggling ───────────────────────────────────────────────────────
//
// The index comes from the DOM: it is the position of the checkbox the user
// clicked, counted across the rendered message. To flip the right one, this has
// to count exactly the same boxes marked renders — no more, no less.
//
// Getting that wrong is not a cosmetic bug. Counting a box marked does not
// render shifts every later index, so a click ticks someone else's line; and if
// the extra "box" sits inside a fenced block, the click silently edits their
// code. markdown.test.ts holds the two in step.

/** Opens or closes a fenced block. Closing fences carry no info string. */
const FENCE_LINE = /^[ \t]*(?:```|~~~)/

/**
 * A task list item, as GitHub-flavoured Markdown defines it:
 * optional indent, any number of blockquote markers, a bullet (`-`, `*`, `+`)
 * or an ordered marker (`1.`, `1)`), then the checkbox.
 */
const TASK_LINE = /^([ \t]*(?:>[ \t]*)*(?:[-*+]|\d+[.)])[ \t]+\[)([xX ]?)(\])/

export function toggleCheckbox(markdown: string, index: number): string {
  const lines = markdown.split('\n')
  let insideFence = false
  let seen = 0

  for (let i = 0; i < lines.length; i++) {
    if (FENCE_LINE.test(lines[i])) {
      insideFence = !insideFence
      continue
    }
    // Inside a fence it is code, not a task list. marked agrees, so we must too.
    if (insideFence) continue

    const match = TASK_LINE.exec(lines[i])
    if (!match) continue
    if (seen++ !== index) continue

    const [whole, prefix, state, suffix] = match
    const isChecked = state.trim() !== ''
    lines[i] = prefix + (isChecked ? ' ' : 'x') + suffix + lines[i].slice(whole.length)
    break
  }

  return lines.join('\n')
}
