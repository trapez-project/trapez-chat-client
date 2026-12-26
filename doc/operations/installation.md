# Installing Trapez

From an empty virtual machine to a running instance. Written for an
administrator who has never seen this project before; you should not have to
read any other page to get through it.

> **What you are installing.** Trapez is an early-stage Matrix client and the
> server stack around it. It does chat: channels, direct messages, threads,
> formatted messages, files. It does **not** yet do calls or end-to-end
> encryption — those are planned for M2 and M3. [ROADMAP.md](../../ROADMAP.md)
> is the honest list. Install it for a pilot, not for a department that depends
> on it.

---

## Before you start: one decision you cannot take back

Every account on a Matrix server has an address shaped like an email address:

```
@alice:example.org
         ^^^^^^^^^^^ the server name
```

**The server name is fixed at the homeserver's first start.** It is then part of
every user ID, every room ID and every signature the server has ever made.
There is no way to change it afterwards — no migration, no rename, no tool. The
only path from a wrong server name to a right one is a new server, and every
account and every room stays behind on the old one.

So decide now, before the first `docker compose up`, which of these you want:

| | Address | What it needs |
|---|---|---|
| **A — plain** | `@alice:matrix.example.org` | Nothing. This is the default in `.env.example`. |
| **B — short** | `@alice:example.org` | Two small files served over HTTPS at `example.org`, which means you must control that domain's web server too. |

