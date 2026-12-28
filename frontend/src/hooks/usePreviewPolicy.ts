import { useEffect, useState } from 'react'
import { getAppConfig, type AppConfig } from '../appConfig'
import { previewListed } from '../matrix/previewDomains'
import { useCurrentRoom } from './useCurrentRoom'
import { useMatrix } from './useMatrix'

/**
 * Whether a link in the room on screen may be previewed, and whether it needs
 * somebody to ask first.
 *
 * One rule for both ends of a message: the link under a message asks before
 * this server fetches it, and so does the link in the message box before it
 * is sent with a preview. The reasons are the same — the site learns its link
 * was shared, a one-time link gets used up, an encrypted room's server is
 * told a link out of a conversation it cannot read — so the answer is too.
 *
 * `enabled` is `null` until the configuration has been read.
 */
export function usePreviewPolicy(url: string | undefined) {
  const { previewDomains } = useMatrix()
  const room = useCurrentRoom()
  const encryptedRoom = room?.encrypted === true
  const [config, setConfig] = useState<AppConfig['urlPreview'] | null>(null)

  useEffect(() => {
    getAppConfig().then((cfg) => setConfig(cfg.urlPreview))
  }, [])

  const listed = config !== null && url !== undefined && previewListed(url, config.domains, previewDomains)
  return {
    room,
    encryptedRoom,
    enabled: config?.enabled ?? null,
    /** Fetched without anybody pressing: a listed domain, or an open room set to. */
    automatic: listed || (!encryptedRoom && config?.openRooms === 'automatic'),
  }
}
