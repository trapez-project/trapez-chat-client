import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { lingui } from '@lingui/vite-plugin'

/**
 * Writes the session worker's version into `index.html`.
 *
 * The worker is served from a fixed path and is not renamed by a build, so
 * nothing else in `index.html` changes when it does. A tab that knows which
 * worker it was built with can tell, when a new version comes out, whether
 * reloading will replace the worker — and in the default mode, where the
 * session lives only in the worker's memory, that is the difference between
 * a reload and a reload that signs you out. See `src/utils/newVersion.ts`.
 */
function sessionWorkerVersion(): Plugin {
  return {
    name: 'trapez-session-worker-version',
    transformIndexHtml() {
      const worker = readFileSync(new URL('./public/session-worker.js', import.meta.url))
      const version = createHash('sha256').update(worker).digest('hex').slice(0, 16)
      return [{ tag: 'meta', attrs: { name: 'trapez-session-worker', content: version }, injectTo: 'head-prepend' }]
    },
  }
}

/** Asks git, quietly. Null when there is no git or no repository. */
function git(...args: string[]): string | null {
  try {
    return execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return null
  }
}

/**
 * Which commit this is and when it was built, for the line at the foot of
 * the sidebar (`src/utils/build.ts`).
 *
 * The commit comes from `TRAPEZ_REVISION` when the build is told, which is
 * how an image gets it: the Docker build context leaves `.git` out. Otherwise
 * from git itself, as in development and in CI's own checkout. A checkout
 * with changes of its own says so with `-dirty`, because a line that showed
 * the bare commit would be wrong in exactly the case it is there for.
 */
function buildInfo(): { revision: string; builtAt: string } {
  const told = process.env.TRAPEZ_REVISION?.trim()
  let revision = told || null
  if (!revision) {
    const head = git('rev-parse', 'HEAD')
    if (head) revision = git('status', '--porcelain') ? `${head}-dirty` : head
  }
  return { revision: revision ?? 'unknown', builtAt: new Date().toISOString() }
}

export default defineConfig({
  define: {
    __TRAPEZ_BUILD__: JSON.stringify(buildInfo()),
  },
  // `macroTransform`: Lingui's own compiler turns `<Trans>` and `t` into
  // catalog lookups. plugin-react 6 runs no Babel, and this needs none.
  plugins: [react(), lingui({ macroTransform: true }), sessionWorkerVersion()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 5173,
    // `vite preview` rejects any Host header it does not recognise, which is
    // the right default: it stops a browser on another machine being tricked
    // into talking to this server. The end-to-end stack reaches the frontend
    // by its compose service name, so that one name has to be allowed.
    // Nothing here affects a production deployment, which serves the built
    // files from nginx and never runs Vite at all.
    allowedHosts: ['frontend-e2e'],
  },
  optimizeDeps: {
    include: ['matrix-js-sdk'],
  },
})
