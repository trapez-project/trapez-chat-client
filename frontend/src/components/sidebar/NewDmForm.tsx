import { FormEvent, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { plainError } from '../../utils/plainError'

/**
 * The inline form that starts a conversation.
 *
 * Several names separated by commas make it a group conversation, and the form
 * says so before anything is created.
 */
export default function NewDmForm({ onClose, onCreate, onCreateGroup }: {
  onClose: () => void
  onCreate: (input: string) => Promise<void>
  onCreateGroup: (inputs: string[]) => Promise<void>
}) {
  const { t } = useLingui()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const names = value.split(',').map((s) => s.trim()).filter(Boolean)
  const isGroup = names.length > 1
  const count = names.length

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!names.length || loading) return
    setError('')
    setLoading(true)
    try {
      if (isGroup) {
        await onCreateGroup(names)
      } else {
        await onCreate(names[0])
      }
      onClose()
    } catch (err: unknown) {
      setError(
        plainError(err, t`The conversation could not be started.`, {
          words: { M_NOT_FOUND: t`There is no such person on that server.` },
        }),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-3 my-1">
      <form onSubmit={handleSubmit} className="flex gap-1">
        <label htmlFor="new-dm-who" className="sr-only">
          <Trans>Who to message — several names, separated by commas, start a group</Trans>
        </label>
        <input
          id="new-dm-who"
          autoFocus
          value={value}
          onChange={(e) => { setValue(e.target.value); setError('') }}
          onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
          placeholder={t`alice  or  alice, karl`}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={loading}
          className="min-w-0 flex-1 rounded-sm bg-gray-700 px-2 py-1 text-xs text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!names.length || loading}
          // Without this the button is announced as "right arrow": text content
          // wins over `title`, and an arrow glyph says nothing about what the
          // button does.
          aria-label={isGroup ? t`Start group conversation` : t`Start conversation`}
          // 24px tall and wide, the minimum of WCAG 2.5.8.
          className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-sm bg-purple-600 px-2 text-xs text-white hover:bg-purple-500 disabled:opacity-40 transition-colors"
        >
          {loading ? '…' : '→'}
        </button>
      </form>
      {isGroup && !error && (
        <p className="mt-1 text-xs text-gray-400"><Trans>Group conversation with {count} people</Trans></p>
      )}
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  )
}
