import { useCallback, useEffect, useImperativeHandle, useState, type Ref } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { usePreviewPolicy } from '../hooks/usePreviewPolicy'
import { firstLinkIn } from '../utils/links'
import type { OutgoingPreview } from '../matrix/messages'
import type { UrlPreviewResult } from '../types/matrix'
import AuthImg from './AuthImg'
import PreviewCard from './PreviewCard'

type Choice = { url: string; state: 'asked' | 'removed' }

/**
 * The preview of the link being written, before the message goes.
 *
 * Fetched by the sender's server, once, and sent inside the message: the
 * people reading it then need nobody's server to visit the page, and in an
 * encrypted room the preview is encrypted with the rest. Whether it is
 * fetched by itself or only when the sender presses for it follows the same
 * rule as the link under a message (see `usePreviewPolicy`), and for the same
 * reasons: the site learns its link was shared, a one-time link is used up,
 * and an encrypted room's server is told the link.
 *
 * `outgoing` is what goes with the message: this preview, or — if the sender
 * removed it — the word that there should be none. Nothing chosen sends
 * nothing, and the readers may still ask for one themselves.
 */
function useComposerPreview(text: string) {
  const { fetchUrlPreview } = useMatrix()
  const url = firstLinkIn(text)
  const { enabled, automatic, encryptedRoom } = usePreviewPolicy(url)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [fetched, setFetched] = useState<{ url: string; result: UrlPreviewResult | null } | null>(null)

  const reset = useCallback(() => setChoice(null), [])
  const chosen = choice && choice.url === url ? choice.state : null
  const wanted = url !== undefined && enabled === true && chosen !== 'removed' && (automatic || chosen === 'asked')
  const fetchedUrl = fetched?.url

  useEffect(() => {
    if (!wanted || !url || fetchedUrl === url) return
    let cancelled = false
    // Fetched by itself only once the link has stopped changing: a link
    // being typed is a new link with every letter, and each would be a visit.
    const timer = setTimeout(() => {
      fetchUrlPreview(url).then((result) => {
        if (!cancelled) setFetched({ url, result })
      })
    }, chosen === 'asked' ? 0 : 800)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [wanted, url, fetchedUrl, chosen, fetchUrlPreview])

  const result = fetched && fetched.url === url ? fetched.result : undefined
  const state: 'none' | 'offer' | 'loading' | 'ready' | 'nothing' | 'removed' =
    !url || enabled !== true ? 'none'
      : chosen === 'removed' ? 'removed'
        : !wanted ? 'offer'
          : result === undefined ? 'loading'
            : result?.title ? 'ready' : 'nothing'

  let outgoing: OutgoingPreview | undefined
  if (url && state === 'removed') outgoing = { url, removed: true }
  else if (url && state === 'ready' && result) outgoing = { url, result }

  return {
    url,
    state,
    result,
    encryptedRoom,
    outgoing,
    ask: () => { if (url) setChoice({ url, state: 'asked' }) },
    remove: () => { if (url) setChoice({ url, state: 'removed' }) },
    reset,
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/** What the message box asks of the preview when it sends. */
export interface ComposerPreviewHandle {
  /** What goes with the message, if anything was chosen. */
  outgoing: OutgoingPreview | undefined
  /** After sending: the next message starts with nothing chosen. */
  reset: () => void
}

/**
 * What the message box shows of it, under the text — and, through `handle`,
 * what it sends. A component of its own so that the message box itself can
 * still be rendered without the rest of the application behind it.
 */
export default function ComposerPreview({ text, handle }: { text: string; handle: Ref<ComposerPreviewHandle> }) {
  const { t } = useLingui()
  const preview = useComposerPreview(text)
  const { url, state, result, encryptedRoom, outgoing, reset } = preview
  useImperativeHandle(handle, () => ({ outgoing, reset }), [outgoing, reset])
  if (state === 'none' || !url) return null
  const host = hostOf(url)

  if (state === 'offer') {
    return (
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 px-1 text-xs text-gray-600">
        <button
          type="button"
          onClick={preview.ask}
          className="rounded-md border border-gray-300 bg-white px-2 py-1 font-medium text-gray-800 hover:bg-gray-100"
        >
          {t`Add a preview of ${host}`}
        </button>
        <span>
          {encryptedRoom
            ? <Trans>Your server fetches it once, and sees the link to do so. It is encrypted with the message.</Trans>
            : <Trans>Your server fetches it once, and it goes along with the message.</Trans>}
        </span>
      </div>
    )
  }

  if (state === 'removed') {
    return (
      <p className="mt-2 px-1 text-xs text-gray-600">
        <Trans>The message goes without a preview.</Trans>{' '}
        <button type="button" onClick={preview.ask} className="font-medium text-purple-700 underline hover:text-purple-600">
          <Trans>Add it again</Trans>
        </button>
      </p>
    )
  }

  if (state === 'loading') {
    return <p className="mt-2 px-1 text-xs text-gray-600"><Trans>Loading the preview…</Trans></p>
  }

  if (state === 'nothing' || !result?.title) {
    return <p className="mt-2 px-1 text-xs text-gray-600"><Trans>There is no preview for this link.</Trans></p>
  }

  return (
    <div className="flex items-start gap-1">
      <PreviewCard
        url={url}
        title={result.title}
        description={result.description}
        domain={host}
        image={result.imageUrl
          ? <AuthImg mxcUrl={result.imageUrl} size={80} className="h-full w-full object-cover" alt="" />
          : null}
        note={t`Goes along with the message.`}
      />
      <button
        type="button"
        onClick={preview.remove}
        aria-label={t`Remove the preview`}
        title={t`Remove the preview`}
        className="mt-2 shrink-0 rounded-md p-1 text-gray-500 hover:bg-gray-200 hover:text-gray-800"
      >
        <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}
