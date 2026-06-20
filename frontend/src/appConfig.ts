export interface AppConfig {
  urlPreview: { enabled: boolean }
}

const DEFAULT: AppConfig = {
  urlPreview: { enabled: true },
}

// Fetched once per page load; all callers share this Promise
let _promise: Promise<AppConfig> | null = null

export function getAppConfig(): Promise<AppConfig> {
  if (!_promise) {
    _promise = fetch('/config.json')
      .then((r) => {
        if (!r.ok) return DEFAULT
        return r.json() as Promise<AppConfig>
      })
      .catch(() => DEFAULT)
  }
  return _promise
}
