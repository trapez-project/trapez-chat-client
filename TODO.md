# SovChat — Open TODOs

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

## Presence / online status

The gray dot shown on DM contacts means "presence unknown".
Real-time online/offline status requires:
- Subscribing to `UserEvent.Presence` events via `matrix-js-sdk`
- Storing a per-`userId` presence map in context
- Passing it down to `DmItem` in `ChannelSidebar`
- Enabling presence in Synapse (`presence: enabled: true` in `homeserver.yaml`)