Option B is what most people want to show a customer, and it costs two static
files — but if the apex domain belongs to the marketing team's web site, get
that agreed before you install, not after. The files are described under
[Shorter addresses](#shorter-addresses-option-b) below.

If you are unsure, take A. It is honest, it works, and nobody has to coordinate
with anybody.

---

## What you need

| | |
|---|---|
| A virtual machine | 2 CPU, 4 GB RAM, 40 GB disk for a pilot of up to about 50 people. The media store grows; see the disk note at the end. |
| Operating system | Anything that runs Docker. Debian 13 and Ubuntu 24.04 are what this was tested against. |
| Software | Docker Engine with the Compose plugin, and `git`. |
| Two DNS names | `chat.example.org` and `matrix.example.org`, both A (and AAAA) records pointing at this machine. |
| Open ports | 80 and 443 inbound from the internet, and 8448 if you want to federate with other Matrix servers. |
| An email address | For Let's Encrypt expiry warnings. |

Both DNS names must resolve **before** you start the stack: Caddy asks Let's
Encrypt for certificates at first start, and Let's Encrypt checks the names from
the outside.

---

## 1. Get the files

```bash
git clone https://github.com/trapez-project/trapez-chat-client.git
cd trapez-chat-client
git checkout v0.1.0
```

Check out the release rather than staying on `main`. The compose file, the
Caddy configuration and the published client image belong to the same version,
and `.env.example` pins the image that this checkout's stack expects. `main` is
where development happens: between releases its pin names an image that may not
be published yet. [The releases
page](https://github.com/trapez-project/trapez-chat-client/releases) lists what
there is; `v0.1.0` is the newest as this page is written.

## 2. Fill in the settings

```bash
cp .env.example .env
```

Open `.env` and set the five values at the top: the two domain names, the
server name you decided on above, the Let's Encrypt address, and a database
password. Generate the password rather than inventing one:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

`.env` is gitignored and must stay that way. It is also the file to back up
first, because without it the stack will not start and the database will not
open.

## 3. Generate the homeserver configuration

Once, before the first start:

```bash
mkdir -p data/synapse
docker compose -f docker-compose.prod.yml run --rm \
  --entrypoint "/start.py" matrix-backend generate
```

This writes `data/synapse/homeserver.yaml`, a log configuration and — the part
that matters — `data/synapse/<server name>.signing.key`.

> **The signing key is the server's identity.** Every event the server has ever
> signed was signed with it. Lose it and other servers no longer recognise
> yours; leak it and anyone can impersonate it. It is in the backup set below
> for a reason.

## 4. Move the secrets out of the configuration

`generate` puts three secrets straight into `homeserver.yaml`. The stack
expects them in a second file, so that the first one can be edited, compared
and pasted into a ticket without leaking anything.

Synapse runs as its own user inside the container (uid 991), and `generate`
left `data/synapse` belonging to that user — so this runs in a container too,
rather than failing with a permission error:

```bash
docker compose -f docker-compose.prod.yml run --rm --user root \
  --entrypoint sh matrix-backend -c '
    grep -E "^(registration_shared_secret|macaroon_secret_key|form_secret):" \
      /data/homeserver.yaml > /data/secrets.yaml &&
    sed -i -E "/^(registration_shared_secret|macaroon_secret_key|form_secret):/d" \
      /data/homeserver.yaml &&
    chown 991:991 /data/secrets.yaml && chmod 600 /data/secrets.yaml'
```

## 5. Point the homeserver at PostgreSQL

`generate` configures SQLite, which is fine for a laptop and not fine for
anything else. The file belongs to uid 991, so edit it as root:

```bash
sudo "${EDITOR:-nano}" data/synapse/homeserver.yaml
```

Replace the `database:` block with:

```yaml
database:
  name: psycopg2
  args:
    user: synapse           # POSTGRES_USER from .env
    password: "…"           # POSTGRES_PASSWORD from .env
    database: synapse       # POSTGRES_DB from .env
    host: db
    cp_min: 5
    cp_max: 10
```

While you are in that file, add two more settings at the end. Both are
decisions, and both are easier to make now than to discover later:

```yaml
# Open registration means anyone on the internet can make an account on your
# server. Leave this off and create accounts yourself (step 8).
enable_registration: false

# Synapse fetches link previews on your users' behalf, so their browsers never
# contact the third-party site. That is the privacy-preserving choice — but it
# is still your server making the request, which is why the blacklist below is
# not optional. See doc/admin-configuration.md.
url_preview_enabled: true
```

If you turn previews on, Synapse **refuses to start** until you also say which
addresses it must never fetch. Without it, anyone who can post a message could
make your homeserver fetch `http://10.0.0.1/` — a request from inside your
network, made on their behalf. Paste this as well:

```yaml
url_preview_ip_range_blacklist:
  - "127.0.0.0/8"
  - "10.0.0.0/8"
  - "172.16.0.0/12"
  - "192.168.0.0/16"
  - "100.64.0.0/10"
  - "192.0.0.0/24"
  - "169.254.0.0/16"
  - "192.88.99.0/24"
  - "198.18.0.0/15"
  - "192.0.2.0/24"
  - "198.51.100.0/24"
  - "203.0.113.0/24"
  - "224.0.0.0/4"
  - "::1/128"
  - "fe80::/10"
  - "fc00::/7"
  - "2001:db8::/32"
  - "ff00::/8"
  - "fec0::/10"
```

If you would rather not have previews at all, set `url_preview_enabled: false`
and leave the blacklist out. That is the stronger privacy answer, and
[doc/admin-configuration.md](../admin-configuration.md) explains what it costs.

## 6. Tell the client where its server is

```bash
cat > data/client-config.json <<'JSON'
{
  "homeserver": {
    "default": "https://matrix.example.org"
  },
  "urlPreview": {
    "enabled": true
  },
  "session": {
    "keepSignedIn": false
  }
}
JSON
```

Use your own `TRAPEZ_MATRIX_DOMAIN`. This is what the homeserver field is
filled in with on the sign-in screen, so that nobody has to know the address.
It is served uncached: edit the file, reload the page, done — no rebuild and no
restart. The full list of settings is in
[doc/admin-configuration.md](../admin-configuration.md).

### Two things about `session.keepSignedIn`

**Trapez needs https to sign anybody in at all.** The access token is held by
a service worker so that the page never has it, and a browser will not start
a service worker on a page served over plain http. Over http the sign-in form
says so instead of failing after the password is typed. This is already true
of encryption, so if you were planning to run without TLS, two things stop
you rather than one.

**`false` means a session ends when the browser closes**, and also when the
browser stops a worker that has been idle — a tab left in the background long
enough. The person signs in again with their password; their device, its keys
and its verification are kept, so nothing has to be verified again and no
recovery key is needed. Nothing on their disk is a credential.

If that is too strict for your users, set it to `true` and then decide how
long such a session may last, in `homeserver.yaml`:

```yaml
refreshable_access_token_lifetime: 5m
refresh_token_lifetime: 24h
```

Leave `refresh_token_lifetime` unset and a kept session lasts until somebody
signs out or the device is removed. Choose a number deliberately;
[doc/admin-configuration.md](../admin-configuration.md#staying-signed-in) says
what the setting is worth and what it is not.

## 7. Start it

```bash
docker compose -f docker-compose.prod.yml up -d
```

The first start pulls four images, the client among them — `.env.example` pins
it to the release you checked out, so nothing is built here. Then watch Caddy
get its certificates:

```bash
docker compose -f docker-compose.prod.yml logs -f proxy
```

When that settles, open `https://chat.example.org`.

Check the homeserver answers as well:

```bash
curl -s https://matrix.example.org/_matrix/client/versions | head -c 200
```

## 8. Create the first account

Registration is closed, so accounts are made on the server:

```bash
docker compose -f docker-compose.prod.yml exec matrix-backend \
  register_new_matrix_user -c /data/homeserver.yaml -c /data/secrets.yaml \
  http://localhost:8008
```

It asks for a username, a password, and whether the account should be an
administrator. Say yes for the first one.

> This needs the `registration_shared_secret` from step 4, which is why both
> configuration files are passed. It works whether or not open registration is
> switched on.

Now sign in at `https://chat.example.org`.

---

## Shorter addresses (option B)

Only if you chose option B above, and only before the first start.

Set `TRAPEZ_SERVER_NAME=example.org` in `.env` while leaving
`TRAPEZ_MATRIX_DOMAIN=matrix.example.org`. The homeserver then calls itself
`example.org` but runs at `matrix.example.org`, and two files at `example.org`
tell the world so.

`https://example.org/.well-known/matrix/server`:

```json
{ "m.server": "matrix.example.org:443" }
```

`https://example.org/.well-known/matrix/client`:

```json
{ "m.homeserver": { "base_url": "https://matrix.example.org" } }
```

Both must be served over HTTPS, with `Content-Type: application/json`, and the
client one with `Access-Control-Allow-Origin: *`. They are static files: any
web server will do, including the one that already serves your company site.

Check them from somewhere else:

```bash
curl -s https://example.org/.well-known/matrix/server
curl -s https://example.org/.well-known/matrix/client
```

If you are not sure whether federation works, the Matrix Federation Tester at
`https://federationtester.matrix.org/` will tell you, and it is specific about
what is wrong.

---

## Upgrading

```bash
cd trapez-chat-client
git fetch --tags
git checkout vX.Y.Z                                  # the release you are moving to
# then set TRAPEZ_CLIENT_IMAGE in .env to the same version
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

Read the release notes for the version you are moving to before you do it, and
the ones for every version you are skipping over. They are on [the releases
page](https://github.com/trapez-project/trapez-chat-client/releases) and are
written for the reader, not generated from commit titles.

The version lives in two places on purpose — the git tag, which decides what
the compose file and the Caddy configuration look like, and
`TRAPEZ_CLIENT_IMAGE`, which decides what runs. Moving one without the other
leaves you running a client from one release behind a configuration from
another. If you build the client yourself rather than pulling it, comment
`TRAPEZ_CLIENT_IMAGE` out and the `pull` above becomes
`build client`.

Synapse upgrades itself on restart and migrates its own database. Read its
release notes before a major jump — Synapse occasionally requires an
intermediate version.

Back up first. Always.

---

## The one thing a backup cannot contain

Your users' recovery keys.

A Trapez account that has set up recovery gets one long code, shown once, and
there is no second copy anywhere — not on the server, not in your backup, not
with you. The server holds every message key the code protects, encrypted with
it, and cannot open them. That is the point: an administrator who could
restore somebody's history could also read it, and so could anybody who could
make an administrator do it.

So there is no command on this page for resetting a lost recovery key, and
there will not be one. What happens instead is that the person keeps their
account and loses the encrypted history: conversations and private channels go
unreadable for them, open channels are unaffected, and they can set recovery up
again from scratch, which starts a new chapter and leaves the old one closed.

**This is a rollout task, not a software one.** A sentence in a dialogue is not
how people come to write a code down; it is how they come to press *I have
written it down* without doing so. Decide before anybody signs in:

- where people are told to keep the code — a password manager, a sealed
  envelope in a safe, whatever your organisation already trusts;
- what happens when somebody leaves, or when a device is lost;
- who notices that a new starter never set recovery up at all, which is the
  common case and the one that costs the most later.

Nothing enforces any of this, and nothing can. See
[doc/encryption.md](../encryption.md).

---

## What a backup must contain

Four things. Miss any one and the restore does not work:

| | Where | Why |
|---|---|---|
| The database | the `postgres_data` volume | every message, room and account |
| The signing key | `data/synapse/*.signing.key` | the server's identity; cannot be regenerated |
| The media store | `data/synapse/media_store/` | every file and avatar anyone uploaded |
| `.env` and `data/synapse/*.yaml` | the host | the stack does not start without them |

Dump the database rather than copying the volume while it runs:

```bash
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U synapse synapse | gzip > synapse-$(date +%F).sql.gz
```

> A backup nobody has restored is a hope, not a backup. Restore one onto a
> second machine before you let anyone use the first. A fuller treatment —
> restore drills, retention, monitoring, scaling, hardening — is planned for M6
> as the rest of `doc/operations/`; this page is the installation, not the
> handbook.

---

## When it does not work

| What you see | Usually |
|---|---|
| Caddy keeps retrying the certificate | the DNS name does not resolve to this machine yet, or port 80 is not reachable from the internet |
| The sign-in page loads but signing in fails | `homeserver.default` in `data/client-config.json` is wrong, or the homeserver is not reachable over HTTPS |
| Synapse will not start | the `database:` block does not match `.env`, the secrets never got moved into `secrets.yaml`, or previews are on without `url_preview_ip_range_blacklist`. `docker compose -f docker-compose.prod.yml logs matrix-backend` names the reason in one line |
| `Permission denied` editing anything under `data/synapse` | those files belong to uid 991, the user Synapse runs as. Use `sudo` |
| Other servers cannot find yours | no `.well-known` files and port 8448 closed; the federation tester says which |
| The disk fills up | the media store. Nothing deletes anything yet: Synapse's `media_retention` settings are the lever, and monitoring is M6 |

Logs for one service:

```bash
docker compose -f docker-compose.prod.yml logs -f matrix-backend
```

---

## What this stack does not include yet

- **Calls.** LiveKit, the MatrixRTC authorization service and coturn arrive
  with M2. They are deliberately absent rather than commented out.
- **An ARM image for `0.1.0`.** That release was published for linux/amd64
  only. Releases after it carry linux/arm64 as well, but a tag is never
  rebuilt, so `0.1.0` stays as it was published. On an ARM machine today the
  stack still works: comment `TRAPEZ_CLIENT_IMAGE` out in `.env` and the client
  is built here instead, which takes a few minutes and nothing else.
- **Monitoring, backups you did not write yourself, scaling guidance.** M6.

See [ROADMAP.md](../../ROADMAP.md).

---

*This page was walked through from an empty data directory on 2026-12-20, step
by step, on the stack it describes. Three of its steps were wrong on the first
attempt and are fixed above. If a fourth is wrong for you, that is a bug in
this page — please open an issue.*

*That walkthrough built the client image locally, because at the time there was
no published one. What has been checked since, on 2026-12-20: that the
published image can be pulled by someone who is not signed in, that a service
written like the `client` service here pulls a registry image rather than
building it, and that the published image serves what the production image is
supposed to serve. What nobody has done yet is run this page end to end on a
fresh machine against the published image. It is the same stack either way, and
the difference is one line in `.env` — but that is an argument, not a test, and
this page says which of the two it is offering.*
