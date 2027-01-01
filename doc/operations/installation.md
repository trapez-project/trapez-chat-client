# Installing Trapez

From an empty virtual machine to a running instance. Written for an
administrator who has never seen this project before; you should not have to
read any other page to get through it.

> **What you are installing.** Trapez is an early-stage Matrix client and the
> server stack around it. It does chat: channels, direct messages, threads,
> formatted messages, files. It does voice and video calls, screen sharing and
> ringing, through a media server that runs in this same stack. Conversations
> and private channels are encrypted end to end. Calls are **not** yet: that is
> planned for M3, and until it lands their media passes through a server you own
> in a form that server could read.
> [ROADMAP.md](../../ROADMAP.md) is the honest list. Install it for a pilot,
> not for a department that depends on it.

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
| Software | Docker Engine with the Compose plugin, and `git`. For visitors who come over IPv6 to keep their own address, **Docker Engine 27 or newer**: that is what it was tested with, and it is not supported below ([why](#before-the-first-start-visitors-who-come-over-ipv6)). Without it the stack runs as before. `docker version` shows what you have. |
| Three DNS names | `chat.example.org`, `matrix.example.org` and `rtc.example.org`, all A (and AAAA) records pointing at this machine. The third is the media server; without it calls do not work, and Caddy will not start without the name being set. |
| Open ports | 80/tcp, 443/tcp and 443/udp inbound from the internet (443/udp is HTTP/3); **7882/udp and 7881/tcp** for call media; 8448 if you want to federate with other Matrix servers. |
| An email address | For Let's Encrypt expiry warnings. |

All three DNS names must resolve **before** you start the stack: Caddy asks
Let's Encrypt for certificates at first start, and Let's Encrypt checks the
names from the outside. If a name of yours cannot be checked from the outside —
an instance on an internal network, or a wildcard — the certificates have to
come from somewhere else, and
[dns-01-certificates.md](dns-01-certificates.md) is that path.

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

Open `.env` and set the six values at the top: the three domain names, the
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

**What previews give away.** This guide leaves previews on, because a link
with a title and a picture is what people expect from a chat. Before you keep
them, know what they tell others:

- **The site behind a link sees your server ask for it:** your server's address,
  and roughly when somebody first asked for the preview. A link made for one
  reader, such as a shared document with a token in it or a tracking link in a
  newsletter, thereby tells whoever made it that the message was read.
- **A link that does something when it is opened can be used up by the
  preview.** One-time sign-in links, unsubscribe links, and approval links that
  do not ask again are fetched by Synapse, possibly before the person they were
  meant for clicks them.
- **Your server learns the links it previews.** It keeps each page's title and
  picture in its media store. In encrypted conversations those are only the
  links somebody asked to preview, or whose domain is on a list.

Trapez softens the first two by asking first: a link shows a button, and
Synapse visits the page only when somebody presses it, unless its domain is on
a list or you set `urlPreview.openRooms` to `"automatic"`. Other Matrix clients
on your server need not ask. See
[Every link asks first](../admin-configuration.md#every-link-asks-first).

If any of that matters where you run Trapez, switch previews off in both
places: here, and with `urlPreview.enabled: false` in the client's
configuration (step 6). See
[Disabling URL previews](../admin-configuration.md#disabling-url-previews).

One more, or a public channel is public in name only:

```yaml
# Lets people put a public channel in Browse Channels, the list everybody on
# this server can see. Without a rule, Synapse lets nobody do it.
room_list_publication_rules:
  - action: allow
```

Synapse's default is an empty list, and an empty list denies everything.
Synapse then creates a channel asked for public without listing it, and its
log says nothing. Trapez does not leave a public channel that nobody can find:
it makes such a channel invite-only at once and tells the person who made it.
Without this rule, then, nobody on the server can create a public channel.

**This rule is not for keeping rooms off other servers.** That is what
federation settings do. A `deny` here looks like hardening and only breaks
public channels — our own test instance shipped with exactly that. See
[Public channels and the room directory](../admin-configuration.md#public-channels-and-the-room-directory).

## 6. Tell the client where its server is

```bash
cat > data/client-config.json <<'JSON'
{
  "homeserver": {
    "default": "https://matrix.example.org"
  },
  "urlPreview": {
    "enabled": true,
    "openRooms": "ask",
    "domains": []
  },
  "readReceipts": {
    "mode": "user",
    "userDefault": false
  },
  "presence": {
    "mode": "user",
    "userDefault": true
  },
  "session": {
    "keepSignedIn": false
  },
  "readAloud": {
    "enabled": true
  },
  "language": {
    "default": "device"
  }
}
JSON
```

Use your own `TRAPEZ_MATRIX_DOMAIN`. This is what the **Server** field is
filled in with on the sign-in screen, so that nobody has to know the address.
It is served uncached: edit the file, reload the page, done — no rebuild and no
restart.

These are all the settings there are, and apart from the address each stands at
its default, so nothing changes until you change it. Look at `readReceipts` and
`presence` before people sign in: whether colleagues see who has read what, and
who is at their desk, is often something to agree with a works council first.
[doc/admin-configuration.md](../admin-configuration.md) says what each one does.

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

## 7. Calls

Two more services run in this stack: **LiveKit**, the media server that
forwards everybody's audio and video, and **lk-jwt-service**, which hands out a
LiveKit credential to somebody — and only to somebody — the homeserver confirms
is in the Matrix room. Room membership is the entire access model for a call.
[doc/calls.md](../calls.md) explains the design; this is the installation.

Synapse does not start without the configuration file below, so this step is
not optional even if nobody is going to make a call.

**The shared secret.** LiveKit and the token service read one file, so there is
no second copy to drift:

```bash
sudo mkdir -p data/rtc
printf 'lk-jwt-service: %s\n' \
  "$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  | sudo tee data/rtc/keys.yaml >/dev/null
sudo chown root:root data/rtc/keys.yaml
sudo chmod 600 data/rtc/keys.yaml
```

> **0600, owned by root.** LiveKit refuses to start if anybody else can read
> its key file — `key file others permissions must be set to 0`. It says so
> once and then restarts for ever, which is a slow way to find out. Both
> containers run as root, so the narrow permission costs nothing.
>
> `lk-jwt-service` on the left is the key's *name*, not a secret. It has to
> match `webhook.api_key` in `deploy/rtc/livekit.yaml`.

**The token service's registration.** Two tokens that are, between them, access
to the homeserver on behalf of any local user:

```bash
sudo cp deploy/rtc/lk-jwt-service-registration.yaml.example \
        data/synapse/lk-jwt-service-registration.yaml
for _ in 1 2; do
  sudo sed -i "0,/REPLACE_WITH_RANDOM_SECRET/s//$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')/" \
    data/synapse/lk-jwt-service-registration.yaml
done
sudo chown 991:991 data/synapse/lk-jwt-service-registration.yaml
sudo chmod 640 data/synapse/lk-jwt-service-registration.yaml
grep -c REPLACE_WITH_RANDOM_SECRET data/synapse/lk-jwt-service-registration.yaml   # must print 0
```

The last line is there because a `sed` that silently matched nothing would
leave a placeholder in place, and a homeserver trusting an application service
whose token is the word `REPLACE_WITH_RANDOM_SECRET` is worse than one with no
call service at all.

**The homeserver's call configuration.**

```bash
sudo cp deploy/rtc/matrix-rtc.yaml.example data/synapse/matrix-rtc.yaml
sudo chown 991:991 data/synapse/matrix-rtc.yaml
sudo "${EDITOR:-nano}" data/synapse/matrix-rtc.yaml
```

One line in it has to change: the transport `url`. Set it to
`wss://` followed by your `TRAPEZ_RTC_DOMAIN` — `wss://rtc.example.org` with
the names in this guide.

> **This string is written down three times**, and the three have to be
> identical: here, as `LIVEKIT_URL` in `docker-compose.prod.yml` (where it is
> built from `TRAPEZ_RTC_DOMAIN`), and as the site name in `deploy/Caddyfile`.
> lk-jwt-service compares them character by character before it issues
> anything. With one trailing slash too many, all three services start, all
> three log that they are fine, the homeserver cheerfully tells clients where
> to call — and every token request comes back `400 M_INVALID_PARAM` with
> nothing pointing at the cause.
>
> From a checkout, `python3 scripts/check-rtc.py --static` reads the files and
> refuses a mismatch. It needs PyYAML and no running services.

**The firewall.** Call media does not go through Caddy — it goes straight to
the machine, and it is not HTTP:

| Port | Why |
|---|---|
| 7882/udp | call media. **This is the one people forget.** Without it every call falls back to TCP, which works and sounds worse |
| 7881/tcp | the fallback, for networks that drop UDP |

If you change either port in `.env`, change it in `deploy/rtc/livekit.yaml`
too. LiveKit puts the port into the addresses it offers the browser, so the
published port and the configured port have to be the same number — the static
check above refuses the two disagreeing.

**One setting worth a thought.** `deploy/rtc/livekit.yaml` has
`use_external_ip: true`, which makes LiveKit discover the machine's public
address by asking a STUN server at every start — by default, Google's. If you
know the address, write it in as `node_ip:` instead and the question is never
asked of anybody.

## 8. Start it

### Before the first start: visitors who come over IPv6

If this machine has an IPv6 address and your DNS names have AAAA records, some
of your users will arrive over IPv6. Out of the box, Docker does not hand such
a connection to the container with the visitor's address. On a network without
IPv6, its userland proxy accepts the connection itself and opens a new one from
the bridge gateway. Caddy, and Synapse behind it, then see every IPv6 visitor
as one and the same address from Docker's range. On the Trapez test instance
that was `10.89.0.1`, while IPv4 visitors kept their own.

That is more than an untidy log. Synapse limits sign-in attempts and
registrations per address (`rc_login.address`, `rc_registration`), so every
IPv6 user shares one budget. One person who mistypes a password slows down all
the others on IPv6, and somebody guessing passwords over IPv6 is held back no
more than one person would be.

It takes two changes, and neither works alone. Together they need **Docker
Engine 27 or newer**: that is what this was tested with, on Docker 27, 28 and
29, and below 27 it is not supported. On an older engine — Debian 13's own `docker.io` is a
26, and enterprise distributions can be older still — leave both alone. The
stack runs as it always did, and visitors who come over IPv6 share the one
address and the one budget described above.

1. **IPv6 on the stack's network.** Set `TRAPEZ_IPV6=true` in `.env`;
   `docker-compose.prod.yml` reads it (`enable_ipv6`) and it is off by default.
   On a host without IPv6, Docker gives the network an unused private subnet
   and the stack starts as before. That was measured on an IPv4-only host with
   Docker 27, 28 and 29. **Docker 26 refuses**, and then no container starts
   at all:

   ```
   failed to create network trapez_default: Error response from daemon: could not
   find an available, non-overlapping IPv6 address pool among the defaults to
   assign to the network
   ```

   That is not an address conflict, whatever it sounds like: the engine is too
   old to pick an IPv6 subnet by itself. Set `TRAPEZ_IPV6` back to `false`, or
   install Docker 27 or newer.
2. **Docker's userland proxy off**, in `/etc/docker/daemon.json` (create the
   file if it is not there):

   ```json
   { "userland-proxy": false }
   ```

   Then `sudo systemctl restart docker`. With the proxy on, Docker takes the
   IPv6 connection itself even when the container has an IPv6 address of its
   own.

**What turning the proxy off changes besides.** Visitors from the internet
keep their address, over IPv4 as before. A program on this machine itself that
reaches the stack through a published port, such as a monitoring check, is
seen as the bridge gateway instead of as its own address. That matters only
if something on the machine expects to be recognised by its address. It was
measured once, in a test daemon.

**Check the outcome, not the setting.** From a machine with IPv6:

```bash
curl -6 -s -o /dev/null https://matrix.example.org/_matrix/client/versions
docker compose -f docker-compose.prod.yml logs --tail 20 matrix-backend | grep versions
```

The address in Synapse's log line should be that machine's IPv6 address, not
one from Docker's range. Reading the setting back is a poor check:
`docker info --format '{{json .}}'` leaves it out entirely, so a check written
that way finds nothing and passes. On the host, a `docker-proxy` process
listening on `-host-ip ::` and forwarding to an IPv4 `-container-ip` is the
fault itself (`ps -eo args | grep '[d]ocker-proxy'`).

If the stack has run before you turned `TRAPEZ_IPV6` on, its network keeps
IPv4 only. Docker does not re-address a network that exists, and nothing warns
you. Take the stack down and bring it
up again. `down` removes the containers and the network, and keeps the data:

```bash
docker compose -f docker-compose.prod.yml down
docker compose -f docker-compose.prod.yml up -d
```

### Start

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

## 9. Create the first account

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

### The admin API is not on the internet

Synapse has an administration API under `/_synapse/admin`. With it an
administrator's token can deactivate any account, read the history of any
unencrypted room and delete media. The proxy in this stack answers `404` for
that path, so the API can only be reached from inside the stack. Synapse's own
documentation recommends exactly that. From the internet, the only thing in
front of the API would be an access token, and access tokens live in
browsers.

To use it, run `curl` inside the homeserver's container (the image ships it
for its own health check), with the access token of an account you made an
administrator in step 9:

```bash
docker compose -f docker-compose.prod.yml exec matrix-backend \
  curl -s -H "Authorization: Bearer $ADMIN_TOKEN" \
  http://localhost:8008/_synapse/admin/v1/server_version
```

A web tool for administration, such as synapse-admin, needs the port on your
own machine instead. Publish it on the server's loopback address only, in an
override file of your own:

```yaml
# docker-compose.override.yml
services:
  matrix-backend:
    ports:
      - "127.0.0.1:8008:8008"
```

Then forward it over SSH (`ssh -L 8008:localhost:8008 your-server`) and point
the tool at `http://localhost:8008`. Never publish it on `0.0.0.0`: that would
put the API back on the internet, past the proxy.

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
docker compose -f docker-compose.prod.yml restart proxy livekit   # see below
```

Tabs that are already open find out on their own: each one compares the
`index.html` it was loaded from with the one the server has now, when its
user comes back to it and every five minutes, and offers a reload. It never
reloads by itself. This needs `/index.html` to reach the browser uncached.
The stack's own nginx sends `Cache-Control: no-cache` for it, and the check
asks past the browser's cache. If you put a caching proxy or CDN of your own
in front, make sure it does not keep `/index.html`.

To see which version a tab is running, look at the foot of the channel list:
*Version 0fd8e47 · 27 Dec, 18:40* is the commit and the time it was built, in
the browser's own time zone. Hovering shows the full commit. A published image
knows its commit. An image you build yourself knows it only if you pass it:

```bash
TRAPEZ_REVISION=$(git rev-parse HEAD) docker compose -f docker-compose.prod.yml build client
```

Without it the line shows only the build time. A commit followed by `-dirty`
means the checkout it was built from had changes of its own. `just prod-build`
passes both.

Turning `TRAPEZ_IPV6` on for a stack that has run before: the network keeps
IPv4 only until you take the stack `down` and bring it `up -d` once. See
[Visitors who come over IPv6](#before-the-first-start-visitors-who-come-over-ipv6).

### Why that last line is there

Two files in this stack are mounted one file at a time rather than as part of
a directory — `deploy/Caddyfile` into the proxy, and `deploy/rtc/livekit.yaml`
into the media server. Docker binds a single file **by inode**, and `git
checkout` does not edit a file in place: it writes a new one. The container
goes on holding the old inode, and the path inside it still resolves to the
file you replaced.

`docker compose up -d` does not fix this, which is the part that catches
people out, because it is normally the stronger command: it recreates a
container when the *service definition* changes, and the contents of a
bind-mounted file are not part of that definition. Measured on this stack:

| After replacing the file | What the container reads |
|---|---|
| `docker compose up -d` | the **old** file |
| `docker compose restart <service>` | the new file |
| `docker compose up -d --force-recreate <service>` | the new file |

So an upgrade that changed the Caddy configuration or the LiveKit settings can
leave both running on the previous release's version of them, with every
command reporting success. `caddy reload` is no help either: it re-reads a
path that inside the container still points at the old file, and says it
worked.

This was found on a deployment where the proxy had been running a Caddyfile
from two weeks earlier without anybody noticing — the directory mounts beside
it, for sites and certificates, follow the path and had always worked, which
is exactly why nothing looked wrong.

If you change either file by hand rather than through an upgrade, the same
applies: a `restart` of that one service is what makes it real. Check rather
than trust, with `docker compose exec proxy cat /etc/caddy/Caddyfile`.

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
  common case and the one that costs the most later. Trapez offers it on the
  first screen after signing in, with the reason, until it is done. It cannot
  make anybody do it.

Nothing enforces any of this, and nothing can. See
[doc/encryption.md](../encryption.md).

---

## What a backup must contain

Four things. Miss any one and the restore does not work:

| | Where | Why |
|---|---|---|
| The database | the `postgres_data` volume | every message, room and account |
| The signing key | `data/synapse/*.signing.key` | the server's identity; cannot be regenerated |
| The media store | `data/synapse/media_store/` | every file and avatar anyone uploaded. Files from encrypted rooms are ciphertext whose keys are in the encrypted messages, so neither you nor the backup can open them, only the people in the room ([why](../encryption.md#files)) |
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

## Starting over, or going back to a backup

Wiping the server, or restoring a backup older than the last sign-ins, sets
the server back. The browsers stay where they were. Each one still remembers
which device it is and still holds that device's keys, and nothing on the
server can reach in and change that.

The browser signs in again as the device it remembers. The server, which
has never heard of that device, makes a new one under the same name, without
keys. The browser believes it handed its keys over long ago and does not send
them again. Encrypted messages to that device then go unreadable, and the
rooms the browser kept from the old server stay on screen.

**Trapez notices this by itself.** Each time it starts, a browser asks the
server whether it still has this device's keys. When the server says no, the
browser deletes what it kept for that account, both the rooms and the keys,
before opening any of it, and starts the device afresh. The person then
unlocks the encrypted history with the recovery key, as on any new device. A
server that cannot be reached does not count as an answer: nothing is deleted
on a guess.

Two cases it does not cover:

- **Another Trapez tab still holds the data open.** The data cannot be
  deleted while that tab has it, so this session starts without encryption
  and says *Encryption did not start*. Once the other tab is closed, the next
  start is clean.
- **The backup already had this device.** The server then has its keys, so
  the browser keeps its own. Verifications made after the backup are gone
  from the server and have to be made again.

Signing out before a planned wipe is still the tidy way, because it also
covers those two cases:

1. **Before a planned wipe, everybody signs out**, in every browser and on
   every phone. Signing out deletes what the browser stored for that account,
   the remembered device included.
2. Wipe or restore.
3. Everybody signs in again. Each browser is a new device now, and unlocks the
   encrypted history with the recovery key, as any new device does.

After a restore that nobody saw coming, signing in again is enough. If
something still looks wrong, signing out and in again starts over by hand.
That works even when the server no longer knows the session, because Trapez
deletes the browser's data whether or not the server answers. Anyone who
cannot sign out, because the sign-in page is all they get, can delete the
site's data in the browser's settings instead.

A wipe also takes everything that lives in the account, because the account
goes with it: language, display settings, notification choices, and each
person's own list of domains that preview without asking. `config.json` and
the homeserver's configuration are files on the host. They come back as they
were written, not as defaults.

---

## When it does not work

| What you see | Usually |
|---|---|
| Caddy keeps retrying the certificate | the DNS name does not resolve to this machine yet, or port 80 is not reachable from the internet |
| The sign-in page loads but signing in fails | `homeserver.default` in `data/client-config.json` is wrong, or the homeserver is not reachable over HTTPS |
| Synapse will not start | the `database:` block does not match `.env`, the secrets never got moved into `secrets.yaml`, or previews are on without `url_preview_ip_range_blacklist`. `docker compose -f docker-compose.prod.yml logs matrix-backend` names the reason in one line |
| A change to `deploy/Caddyfile` or `deploy/rtc/livekit.yaml` has no effect, and every command says it worked | the container still holds the file you replaced. Both are mounted one file at a time, and Docker binds those by inode. `docker compose restart proxy livekit`; see [Upgrading](#upgrading). LiveKit also reads its configuration **only when it starts**: even when the file inside the container shows the new value, the running server keeps the old one until it is restarted. Check by the effect, for a log level by whether DEBUG lines appear after the restart |
| The proxy will not start, and its log says `File to import not found: access-log-…` | `TRAPEZ_DEBUG_ACCESS_LOG` in `.env` is something other than `on` or `off`; the log line ends with the value it got |
| The proxy will not start, and its log says `File to import not found: push-…` | `TRAPEZ_PUSH` in `.env` is something other than `on` or `off`; the log line ends with the value it got |
| Element or another Matrix app on a phone logs that it could not register for push, `M_FORBIDDEN` | the proxy refuses pushers by default, so that no notification goes to a third party's push gateway. Intended. `TRAPEZ_PUSH=on` allows it; read [mobile.md](../mobile.md#who-learns-what) first |
| Nothing starts, and Compose says it `could not find an available, non-overlapping IPv6 address pool` | `TRAPEZ_IPV6=true` on a Docker Engine older than 27, often a distribution's own package. It is not an address conflict. Set it back to `false`, or install Docker 27 or newer |
| Every visitor who comes over IPv6 has the same address in Synapse's log, one from Docker's range | one of the two changes in [Visitors who come over IPv6](#before-the-first-start-visitors-who-come-over-ipv6) is missing — `TRAPEZ_IPV6=true` in `.env`, and the userland proxy off — or the network was created before the switch and has to be recreated with `down` and `up -d`. Until then all IPv6 users share one sign-in rate limit |
| Calls connect but nobody can be heard, and the client says no microphone was available | something in front of Trapez is sending a `Permissions-Policy` that forbids `microphone` or `camera`. An empty allowlist, `microphone=()`, bans it for this page too, and the browser then refuses without ever prompting. The image's own header allows all three; a proxy that adds its own can take them away again |
| Every channel created public comes out invite-only, and the dialog says the server does not let channels be listed | the homeserver does not let anybody list channels: `room_list_publication_rules` is missing or says `deny`. Set `- action: allow` (step 5) and restart `matrix-backend`. The channels already made stay invite-only; invite people to them, or create the public channel again |
| A public channel shows up in Browse Channels for whoever made it, and for nobody else | the homeserver does not let anybody list channels: `room_list_publication_rules` is missing, which Synapse reads as "nobody", or says `deny`. Set `- action: allow` (step 5) and restart `matrix-backend`. A channel made before that stays unlisted until somebody who moderates it presses **List** beside it in Browse Channels, where it is marked *not listed* |
| `Permission denied` editing anything under `data/synapse` | those files belong to uid 991, the user Synapse runs as. Use `sudo` |
| A script or tool that used `https://matrix.example.org/_synapse/admin/…` now gets `404` | intended: the proxy keeps the admin API inside the stack. Run it from inside, or over an SSH tunnel; see [The admin API is not on the internet](#the-admin-api-is-not-on-the-internet). After an upgrade the rule takes effect only once the proxy is restarted ([why](#why-that-last-line-is-there)) |
| Other servers cannot find yours | no `.well-known` files and port 8448 closed; the federation tester says which |
| The disk fills up | the media store. Nothing deletes anything yet: Synapse's `media_retention` settings are the lever, and monitoring is M6. Every link somebody sends with a preview adds a picture of up to 1 MB there ([why](../admin-configuration.md#adding-a-preview-to-a-message)) |
| A call connects but nobody hears anything | 7882/udp is closed, or the published media port and the one in `deploy/rtc/livekit.yaml` are different numbers. There is no error message for either |
| In a call, one person has sound and picture. The other sees their own camera, a black tile and *Connecting…*, and drops out after a few seconds. Swap who joins first and the fault swaps too | the SFU is on two Docker networks. It then has two addresses in each family: it binds its media socket to one, and the kernel sends the packets it starts itself out of the other. The host drops those unless they answer something that came in first, and the second person to join is the one the SFU has to reach first. Over IPv4, masquerade rewrites the source and hides the fault; over IPv6 it shows. Give `livekit` one network. `python3 scripts/check-rtc.py --static` refuses a second one in `docker-compose.prod.yml`, but it does not read an override file of your own. On a running stack, `docker inspect <project>-livekit-1 -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}'` must print one name. Found and fixed on our own test instance |
| Starting a call says something went wrong | the three spellings of the SFU's address disagree, or the registration file still has a placeholder in it. `python3 scripts/check-rtc.py --static` reads the first; `docker compose -f docker-compose.prod.yml logs lk-jwt-service` says the second |
| Synapse will not start, and the log names `matrix-rtc.yaml` | step 7 was skipped. The stack passes that file to Synapse whether or not you want calls |
| Another Matrix app on this server loses its connection for a moment now and then, and only over HTTP/3. With `TRAPEZ_DEBUG_ACCESS_LOG=on`, the proxy's access log shows `/sync` answered `504` after exactly 30 seconds, and `docker compose -f docker-compose.prod.yml logs proxy` says `timeout: no recent network activity` | the app asks the server to hold each sync open for 30 seconds when nothing is new, which is matrix-js-sdk's default. HTTP/3 drops a connection after 30 seconds in which no packet passed: that is the idle timeout of quic-go, the QUIC library inside Caddy. The two deadlines are the same deadline, and on our test instance about one poll in five that waited the full 30 seconds lost the race. The rest arrived in the last fraction of a second, so it looks like a flaky network rather than a fault. Trapez asks for 20 seconds and is not affected. A tab still running a version from before that change (30 December 2026) asks for 30, and is affected until it is reloaded. We found no Caddy setting that keeps a quiet QUIC connection alive. Closing 443/udp ends it, at the price of every browser trying HTTP/3 first and falling back |
| The client shows *Not connected to the server* | the browser got no answer from the homeserver for a minute and a half, or the client gave up after several failures in a row. It keeps trying and the notice goes by itself. If it comes and goes all day for one person only, look at their network first: Synapse's log shows whether it answered (`/sync` with status `200`) while the browser saw nothing |
| The sign-in page appears by itself with *Your sign-in in this browser has ended* | the homeserver refused the session's token (the device was signed out elsewhere or deleted), or the browser stopped the worker that held it. Signing in again keeps the device, so nothing needs re-verifying |
| A page shows *Trapez could not load all of its parts* instead of the client | the browser restored a page from before an upgrade, whose files the upgrade deleted, and reloading once did not help. A further reload normally does. If it happens on every load, `index.html` or `stale-page.js` is being cached on the way: both must be sent with `Cache-Control: no-cache`, as the image's own web server does; see `just prod-check` |
| A fix should be live, and a tab does not have it | compare the line at the foot of the channel list with the commit you rolled out. A different commit means the tab is older: it offers a reload within five minutes, or at once when you switch back to it. The same commit with a build time older than your rollout means the image was not rebuilt |
| After a wipe or a restore, messages to some people stay unreadable, or verifying a device no longer works | their browser still remembers a device from before. Trapez repairs that by itself on the next start, unless another Trapez tab held the data open at the time (the start then says *Encryption did not start*) or the backup already had that device. In either case they sign out and in again, and unlock with the recovery key. See [Starting over, or going back to a backup](#starting-over-or-going-back-to-a-backup) |
| Creating an encrypted channel or starting a conversation says *Encryption did not start in this browser* | the page is not served over HTTPS, or a private window refuses to store anything. Older versions had a third cause: an earlier device of the same account left its keys in the browser. Trapez now clears those by itself on the next sign-in |
| Everything starts, and the client offers no call at all | the homeserver is too old for MatrixRTC. It does not complain: a Synapse that does not know these experimental features ignores them, and `/_matrix/client/versions` then does not advertise `org.matrix.msc4143`. Needs v1.167.1 or newer |

Logs for one service:

```bash
docker compose -f docker-compose.prod.yml logs -f matrix-backend
```

---

## What this stack does not include yet

- **End-to-end encryption for calls in open channels.** Not planned. Conversations
  and private channels are encrypted end to end, and so are their calls: the media
  server forwards what it cannot open, and needs no setting for it
  ([doc/calls.md](../calls.md#end-to-end-encryption)). Open channels are not
  encrypted. Their messages lie readable on your homeserver
  ([doc/encryption.md](../encryption.md)), and the media server can see and hear
  their calls. Both are facts to put in front of anybody deciding what may be
  discussed where.
- **A TURN server.** LiveKit has one built in and it is switched off: the two
  media ports above cover everything short of a network that allows nothing but
  443 outbound. [doc/calls.md](../calls.md#getting-through-a-firewall) says
  what to do if you meet one.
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
