import { Trans, useLingui } from '@lingui/react/macro'
import { BUILD, builtAtDate, shortRevision, type BuildInfo } from '../../utils/build'

/**
 * The foot of the sidebar: which commit this is, and when it was built.
 *
 * Small and quiet, but there on every screen once signed in, because the
 * question it answers ("do I have the fix?") comes up when somebody is
 * testing and not when they are looking for a settings page. The time is in
 * this device's own time zone: it is read against the clock on the wall.
 */
export default function BuildLine({ build = BUILD }: { build?: BuildInfo }) {
  const { i18n, t } = useLingui()
  const revision = shortRevision(build.revision)
  const date = builtAtDate(build.builtAt)
  const when = date
    ? i18n.date(date, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null
  // The full commit and the full time, for whoever needs more than the line.
  const commit = build.revision
  const fullTime = date ? i18n.date(date, { dateStyle: 'full', timeStyle: 'long' }) : null
  const detail = [
    revision ? t`Commit ${commit}` : null,
    fullTime ? t`Built ${fullTime}` : null,
  ].filter(Boolean).join('\n')

  if (!revision && !when) return null

  return (
    <p className="shrink-0 select-text border-t border-gray-700/60 px-3 py-1.5 text-xs text-gray-400"
       title={detail}>
      {revision && when && <Trans>Version {revision} · {when}</Trans>}
      {revision && !when && <Trans>Version {revision}</Trans>}
      {!revision && when && <Trans>Built {when}</Trans>}
    </p>
  )
}
