/**
 * The worker that holds the access token.
 *
 * Trapez used to keep its access token in `localStorage`. Any script running
 * on the page could read it there, and what it read was a full credential
 * that keeps working from anywhere until somebody revokes it. This file is
 * where the token lives instead.
 *
 * How it works. The page builds its Matrix client with a placeholder string
 * where the token goes. Every request the client makes therefore arrives here
 * carrying `Authorization: Bearer trapez-session-worker`, and this worker
 * swaps that for the real token on the way out. The page never holds the
 * token, never writes it down, and cannot hand it to anybody — it does not
 * have it. The worker takes it straight out of the sign-in response, before
 * the page is given the body.
 *
 * What this does not do is make Trapez immune to a script injected into the
 * page. Such a script could ask this worker to make requests in the user's
 * name, exactly as the real client does. What it cannot do is carry the
 * credential away to use later, or somewhere else. The first line of defence
 * is still the Content-Security-Policy and the Markdown sanitiser; this is
 * the second. `doc/security.md` says so plainly, and says what the two modes
 * below cost.
 *
 * Two modes:
 *
 *   - By default nothing is stored. The token lives in this worker's memory
 *     and dies with it — when the browser is closed, and also when the
 *     browser decides to stop an idle worker. Then the person signs in again.
 *   - When the administrator turns `session.keepSignedIn` on, a refresh token
 *     is kept in this worker's database so that a session survives. The
 *     honest note about that is in `doc/admin-configuration.md`: a database
 *     in the browser is not a vault, and how long such a session may last is
 *     the homeserver's decision, not this file's.
 *
 * This worker is deliberately *not* a cache. It answers only requests that
 * ask for a token, and lets everything else go to the network untouched. A
 * service worker that starts serving stale assets is a different piece of
 * software with different failure modes, and it should not grow here by
 * accident.
 *
 * Plain JavaScript, in `public/`, because a service worker has to be served
 * from a fixed path at the root of the site and must not be renamed by a
 * build. Everything it does goes through the `self` it is handed, so that the
 * unit tests can run this very file outside a browser with a `self` of their
 * own making; nothing here may reach for a global directly.
 */
