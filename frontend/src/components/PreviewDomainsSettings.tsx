import { useId, useState, type FormEvent } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { normaliseDomain } from '../matrix/previewDomains'
import { plainError } from '../utils/plainError'

/**
 * The domains whose link previews load without asking, in every room: the
 * person's own list, which they can change, and the administrator's, which
 * they can only see.
 *
 * Shown so that nobody has to guess why some links preview by themselves —
 * and so that a domain somebody added with one press under a link can be
 * taken off again. The costs are said where the choice is made: the server
 * visits each page, so the site learns its link was shared here; in an
 * encrypted room the server is told the link to do so; and the list itself
 * is kept where the server can read it.
 *
 * When the administrator made open rooms preview by themselves, that is said
 * here too, for the same reason the administrator's list is shown: a person
 * should be able to find out what was decided for them.
 */
export default function PreviewDomainsSettings({
  adminDomains,
  openRoomsAutomatic = false,
}: {
  adminDomains: readonly string[]
  openRoomsAutomatic?: boolean
}) {
  const { t } = useLingui()
  const { previewDomains, addPreviewDomain, removePreviewDomain } = useMatrix()
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const ids = useId()

  async function add(event: FormEvent) {
    event.preventDefault()
    const domain = normaliseDomain(draft)
    if (!domain) {
      setProblem(t`That is not a domain. Write it like example.com.`)
      return
    }
    try {
      await addPreviewDomain(domain)
      setDraft('')
      setProblem(null)
    } catch (err) {
      setProblem(plainError(err, t`The list could not be saved. Try again.`))
    }
  }

  async function remove(domain: string) {
    try {
      await removePreviewDomain(domain)
      setProblem(null)
    } catch (err) {
      setProblem(plainError(err, t`${domain} could not be removed. Try again.`))
    }
  }

  return (
    <section aria-labelledby={`${ids}-title`} className="py-3">
      <h3 id={`${ids}-title`} className="text-sm font-medium text-white">
        <Trans>Link previews</Trans>
      </h3>
      {/* What happens to every other link comes first. "Previews on" in the
          configuration reads as "previews appear", and a channel full of
          buttons then looks broken unless something says that it is meant. */}
      {openRoomsAutomatic ? (
        <p className="mt-0.5 text-xs text-gray-300">
          <Trans>
            In an encrypted conversation a link shows a button first, and its preview is fetched only when
            somebody presses it. In conversations that are not encrypted, every link shows its preview
            without asking. Your administrator has set it so.
          </Trans>
        </p>
      ) : (
        <p className="mt-0.5 text-xs text-gray-300">
          <Trans>A link shows a button first, and its preview is fetched only when somebody presses it.</Trans>
        </p>
      )}
      <p className="mt-1 text-xs text-gray-300">
        <Trans>
          The same goes for a link you write: under the message box you can add its preview, and it is
          then sent inside your message. Your server fetches it once, and nobody else&apos;s server visits
          the page. A preview that came inside somebody&apos;s message says who sent it.
        </Trans>
      </p>
      <p className="mt-1 text-xs text-gray-300">
        <Trans>
          Links to the domains below, and to anything under them, show their preview in every conversation
          without asking. Your server fetches each one, so the site learns that its link was shared here.
          In an encrypted conversation your server also sees the link.
        </Trans>
      </p>

      {previewDomains.length === 0 ? (
        <p className="mt-2 text-xs text-gray-300">
          <Trans>Your list is empty. Add a domain here, or press <em>Always show previews</em> under a link.</Trans>
        </p>
      ) : (
        <ul aria-label={t`Your domains`} className="mt-2 space-y-1">
          {previewDomains.map((domain) => (
            <li key={domain} className="flex items-center gap-2 rounded-md bg-gray-700 px-2 py-1">
              <span className="min-w-0 flex-1 truncate text-sm text-white">{domain}</span>
              <button
                type="button"
                aria-label={t`Remove ${domain}`}
                onClick={() => void remove(domain)}
                className="rounded-sm px-2 py-0.5 text-xs text-gray-200 transition-colors hover:bg-gray-600 hover:text-white"
              >
                <Trans>Remove</Trans>
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={(e) => void add(e)} className="mt-2 flex gap-2">
        <label htmlFor={`${ids}-new`} className="sr-only">
          <Trans>Domain to add</Trans>
        </label>
        <input
          id={`${ids}-new`}
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="example.com"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${ids}-problem` : undefined}
          className="min-w-0 flex-1 rounded-md bg-gray-700 px-2 py-1 text-sm text-white ring-1 ring-gray-600 placeholder:text-gray-300"
        />
        <button
          type="submit"
          className="rounded-md bg-purple-600 px-3 py-1 text-sm font-medium text-white transition-colors hover:bg-purple-500"
        >
          <Trans>Add</Trans>
        </button>
      </form>
      {problem && (
        <p id={`${ids}-problem`} role="alert" className="mt-1 text-xs text-red-300">
          {problem}
        </p>
      )}
      <p className="mt-2 text-xs text-gray-300">
        <Trans>
          Kept in your account, so it applies on every device you sign in on. Whoever runs the server
          can read it.
        </Trans>
      </p>

      {adminDomains.length > 0 && (
        <div className="mt-3">
          <p id={`${ids}-admin`} className="text-xs font-medium text-gray-200">
            <Trans>Set by your administrator, for everybody here</Trans>
          </p>
          <ul aria-labelledby={`${ids}-admin`} className="mt-1 flex flex-wrap gap-1">
            {adminDomains.map((domain) => (
              <li key={domain} className="rounded-sm bg-gray-700 px-2 py-0.5 text-xs text-gray-100">
                {domain}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
