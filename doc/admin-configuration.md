# Admin Configuration

This page covers feature flags and privacy-relevant settings for Trapez administrators.

---

## Runtime configuration — `config.json`

Trapez reads one JSON file at startup. Edit it and reload the page: no rebuild,
no container restart.

Where the file is depends on how you are running Trapez:

| | Path |
|---|---|
| Development | `frontend/public/config.json` |
| Production | the file you mount at `/usr/share/nginx/html/config.json` — `data/client-config.json` in [the installation guide](operations/installation.md) |

In production it is served with `Cache-Control: no-store`, so an edit takes
effect on the very next page load rather than whenever a browser decides to
look again.

```json
{
  "homeserver": {
    "default": "https://matrix.example.org"
  },
  "urlPreview": {
    "enabled": true
  }
}
```

If the file is missing or malformed, every setting falls back to its default.
A file that sets only some of them keeps the defaults for the rest, so you can
write just the one line you care about.

### `homeserver.default`

What the homeserver field on the sign-in screen is filled in with. Set it, and
nobody signing in has to know their own server's address.

It is a default, not a restriction: the field stays editable, which is what
lets somebody with an account on another federated server sign in here. If
someone has started typing their own address, a config file that arrives late
does not overwrite it.

Default: `http://localhost:8008` — the development homeserver. A production
instance that forgets to set this shows its users `localhost`, which is wrong
in a way they can see, rather than wrong in a way that hides.

---

## URL link previews

When a user sends a message containing an `https://` URL, Trapez can display a preview card showing the page title, description, and thumbnail image.

### How the data flows

1. The message is rendered in any user's browser.
2. The frontend calls the Synapse API: `GET /_matrix/client/v3/preview_url?url=<url>`.
3. **Synapse** (the server, not the browser) fetches the external URL and caches the OG metadata.
4. The thumbnail image is stored by Synapse as a media item (`mxc://` URI) and served through the authenticated media endpoint — the user's browser never contacts the third-party site directly.

### Privacy implications (GDPR)

- The user's **browser IP is never exposed** to the third-party website.
- The **Synapse server's IP** contacts the external site. Under GDPR this counts as processing personal data (the URL may contain identifiers) on behalf of your users, even though it is server-side.
- Previews are triggered when any user **renders** the message, not only when the sender sends it. Synapse caches results to limit repeated requests, but a first fetch per URL (per cache TTL) does occur.

### Disabling URL previews

Two independent levels of control exist. Use the server-side toggle to completely prevent any external requests; the frontend toggle controls the UI when the server capability is on.

**Level 1 — Frontend (no rebuild required)**

Set `urlPreview.enabled` to `false` in `config.json`:

```json
{
  "urlPreview": {
    "enabled": false
  }
}
```

Reload the page. The preview card will never appear and no preview API calls will be made from the client.

**Level 2 — Synapse server (recommended for full data minimisation)**

In `homeserver.yaml`, set:

```yaml
url_preview_enabled: false
```

The other way round, leaving previews on, Synapse refuses to start unless you
also give it `url_preview_ip_range_blacklist`. That is not a formality: without
it, anyone who can post a message can make your homeserver fetch an address
inside your own network on their behalf. The list to paste is in
[the installation guide](operations/installation.md).

Then restart the Synapse container:

```bash
docker compose restart matrix-backend                               # development
docker compose -f docker-compose.prod.yml restart matrix-backend    # production
```

With this setting, Synapse returns a 403 for any `preview_url` request. The frontend already handles this gracefully (no card, no error shown to the user). This is the stronger guarantee: even if a client or third-party Matrix app ignores the frontend config, Synapse will never reach out to external sites for previews.

**Recommendation:** disable at both levels for a GDPR-conservative deployment. Enable only if users have been informed and consent has been obtained via your privacy notice.

---

## Media and assets — what is self-hosted

Everything Trapez serves or loads is hosted on your own infrastructure:

| Resource | Delivery |
|----------|----------|
| JavaScript / CSS / fonts | Bundled by Vite, served from the frontend container |
| Emoji | Unicode code points rendered by the OS emoji font — no network request |
| Syntax highlighting (highlight.js) | Bundled |
| User avatars and uploaded files | Stored in Synapse media, served authenticated via `/_matrix/client/v1/media/` |
| URL preview thumbnails | Downloaded and stored by Synapse, served as `mxc://` media with authentication |

There are no calls to external CDNs, Google Fonts, analytics services, or telemetry endpoints.

> **Planned change (M3).** Once end-to-end encryption arrives, Synapse can no longer see
> the URL in an encrypted room, so it cannot fetch the preview on the user's behalf. In
> encrypted rooms the preview will therefore be opt-in: either a domain allowlist, or a
> placeholder the user taps to load. Unencrypted rooms keep the server-side behaviour
> described above, because it is the more privacy-preserving of the two.
> See [ROADMAP.md](../ROADMAP.md).

---

## Authenticated media

Synapse is configured with `enable_authenticated_media: true` (the default from Synapse ≥ 1.118). All media — including avatars and file attachments — requires a valid Bearer token to access. Unauthenticated `/_matrix/media/v3/` endpoints are disabled.

Do **not** set `enable_authenticated_media: false`. Doing so would allow any unauthenticated party with a direct media URL to download files without logging in, which is incompatible with GDPR data minimisation requirements and relevant sector regulations (e.g., DORA).
