import { useEffect, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { useCurrentRoom } from '../hooks/useCurrentRoom'
import type { UrlPreviewResult } from '../types/matrix'
import { previewFor, type BundledPreview } from '@trapez-project/matrix-core'
import { useAttachmentUrl } from '../hooks/useAttachmentUrl'
import type { ReactNode } from 'react'
import AuthImg from './AuthImg'
import { getAppConfig, type AppConfig } from '../appConfig'
import { hostOfLink, previewListed } from '../matrix/previewDomains'
import { plainError } from '../utils/plainError'

/**
 * Previews this page has already had from the homeserver, with the moment
 * each arrived, for as long as the page lives. The moment is what the card
 * says when it shows one again without asking: the homeserver does not say
 * when it fetched the page, so the time this browser got it is the truest
 * one there is.
 */
const cache = new Map<string, { result: UrlPreviewResult | null; at: number }>()

/**
 * The links somebody pressed "Show a preview" for, by room, for as long as
 * the page lives — so that walking out of a channel and back does not ask
 * the same question about the same link again. By room, because the press
 * was a decision about that conversation: the same link in another encrypted
 * room is asked about there. (In another open room the preview is in memory
 * by then, and memory is enough there.)
 */
const askedFor = new Set<string>()

/**
 * The card under a link, fetched by the homeserver so that nobody's address
 * reaches the far site.
 *
 * It starts as a button that says what pressing it does, in every room, and
 * the server is asked only when somebody presses it: their decision, about
 * this one link. What pressing costs differs by room, and the button says
 * which:
 *
 * - in any room, the server visits the page, so the site learns that its
 *   link was passed round here — and a link meant for one person, a shared
 *   document or a sign-in link, is visited by a machine nobody asked to. It
 *   is the question people know from websites that ask before they show an
 *   embedded video;
 * - in an encrypted room, asking also hands the server the link out of a
 *   conversation it cannot read — the client giving away by the side door
 *   what the encryption was for.
 *
 * An administrator can make open rooms preview by themselves again
 * (`urlPreview.openRooms` in `config.json`); encrypted rooms ask either way.
 *
 * A preview this page already has is shown in an open room without the
 * question, with the time it arrived: the server reads that room anyway, and
 * the site is not visited again. Not in an encrypted room. There the text
 * would come from memory, but its picture is fetched from the homeserver
 * each time it is drawn, and the homeserver made that picture for exactly
 * this link — so drawing it the moment a message arrives tells the server
 * what the message linked to. Found on the test instance: a link posted in
 * an open channel and then in an encrypted one previewed in both. After the
 * press, the memory still saves asking for the text a second time.
 *
 * A link whose domain is on a list — the administrator's in `config.json`, or
 * the person's own in their account — previews without the question in every
 * room. The button can put a domain on the person's list in one press; the
 * Privacy panel shows both lists and takes a domain off again.
 */
export default function UrlPreview({ url, carried, sender }: {
  url: string
  /** The previews that came with the message, if it said anything about them. */
  carried?: BundledPreview[]
  /** Who sent the message, by the name the room knows them under. */
  sender?: string
}) {
  // A message that says anything about previews has the last word: it
  // brought one for this link, or its sender decided there should be none.
  // Either way nothing is fetched — not even where this server fetches no
  // previews at all, because nothing here asks it to.
  if (carried !== undefined) {
    const preview = previewFor(carried, url)
    return preview ? <CarriedPreview url={url} preview={preview} sender={sender} /> : null
  }
  return <FetchedPreview url={url} />
}

/**
 * A preview that came with the message.
 *
 * Its sender's server fetched the page, once, when they chose to send it;
 * nobody else's server is asked anything. But it says what the sender says
 * the page is: a server-fetched preview cannot claim another site's title,
 * and this one can. So the site's name under it is taken from the link in
 * the message, never from the card, and the card says whose it is.
 */
function CarriedPreview({ url, preview, sender }: { url: string; preview: BundledPreview; sender?: string }) {
  const { t } = useLingui()
  const encrypted = preview.imageEncryption
  const picture = useAttachmentUrl(
    encrypted
      ? { fileUrl: encrypted.url, fileEncryption: encrypted, mimeType: preview.imageType }
      : { fileUrl: undefined },
  )
  const domain = hostOf(url)
  const image = encrypted
    ? picture.url && <img src={picture.url} className="h-full w-full object-cover" alt="" />
    : preview.imageUrl && <AuthImg mxcUrl={preview.imageUrl} size={80} className="h-full w-full object-cover" alt="" />

  return (
    <PreviewCard
      url={url}
      title={preview.title ?? domain}
      description={preview.description}
      domain={domain}
      image={image || null}
      note={sender ? t`Preview sent by ${sender}.` : t`Preview sent with the message.`}
    />
  )
}

/**
 * The card itself, wherever the preview came from: a picture on the left if
 * there is one, the title as the link, a line of description, and the site's
 * name, which is always the link's own.
 */
function PreviewCard({ url, title, description, domain, image, note }: {
  url: string
  title: string
  description?: string
  domain: string
  image: ReactNode
  note?: string | null
}) {
  return (
    <div className="mt-2 flex max-w-md gap-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
      {image && (
        <div className="relative h-20 w-20 shrink-0 overflow-hidden bg-gray-200">
          {image}
        </div>
      )}
      <div className="min-w-0 flex-1 py-2 pr-3" style={{ paddingLeft: image ? 0 : '0.75rem' }}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-sm font-semibold text-purple-700 hover:underline"
        >
          {title}
        </a>
        {description && (
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-gray-600">
            {description}
          </p>
        )}
        {/* `text-gray-400` on this card is about 2.5:1 against a required
            4.5:1. Grey-600 keeps the hierarchy and clears AA. */}
        <p className="mt-1 text-xs text-gray-600">{domain}</p>
        {note && <p className="mt-0.5 text-xs text-gray-600">{note}</p>}
      </div>
    </div>
  )
}

/** A preview this client asks its own server for, when it may. */
function FetchedPreview({ url }: { url: string }) {
  const { fetchUrlPreview, previewDomains } = useMatrix()
  const { t } = useLingui()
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
  const listed = config !== null && previewListed(url, config.domains, previewDomains)
  // Fetched without anybody pressing: a listed domain, or an open room the
  // administrator set to preview by itself.
  const automatic = listed || (!encryptedRoom && config?.openRooms === 'automatic')
  const remembered = cache.get(url)
  // Shown again from memory instead of asking. Read while rendering, not
  // copied into state by an effect: a second bubble with the same link must
  // see it too.
  const fromMemory = !encryptedRoom && !automatic && !asked && remembered !== undefined
  const mayAsk = enabled === true && (automatic || asked)

  useEffect(() => {
    if (!mayAsk || cache.has(url)) return
    fetchUrlPreview(url).then((result) => {
      cache.set(url, { result, at: Date.now() })
      setPreview(result)
    })
  }, [url, fetchUrlPreview, mayAsk])

  const shown = remembered ? remembered.result : preview
  // When a remembered preview arrived, named for the translator.
  const loaded = fromMemory && remembered ? whenLoaded(remembered.at) : null
  const time = loaded?.time
  const dateTime = loaded?.dateTime

  if (enabled !== true) return null

  if (!automatic && !asked && !fromMemory) {
    return (
      <AskForPreview
        url={url}
        encryptedRoom={encryptedRoom}
        onAsk={() => {
          askedFor.add(askedKey)
          setAskedHere(true)
        }}
      />
    )
  }

  if (shown === 'loading') {
    return asked ? <p className="mt-2 text-xs text-gray-600"><Trans>Loading the preview…</Trans></p> : null
  }
  if (!shown?.title) {
    // Said only to somebody who asked; a link in an open room that has no
    // preview simply has none.
    return asked ? <p className="mt-2 text-xs text-gray-600"><Trans>There is no preview for this link.</Trans></p> : null
  }

  const domain = hostOf(url)

  return (
    <PreviewCard
      url={url}
      title={shown.title}
      description={shown.description}
      domain={domain}
      image={shown.imageUrl
        ? <AuthImg mxcUrl={shown.imageUrl} size={80} className="h-full w-full object-cover" alt="" />
        : null}
      note={fromMemory && remembered
        ? time !== undefined
          ? t`Loaded at ${time}. The site was not asked again.`
          : t`Loaded on ${dateTime}. The site was not asked again.`
        : null}
    />
  )
}

/**
 * When a remembered preview arrived, as briefly as is still true: the time
 * alone today, with the date on another day — a page left open overnight
 * keeps its memory. Which of the two is filled in picks the sentence, since
 * "at" and "on" are English grammar; the clock is written the way the
 * message times beside it are.
 */
function whenLoaded(at: number): { time?: string; dateTime?: string } {
  const when = new Date(at)
  return new Date().toDateString() === when.toDateString()
    ? { time: when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) }
    : { dateTime: when.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/**
 * What a link shows instead of a preview until somebody asks for one.
 *
 * Plain about the cost, because the cost is the point: the server visits the
 * page, so the site learns its link was shared here; and in an encrypted
 * room the server has to be told the link to do so.
 *
 * The second button answers the question for the whole domain, from now on
 * and on every device: it puts the domain on the person's list, and the
 * preview then loads like any listed one. Saying "always" in its name is the
 * warning that it is not about this one link.
 */
function AskForPreview({ url, encryptedRoom, onAsk }: { url: string; encryptedRoom: boolean; onAsk: () => void }) {
  const { addPreviewDomain } = useMatrix()
  const { t } = useLingui()
  const domain = hostOfLink(url)
  const host = hostOf(url)
  const [failed, setFailed] = useState<string | null>(null)

  function always() {
    if (!domain) return
    addPreviewDomain(domain).catch((err: unknown) =>
      setFailed(plainError(err, t`${domain} could not be added to your list. Try again.`)),
    )
  }

  return (
    <div className="mt-2 flex max-w-md flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-gray-300 px-3 py-2">
      <button
        type="button"
        onClick={onAsk}
        className="rounded-md px-2 py-1 text-xs font-semibold text-purple-700 ring-1 ring-purple-300 hover:bg-purple-50"
      >
        <Trans>Show a preview of {host}</Trans>
      </button>
      {domain && (
        <button
          type="button"
          onClick={always}
          className="rounded-md px-2 py-1 text-xs text-gray-700 ring-1 ring-gray-300 hover:bg-gray-100"
        >
          <Trans>Always show previews from {domain}</Trans>
        </button>
      )}
      <p className="text-xs text-gray-600">
        {encryptedRoom
          ? t`Your server fetches it, and sees the link to do so.`
          : t`Your server fetches it, so the site learns that its link was shared here.`}
      </p>
      {failed && (
        <p role="alert" className="w-full text-xs text-red-700">
          {failed}
        </p>
      )}
    </div>
  )
}
