import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { usePaletteActions } from '../palette/paletteContext'
import type { PaletteAction } from '../palette/paletteContext'

/**
 * What the conversation area shows while no conversation is open.
 *
 * Above all, the first screen after somebody's first sign-in: no channels, no
 * conversations, and a sentence that used to ask them to select one of the
 * nothing on the left. So it offers the few things a person starts with, each
 * as the button that does it.
 *
 * And the one they would never go looking for. Recovery costs nothing on the
 * first day and everything on the day a laptop is replaced, and nobody but the
 * person can set it up: an administrator holds no copy of the key, by design.
 * So while it is not set up, or this device is locked, it is offered here
 * with the reason, and leaves once it is done.
 *
 * Every button is an action the quick-access list (Ctrl+K) already has, run
 * the same way: this panel decides nothing about dialogs, and offers only
 * what is on offer at the moment.
 */
export default function Welcome() {
  const { recoveryState, cryptoProblem } = useMatrix()
  const actions = usePaletteActions()
  const { t } = useLingui()
  const find = (id: string) => actions.find((action) => action.id === id)

  const channels = find('join-or-create')
  const conversation = find('new-dm')
  const recovery = cryptoProblem ? undefined : find('recovery')

  return (
    <section
      aria-labelledby="welcome-title"
      className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-10 text-gray-700"
    >
      <h2 id="welcome-title" className="text-lg font-semibold text-gray-900">
        <Trans>Where would you like to start?</Trans>
      </h2>

      <ul className="mt-4 space-y-2">
        {channels && (
          <Step action={channels} label={t`Browse or create a channel`}>
            <Trans>Channels are where a team talks. Join one that is listed, or open a new one.</Trans>
          </Step>
        )}
        {conversation && (
          <Step action={conversation} label={t`New direct message`}>
            <Trans>A conversation with one person or a few. It is encrypted: only the people in it can read it.</Trans>
          </Step>
        )}
      </ul>

      {recovery && recoveryState === 'not-set-up' && (
        <ul className="mt-6 border-t border-gray-200 pt-4">
          <Step action={recovery} label={t`Set up recovery`}>
            <Trans>One key, shown once, that brings your encrypted messages to your next device. Until
            then they live only in this browser, and signing out takes them along.</Trans>
          </Step>
        </ul>
      )}
      {recovery && recoveryState === 'locked' && (
        <ul className="mt-6 border-t border-gray-200 pt-4">
          <Step action={recovery} label={t`Unlock this device`}>
            <Trans>This browser cannot read your encrypted messages yet. Your recovery key opens them.</Trans>
          </Step>
        </ul>
      )}

      <p className="mt-6 text-xs text-gray-600">
        <Trans>Everything else, from any screen: press Ctrl+K and type what you are looking for.</Trans>
      </p>
    </section>
  )
}

function Step({ action, label, children }: { action: PaletteAction; label: string; children: React.ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => action.run('')}
        // The description is part of the button's name on purpose: it is
        // what says why, and a screen reader moving by buttons hears it.
        className="w-full rounded-lg border border-gray-200 px-4 py-3 text-left transition-colors hover:border-purple-400 hover:bg-purple-50"
      >
        <span className="block text-sm font-semibold text-gray-900">{label}</span>
        <span className="mt-0.5 block text-xs text-gray-600">{children}</span>
      </button>
    </li>
  )
}
