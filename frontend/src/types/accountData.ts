import type { DisplayContent } from '../a11y/display'
import type { PreviewDomainsContent } from '../matrix/previewDomains'
import type { LanguageContent } from '../i18n/language'

/**
 * The account data this client writes that the SDK does not know about.
 *
 * `setAccountData` only accepts event types it has a content type for. Adding
 * ours to its table, rather than casting at each call, keeps the content
 * checked where it is written.
 */
declare module 'matrix-js-sdk/lib/@types/event' {
  interface AccountDataEvents {
    'chat.trapez.display': DisplayContent
    'chat.trapez.preview_domains': PreviewDomainsContent
    'chat.trapez.language': LanguageContent
  }
}

export {}
