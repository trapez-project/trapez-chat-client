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
  start(src: string) {
    return src.indexOf(':')
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tokenizer(src: string): any {
    const m = /^:([a-z0-9_+\-]+):/.exec(src)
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

export function toggleCheckbox(markdown: string, index: number): string {
  let count = 0
  return markdown.replace(/^([ \t]*[-*+] \[)([xX ]?)(\])/gm, (_m, pre, state, post) => {
    if (count++ === index) {
      return `${pre}${state.trim() ? ' ' : 'x'}${post}`
    }
    return pre + state + post
  })
}
