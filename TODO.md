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

## Known traps

- **`initialSyncLimit: 30`.** `startClient` is called with a sync limit of 30 events and
  the timeline is read straight from `room.getLiveTimeline()`. Nothing older is reachable,
  and nothing in the UI says so. Fixing this is the first item of
  [M1](ROADMAP.md#m1--core-chat).
- **No persistent store.** `createClient()` is called without a store, so every reload
  does a fresh initial sync. The Rust crypto stack will require an IndexedDB store anyway,
  so this gets solved in M0 rather than later.
- **Access token in `localStorage`.** Scheduled to change in
  [M3](ROADMAP.md#m3--security-and-compliance).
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
