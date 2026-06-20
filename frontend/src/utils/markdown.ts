import { marked } from 'marked'
import DOMPurify from 'dompurify'

const renderer = new marked.Renderer()
// All links open in a new tab
renderer.link = function ({ href, title, text }) {
  const t = title ? ` title="${title}"` : ''
  return `<a href="${href}" target="_blank" rel="noopener noreferrer"${t}>${text}</a>`
}

marked.use({ renderer, gfm: true, breaks: true })

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const PURIFY: any = {
  ALLOWED_TAGS: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'del', 's', 'strike',
    'code', 'pre', 'a', 'ul', 'ol', 'li', 'blockquote',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  ],
  ALLOWED_ATTR: ['href', 'target', 'rel', 'title', 'class'],
}

export function toHtml(markdown: string): string {
  return String(DOMPurify.sanitize(marked.parse(markdown) as string, PURIFY))
}

export function sanitizeHtml(html: string): string {
  return String(DOMPurify.sanitize(html, PURIFY))
}
