import { useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import { useCurrentRoom } from '../hooks/useCurrentRoom'
import type { UrlPreviewResult } from '../types/matrix'
import AuthImg from './AuthImg'
import { getAppConfig, type AppConfig } from '../appConfig'
import { hostOfLink, previewListed } from '../matrix/previewDomains'
import { plainError } from '../utils/plainError'

// Module-level cache — persists for the session, avoids re-fetching
const cache = new Map<string, UrlPreviewResult | null>()

/**
 * The links somebody pressed "Show a preview" for, by room, for as long as
 * the page lives — so that walking out of an encrypted channel and back does
 * not ask the same question about the same link again. By room, because the
 * press was a decision about that conversation: the same link in another
 * encrypted room is asked about there.
 */
const askedFor = new Set<string>()

/**
 * The card under a link, fetched by the homeserver so that nobody's address
 * reaches the far site.
 *
 * In an encrypted room it is not fetched by itself. Asking the server for a
 * preview hands it the link out of a conversation it cannot read — the
 * client giving away by the side door what the encryption was for. So there
 * the card starts as a button that says what pressing it does, and the
 * server is asked only when somebody presses it: their decision, about this
 * one link.
 *
 * Not even a preview already in memory is shown before the press. It looks as
 * if showing one asks nobody anything, and for the text that is true — but
 * its picture is fetched from the homeserver each time it is drawn, and the
 * homeserver made that picture for exactly this link. A request for it, the
 * moment a message arrives in a room the server cannot read, tells the server
 * what the message linked to. Found on the test instance: a link posted in an
 * open channel and then in an encrypted one previewed in both. After the
 * press, the memory still saves asking for the text a second time.
 *
 * A link whose domain is on a list — the administrator's in `config.json`, or
 * the person's own in their account — previews without the question, as it
 * would in an open room. The button can put a domain on the person's list in
 * one press; the Privacy panel shows both lists and takes a domain off again.
 */
export default function UrlPreview({ url }: { url: string }) {
  const { fetchUrlPreview, previewDomains } = useMatrix()
  const room = useCurrentRoom()
  const encryptedRoom = room?.encrypted === true
  const askedKey = `${room?.roomId ?? ''}\n${url}`
  const [preview, setPreview] = useState<UrlPreviewResult | null | 'loading'>('loading')
  const [config, setConfig] = useState<AppConfig['urlPreview'] | null>(null)
  // Somebody pressed "Show a preview" on this link in this room: in this
  // bubble just now (state, so that it draws again), or earlier on this page.
  const [askedHere, setAskedHere] = useState(false)
  const asked = askedHere || askedFor.has(askedKey)

  useEffect(() => {
    getAppConfig().then((cfg) => setConfig(cfg.urlPreview))
  }, [])

  const enabled = config?.enabled ?? null
  const listed = config !== null && previewListed(url, config.encryptedRoomDomains, previewDomains)
  const mayAsk = enabled === true && (!encryptedRoom || asked || listed)

  useEffect(() => {
    if (!mayAsk || cache.has(url)) return
    fetchUrlPreview(url).then((result) => {
      cache.set(url, result)
      setPreview(result)
    })
  }, [url, fetchUrlPreview, mayAsk])

  // A preview fetched before, by this bubble or another, is read straight
  // from the cache instead of being copied into state by an effect.
  const shown = cache.has(url) ? (cache.get(url) ?? null) : preview

  if (enabled !== true) return null

  if (encryptedRoom && !asked && !listed) {
    return (
      <AskForPreview
        url={url}
        onAsk={() => {
          askedFor.add(askedKey)
          setAskedHere(true)
        }}
      />
    )
  }

  if (shown === 'loading') {
    return asked ? <p className="mt-2 text-xs text-gray-600">Loading the preview…</p> : null
  }
  if (!shown?.title) {
    // Said only to somebody who asked; a link in an open room that has no
    // preview simply has none.
    return asked ? <p className="mt-2 text-xs text-gray-600">There is no preview for this link.</p> : null
  }

  const domain = hostOf(url)

  return (
    <div className="mt-2 flex max-w-md gap-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
      {shown.imageUrl && (
        <div className="relative h-20 w-20 shrink-0 overflow-hidden bg-gray-200">
          <AuthImg
            mxcUrl={shown.imageUrl}
            size={80}
            className="h-full w-full object-cover"
            alt=""
          />
        </div>
      )}
      <div className="min-w-0 flex-1 py-2 pr-3" style={{ paddingLeft: shown.imageUrl ? 0 : '0.75rem' }}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-sm font-semibold text-purple-700 hover:underline"
        >
          {shown.title}
        </a>
        {shown.description && (
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-gray-600">
            {shown.description}
          </p>
        )}
        {/* `text-gray-400` on this card is about 2.5:1 against a required
            4.5:1. Grey-600 keeps the hierarchy and clears AA. */}
        <p className="mt-1 text-xs text-gray-600">{domain}</p>
      </div>
    </div>
  )
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/**
 * What an encrypted room shows under a link instead of a preview.
 *
 * Plain about the cost, because the cost is the point: the server fetches
 * the page, and to do that it has to be told the link.
 *
 * The second button answers the question for the whole domain, from now on
 * and on every device: it puts the domain on the person's list, and the
 * preview then loads like any listed one. Saying "always" in its name is the
 * warning that it is not about this one link.
 */
function AskForPreview({ url, onAsk }: { url: string; onAsk: () => void }) {
  const { addPreviewDomain } = useMatrix()
  const domain = hostOfLink(url)
  const [failed, setFailed] = useState<string | null>(null)

  function always() {
    if (!domain) return
    addPreviewDomain(domain).catch((err: unknown) =>
      setFailed(plainError(err, `${domain} could not be added to your list. Try again.`)),
    )
  }

  return (
    <div className="mt-2 flex max-w-md flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-gray-300 px-3 py-2">
      <button
        type="button"
        onClick={onAsk}
        className="rounded-md px-2 py-1 text-xs font-semibold text-purple-700 ring-1 ring-purple-300 hover:bg-purple-50"
      >
        Show a preview of {hostOf(url)}
      </button>
      {domain && (
        <button
          type="button"
          onClick={always}
          className="rounded-md px-2 py-1 text-xs text-gray-700 ring-1 ring-gray-300 hover:bg-gray-100"
        >
          Always show previews from {domain}
        </button>
      )}
      <p className="text-xs text-gray-600">Your server fetches it, and sees the link to do so.</p>
      {failed && (
        <p role="alert" className="w-full text-xs text-red-700">
          {failed}
        </p>
      )}
    </div>
  )
}
