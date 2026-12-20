/**
 * Settings an administrator can change without rebuilding the client.
 *
 * `config.json` sits next to `index.html` in the served files, so changing it
 * is editing one file and reloading the page — no image, no restart. The
 * production image serves it with `Cache-Control: no-store` for exactly that
 * reason. See `doc/admin-configuration.md`.
 */
export interface AppConfig {
  urlPreview: { enabled: boolean }
  /** What the homeserver field is filled in with before anyone types. */
  homeserver: { default: string }
}

const DEFAULT: AppConfig = {
  urlPreview: { enabled: true },
  // The development stack. A deployment overrides this in config.json; an
  // installation that forgets to shows its users localhost, which is wrong in
  // a way they can see and correct, rather than wrong in a way that hides.
  homeserver: { default: 'http://localhost:8008' },
}

/**
 * Fill in what the file left out.
 *
 * A hand-edited `config.json` that sets only `urlPreview` must not take the
 * homeserver default away with it. Merging one level down is enough, because
 * every section here is a flat object — and a deeper merge would be machinery
 * for a shape that does not exist.
 */
function withDefaults(raw: unknown): AppConfig {
  if (typeof raw !== 'object' || raw === null) return DEFAULT
  const given = raw as Partial<Record<keyof AppConfig, unknown>>

  const section = <K extends keyof AppConfig>(key: K): AppConfig[K] => {
    const value = given[key]
    if (typeof value !== 'object' || value === null) return DEFAULT[key]
    return { ...DEFAULT[key], ...(value as object) } as AppConfig[K]
  }

  return {
    urlPreview: section('urlPreview'),
    homeserver: section('homeserver'),
  }
}

// Fetched once per page load; all callers share this Promise
let _promise: Promise<AppConfig> | null = null

export function getAppConfig(): Promise<AppConfig> {
  if (!_promise) {
    _promise = fetch('/config.json')
      .then((r) => {
        if (!r.ok) return DEFAULT
        return r.json().then(withDefaults)
      })
      .catch(() => DEFAULT)
  }
  return _promise
}

/** Only for tests: forget what was fetched, so the next call fetches again. */
export function resetAppConfigForTests(): void {
  _promise = null
}
