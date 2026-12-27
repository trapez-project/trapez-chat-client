/**
 * What somebody typed into the server field, as an address Trapez can call.
 *
 * The field was `type="url"`, so the browser refused `chat.example.com`, which
 * is how anyone writes a server name if nobody told them it needs a scheme.
 * A missing scheme now means `https://`, because a server worth signing in to
 * answers there. `http://` has to be written out, which suits the one place it
 * belongs: a server on this machine during development.
 *
 * A trailing slash is dropped, so the same server typed twice is the same
 * string. The device kept from the last sign-in is matched on it.
 */
export function serverAddress(input: string): string {
  const raw = input.trim()
  if (raw === '') return ''
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  return withScheme.replace(/\/+$/, '')
}
