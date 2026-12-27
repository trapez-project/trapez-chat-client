import { useCallback, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { ClientEvent } from 'matrix-js-sdk'
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import {
  DISPLAY_EVENT,
  MORE_CONTRAST,
  applyDisplay,
  browserStorage,
  deviceWantsMoreContrast,
  loadDisplay,
  parseDisplay,
  sameDisplay,
  saveDisplay,
  toContent,
  type DisplaySettings,
} from '../a11y/display'
import '../types/accountData'

export interface DisplayControl {
  display: DisplaySettings
  setDisplay: (change: Partial<DisplaySettings>) => void
  /** Whether this device asks for more contrast, which `device` follows. */
  deviceMoreContrast: boolean
}

/**
 * What this device says about contrast, kept current: somebody who switches
 * "Increase contrast" on in the phone's settings and comes back to the page
 * finds it already changed.
 */
function useDeviceMoreContrast(): boolean {
  const [more, setMore] = useState(deviceWantsMoreContrast)
  useEffect(() => {
    const query = globalThis.matchMedia?.(MORE_CONTRAST)
    if (!query) return
    const onChange = () => setMore(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return more
}

/**
 * The display settings, kept in step with the account.
 *
 * It starts from this browser's copy, which `main.tsx` has already drawn.
 * Once signed in it takes the account's value if there is one, and follows
 * it from then on: a change made on the phone shows on the laptop without a
 * reload. A change made here goes to both places.
 *
 * What the device asks for is not part of the settings and is never saved:
 * it only decides what `contrast: 'device'` draws, here and now.
 */
export function useDisplaySettings(
  clientRef: RefObject<MatrixClient | null>,
  signedIn: boolean,
): DisplayControl {
  const [display, setState] = useState<DisplaySettings>(() => loadDisplay(browserStorage()))
  const deviceMoreContrast = useDeviceMoreContrast()

  useEffect(() => {
    applyDisplay(document.documentElement, display, deviceMoreContrast)
  }, [display, deviceMoreContrast])

  useEffect(() => {
    saveDisplay(browserStorage(), display)
  }, [display])

  useEffect(() => {
    const client = clientRef.current
    if (!signedIn || !client) return
    function adopt(event: MatrixEvent | undefined) {
      if (!event) return
      const next = parseDisplay(event.getContent())
      setState((prev) => (sameDisplay(prev, next) ? prev : next))
    }
    // What the first sync brought, then whatever arrives after it.
    adopt(client.getAccountData(DISPLAY_EVENT))
    function onAccountData(event: MatrixEvent) {
      if (event.getType() === DISPLAY_EVENT) adopt(event)
    }
    client.on(ClientEvent.AccountData, onAccountData)
    return () => {
      client.off(ClientEvent.AccountData, onAccountData)
    }
  }, [clientRef, signedIn])

  const setDisplay = useCallback(
    (change: Partial<DisplaySettings>) => {
      const next = { ...display, ...change }
      setState(next)
      // Best effort. Offline, the setting still holds in this browser, and
      // the next change sends the whole of it again.
      clientRef.current?.setAccountData(DISPLAY_EVENT, toContent(next)).catch(() => {})
    },
    [clientRef, display],
  )

  return { display, setDisplay, deviceMoreContrast }
}
