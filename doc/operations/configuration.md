# Configuration: where each setting lives

Trapez is configured in five places, and each is read by a different program
at a different time. Knowing which one is half of changing anything. This
page is the map. The explanations stay where they already are, and each row
links to its own.

## The five places

| File | Read by | A change takes effect | What it holds |
|---|---|---|---|
| `.env` | Docker Compose | after `docker compose -f docker-compose.prod.yml up -d`, which recreates the services whose settings changed | the addresses, the database password, which version of each image runs, the call media ports, IPv6, the proxy's access log. Every line is explained in [`.env.example`](../../.env.example) |
| `data/client-config.json` | every browser, when the page loads | on the next page load. It is served uncached, so nothing has to be restarted | what the client offers: the server address it fills in, link previews, the read-receipt and presence policy, how long a session lasts in the browser, reading aloud, the default language. See [doc/admin-configuration.md](../admin-configuration.md) |
| `data/synapse/homeserver.yaml` and `secrets.yaml` | Synapse | after `docker compose -f docker-compose.prod.yml restart matrix-backend` | accounts and registration, federation, the room directory, link previews on the server's side, session lifetimes, uploads. Written by `generate` in [step 3](installation.md#3-generate-the-homeserver-configuration) and edited in steps 4 and 5 |
| `data/synapse/matrix-rtc.yaml` | Synapse | as above | what calls need from the homeserver, kept out of `homeserver.yaml` so that file stays as `generate` wrote it. Synapse does not start without it ([step 7](installation.md#7-calls)) |
| `deploy/rtc/livekit.yaml`, `data/rtc/keys.yaml`, `data/synapse/lk-jwt-service-registration.yaml` | LiveKit and lk-jwt-service | after restarting `livekit` or `lk-jwt-service`. LiveKit reads its file **only when it starts** | the media ports, and the secret the two services share. See [doc/calls.md](../calls.md#the-three-services) |
| `deploy/Caddyfile` | Caddy | after `docker compose -f docker-compose.prod.yml restart proxy` | TLS, and which address goes to which service. The host names themselves come from `.env` |

Two of these are mounted into their container one file at a time:
`deploy/Caddyfile` and `deploy/rtc/livekit.yaml`. Docker binds such a file by
inode, so an editor that saves by writing a new file leaves the container
holding the old one. Every command then says it worked, and nothing has
changed. Restart the service after editing either; see
[Upgrading](installation.md#upgrading).

## What you might want to change

| To … | Set | In | Explained in |
|---|---|---|---|
| fill in the server address on the sign-in screen | `homeserver.default` | `client-config.json` | [admin-configuration](../admin-configuration.md#homeserverdefault) |
| decide who may create an account | `enable_registration`, off as installed | `homeserver.yaml` | [step 5](installation.md#5-point-the-homeserver-at-postgresql) |
| decide how long somebody stays signed in | `session.keepSignedIn`, and with `true` also `refresh_token_lifetime` | `client-config.json` and `homeserver.yaml` | [Staying signed in](../admin-configuration.md#staying-signed-in) |
| make read receipts or presence always on, always off, or each person's choice | `readReceipts`, `presence` | `client-config.json`; presence can also be switched off on the server | [Read receipts and presence](../admin-configuration.md#read-receipts-and-presence--the-two-policy-switches) |
| let people on this server find each other's channels | `room_list_publication_rules` | `homeserver.yaml` | [Public channels and the room directory](../admin-configuration.md#public-channels-and-the-room-directory) |
| decide which other servers this one talks to | `federation_domain_whitelist`, `allow_public_rooms_over_federation` | `homeserver.yaml` | the same section |
| switch link previews off | `urlPreview.enabled` **and** `url_preview_enabled`, both `false` | `client-config.json` and `homeserver.yaml` | [Disabling URL previews](../admin-configuration.md#disabling-url-previews) |
| let links in rooms that are not encrypted preview by themselves, instead of each waiting for somebody to ask | `urlPreview.openRooms: "automatic"`; the default is `"ask"`. Encrypted rooms ask whatever it says | `client-config.json` | [Making open rooms preview by themselves](../admin-configuration.md#making-open-rooms-preview-by-themselves) |
| preview the company's own sites without asking | `urlPreview.domains` | `client-config.json` | [Every link asks first](../admin-configuration.md#every-link-asks-first) |
| choose the language for people who have not chosen one | `language.default` | `client-config.json` | [Language](../admin-configuration.md#language) |
| switch reading aloud off | `readAloud.enabled` | `client-config.json` | [Reading messages aloud](../admin-configuration.md#reading-messages-aloud) |
| change the largest file somebody may upload | `max_upload_size` | `homeserver.yaml`. The proxy lets up to 100 MB through, so a larger limit needs `max_size` in `deploy/Caddyfile` too | the comment in [`deploy/Caddyfile`](../../deploy/Caddyfile) |
| run another version of the client, the homeserver or a call service | `TRAPEZ_CLIENT_IMAGE`, `SYNAPSE_VERSION`, `LIVEKIT_VERSION`, `LK_JWT_SERVICE_VERSION` | `.env` | [Upgrading](installation.md#upgrading) and the comments in `.env.example` |
| move the call media ports | `TRAPEZ_RTC_UDP_PORT`, `TRAPEZ_RTC_TCP_PORT` **and** the same numbers in `deploy/rtc/livekit.yaml` | `.env` and `livekit.yaml` | [Ports](../calls.md#ports); `python3 scripts/check-rtc.py --static` refuses the two disagreeing |
| see real addresses of visitors who come over IPv6 | `TRAPEZ_IPV6`, plus a change to Docker itself | `.env` | [Visitors who come over IPv6](installation.md#before-the-first-start-visitors-who-come-over-ipv6) |
| let phones get push notifications through another Matrix app's push gateway | `TRAPEZ_PUSH=on`, off by default. Off, the proxy refuses `pushers/set`, so no app can hand notifications to a gateway and from there to Apple or Google. Pushers registered before stay until that device signs out | `.env` | the comment in [`deploy/Caddyfile`](../../deploy/Caddyfile); [mobile.md](../mobile.md#what-an-operator-can-switch-off) |
| see every request the proxy answered, to find a fault | `TRAPEZ_DEBUG_ACCESS_LOG=on`, off by default. Each line holds a visitor's IP address: switch it off again afterwards | `.env` | the comment in [`deploy/Caddyfile`](../../deploy/Caddyfile) |
| get the certificate through DNS rather than port 80 | a way of working, not a setting | — | [dns-01-certificates.md](dns-01-certificates.md) |
| let people schedule a message further ahead than a month, or less far | `max_event_delay_duration`, `31d` as delivered. Calls use the same setting for seconds, so keep it at least a few minutes | `data/synapse/matrix-rtc.yaml` | [Sending later](../message-actions.md#sending-later) |
| keep the media store from growing without end | `media_retention` | `homeserver.yaml`. This stack does not set it, and nothing is deleted until somebody does | [Synapse's documentation](https://element-hq.github.io/synapse/latest/usage/configuration/config_documentation.html) |

Where two files carry one decision, as previews and presence do, the client's
setting decides what Trapez offers people. The server's setting decides what
the server will do for any client, and it is the only one that binds a Matrix
client other than Trapez. Each linked section says how far each half reaches.

## What no setting does

**No setting lets an administrator read encrypted messages.** There is no
master key to switch on, and none will be added on request
([doc/encryption.md](../encryption.md#no-spare-key)). For the same reason no
setting resets somebody's lost recovery key: see
[The one thing a backup cannot contain](installation.md#the-one-thing-a-backup-cannot-contain).
