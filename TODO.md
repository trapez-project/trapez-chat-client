# Trapez — Open TODOs

Feature planning now lives in [ROADMAP.md](ROADMAP.md). This file is only for notes
that do not fit a roadmap entry: things to verify, local test recipes, traps worth
writing down.

---

## Federation: testing the federated invite prompt

The Accept / Decline prompt for cross-server invitations is **implemented** in
`frontend/src/context/MatrixContext.tsx` (the `RoomEvent.MyMembership` handler
branches on whether the inviter's server name matches the local server name).

It cannot be triggered with the current single-Synapse dev setup.
To test end-to-end when ready:

1. **Enable federation** in `synapse-config/homeserver.yaml`:
   - Remove (or comment out) `federation_domain_whitelist` if present
   - Ensure Synapse listens on port 8448 for federation traffic, or set up a
     reverse-proxy that routes `/.well-known/matrix/server` accordingly

2. **Spin up a second Synapse** (e.g. add a `matrix-backend-2` service to
   `docker-compose.yml`) with a distinct `SYNAPSE_SERVER_NAME`
   (e.g. `homeserver2.local`) and its own data volume + port mapping

3. **Register a user on server 2**, invite a user on the local `localhost`
   server to any room

4. The invited `localhost` user should see an **"Invitations" card** in the
   sidebar with Accept / Decline buttons — they must NOT be silently auto-joined

> This becomes a Playwright fixture in M0: a second Synapse in
> `e2e/docker-compose.e2e.yml` turns this manual recipe into a test that runs on every
> push. Until then, the manual check below is the only coverage this code has.

### Quick local smoke-test (no second server needed)

Temporarily force the federated-detection branch by changing one line in
`MatrixContext.tsx`:

```diff
- const isFederated = inviterServer !== myServer
+ const isFederated = true   // TEST ONLY — revert before committing
```

Then:
- Reload the browser
- User A invites User B to any room
- User B should see the Invitations card instead of auto-joining
- Accept → B joins and messages flow; Decline → invite is rejected
- **Revert the line** before committing

---

## From the first run on a real instance, 26 December 2026

Peter put the production stack on `testinstanz.live.trapez.chat` and used it from a
Linux laptop (Chrome) and an iPhone. Versions: client `7ca13f9`, Synapse 1.167.1,
LiveKit 1.14.1, lk-jwt-service 0.11.0, Caddy 2.11. What a real network and two real
devices found that the browser suite does not:

### Calls

- ~~**The browser is never asked for the camera and the microphone.**~~ Fixed: the
  production image forbade both in its `Permissions-Policy`, so the browser refused
  without prompting. Original report follows.

- **The browser is never asked for the camera and the microphone.** Trapez asks the
  *person* whether to turn the camera on, but never asks the *browser* for permission,
  so Chrome on Linux joins muted and blind and the person is left to find the padlock
  menu themselves. Every other conferencing tool prompts. The screen says "No
  microphone was available", which blames the hardware for a permission that was
  never requested. This is the first thing to fix in the call work.
- ~~**Nothing rings.**~~ Fixed. The ringing path was intact; what it produced was a
  panel and nothing else — no sound, no notification from the system. A call now also
  rings aloud and raises a system notification where the browser permits one, and a
  muted channel rings silently without hiding the call. The word "ringing" in the
  roadmap had been covering for a bar on a screen.
- ~~**The far side's video stays black** on the laptop.~~ Two causes, both fixed: the
  permission problem above on the first test, and on the second the missing redraw
  described in the next item.
- ~~**A minute or more before both sides agree.**~~ Explained and fixed. It was never
  the network — token to participant active was under half a second on every join —
  and it was not a time at all but a missing trigger: a remote camera was only put on
  its tile by a redraw that happened to follow a change of speaker. Peter worked that
  out on the second test, when the iPhone's picture appeared on the laptop the moment
  he spoke into the phone. Reproduced locally with a silent microphone: 300 KB of video
  arrived, the tile stayed black. The test instance's media server also marked the
  iPhone's uplink as deficient for 1 min 45 s of that call; that may have been real,
  but the black picture does not need it, because it happens with no uplink at all.

- **A tone like a dial tone on the calling iPhone**, second test. Not the iPhone's own
  ringer as far as the code goes: the SDK rejects a ring sent by the receiving user
  before it can reach us. Most likely explanation, not yet checked: it was the
  *laptop* ringing — two quiet alternating tones every 2.6 seconds, sounding a metre
  away while Peter was looking at the phone. The third test had the laptop audibly
  ringing for the iPhone's call. To settle it: call from the iPhone with the laptop
  muted.

- ~~**No system notification for a call on the laptop**~~, second test. Chrome had never
  been asked: notifications are requested only when somebody switches on desktop
  notifications for messages, and the call notification uses the same permission
  without asking for it. Once Peter allowed notifications for the site, the third test
  rang on the laptop with all three: panel, sound and a system notification. Still
  open, for Peter and not a bug: should the first *Start call* or *Answer* ask once?
  It is the one moment that has both a click, which Chrome requires, and an obvious
  reason.

- **The iPhone does not ring when the laptop calls**, third test. Three separate
  things, only one of them a bug:
  - ~~*Sound*~~ — fixed and confirmed on the iPhone (Chrome for iOS, which is WebKit
    underneath). The ring made its audio context when the call arrived; WebKit lets
    sound out only while the page is being touched. The page now keeps one context and
    wakes it on every tap. One test call still rang in silence, and it was not the
    code: the phone had put the idle page to sleep and woken it 3.5 seconds before the
    call, with no tap in between (Synapse's `/sync` log showed the 30-second gap). The
    call bar now says "Ringing silently: tap anywhere to hear it" in that state. Still
    open: whether the ring switch silences it in each iOS browser.
  - *System notification* — not available. Safari offers none to a page in a tab; only
    to a web app added to the Home Screen, which needs a manifest and the service
    worker to raise it. Worth doing with the mobile layout.
  - *A locked phone* — rings nothing, because the page is not running. Only a push
    gateway changes that (`doc/search-and-notifications.md`). Peter: nice to have, not
    now. On the roadmap after M6.
  - *The ring switch* — the ring that was confirmed on the iPhone sounded with the
    switch set to silent. A phone call is silenced by the switch. Whether Trapez
    should follow it is open; Safari's `navigator.audioSession.type = 'ambient'` is
    documented as following the switch, but nothing here has tried it on a device,
    and with the switch followed a silent iPhone gets only the panel — the web cannot
    vibrate on iOS.

- **On Android, a call's system notification would fail silently.** Chrome on Android
  refuses `new Notification()` from a page and accepts only one raised through a
  service worker. `useIncomingCallAlert` catches the refusal, so nothing breaks, but
  nothing appears. Fix: raise it through the session worker's registration, with a
  `notificationclick` handler there to bring the window forward. Not tried on a
  device.

- ~~**LiveKit advertises an IPv4 address only.**~~ Documented beside the setting in
  `deploy/rtc/livekit.yaml`, and the test instance now advertises both families. The
  spelling is one string, comma-separated — measured against `livekit-server v1.14.1`
  with and without a space and in quotes, all three parse; a YAML list stops the
  server from starting.

### Sign-in

- **An update to the session worker signs everybody out in the default mode.**
  The token lives only in the worker's memory there, and a new
  `session-worker.js` replaces the old worker on the next page load. The
  new-version notice warns before the reload, but it still costs a sign-in.
  Peter saw it on the test instance:
  briefly signed in after Ctrl+R, then out. Not a fault, and described in
  [doc/security.md](doc/security.md), but worth a closer look later. One way:
  while the new worker installs, it asks the active one for the session over
  a `MessageChannel`, worker to worker, and the old one answers only a
  message whose `source` is a service worker of its own registration, never a
  page. Needs a threat model before code: whatever can register a worker in
  that scope gets the session.

### Channels and presence

- ~~**A public channel cannot be joined from the iPhone.**~~ Not the phone and not the
  directory call: the channel was never in the directory. The test instance's Synapse
  denied listing on purpose (`room_list_publication_rules: deny`, meant as hardening),
  Synapse then creates a public room without listing it and says nothing, and the
  client's follow-up request got a 403 that only reached the console. The laptop showed
  the channel because Browse Channels also lists channels you are in. Peter decided what
  "public" means — everybody on the server can see it — and the instance now allows
  listing. The client says when a channel could not be listed, marks such channels, and
  lets a moderator list one later; the operations docs say what the rule is and is not
  for. Confirmed on the iPhone once `general` was listed: found in Browse Channels by
  an account that had never been in it, and joined. Peter then set the rule: no hidden
  channels. A public channel the server will not list is now made invite-only as it is
  created, and the dialog says so (core `listOrClose`).
- **Presence disagrees between the two.** The laptop shows the iPhone user as online;
  the iPhone does not show the laptop user as online.

### Mobile

- **The layout does not work on a phone**, in either portrait or landscape. Not a
  detail to tidy at the end: a chat nobody can use on a phone is not a chat, and it
  belongs in M4 beside the accessibility work rather than after it.

The host is `trapez.yammix.de` (root over SSH, public v4 and v6) and is not always
running.

### `history.spec.ts` is flaky on a cold stack

The first browser run after the e2e stack comes up takes about 32 seconds for the two
back-pagination tests and misses their timeouts; every run after it finishes the whole
file in 12. Seen three times in a row on 26 December 2026, failing on a different test
each time, and passing on the immediate re-run.

Nothing in the product changed — the suspicion is Synapse still warming up while the
test is already asking for forty messages' worth of history. Worth finding out whether
the server is slow or the client is, because if it is the client, a real person opening
a channel on a fresh server sees the same wait. Raising the timeout would hide the
question rather than answer it.

---

## Known traps

- **`initialSyncLimit: 30`.** `startClient` is called with a sync limit of 30 events and
  the timeline is read straight from `room.getLiveTimeline()`. Nothing older is reachable,
  and nothing in the UI says so. Fixing this is the first item of
  [M1](ROADMAP.md#m1--core-chat).
- **No persistent store.** `createClient()` is called without a store, so every reload
  does a fresh initial sync. The Rust crypto stack will require an IndexedDB store anyway,
  so this gets solved in M0 rather than later.
- **`node-emoji` shortcode tokenizer** in `utils/markdown.ts` runs on every inline `:`.
  Worth a test before anyone optimises it.
- **An edit sent too soon after the message fails silently.** Until a sent message comes
  back from the server, matrix-js-sdk holds it as a local echo with a provisional event
  id, and an edit referring to it is refused with *"refers to unsent local echo"*.
  `MessageBubble` catches that with `.catch(console.error)`, so ticking a task-list
  checkbox in the second after sending does nothing at all and says nothing. Narrow, but
  it is exactly the moment someone would tick the box. Needs either a queue that waits
  for the real id, or a visible failure.
- **`./e2e` is mounted inside `/app`, and both compose stacks must do it.** The SDK
  smoke test lives outside the frontend tree but has to resolve the very same
  `node_modules` the app uses — testing against a second copy of matrix-js-sdk would
  prove nothing — and Node resolves from the script's own directory upward. Mounting
  `./e2e` at `/app/e2e` is what makes that work.

  The trap: if one stack mounts it and the other does not, Docker creates an empty
  `frontend/e2e` on the host for the stack that does not, and the other container's
  mount is left pointing at a directory that no longer holds anything. `just smoke`
  then fails with `MODULE_NOT_FOUND` and nothing in the message hints at the cause.
  Both compose files now mount it the same way. If it happens anyway,
  `docker compose up -d --force-recreate frontend` fixes it.
- **Channel aliases drop every letter that is not a–z.** `aliasFromName` strips
  anything outside `[a-z0-9_-]`, so a channel called "Übersicht" gets the alias
  `bersicht` and "Zürich" gets `zrich`. Matrix aliases permit far more than this, and
  for a product sold to German-speaking customers it is the wrong default — it is only
  cosmetic in the sense that the channel still works, but a channel whose address is a
  mangled version of its name looks careless. Transliterating (ü → ue) before stripping
  would be the obvious fix. Pinned down in `channels.test.ts` so that whoever changes
  it changes the test deliberately.

- **`utils/markdown.ts` is the one thing in `src/matrix/` that needs a DOM.**
  ROADMAP.md requires `trapez-matrix-core` to build and run in Node without one,
  because the archivar has to render messages exactly as the client does. Both
  `toHtml` and `sanitizeHtml` go through DOMPurify, which parses into a DOM, so
  `timeline.ts` (reading messages) and `messages.ts` (writing them) both inherit it.
  Everything else under `src/matrix/` already runs in plain Node.

  DOMPurify supports being handed a window explicitly, so this is wiring rather than a
  redesign: `markdown.ts` needs to take its DOM from the outside, with the browser
  supplying `window` and the archivar supplying a jsdom one. Until then
  `timeline.test.ts` and `messages.test.ts` carry a `@vitest-environment jsdom` pragma,
  and the Node check the roadmap asks for cannot honestly be claimed.

- **Generated Markdown is not documentation.** `scripts/check-docs.py` walks every
  `*.md` in the tree, and Playwright writes an `error-context.md` beside each failed
  test. For a while a failing browser test silently added four files to the docs check.
  `test-results/` and `playwright-report/` are now skipped; anything else that generates
  Markdown needs adding to that list.

- **`react-hooks/set-state-in-effect` is a warning, not an error.** ESLint 10 and
  `eslint-plugin-react-hooks` 7 added this rule, and it finds six places that call
  `setState` straight from an effect body: `AuthImg` (reset on prop change),
  `UrlPreview` (synchronous cache hit), `JoinOrCreateModal` (load on mount), `ChatArea`,
  `MatrixContext` and `MainView`. None is a bug today; all six are the "you might not
  need an effect" pattern, and each can cause a second render pass.

  It is a warning because fixing it means changing how those components behave, and
  there are no component tests yet to show that a rewrite changed nothing. The tests
  arrive with the Playwright and Testing Library work in
  [M0](ROADMAP.md#m0--foundation); the components themselves are taken apart when
  `MatrixContext.tsx` and `ChannelSidebar.tsx` are split. **Raise the rule back to
  `error` in `frontend/eslint.config.js` once both are done** — the config says the
  same thing at the rule.

---

## Resolved

- ~~Presence / online status~~ — implemented. `User.presence` is subscribed in
  `MatrixContext.tsx` and surfaced in `ChannelSidebar` and `ChatArea`. What is still open
  is the administrator policy switch (on / off / user decides), which is part of
  [M1](ROADMAP.md#m1--core-chat).
