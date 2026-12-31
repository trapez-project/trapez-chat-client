import { useEffect, useId, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'

/**
 * Desktop notifications for the whole account: every message, only mentions,
 * or none. A section of the profile dialog.
 *
 * It used to be a panel behind a bell at the top of the channel list, which
 * also carried a switch muting whichever channel was open. That switch was
 * not found in testing, and the link to the open channel surprised the person
 * who did find it, so the two were taken apart: muting is the bell beside a
 * conversation's name (`ChannelBell`), and what is left here is about the
 * account rather than any one conversation.
 *
 * **Why the browser is only asked here.** A permission prompt that appears on
 * page load, before anybody has said they want notifications, is the reason
 * browsers now bury the feature: the answer to a question nobody asked is
 * "block", and it is permanent. So the request is made from this section,
 * after somebody has pressed a button that says what it will do.
 *
 * Nothing registers a push gateway. The notification is raised by this tab
 * from the sync it is already running — `doc/admin-configuration.md` promises
 * that Trapez contacts no external service, and that promise is not worth
 * spending on a convenience.
 */
export default function NotificationSettings({ autoFocus = false }: {
  /** Put the focus on the first button, for quick access arriving here. */
  autoFocus?: boolean
}) {
  const {
    notificationPermission,
    notificationMode,
    enableNotifications,
    disableNotifications,
  } = useMatrix()
  const { t } = useLingui()
  const titleId = useId()

  const [refused, setRefused] = useState(false)
  const on = notificationMode !== 'none'

  // Each choice swaps the buttons for the ones that fit the new state, and
  // the one that was pressed goes with them. Left alone, the focus would fall
  // to the page behind the dialog; it goes to the first of the new buttons.
  const sectionRef = useRef<HTMLElement>(null)
  const chose = useRef(false)
  useEffect(() => {
    if (!chose.current) return
    chose.current = false
    const section = sectionRef.current
    if (section && !section.contains(document.activeElement)) {
      section.querySelector('button')?.focus()
    }
  }, [notificationMode])

  async function turnOn(mode: 'all' | 'mentions') {
    chose.current = true
    const answer = await enableNotifications(mode)
    setRefused(answer !== 'granted')
    // Refused, nothing changed and the buttons stayed where they were.
    if (answer !== 'granted') chose.current = false
  }

  function turnOff() {
    chose.current = true
    disableNotifications()
  }

  return (
    <section ref={sectionRef} aria-labelledby={titleId}>
      <h3 id={titleId} className="mb-2 text-sm font-semibold text-white">
        <Trans>Desktop notifications</Trans>
      </h3>

      {notificationPermission === 'unsupported' ? (
        <p className="text-xs text-gray-200">
          <Trans>This browser cannot show desktop notifications.</Trans>
        </p>
      ) : (
        <>
          {!on && (
            <div className="space-y-2">
              <p className="text-xs text-gray-200">
                <Trans>
                  Trapez will ask the browser for permission when you choose one of
                  these. Nothing is sent anywhere: the notification comes from this
                  tab.
                </Trans>
              </p>
              <button
                type="button"
                autoFocus={autoFocus}
                onClick={() => turnOn('all')}
                className="w-full rounded-md bg-purple-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-500"
              >
                <Trans>Notify me about every message</Trans>
              </button>
              <button
                type="button"
                onClick={() => turnOn('mentions')}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 transition-colors hover:bg-gray-600"
              >
                <Trans>Only when I am mentioned</Trans>
              </button>
            </div>
          )}

          {on && (
            <div className="space-y-2">
              <p className="text-xs text-gray-200">
                {notificationMode === 'all'
                  ? t`You are notified about every message.`
                  : t`You are notified only when somebody mentions you.`}
              </p>
              <button
                type="button"
                autoFocus={autoFocus}
                onClick={() => turnOn(notificationMode === 'all' ? 'mentions' : 'all')}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 transition-colors hover:bg-gray-600"
              >
                {notificationMode === 'all'
                  ? t`Only when I am mentioned`
                  : t`Notify me about every message`}
              </button>
              <button
                type="button"
                onClick={turnOff}
                className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 transition-colors hover:bg-gray-600"
              >
                <Trans>Turn notifications off</Trans>
              </button>
            </div>
          )}

          {refused && notificationPermission === 'denied' && (
            <p className="mt-2 text-xs text-red-300">
              <Trans>
                The browser is blocking notifications for this site. Allow them in the
                address bar, then try again.
              </Trans>
            </p>
          )}
        </>
      )}

      {/* Where the switch that used to be here went. Muting was looked for
          among the notifications, so this is where the way to it is told. */}
      <p className="mt-3 text-xs text-gray-300">
        <Trans>
          To mute a single channel or conversation, use the bell beside its name at
          the top of the conversation. Muting is kept in your account, so it holds
          on every device you sign in from.
        </Trans>
      </p>
    </section>
  )
}
