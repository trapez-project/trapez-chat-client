import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import {
  PREVIEW_DOMAINS_EVENT,
  parsePreviewDomains,
  sameList,
  withDomain,
  withoutDomain,
} from '../matrix/previewDomains'
import '../types/accountData'

export interface PreviewDomainsControl {
  /** The person's own domains whose previews load without asking. */
  previewDomains: string[]
  /** Rejects when the account could not be written; the list is then as it was. */
  addPreviewDomain: (domain: string) => Promise<void>
  removePreviewDomain: (domain: string) => Promise<void>
}

/**
 * The personal list of preview domains, kept in step with the account.
 *
 * Unlike the display settings there is no copy in the browser: nothing needs
 * the list before there is a session, and a second place to keep it would be
 * a second place for it to be wrong. A change is shown at once and undone if
 * the account refuses it — unlike a text size, a domain somebody believes
 * they removed must not quietly stay on their other devices, so the panel
 * says so instead.
 */
export function usePreviewDomains(
  clientRef: RefObject<MatrixClient | null>,
  signedIn: boolean,
): PreviewDomainsControl {
  const [domains, setDomains] = useState<string[]>([])
  // The list as it stands, for a change made before React re-renders.
  const current = useRef<string[]>([])

  const adopt = useCallback((next: string[]) => {
    if (sameList(current.current, next)) return
    current.current = next
    setDomains(next)
  }, [])

  useEffect(() => {
    const client = clientRef.current
    if (!signedIn || !client) {
      adopt([])
      return
    }
    adopt(parsePreviewDomains(client.getAccountData(PREVIEW_DOMAINS_EVENT)?.getContent()))
    function onAccountData(event: MatrixEvent) {
      if (event.getType() === PREVIEW_DOMAINS_EVENT) adopt(parsePreviewDomains(event.getContent()))
    }
    client.on(ClientEvent.AccountData, onAccountData)
    return () => {
      client.off(ClientEvent.AccountData, onAccountData)
    }
  }, [clientRef, signedIn, adopt])

  const write = useCallback(
    async (change: (list: string[]) => string[]) => {
      const client = clientRef.current
      if (!client) return
      const before = current.current
      const next = change(before)
      if (sameList(before, next)) return
      adopt(next)
      try {
        // The whole list each time: account data replaces, it does not merge.
        await client.setAccountData(PREVIEW_DOMAINS_EVENT, { domains: next })
      } catch (err) {
        adopt(before)
        throw err
      }
    },
    [clientRef, adopt],
  )

  const addPreviewDomain = useCallback((domain: string) => write((list) => withDomain(list, domain)), [write])
  const removePreviewDomain = useCallback(
    (domain: string) => write((list) => withoutDomain(list, domain)),
    [write],
  )

  return { previewDomains: domains, addPreviewDomain, removePreviewDomain }
}
