import { useCallback, useEffect, useRef, useState } from 'react'
import { getAppConfig } from '../appConfig'
import { RUNNING_BUILD, buildKey, buildOf, compareBuilds, type Build } from '../utils/newVersion'

/** How often an open, visible tab looks. One small request each time. */
const CHECK_EVERY_MS = 5 * 60_000

/** Coming back to a tab twice in a row does not need two looks. */
const AT_MOST_EVERY_MS = 30_000

export interface NewVersion {
  /** The server has a different build than this tab, and nobody said "later" to it. */
  available: boolean
  /** A reload would sign this person out: the session worker changes, and the session is in its memory only. */
  reloadSignsOut: boolean
  /** Not now. Comes back for the next build, not for this one. */
  later: () => void
}

interface Options {
  /** The build in this tab. Tests hand one in; the app uses the one it was loaded with. */
  running?: Build | null
}

/**
 * Looks, now and then, whether the server has a newer Trapez than this tab.
 *
 * When to look: when somebody comes back to the tab, which is when an old
 * version is most likely and a notice most likely to be read; every few
 * minutes while it is in front of them; and at once when loading a part of
 * the code fails, because a tab that old asks for files the server no longer
 * has. Never at the start: the page was just loaded.
 *
 * It only ever tells. Reloading is the person's decision — there may be a
 * half-written message, or a call.
 */
export function useNewVersion({ running = RUNNING_BUILD }: Options = {}): NewVersion {
  const [servedKey, setServedKey] = useState<string | null>(null)
  const [laterKey, setLaterKey] = useState<string | null>(null)
  const [sessionWorkerChanged, setSessionWorkerChanged] = useState(false)
  const [keepSignedIn, setKeepSignedIn] = useState(false)
  const lastLook = useRef(0)

  useEffect(() => {
    let cancelled = false
    void getAppConfig().then((config) => {
      if (!cancelled) setKeepSignedIn(config.session.keepSignedIn)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!running) return
    let cancelled = false

    const look = async (force = false) => {
      const now = Date.now()
      if (!force && now - lastLook.current < AT_MOST_EVERY_MS) return
      lastLook.current = now
      try {
        // `no-store`: the one request here that must not be answered from
        // a cache, or it would only ever find the version already running.
        const response = await fetch('/index.html', { cache: 'no-store' })
        if (!response.ok) return
        const served = buildOf(new DOMParser().parseFromString(await response.text(), 'text/html'))
        if (cancelled) return
        const difference = compareBuilds(running, served)
        if (!difference.newer) return
        setServedKey(buildKey(served))
        setSessionWorkerChanged(difference.sessionWorkerChanged)
      } catch {
        // Offline, or the server is being updated right now. The next look
        // will do.
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') void look()
    }
    const onFailedLoad = () => void look(true)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void look()
    }, CHECK_EVERY_MS)

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    // What the bundler announces when loading a part of the code failed.
    window.addEventListener('vite:preloadError', onFailedLoad)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      window.removeEventListener('vite:preloadError', onFailedLoad)
    }
  }, [running])

  const later = useCallback(() => setLaterKey(servedKey), [servedKey])

  const available = servedKey !== null && servedKey !== laterKey
  return { available, reloadSignsOut: available && sessionWorkerChanged && !keepSignedIn, later }
}
