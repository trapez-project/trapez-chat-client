import { useEffect, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import type { FormEvent } from 'react'
import type { HistoryChoice, HistoryOptions } from '../../types/matrix'
import { historyOptionText, inviteHistoryView, partialPastNote } from '../../matrix/inviteHistory'
import Dialog from '../../a11y/Dialog'
import { plainError } from '../../utils/plainError'

/**
 * Inviting somebody, and the question that comes with it.
 *
 * Which question depends on the channel, and `inviteHistoryView` decides
 * that: in an encrypted channel the keys to the past travel only if this
 * client sends them, so there is a real choice to make; anywhere else there
 * is only a fact to state. Asking a question whose answer changes nothing
 * would be worse than not asking.
 */
export default function InviteModal({ onClose, onInvite, loadHistoryOptions, initial = '' }: {
  onClose: () => void
  onInvite: (userInput: string, history?: HistoryChoice) => Promise<void>
  loadHistoryOptions: () => Promise<HistoryOptions | null>
  /** Who to invite, already filled in: what `/invite` was given. */
  initial?: string
}) {
  const { t } = useLingui()
  const [value, setValue] = useState(initial)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState('')
  const [options, setOptions] = useState<HistoryOptions | null>(null)
  const [choice, setChoice] = useState<HistoryChoice | null>(null)

  useEffect(() => {
    let cancelled = false
    void loadHistoryOptions().then(
      (loaded) => {
        if (cancelled) return
        setOptions(loaded)
        // Start on what the channel already does, so that inviting somebody
        // never quietly changes the rule for everybody who comes after.
        if (loaded) setChoice(loaded.choice)
      },
      () => {},
    )
    return () => { cancelled = true }
  }, [loadHistoryOptions])

  const view = inviteHistoryView(options)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const input = value.trim()
    if (!input || status === 'loading') return
    setStatus('loading')
    setErrorMsg('')
    try {
      // Only when there is something to decide, and only when it differs:
      // an invitation is not an occasion to rewrite a channel's rules.
      const asked =
        view?.kind === 'choice' && choice && choice !== view.choice ? choice : undefined
      await onInvite(input, asked)
      setStatus('ok')
      setValue('')
    } catch (err: unknown) {
      setErrorMsg(
        plainError(err, t`The invitation could not be sent.`, {
          words: {
            M_FORBIDDEN: t`You are not allowed to invite people to this channel.`,
            M_NOT_FOUND: t`There is no such person on that server.`,
          },
        }),
      )
      setStatus('error')
    }
  }

  return (
    <Dialog
      onClose={onClose}
      labelledBy="invite-title"
      panelClassName="w-96 max-w-[90vw] rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      <h2 id="invite-title" className="mb-1 text-sm font-semibold text-white">
        <Trans>Invite someone to this channel</Trans>
      </h2>
      <p className="mb-3 text-xs text-gray-400">
        <Trans>
          People on this server are added straight away. Someone on another server is asked first; write their
          address as @name:their.server.
        </Trans>
      </p>
      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          autoFocus
          value={value}
          onChange={(e) => { setValue(e.target.value); setStatus('idle') }}
          placeholder={t`alice  or  @alice:example.org`}
          aria-label={t`Who to invite`}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={status === 'loading'}
          className="w-full rounded-md bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
        />

        {view?.kind === 'statement' && (
          <p className="rounded-md bg-gray-700/50 px-3 py-2 text-xs text-gray-300">{view.text}</p>
        )}

        {view?.kind === 'choice' && choice && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-gray-300">
              <Trans>What may they read of this channel?</Trans>
            </legend>
            {(['everything', 'from-join'] as const).map((option) => (
              <label
                key={option}
                className="flex cursor-pointer gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-gray-700/50"
              >
                <input
                  type="radio"
                  name="history"
                  value={option}
                  checked={choice === option}
                  onChange={() => setChoice(option)}
                  disabled={status === 'loading'}
                  className="mt-0.5 accent-purple-500"
                />
                <span>
                  <span className="block font-medium text-gray-200">
                    {historyOptionText(option).label}
                  </span>
                  <span className="block text-gray-400">{historyOptionText(option).hint}</span>
                </span>
              </label>
            ))}
            {view.partialPast && (
              <p className="px-2 text-xs text-gray-400">{partialPastNote()}</p>
            )}
          </fieldset>
        )}

        {status === 'ok' && <p className="text-xs text-green-400"><Trans>Invitation sent!</Trans></p>}
        {status === 'error' && <p className="text-xs text-red-400">{errorMsg}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors">
            <Trans>Close</Trans>
          </button>
          <button
            type="submit"
            disabled={!value.trim() || status === 'loading'}
            className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
          >
            {status === 'loading' ? <Trans>Sending…</Trans> : <Trans>Send invite</Trans>}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
