import { t } from '@lingui/core/macro'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createRinger, primeAudioOnGesture, type Ringer } from '../utils/ringer'

/**
 * Making an incoming call noticeable when nobody is looking at the window.
 *
 * The call bar has always appeared. On two real devices that turned out to be
 * all that happened: no sound, nothing in the system's own notifications, and
 * so a call that rang for a minute in a tab behind three others and was never
 * seen. This hook is the other two thirds of the word "ringing".
 *
 * Both outputs are best-effort by nature. A browser will not make a sound
 * before somebody has clicked something, and it will not raise a notification
 * without permission — iOS Safari does not offer them to a page at all. So
 * neither is allowed to be the only signal: the bar stays, and this is what
 * is added to it where the browser permits.
 */

/** What there is to announce, or `null` when nothing is ringing. */
export interface IncomingCallAlert {
  /** Distinguishes one ring from the next, so a second call rings again. */
  key: string
  callerName: string
  roomName: string
  /** `true` for a video call: only the wording changes. */
  video: boolean
  /**
   * `true` when the call comes from a conversation between just the two of
   * you. Its name is the caller's own, so "Call in Anna" would say nothing.
   */
  direct?: boolean
}

interface Options {
  /** Swapped out in tests. */
  makeRinger?: () => Ringer
  /** Swapped out in tests; `null` where the browser offers none. */
  notify?: (title: string, body: string) => (() => void) | void
  /** Swapped out in tests. Returns the function that stops listening. */
  primeAudio?: () => () => void
}

/**
 * What the notification says. Kept here so a test can pin the wording.
 *
 * In the language of the page when the call rings: a notification is drawn by
 * the system and cannot change its words afterwards.
 */
export function alertText(alert: IncomingCallAlert): { title: string; body: string } {
  const name = alert.callerName
  const roomName = alert.roomName
  const body = alert.direct
    ? alert.video
      ? t`A video call for you`
      : t`A call for you`
    : alert.video
      ? t`Video call in ${roomName}`
      : t`Call in ${roomName}`
  return { title: t`${name} is calling`, body }
}

function defaultNotify(title: string, body: string): (() => void) | void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  try {
    const notification = new Notification(title, {
      body,
      // One at a time: a call that rings twice should replace its own
      // notification, not leave a trail of them behind.
      tag: 'trapez-incoming-call',
      // A call is worth interrupting for, unlike a message.
      requireInteraction: true,
    })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
    return () => notification.close()
  } catch {
    // Some browsers refuse to construct one outside a service worker.
    return
  }
}

/** What the call bar needs to know about the ring. */
export interface IncomingCallAlertState {
  /**
   * The ring is sounding, but the browser is holding its sound back until
   * somebody touches the page. Worth one line on the bar: without it, a
   * silent phone and a phone that cannot ring look exactly alike.
   */
  soundNeedsTap: boolean
}

export function useIncomingCallAlert(
  alert: IncomingCallAlert | null,
  {
    makeRinger = createRinger,
    notify = defaultNotify,
    primeAudio = () => primeAudioOnGesture(),
  }: Options = {},
): IncomingCallAlertState {
  // One ringer for the life of the client, so that re-rendering while a call
  // rings does not start a second ring over the first. Making one asks the
  // browser for nothing; only `start` does.
  const [ringer] = useState<Ringer>(makeRinger)
  // Read the way React reads anything that changes outside it: the browser
  // decides when sound is let out, and the bar has to follow its answer.
  const sound = useSyncExternalStore(ringer.subscribe, () => ringer.sound)
  const key = alert?.key ?? null

  useEffect(() => {
    if (alert === null) return
    ringer.start()
    const { title, body } = alertText(alert)
    const close = notify(title, body)
    return () => {
      ringer.stop()
      if (typeof close === 'function') close()
    }
    // `key` and not `alert`: the object is rebuilt on every render, and
    // depending on it would stop and restart the ring several times a second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Listening from the moment there is a client, not from the moment a call
  // arrives: on an iPhone the sound has to be let out while somebody is
  // touching the page, and nobody is touching it when a call comes in. Each
  // tap until then is a chance to have the sound ready. See `sharedAudio`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => primeAudio(), [])

  // The last ring has to be released when the client goes away, which the
  // effect above does not cover: it cleans up on a change of call, and the
  // final change is to nothing at all.
  useEffect(() => () => ringer.stop(), [ringer])

  return { soundNeedsTap: sound === 'needs-tap' }
}
