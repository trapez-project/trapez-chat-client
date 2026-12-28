/**
 * Settings an administrator can change without rebuilding the client.
 *
 * `config.json` sits next to `index.html` in the served files, so changing it
 * is editing one file and reloading the page — no image, no restart. The
 * production image serves it with `Cache-Control: no-store` for exactly that
 * reason. See `doc/admin-configuration.md`.
 */
import { isPolicyMode } from '@trapez-project/matrix-core'
import type { FeaturePolicy } from '@trapez-project/matrix-core'
import { parseDomainList } from './matrix/previewDomains'
import { isLanguageChoice, type LanguageChoice } from './i18n/language'

export interface AppConfig {
  urlPreview: {
    enabled: boolean
    /**
     * Whether a link in a room the homeserver can read previews by itself.
     *
     * `ask`, the default: as in an encrypted room, the link first shows a
     * button, and the preview is fetched when somebody presses it. Not
     * because the homeserver would learn anything — in such a room it reads
     * every message anyway — but because fetching a preview tells the far
     * site that somebody on this server passed its link round, and visits
     * links that were meant for one person: a shared document, a sign-in
     * link, an unsubscribe link. It is what people know from websites that
     * ask before they show an embedded video.
     *
     * `automatic`: the homeserver fetches the preview as the message is
     * drawn, as Trapez did before. Encrypted rooms ask either way.
     */
    openRooms: 'ask' | 'automatic'
    /**
     * Domains whose previews load without anybody pressing for them — the
     * company's intranet, its ticket tracker, its code forge.
     *
     * A domain listed here has its links fetched from every room without
     * asking anyone, and in an encrypted room that tells the homeserver the
     * link. That is the operator's call to make, and the Privacy panel shows
     * the list to everybody, so that nobody has to wonder why some links
     * preview by themselves. Each person can add their own domains on top.
     * An entry covers its subdomains. Read from `urlPreview.domains`, and
     * from `encryptedRoomDomains`, its name from when it applied to encrypted
     * rooms only. See `matrix/previewDomains.ts` and
     * `doc/admin-configuration.md`.
     */
    domains: string[]
  }
  /** What the homeserver field is filled in with before anyone types. */
  homeserver: { default: string }
  /**
   * Whether this client sends `m.read`.
   *
   * Three states rather than two, because a works council can agree read
   * receipts away for everyone, insist on them for nobody, or leave the
   * choice to each person. See `doc/admin-configuration.md`, which also says
   * plainly how far a client-side promise reaches.
   */
  readReceipts: FeaturePolicy
  /** Whether this client publishes when the person is at their desk. */
  presence: FeaturePolicy
  /**
   * Whether a sign-in may outlive the browser.
   *
   * Trapez keeps the access token in a service worker and writes it nowhere,
   * so closing the browser ends the session and the next visit asks for the
   * password again. An installation whose machines are managed — encrypted
   * disks, a locked screen, software the company controls — can decide that
   * is too strict a price and turn this on; the worker then keeps a refresh
   * token in its own database, and how long such a session may last is the
   * homeserver's to set.
   *
   * Off by default, because the safe answer is the one that applies to
   * everyone who has not thought about it. `doc/admin-configuration.md` says
   * what each setting is worth and what it is not.
   */
  session: { keepSignedIn: boolean }
  /**
   * Whether people may have messages read out to them.
   *
   * On by default: the speech is made by the browser on the device, from a
   * voice installed there, and nothing leaves the machine — Trapez offers no
   * voice that would send the text anywhere. The switch exists for an
   * installation that wants the function gone all the same, for instance on
   * shared machines in an open office.
   */
  readAloud: { enabled: boolean }
  /**
   * The language for everybody who has not chosen one.
   *
   * `device` follows each browser's own languages; `de` or `en` speaks that
   * language to everybody until they choose. Either way the choice stays with
   * the person: this is a default, not a lock. See `i18n/language.ts`.
   */
  language: { default: LanguageChoice }
}

const DEFAULT: AppConfig = {
  // Asking first in every room, as people know it from websites that ask
  // before they embed somebody else's content.
  urlPreview: { enabled: true, openRooms: 'ask', domains: [] },
  // The development stack. A deployment overrides this in config.json; an
  // installation that forgets to shows its users localhost, which is wrong in
  // a way they can see and correct, rather than wrong in a way that hides.
  homeserver: { default: 'http://localhost:8008' },
  // Neither switch is forced out of the box: an installation that has not
  // decided must not decide on the works council's behalf. The two
  // `userDefault`s differ because they describe what the client already does
  // — it has never sent a read receipt, and it has always published presence
  // — so upgrading to this version changes nothing about anybody until
  // somebody chooses.
  readReceipts: { mode: 'user', userDefault: false },
  presence: { mode: 'user', userDefault: true },
  // The strict answer, for everybody who has not chosen one.
  session: { keepSignedIn: false },
  readAloud: { enabled: true },
  language: { default: 'device' },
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

  /**
   * A policy switch, read strictly.
   *
   * The merge is the same one level as everything else; what is extra here is
   * that the values are checked rather than taken. A mode Trapez does not
   * recognise becomes `off`, matching what `resolvePolicy` does with it in
   * the library — one rule, applied in one direction. A `userDefault` that is
   * not a boolean is treated as absent, because `"yes"` is truthy and a
   * setting that works by accident until somebody writes `"no"` is worse than
   * one that does not work at all.
   */
  const policy = (key: 'readReceipts' | 'presence'): FeaturePolicy => {
    // Read back as `unknown`: `section` types its result as the shape we want
    // rather than the shape the file actually holds, and the whole point here
    // is to check rather than to believe.
    const merged = section(key) as unknown as Record<string, unknown>
    return {
      mode: isPolicyMode(merged.mode) ? merged.mode : 'off',
      userDefault:
        typeof merged.userDefault === 'boolean'
          ? merged.userDefault
          : DEFAULT[key].userDefault,
    }
  }

  const preview = section('urlPreview') as unknown as Record<string, unknown>
  const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

  return {
    urlPreview: {
      enabled: preview.enabled as boolean,
      // Only the word that turns the question off turns it off. A misspelt
      // value asks, because the mistake should cost a press, not a link.
      openRooms: preview.openRooms === 'automatic' ? 'automatic' : 'ask',
      // Read entry by entry: a typo in one domain must not take the list —
      // or the whole file — with it, and what is not a domain is dropped.
      // The old name still counts, so that a file written for it keeps its
      // list.
      domains: parseDomainList([...listOf(preview.domains), ...listOf(preview.encryptedRoomDomains)]),
    },
    homeserver: section('homeserver'),
    readReceipts: policy('readReceipts'),
    presence: policy('presence'),
    // Checked rather than taken, for the same reason as the policies above:
    // `"false"` is a truthy string, and a security setting that is on because
    // somebody wrote the word in quotes is worse than one that is simply off.
    session: {
      keepSignedIn:
        (section('session') as unknown as Record<string, unknown>).keepSignedIn === true,
    },
    // Only a real `false` turns it off; anything else leaves the default.
    readAloud: {
      enabled: (section('readAloud') as unknown as Record<string, unknown>).enabled !== false,
    },
    // A language Trapez does not have, or a typo, follows the device rather
    // than putting ids on the screen.
    language: {
      default: ((value) => (isLanguageChoice(value) ? value : 'device'))(
        (section('language') as unknown as Record<string, unknown>).default,
      ),
    },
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
