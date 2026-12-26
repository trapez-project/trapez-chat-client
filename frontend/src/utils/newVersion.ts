/**
 * Telling a tab that is running an old version of Trapez.
 *
 * A tab can stay open for days, and the code in it stays the code it was
 * loaded with, however many times Trapez has been updated since. Found on
 * the test instance more than once: a fix was live, and the tab in front of
 * the person testing it did not have it.
 *
 * What a build consists of is written in its `index.html`: the hashed files
 * under `/assets/` that the page loads, whose names change whenever their
 * content does, and the version of the session worker it expects (a meta tag
 * the build adds; see `vite.config.ts`). So the comparison is between the
 * `index.html` this page was loaded from and the one the server has now.
 * Nothing has to be stamped into the build, and nothing has to be kept in
 * step by hand.
 */

/** What a page was built from. */
export interface Build {
  /** The hashed files it loads, sorted, each once. */
  assets: string[]
  /** The session worker it was built with, or null if the page does not say. */
  sessionWorker: string | null
}

/** How the build on the server differs from the one in this tab. */
export interface Difference {
  /** The server has a different build. */
  newer: boolean
  /**
   * The difference includes the session worker. In the default mode the
   * session lives only in that worker's memory, so a reload that brings a
   * new one signs the person out. Worth saying before they press the button.
   */
  sessionWorkerChanged: boolean
}

const SAME: Difference = { newer: false, sessionWorkerChanged: false }

/** Reads a build out of a document, the running one or one fetched and parsed. */
export function buildOf(doc: Document): Build {
  const assets = new Set<string>()
  doc
    .querySelectorAll('script[src], link[rel="stylesheet"][href], link[rel="modulepreload"][href]')
    .forEach((element) => {
      const reference = element.getAttribute('src') ?? element.getAttribute('href') ?? ''
      let path: string
      try {
        path = new URL(reference, 'https://trapez.invalid/').pathname
      } catch {
        return
      }
      if (path.startsWith('/assets/')) assets.add(path)
    })

  return {
    assets: [...assets].sort(),
    sessionWorker:
      doc.querySelector('meta[name="trapez-session-worker"]')?.getAttribute('content') ?? null,
  }
}

/** Compares the build in this tab with the one the server has. */
export function compareBuilds(running: Build, served: Build): Difference {
  // The development server loads `/src/main.tsx` and no hashed files at all,
  // and it reloads the page by itself. An `index.html` without them is also
  // what an error page looks like — a proxy's, say — and that is no reason
  // to tell anybody that there is a new version.
  if (running.assets.length === 0 || served.assets.length === 0) return SAME

  const sessionWorkerChanged =
    running.sessionWorker !== null &&
    served.sessionWorker !== null &&
    running.sessionWorker !== served.sessionWorker
  const assetsChanged = running.assets.join('\n') !== served.assets.join('\n')

  return { newer: assetsChanged || sessionWorkerChanged, sessionWorkerChanged }
}

/** A key for a build, so that "later" can mean "not for this one". */
export function buildKey(build: Build): string {
  return `${build.assets.join(',')}|${build.sessionWorker ?? ''}`
}

/**
 * The build this tab is running, read once as the code is first loaded.
 *
 * Once and early, because the document does not stay as it was loaded: the
 * bundler adds `modulepreload` and stylesheet links to it as parts of the
 * code are loaded later, and those would look like a different build.
 */
export const RUNNING_BUILD: Build | null =
  typeof document === 'undefined' ? null : buildOf(document)
