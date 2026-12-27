/**
 * Which build of Trapez this is: the commit it was built from, and when.
 *
 * Shown at the foot of the sidebar, so that "is the fix live?" has an answer
 * on the screen in front of the person testing it, and one they can read out
 * to whoever rolled it out. Stamped in by `vite.config.ts`; see there for
 * where the commit comes from.
 */
export interface BuildInfo {
  /**
   * The commit, as git names it, with `-dirty` after it when the checkout it
   * was built from had changes of its own. `unknown` when the build was not
   * told and could not ask git, which is the honest answer for an image
   * built by hand.
   */
  revision: string
  /** When the bundle was built, as an ISO timestamp. Empty when unknown. */
  builtAt: string
}

declare const __TRAPEZ_BUILD__: BuildInfo | undefined

/** This build. The tests run unbuilt, and get the answer for "not told". */
export const BUILD: BuildInfo =
  typeof __TRAPEZ_BUILD__ === 'undefined' ? { revision: 'unknown', builtAt: '' } : __TRAPEZ_BUILD__

const COMMIT = /^([0-9a-f]{7,40})(-dirty)?$/

/**
 * The commit as people write it: seven characters, the way GitHub and
 * `git log --oneline` show it, keeping `-dirty`. Null when there is no commit
 * to show.
 */
export function shortRevision(revision: string): string | null {
  const match = COMMIT.exec(revision.trim().toLowerCase())
  if (!match) return null
  return match[1].slice(0, 7) + (match[2] ?? '')
}

/** The build time as a date, or null when it is not known. */
export function builtAtDate(builtAt: string): Date | null {
  if (!builtAt) return null
  const date = new Date(builtAt)
  return Number.isNaN(date.getTime()) ? null : date
}
