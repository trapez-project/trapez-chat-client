/**
 * Reloads a page whose own build has gone from the server — once.
 *
 * A page names the files of the build it came from (`/assets/index-….js`),
 * and every new version of Trapez deletes the old ones. The server sends
 * `index.html` with `no-cache`, so a normal load always gets the current one.
 * A browser restoring a tab from its own cache does not ask: on the test
 * instance an iPhone reopened a page several versions old, the bundle it named
 * answered 404, and the page sat there with nothing on it and the browser's
 * loading bar never finishing — indistinguishable from a server that hangs.
 *
 * So when one of the page's own build files fails to load, this reloads the
 * page, which fetches the current `index.html`. Once: a mark in
 * `sessionStorage` (this tab only, and it survives the reload) says a reload
 * was just tried, and a second failure within a minute gets a sentence on the
 * screen instead of a reload loop. A browser that refuses `sessionStorage`
 * gets the sentence straight away, for the same reason.
 *
 * Plain JavaScript under a fixed name in `public/`, loaded by `index.html`
 * before the bundle: it has to be there when the bundle fails, so it cannot be
 * part of it, and its own name must survive every build. A classic script
 * from the same origin is what the Content-Security-Policy allows. Everything
 * goes through the `w` it is handed, so that a unit test can run this file
 * with a window of its own making.
 *
 * Only the first load is this file's business. A running page whose later
 * code chunks have gone is told by the new-version notice instead
 * (`useNewVersion`), because a reload there could cost somebody a half-written
 * message or a call.
 */
;(function (w) {
  'use strict'

  var MARK = 'trapez-stale-page-reload'
  var MARK_MS = 60000

  function ownBuildFile(target) {
    if (!target || (target.tagName !== 'SCRIPT' && target.tagName !== 'LINK')) return false
    var address = target.src || target.href
    if (typeof address !== 'string' || address === '') return false
    var url
    try {
      url = new w.URL(address, w.location.href)
    } catch (err) {
      return false
    }
    return url.origin === w.location.origin && url.pathname.indexOf('/assets/') === 0
  }

  /** True also when the mark cannot be read: better a sentence than a loop. */
  function triedJustNow() {
    try {
      var at = Number(w.sessionStorage.getItem(MARK))
      return at > 0 && Date.now() - at < MARK_MS
    } catch (err) {
      return true
    }
  }

  function noteTheTry() {
    try {
      w.sessionStorage.setItem(MARK, String(Date.now()))
      return true
    } catch (err) {
      return false
    }
  }

  /**
   * Says so on the page. In the browser's language, because Trapez's own
   * choice of language lives in the code that did not load; German in the
   * formal register, as Trapez speaks it by default.
   */
  function say() {
    var doc = w.document
    if (doc.getElementById('trapez-stale-page')) return
    if (!doc.body) {
      doc.addEventListener('DOMContentLoaded', say)
      return
    }
    var german = String(w.navigator.language || '').toLowerCase().indexOf('de') === 0
    var box = doc.createElement('div')
    box.id = 'trapez-stale-page'
    box.setAttribute('role', 'alert')
    box.style.cssText =
      'max-width:28rem;margin:4rem auto;padding:1.5rem;border-radius:.75rem;' +
      'background:#1f2937;color:#e5e7eb;font:16px/1.5 system-ui,sans-serif'
    var text = doc.createElement('p')
    text.textContent = german
      ? 'Trapez konnte nicht vollständig geladen werden. Vermutlich wurde eine neue Version installiert, während diese Seite gespeichert war. Bitte laden Sie die Seite neu. Wenn das wiederholt passiert, wenden Sie sich an Ihre Administration.'
      : 'Trapez could not load all of its parts, most likely because a new version was installed while this page was kept. Reload the page. If this keeps happening, tell whoever runs the server.'
    var button = doc.createElement('button')
    button.type = 'button'
    button.textContent = german ? 'Neu laden' : 'Reload'
    button.style.cssText =
      'margin-top:1rem;padding:.5rem 1rem;border:0;border-radius:.5rem;' +
      'background:#9333ea;color:#fff;font:inherit;font-weight:600;cursor:pointer'
    button.addEventListener('click', function () { w.location.reload() })
    box.appendChild(text)
    box.appendChild(button)
    doc.body.appendChild(box)
  }

  // Capturing, because a failed script or stylesheet does not bubble: this is
  // the only place on the window where its error can be heard.
  w.addEventListener(
    'error',
    function (event) {
      if (!ownBuildFile(event.target)) return
      if (!triedJustNow() && noteTheTry()) {
        w.location.reload()
        return
      }
      say()
    },
    true,
  )
})(window)
