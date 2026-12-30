import { FormEvent, useEffect, useRef, useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { getAppConfig } from '../appConfig'
import { sessionWorkerMessage } from '../matrix/sessionWorker'
import LanguageSelect from '../components/LanguageSelect'
import { plainError } from '../utils/plainError'
import { serverAddress } from '../utils/serverAddress'

// Replaced by whatever `config.json` says as soon as it has been read. It is
// only what the field holds for the moment before that, so it must be
// something, and the development homeserver is the least surprising something.
const DEFAULT_HS = 'http://localhost:8008'

export default function LoginView() {
  const { login, register, sessionProblem, sessionEnded } = useMatrix()
  const { t } = useLingui()
  const [tab, setTab] = useState<'login' | 'register'>('login')
  const [homeserver, setHomeserver] = useState(DEFAULT_HS)
  // The administrator sets the homeserver in config.json, so that nobody
  // signing in has to know their own server's address. Only while the field is
  // untouched: a person who has started typing keeps what they typed.
  //
  // A ref and not state, because the question is asked inside a promise
  // callback. With state, that callback would hold whatever the value was when
  // the effect ran — and someone who typed an address while the file was still
  // loading would watch it be replaced.
  const homeserverTouched = useRef(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    getAppConfig().then((config) => {
      if (cancelled || homeserverTouched.current) return
      setHomeserver(config.homeserver.default)
    })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    // The button is disabled while the worker is not in charge, but a
    // password manager can submit the form without it. The sign-in itself
    // refuses too; this saves the round trip.
    if (sessionProblem) return
    setError('')

    if (tab === 'register' && password !== confirm) {
      setError(t`Passwords do not match.`)
      return
    }

    const address = serverAddress(homeserver)
    if (!address) {
      setError(t`Write the address of your server, like chat.example.com.`)
      return
    }

    setLoading(true)
    try {
      const lowerUser = username.toLowerCase().trim()
      if (tab === 'login') {
        await login(address, lowerUser, password)
      } else {
        await register(address, lowerUser, password)
      }
    } catch (err: unknown) {
      setError(
        tab === 'login'
          ? plainError(err, t`Signing in did not work. Try again.`, {
              homeserver: address,
              words: {
                M_FORBIDDEN: t`The username or password is wrong.`,
                M_NOT_FOUND: t`There is no chat server at this address.`,
              },
            })
          : plainError(err, t`The account could not be created. Try again.`, {
              homeserver: address,
              words: {
                // What Synapse answers when registration is switched off.
                M_FORBIDDEN: t`This server does not take new accounts. Ask its administrator for one.`,
                M_NOT_FOUND: t`There is no chat server at this address.`,
              },
            }),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    // A landmark, so that "skip to the main content" has somewhere to go on
    // this screen too, and so that the page is not one unnamed region.
    <main className="flex h-full items-center justify-center bg-gray-900 p-4">
      <div className="w-full max-w-sm">
        {/* Logo / Brand */}
        <div className="mb-8 text-center">
          {/* Decoration. The product's name is the `h1` directly below it,
              so a screen reader reading out a stray "S" adds nothing. */}
          <div aria-hidden="true" className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-600 text-2xl font-bold text-white">
            T
          </div>
          <h1 className="text-2xl font-bold text-white">Trapez</h1>
          <p className="mt-1 text-sm text-gray-400"><Trans>Federated enterprise chat — self-hosted</Trans></p>
        </div>

        {/*
          Why the form is here, when nobody asked for it. Without this the
          screen simply changes under somebody's hands, and they look for what
          they did wrong. A status, not an alert: it is the answer to a
          question, not a new problem.
        */}
        {sessionEnded && (
          <p role="status" className="mb-4 rounded-lg bg-gray-800 px-4 py-3 text-sm text-gray-200">
            <Trans>Your sign-in in this browser has ended, so what was on the screen was no longer current. Sign in again to carry on.</Trans>
          </p>
        )}

        {/* Card */}
        <div className="rounded-xl bg-gray-800 p-8 shadow-xl">
          {/* Tabs */}
          {/*
            Real tabs, not two plain buttons. A screen reader then announces
            "Sign in, tab, 1 of 2, selected" instead of just "Sign in button",
            which is the difference between knowing where you are and guessing.
            It also removes a genuine ambiguity: the submit button says
            "Sign in" too, so without distinct roles there are two controls
            with one name and no way to tell them apart.
          */}
          <div role="tablist" aria-label={t`Sign in or create an account`}
               className="mb-6 flex rounded-lg bg-gray-700 p-1">
            {(['login', 'register'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                id={`auth-tab-${mode}`}
                aria-selected={tab === mode}
                aria-controls="auth-panel"
                onClick={() => { setTab(mode); setError('') }}
                // The unselected tab was `text-gray-400` on `bg-gray-700`:
                // about 4.1:1 where WCAG AA asks for 4.5:1. Grey-300 on the
                // same background is 7:1 and still reads as the quieter of
                // the two.
                className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ${
                  tab === mode
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                {mode === 'login' ? t`Sign in` : t`Register`}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4"
                id="auth-panel" role="tabpanel"
                aria-labelledby={`auth-tab-${tab}`}>
            <div>
              {/* "Server", not "Homeserver": the word is Matrix's, and the
                  person signing in only needs to know which server is theirs.
                  A text field, not `type="url"`, which turned away
                  `chat.example.com` for lacking a scheme; `serverAddress`
                  adds it. `inputMode` keeps the keyboard a phone shows. */}
              <label htmlFor="login-homeserver" className="mb-1.5 block text-xs font-medium text-gray-300">
                <Trans>Server</Trans>
              </label>
              <input
                id="login-homeserver"
                type="text"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={homeserver}
                onChange={(e) => {
                  homeserverTouched.current = true
                  setHomeserver(e.target.value)
                }}
                className="w-full rounded-lg bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500"
                required
              />
            </div>

            <div>
              <label htmlFor="login-username" className="mb-1.5 block text-xs font-medium text-gray-300">
                <Trans>Username</Trans>
              </label>
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="alice"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full rounded-lg bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500"
                required
              />
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-gray-300">
                <Trans>Password</Trans>
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                className="w-full rounded-lg bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500"
                required
              />
            </div>

            {tab === 'register' && (
              <div>
                <label htmlFor="login-confirm" className="mb-1.5 block text-xs font-medium text-gray-300">
                  <Trans>Confirm password</Trans>
                </label>
                <input
                  id="login-confirm"
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-lg bg-gray-700 px-3 py-2 text-sm text-white placeholder-gray-300 outline-hidden ring-1 ring-gray-600 focus:ring-purple-500"
                  required
                />
              </div>
            )}

            {/*
              `role="alert"` so that a refused password is announced rather
              than appearing silently above a button nobody is looking at.
              This is the one place in the client where the message is the
              whole answer to what somebody just did.
            */}
            {error && (
              <p role="alert" className="rounded-lg bg-red-900/40 px-3 py-2 text-xs text-red-300">{error}</p>
            )}

            {/*
              Not an error somebody made, so not an alert: it is a standing
              condition of this page, and it is here before anybody types.
              Trapez keeps the sign-in out of the page itself, and a browser
              will only let it do that over https — so there is nothing to try
              here, and the form says so instead of refusing after the fact.
            */}
            {/*
              Not twice. When signing in has just run into the same problem,
              the alert above already says it, and says it out loud.
            */}
            {sessionProblem && error !== sessionWorkerMessage(sessionProblem) && (
              <p className="rounded-lg bg-amber-900/40 px-3 py-2 text-xs text-amber-200">
                {sessionWorkerMessage(sessionProblem)}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || sessionProblem !== null}
              className="w-full rounded-lg bg-purple-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? t`Please wait…` : tab === 'login' ? t`Sign in` : t`Create account`}
            </button>
          </form>
        </div>

        {/* `text-gray-600` on `bg-gray-900` is about 2.4:1. Grey-400 on the
            same background is 6.8:1. */}
        <p className="mt-4 text-center text-xs text-gray-400">
          <Trans>100% open source · Built for GDPR · Matrix protocol</Trans>
        </p>

        {/* Here as well as in the Display panel: somebody who cannot read
            the words on this page has to be able to change them before
            signing in. Before signing in the choice is kept in this browser;
            the account takes it over from the Display panel. */}
        <div className="mt-4 flex items-center justify-center gap-2 text-xs">
          <LanguageSelect
            labelClassName="text-gray-400"
            selectClassName="rounded-md bg-gray-800 px-2 py-1 text-xs text-gray-200 ring-1 ring-gray-700"
          />
        </div>
      </div>
    </main>
  )
}
