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

---

## Resolved

- ~~Presence / online status~~ — implemented. `User.presence` is subscribed in
  `MatrixContext.tsx` and surfaced in `ChannelSidebar` and `ChatArea`. What is still open
  is the administrator policy switch (on / off / user decides), which is part of
  [M1](ROADMAP.md#m1--core-chat).