;(function (self) {
  'use strict'

  /**
   * What the page puts where a token would go.
   *
   * Kept in step with `PLACEHOLDER_TOKEN` in `src/matrix/sessionWorker.ts`.
   * It is not a secret and proves nothing: it is a marker that says "this
   * request wants the session's token", and a request without it is none of
   * this worker's business.
   */
  var PLACEHOLDER = 'trapez-session-worker'

  var DB_NAME = 'trapez-session-worker'
  var STORE = 'session'
  var CONFIG_KEY = 'config'
  var SECRET_KEY = 'secret'

  /** Which server this session belongs to, and whether it may be stored. */
  var config = null
  /** The credentials. Null means nobody is signed in here. */
  var secret = null
  /** Whether the database has been consulted since this worker started. */
  var read = false

  // ---------------------------------------------------------------- storage

  function openDb() {
    return new Promise(function (resolve, reject) {
      var request = self.indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = function () {
        request.result.createObjectStore(STORE)
      }
      request.onsuccess = function () { resolve(request.result) }
      request.onerror = function () { reject(request.error) }
    })
  }

  function withStore(mode, work) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, mode)
        var result = work(tx.objectStore(STORE))
        tx.oncomplete = function () { db.close(); resolve(result && result.result) }
        tx.onerror = function () { db.close(); reject(tx.error) }
      })
    })
  }

  // A browser that refuses storage — private mode, a locked-down profile —
  // must not take the session down with it. Without a database this worker
  // simply works in memory, which is the stricter of its two modes anyway.
  function put(key, value) {
    return withStore('readwrite', function (store) { store.put(value, key) })
      .catch(function () {})
  }

  function take(key) {
    return withStore('readonly', function (store) { return store.get(key) })
      .catch(function () { return undefined })
  }

  function drop(key) {
    return withStore('readwrite', function (store) { store.delete(key) })
      .catch(function () {})
  }

  /**
   * Fills `config` and `secret` from the database, once per worker lifetime.
   *
   * This is what makes a stored session survive the browser stopping an idle
   * worker: the next request restarts it with nothing in memory, and the
   * first thing it does is look. In the default mode there is nothing to
   * find, and the session is over — which is the agreed behaviour, not a
   * failure.
   */
  function restore() {
    if (read) return Promise.resolve()
    read = true
    return Promise.all([take(CONFIG_KEY), take(SECRET_KEY)]).then(function (both) {
      if (!config && both[0]) config = both[0]
      if (!secret && both[1]) secret = both[1]
    })
  }

  function remember() {
    if (!config || !config.keepSignedIn || !secret) return Promise.resolve()
    return put(SECRET_KEY, secret)
  }

  // ----------------------------------------------------------------- session

  function forget() {
    secret = null
    return drop(SECRET_KEY)
  }

  /** Tells every open tab that it is no longer signed in. */
  function announceLoss() {
    return self.clients.matchAll({ type: 'window' }).then(function (clients) {
      clients.forEach(function (client) {
        client.postMessage({ type: 'trapez-session-lost' })
      })
    })
  }

  function endpoint(path) {
    return new self.URL(path, config.homeserver).toString()
  }

  /**
   * Trades the refresh token for a new access token.
   *
   * Only possible when the administrator turned staying-signed-in on, because
   * that is the only case in which the server was asked for a refresh token
   * at all. Synapse hands back a new refresh token with it, so the old one is
   * spent and has to be replaced here.
   */
  function refresh() {
    if (!secret || !secret.refreshToken) return Promise.resolve(false)
    return self.fetch(endpoint('/_matrix/client/v3/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: secret.refreshToken }),
    })
      .then(function (response) {
        if (!response.ok) return false
        return response.json().then(function (body) {
          if (!body.access_token) return false
          secret = {
            accessToken: body.access_token,
            refreshToken: body.refresh_token || secret.refreshToken,
          }
          return remember().then(function () { return true })
        })
      })
      .catch(function () { return false })
  }

  // ----------------------------------------------------------------- replies

  function matrixError(status, errcode, error) {
    return new self.Response(JSON.stringify({ errcode: errcode, error: error }), {
      status: status,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  /**
   * The answer when there is no token to give.
   *
   * Shaped like the homeserver's own answer to an expired token, so that the
   * Matrix client reacts the way it already knows how to, rather than seeing
   * a failure mode nobody wrote code for.
   */
  function noSession() {
    return matrixError(401, 'M_UNKNOWN_TOKEN', 'This browser is not holding a session.')
  }

  // ------------------------------------------------------------------ requests

  function authed(request, token) {
    var headers = new self.Headers(request.headers)
    headers.set('Authorization', 'Bearer ' + token)
    return new self.Request(request, { headers: headers })
  }

  /**
   * Sends a request with the real token, once, and again if it had expired.
   *
   * The retry is why the request is copied before the first attempt: a
   * request's body can only be read once, and a second attempt needs it
   * again.
   */
  function send(request) {
    var retry = request.clone()
    return self.fetch(authed(request, secret.accessToken)).then(function (response) {
      if (response.status !== 401) return response
      return response
        .clone()
        .json()
        .catch(function () { return null })
        .then(function (body) {
          if (!body || body.errcode !== 'M_UNKNOWN_TOKEN') return response
          return refresh().then(function (renewed) {
            if (renewed) return self.fetch(authed(retry, secret.accessToken))
            return forget()
              .then(announceLoss)
              .then(function () { return response })
          })
        })
    })
  }

  /**
   * Takes the credentials out of a sign-in and hands the page the rest.
   *
   * The page asked for this request and will read the answer; what it reads
   * has no token in it. `expires_in_ms` goes too — it describes a token the
   * page does not have, and a client that saw it might try to act on it.
   */
  function intercept(request) {
    return self.fetch(request).then(function (response) {
      if (!response.ok) return response
      return response
        .clone()
        .json()
        .catch(function () { return null })
        .then(function (body) {
          if (!body || !body.access_token) return response

          // A worker restarted without ever being configured still knows one
          // thing for certain: the server somebody just signed in to is the
          // server this session belongs to.
          if (!config) {
            config = { homeserver: new self.URL(request.url).origin, keepSignedIn: false }
          }

          secret = {
            accessToken: body.access_token,
            refreshToken: body.refresh_token || null,
          }

          var stripped = {}
          Object.keys(body).forEach(function (key) {
            if (key === 'access_token' || key === 'refresh_token' || key === 'expires_in_ms') return
            stripped[key] = body[key]
          })

          return remember().then(function () {
            return new self.Response(JSON.stringify(stripped), {
              status: response.status,
              statusText: response.statusText,
              headers: { 'Content-Type': 'application/json' },
            })
          })
        })
    })
  }

  var SIGN_IN = /\/_matrix\/client\/(?:v3|r0)\/(?:login|register)$/
  var SIGN_OUT = /\/_matrix\/client\/(?:v3|r0)\/logout(?:\/all)?$/

  function isSignOut(request) {
    if (request.method !== 'POST') return false
    try {
      return SIGN_OUT.test(new self.URL(request.url).pathname)
    } catch (err) {
      return false
    }
  }

  /**
   * Whether this request is one the worker has anything to do with.
   *
   * Synchronous, because `respondWith` has to be called before this handler
   * returns — so it decides on the request alone and asks nothing of the
   * database. That matters after the browser has stopped an idle worker: the
   * restarted one has no memory, and a decision that depended on it would
   * wave every request through unauthenticated.
   */
  function classify(request) {
    var url
    try {
      url = new self.URL(request.url)
    } catch (err) {
      return 'none'
    }

    if (request.headers.get('Authorization') === 'Bearer ' + PLACEHOLDER) return 'authorize'
    // Any sign-in this worker sees comes from a Trapez page in its own scope.
    // Which server it is addressed to is checked where the answer is read.
    if (request.method === 'POST' && SIGN_IN.test(url.pathname)) return 'sign-in'
    return 'none'
  }

  function sameServer(request) {
    if (!config) return false
    try {
      return new self.URL(request.url).origin === new self.URL(config.homeserver).origin
    } catch (err) {
      return false
    }
  }

  function handle(request, kind) {
    return restore().then(function () {
      if (kind === 'sign-in') return intercept(request)

      // A request asking for the token must be going to the homeserver this
      // session belongs to. Anywhere else and something is wrong in our own
      // code; refusing loudly beats quietly stripping the header and leaving
      // a request that mysteriously fails to authenticate.
      if (!sameServer(request)) {
        return matrixError(
          400,
          'M_TRAPEZ_MISDIRECTED',
          'A request asked for the session token but was not addressed to the homeserver.',
        )
      }

      if (!secret) return announceLoss().then(noSession)

      // Signing out is the one request whose own success ends the session,
      // and the worker has to be the one to notice. If the page told it to
      // forget instead, that message would arrive before the request it is
      // about — a message is posted at once, a request goes out a tick later
      // — and the worker would refuse the very request that revokes the
      // token on the server. The token would then keep working.
      //
      // Forgotten whether or not the server answered: a sign-out that could
      // not be delivered still has to end the session here.
      if (isSignOut(request)) {
        return send(request).then(
          function (response) { return forget().then(function () { return response }) },
          function (err) { return forget().then(function () { throw err }) },
        )
      }

      return send(request)
    })
  }

  // ----------------------------------------------------------------- events

  self.addEventListener('install', function () {
    // Take over at once. The alternative is a new worker waiting for every
    // tab to close, which during development means the old one answering with
    // rules that no longer exist.
    self.skipWaiting()
  })

  self.addEventListener('activate', function (event) {
    event.waitUntil(self.clients.claim())
  })

  self.addEventListener('message', function (event) {
    var data = event.data || {}
    var reply = function (answer) {
      if (event.ports && event.ports[0]) event.ports[0].postMessage(answer)
    }

    if (data.type === 'trapez-configure') {
      config = { homeserver: data.homeserver, keepSignedIn: Boolean(data.keepSignedIn) }
      event.waitUntil(
        // `restore` first: a session stored before this page loaded is picked
        // up here, which is what lets a kept session survive the browser
        // stopping an idle worker.
        restore()
          .then(function () { return put(CONFIG_KEY, config) })
          // Turning the switch off takes the stored copy away at once, for
          // the people already signed in and not only for the next ones. It
          // does not sign anybody out: the session carries on in memory until
          // this worker stops, which is exactly what the strict mode is.
          .then(function () { return config.keepSignedIn ? remember() : drop(SECRET_KEY) })
          .then(function () { reply({ signedIn: Boolean(secret) }) })
          .catch(function () { reply({ signedIn: Boolean(secret) }) }),
      )
      return
    }

    if (data.type === 'trapez-status') {
      event.waitUntil(
        restore().then(function () { reply({ signedIn: Boolean(secret) }) }),
      )
      return
    }

    // A page that comes back uncontrolled while this worker is active: what a
    // forced reload (Ctrl+Shift+R) produces, because a forced reload is
    // defined to bypass the service worker. Activation was the only moment
    // this worker took pages over, and it was long past, so such a page
    // waited for a takeover that never came and refused to sign anybody in.
    // `claim` may be called at any time; it takes over pages of this origin
    // in this worker's scope and hands nobody anything.
    if (data.type === 'trapez-claim') {
      event.waitUntil(
        self.clients.claim()
          .then(function () { reply({ claimed: true }) })
          .catch(function () { reply({ claimed: false }) }),
      )
      return
    }

    if (data.type === 'trapez-forget') {
      event.waitUntil(forget().then(function () { reply({ signedIn: false }) }))
      return
    }

    reply({ error: 'unknown-message' })
  })

  self.addEventListener('fetch', function (event) {
    var kind = classify(event.request)
    if (kind === 'none') return
    // A request the network drops is answered as the network would have
    // answered it — the page's fetch fails the same way either way. Without
    // the catch the failure also stood in the console as an uncaught
    // rejection from this worker, for every long-poll a firewall cut short,
    // and read as if the worker had broken.
    event.respondWith(
      handle(event.request, kind).catch(function () { return self.Response.error() }),
    )
  })
})(self)
