import { FormEvent, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import Dialog from '../../a11y/Dialog'
import { plainError } from '../../utils/plainError'

/**
 * Turning a group conversation into a named channel.
 */
export default function ConvertGroupDmModal({ roomName, onClose, onConvert }: {
  roomName: string
  onClose: () => void
  onConvert: (name: string) => Promise<void>
}) {
  const { t } = useLingui()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = value.trim()
    if (!name || loading) return
    setError('')
    setLoading(true)
    try {
      await onConvert(name)
      onClose()
    } catch (err: unknown) {
      setError(
        plainError(err, t`The conversation could not be turned into a channel.`, {
          words: { M_FORBIDDEN: t`You are not allowed to change this conversation.` },
        }),
      )
      setLoading(false)
    }
  }

  return (
    <Dialog
      onClose={onClose}
      labelledBy="convert-dm-title"
      panelClassName="w-80 rounded-xl bg-gray-800 p-5 shadow-2xl ring-1 ring-gray-700"
    >
      <h2 id="convert-dm-title" className="mb-1 text-sm font-semibold text-white"><Trans>Convert to a named channel</Trans></h2>
      <p className="mb-3 text-xs text-gray-400">
        <Trans>
          Give this group conversation (<span className="text-gray-300">{roomName}</span>) a permanent name. It will
          move to your channels list.
        </Trans>
      </p>
      <form onSubmit={handleSubmit} className="space-y-3">
        <label htmlFor="convert-dm-name" className="block text-xs font-medium text-gray-300">
          <Trans>Channel name</Trans>
        </label>
        <div className="flex items-center rounded-md bg-gray-700 px-3 ring-1 ring-gray-600 focus-within:ring-purple-500">
          <span aria-hidden="true" className="mr-1 text-sm text-gray-300">#</span>
          <input
            id="convert-dm-name"
            autoFocus
            value={value}
            onChange={(e) => { setValue(e.target.value); setError('') }}
            placeholder={t`channel-name`}
            disabled={loading}
            className="flex-1 bg-transparent py-2 text-sm text-white placeholder-gray-300 outline-hidden disabled:opacity-50"
          />
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors">
            <Trans>Cancel</Trans>
          </button>
          <button
            type="submit"
            disabled={!value.trim() || loading}
            className="rounded-md bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
          >
            {loading ? <Trans>Converting…</Trans> : <Trans>Create channel</Trans>}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
