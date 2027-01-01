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
```

If the file is missing or malformed, every setting falls back to its default.
A file that sets only some of them keeps the defaults for the rest, so you can
write just the one line you care about.

So a setting that is missing from a file is not a fault: it stands at its
default. The difference shows after an update. A setting that is written down
keeps its value; one that is left out follows Trapez if the default changes.

### `homeserver.default`

What the **Server** field on the sign-in screen is filled in with. Set it, and
nobody signing in has to know their own server's address.

It is a default, not a restriction: the field stays editable, which is what
lets somebody with an account on another federated server sign in here. If
someone has started typing their own address, a config file that arrives late
does not overwrite it.

Default: `http://localhost:8008` — the development homeserver. A production
instance that forgets to set this shows its users `localhost`, which is wrong
in a way they can see, rather than wrong in a way that hides.

---

## Staying signed in

```json
{ "session": { "keepSignedIn": false } }
```

Default: `false`.

Trapez keeps the access token in a service worker, and the page itself never
holds it. With this setting off — the default — the token is held in that
worker's memory and written nowhere at all. Nothing on the disk is a
credential, so nothing on the disk is worth stealing.

The price is that a session ends when the token does. That is when the browser
is closed, and also when the browser decides to stop a worker that has had
nothing to do for a while — a tab left in the background long enough. The
person signs in again with their password. **The device is kept**: the same
device id, the same encryption keys, the same verification, and the history on
that machine stays readable. It costs a password and nothing more.

Set it to `true` and the worker keeps a refresh token in its own database, so
a session survives both. Who this is for: an installation whose machines are
managed, where a password several times a day is a real cost and the disks are
encrypted anyway.

### What `true` actually costs

A refresh token on the disk is a credential on the disk. A service worker's
database is not a vault — it is the same origin as the page, and a script
injected into the page could open it. The honest summary is in
[security.md](../doc/security.md#two-modes-and-the-switch-between-them): the
page still never handles the token, which is most of the value; what you give
up is "there is nothing there to take".

Be clear-eyed about what managed clients do for you here. Disk encryption and
endpoint software protect a machine at rest, and against a stolen laptop they
work. They do nothing about a script running inside the page, which is the
threat this setting is really about: for that script the disk is unlocked and
the endpoint software is content.

### How long such a session lasts is the homeserver's decision

Not the client's. With this setting on, Trapez asks Synapse for a refresh
token at sign-in, and Synapse decides how long it and the access tokens it
mints remain valid:

```yaml
# homeserver.yaml
refreshable_access_token_lifetime: 5m
refresh_token_lifetime: 24h
```

`refresh_token_lifetime` is the one that matters here: it is how long somebody
can come back without typing a password. Leave it unset and a kept session
lasts until it is signed out or the device is removed, which for a product
sold on its handling of credentials is not a good default to inherit silently.
A working day is a defensible number; pick one deliberately.

Turning the setting back off takes effect for the people already signed in,
not only for the next ones: the stored copy is deleted the next time their
browser reads the configuration. It does not sign them out — their session
carries on in memory until that worker stops, and then behaves as the default
mode does.

### Trapez needs https either way

A browser refuses to start a service worker on a page served over plain http,
and the sign-in depends on one. Over http Trapez says so in the form rather
than failing after the password is typed. `localhost` counts as secure, so
development is unaffected. Encryption has the same requirement, so this is one
more reason for TLS rather than a new one.

---

## Read receipts and presence — the two policy switches

Read receipts say when somebody read a message. Presence says when they were
at their desk. Both are *Verhaltenskontrolle* in the sense of
§ 87 Abs. 1 Nr. 6 BetrVG: in a German company with a works council, their use
is subject to co-determination, and the agreement that comes out of that
negotiation can say three different things. So each is a switch with three
states, and they are **two separate switches** — a works council that agrees
to one has not agreed to the other.

```json
{
  "readReceipts": { "mode": "user", "userDefault": false },
  "presence":     { "mode": "user", "userDefault": true }
}
```

| `mode` | What happens |
|---|---|
| `on` | On for everybody. The setting is shown in the client, with a line saying an administrator set it, and cannot be switched off there. |
| `off` | Off for everybody. The setting does not appear in the client's interface at all. |
| `user` | Each person decides. `userDefault` is what they start with, before they have chosen. |

`userDefault` is read only in `user` mode. A `mode` Trapez does not recognise
— a typo in a hand-edited file — is treated as `off`, hidden and unchangeable.
That direction is deliberate: the failure worth preventing is a deployment
that believes it switched read receipts off and is quietly sending them.

Defaults, if you write neither: `user` for both, read receipts starting off
and presence starting on. Those are what the client did before these switches
existed, so upgrading changes nothing about anybody until somebody chooses.

Where a person may choose, they do it under **Privacy** in the header of the
conversation area. The choice is kept in that browser.

### How far this reaches — read this before signing anything

**Read receipts: a client promise, not a server guarantee.**

With `mode: "off"`, this client does not send `m.read` for the account signed
in to it. That is the whole of what it can promise. Matrix is a federated,
multi-client protocol: the same account opened in Element, in a phone app or
in any other Matrix client sends that client's receipts, and this
configuration file has no reach over them. Synapse has no setting that
switches read receipts off server-side — they are part of the client-server
API, and a homeserver that refused them would not be a Matrix homeserver.

So a works-council agreement covering read receipts has to rest on the
organisation controlling which clients are used, not on this switch alone.
Write it that way. An agreement that says "the system does not record who read
what" would be wrong the first time somebody installs Element.

**Presence: this switch, and a real one in Synapse.**

With `mode: "off"`, this client tells Synapse `set_presence=offline` on every
sync, so the server is never told the person is at their desk. That has the
same limit as above — another client has its own behaviour. Unlike receipts,
presence *can* be switched off properly, at the server, for everybody and
every client:

```yaml
presence:
  enabled: false
```

in `homeserver.yaml`, then restart Synapse:

```bash
docker compose restart matrix-backend                               # development
docker compose -f docker-compose.prod.yml restart matrix-backend    # production
```

**Recommendation:** where presence is not wanted, set both — `"mode": "off"`
here so the interface does not offer something that will not work, and
`presence.enabled: false` in Synapse so it is actually true. Where read
receipts are not wanted, set `"mode": "off"` here and say in the agreement
that it holds for the Trapez client.

### What stays working either way

Unread counts — the "new messages" line inside a conversation and the count beside
its name in the list — do **not** depend on read receipts.
Trapez remembers how far you have read in the browser you are reading in, and
counts from that. A deployment with receipts switched off still shows you what
arrived while you were away; it simply does not tell anybody else. The cost is
that the count is per browser rather than per account — read a channel on your
laptop and your phone will still show it as unread.

---

## Public channels and the room directory

A channel created with **Public channel** switched on may be joined by anybody
on the server. Whether anybody can *find* it is a separate question, answered
by the homeserver: Browse Channels shows the server's room directory, and
Synapse decides who may put a channel there with `room_list_publication_rules`.

Trapez takes "public" to mean what a person creating such a channel expects:
**everybody with an account on this server can see it.** For that the
homeserver needs

```yaml
room_list_publication_rules:
  - action: allow
```

Synapse's default is an empty list, which allows nobody. On such a server
Synapse still creates a channel asked for public, and leaves it out of the
directory without a word: open to anybody, found by nobody.

**Trapez does not leave such a channel hidden.** When the server refuses to
list a channel as it is being created, Trapez makes it invite-only at once and
tells its creator so. A public channel that nobody can find is only a hidden
one. A channel you need an invitation for is something everybody understands.
So on a server without the rule, nobody can create a public channel at all:
every one asked for comes out invite-only, and unencrypted, as it was created
public. A listing that merely failed (a network error, a server error) leaves
the channel public, and the dialog offers to try again.

This is what the Trapez client does. Another Matrix client on the same
account can still create a public room that is not listed, so the rule above
is the real fix, not the client.

Channels left unlisted before this, or by another client, are marked *not
listed* in Browse Channels. Whoever moderates one gets a **List** button for
when the server allows it. Such channels are not closed: people may already
have joined them through their address.

**Other servers are a different question, with different settings.** Whether
a room is visible outside this homeserver is decided by federation:

| Setting | What it decides |
|---|---|
| The **Open to other servers** switch when a channel is created (`m.federate`) | Whether people on other servers can take part in that channel at all. Cannot be changed later |
| `allow_public_rooms_over_federation` | Whether other servers may read this server's directory. Off by default |
| `federation_domain_whitelist` | Which servers this one talks to at all. An empty list means none |

A `deny` in `room_list_publication_rules` protects nothing that these do not
already protect. The directory needs a signed-in account to read
(`/publicRooms` answers 401 without one), and with the directory closed to
federation nobody outside the server sees it either way. What the `deny` does
take away is the one thing the setting is for: people on your own server
finding each other's channels. The Trapez test instance made exactly that
mistake once, in a configuration written by somebody who had just been reading
the federation settings — which is why it is spelled out here.

A channel made while listing was refused stays unlisted when the rule changes:
the configuration lists nothing by itself. Somebody who moderates the channel
lists it from Browse Channels. Without the client, the same request by hand,
with that person's access token — it is the ordinary client API, no admin
endpoint involved:

```bash
curl -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"visibility": "public"}' \
  "https://matrix.example.org/_matrix/client/v3/directory/list/room/$ROOM_ID"
```

It answers `{}`. A `GET` on the same address reads the listing back, `private`
before and `public` after. A `403` with "Not allowed to publish room" means
the rule still says no.

A narrower rule is possible: Synapse matches on `user_id`, `alias` and
`room_id` patterns, so listing can be limited to some people or some channel
names. Whoever the rule leaves out gets an invite-only channel when they ask
for a public one, and is told so. Synapse's
[room directory documentation](https://element-hq.github.io/synapse/latest/usage/configuration/config_documentation.html#room_list_publication_rules)
has the details.

## URL link previews

When a user sends a message containing an `https://` URL, Trapez can display a preview card showing the page title, description, and thumbnail image.

### How the data flows

1. Somebody presses *Show a preview* under a link, or the link is one that previews without asking (see below).
2. The frontend calls the Synapse API: `GET /_matrix/client/v3/preview_url?url=<url>`.
3. **Synapse** (the server, not the browser) fetches the external URL and caches the OG metadata.
4. The thumbnail image is stored by Synapse as a media item (`mxc://` URI) and served through the authenticated media endpoint — the user's browser never contacts the third-party site directly.

### Every link asks first

None of the above happens by itself, in any room. Under a link there is a
button, *Show a preview of example.org*, with a line that says what pressing
it costs, and that cost depends on the room:

- **In a room Synapse can read**, the line is *Your server fetches it, so the
  site learns that its link was shared here*. Synapse reads the message
  anyway, so asking it tells it nothing new. The site is the one that learns
  something: Synapse visits the page, from the server's address and under its
  own name, so the site's owner can see that somebody on this server passed
  the link round. A link meant for one person, such as a shared document, a
  sign-in link or an unsubscribe link, is opened by a machine that nobody
  asked to open it. People know the question from websites that ask before
  they show an embedded video.
- **In an encrypted room**, the line is *Your server fetches it, and sees the
  link to do so*. Step 2 would hand Synapse a link out of a room it cannot
  read — the client giving away by the side door exactly what the encryption
  was for.

Pressing runs the steps above for that one link; nothing else in the room is
sent. The answer holds for that link in that room until the page is closed.

**A preview the browser already holds** is shown in a room Synapse can read
without the question, with the line *Loaded at 10:13. The site was not asked
again.* The site is not visited, and the server learns nothing it did not
already read. Synapse does not say when it fetched a page, so the time is
when this browser got the preview. Synapse (1.167) keeps a preview for an
hour, so the page may have looked like that up to an hour earlier.

Not in an encrypted room. There a remembered preview is not shown before the
press either, for instance when the same link was posted in an open channel
earlier. Its text would come from memory, but its picture is fetched from the
server whenever it is drawn, and the server made that picture for exactly
this link: drawing it would tell the server what the encrypted message linked
to. After the press, the remembered preview spares the second request.
Taking a domain off a list brings the question back for its links in
encrypted rooms, the ones already shown included.

With previews switched off here (`urlPreview.enabled: false`) there is no
button either, because there would be nothing to fetch. See
[doc/encryption.md](encryption.md).

#### Making open rooms preview by themselves

`urlPreview.openRooms` says what happens in rooms Synapse can read:

```json
{
  "urlPreview": {
    "enabled": true,
    "openRooms": "automatic"
  }
}
```

| Value | Effect |
|---|---|
| `"ask"` (default) | A link shows the button first, as described above. |
| `"automatic"` | Synapse fetches the preview as soon as the message is drawn, as Trapez did before this setting existed. |

Anything else counts as `"ask"`: a misspelt value should cost a press, not a
link. Encrypted rooms ask whatever this says. When it is `"automatic"`, the
Privacy panel tells everybody: *In conversations that are not encrypted,
every link shows its preview without asking. Your administrator has set it
so.*

#### A promise of this client, not of the server

Asking first is something Trapez does, not something Synapse enforces.
Synapse has no list of who may ask for a preview, only a list of addresses it
will not fetch (`url_preview_url_blacklist`). Another Matrix client on the
same server, Element for instance, may fetch previews by itself, and so may
the clients of people on other servers in a federated room, through their own
homeserver. To make sure your server never visits a linked site, switch
previews off in Synapse (*Level 2* below).

#### Domains that preview without asking

Two lists lift the question for the domains on them, in every room.

**The operator's**, `urlPreview.domains` in `config.json`:

```json
{
  "urlPreview": {
    "enabled": true,
    "domains": ["intranet.example.com", "git.example.com"]
  }
}
```

The list used to be called `encryptedRoomDomains`, when it applied to
encrypted rooms only. That name is still read, and entries under both names
count.

A link to a listed domain, or to anything under it (`wiki.intranet.example.com`),
previews in every room without anybody pressing. In an encrypted room that
means Synapse is told every such link without anybody being asked. That is
the point for a company's own intranet, ticket tracker or code forge, whose
links are the company's business in the first place, and it is why the list
belongs to whoever runs the installation. Nobody has to wonder about it: the
Privacy panel shows the list to everybody under *Set by your administrator*,
and nobody can take a domain off it there. An entry that is not a domain is
ignored; `*.example.com`, a whole URL and a leading `www.` are understood and
reduced to the domain.

**Each person's own.** Under a link there is a second button, *Always show
previews from example.org*, and the Privacy panel adds and removes domains by
hand. The list is kept in the person's account as
`chat.trapez.preview_domains` account data, so that it applies on every device
they sign in on. Account data is not encrypted: whoever runs the homeserver can
read the list — a list of domains, read by the same server that fetches every
preview on it. See [doc/security.md](security.md#the-preview-list-is-readable-by-the-server).

With previews switched off (`urlPreview.enabled: false`) neither list does
anything, and the Privacy panel shows neither.

### Previews that come with the message

Some clients fetch the preview themselves, on their sender's server, and send
it inside the message (`com.beeper.linkpreviews`; Beeper's clients and the
mautrix bridges do). In an encrypted room it travels encrypted with the
message, picture included. Trapez shows such a preview as it is: nobody's
server is asked anything to show it, not yours and not the reader's, and
nobody presses a button for it. A message whose sender removed the preview
shows none, and Trapez does not fetch one in its place.

Because nothing is fetched to show one, it is shown even where
`urlPreview.enabled` is `false`: that switch decides whether *your* server
fetches pages, and here it fetches none. The picture is a file in the room,
fetched from the media store like any attachment.

What such a preview cannot be: checked. A preview your server fetched says
what the page said when your server asked. A preview that came with a message
says what its sender says the page is, and a sender can write any title under
any link. So Trapez shows one only under the link it was sent for, takes the
site's name on the card from that link and never from the card, and says
whose preview it is: *Preview sent by Fred.*

### Adding a preview to a message

Trapez sends previews the same way. When what somebody is writing contains a
link, the message box offers *Add a preview of example.org*. Pressing it asks
their own server for the preview, once, and shows the card under the box with
the line *Goes along with the message*. When the message is sent, the card goes
inside it. In an encrypted room it is encrypted with the message, and its
picture is copied into the room as an encrypted file, the same way as an
attachment. A picture over 1 MB is left out; the words still go.

What this changes is who fetches. Without it, every reader's server fetches the
page for itself, as each reader presses the button. With it, one server fetches
it, the sender's, when they press. The readers' servers fetch nothing and
learn nothing. In an encrypted room the sender's server is told the link, as
the hint under the box says: *Your server fetches it once, and sees the link to
do so. It is encrypted with the message.*

- **Nothing added**: the message goes without a preview, as before, and each
  reader sees the button under the link.
- **Removed** with the ×: the message says that its sender removed the preview
  (an empty list), so no reader's client fetches one in its place. *Add it
  again* undoes that before sending.
- **Never by itself.** The box fetches only when the person presses, in every
  room: also for a domain on a list, and also with `openRooms: "automatic"`,
  which make links under a message preview without the question. A link being
  written is not yet a link that was shared. It may still change, or not be
  sent at all, and a visit to the page while somebody types would tell the
  site about the link before anybody else saw it.

What it costs in storage. A preview Synapse fetches for a reader lives in its
URL cache: the preview for one hour, flat, whatever the page's own cache
headers say, and the picture it downloaded for it for two days (Synapse
1.167, `synapse/media/url_previewer.py`). A preview inside a message is part
of the message and stays as long as the message does, and its picture is
a file of the room: a scaled copy, at most 800×600 pixels and 1 MB, for every
link somebody previews. In an encrypted room that copy is ciphertext under no
name, with what that means for the media store
([Files](encryption.md#files)), and it ages out under the same
`media_retention` rules as any other file. On a test instance this is nothing;
on a server that keeps everything it is a line in the disk budget.

The switch therefore decides three things, and they are worth telling apart
before turning it off. `urlPreview.enabled: false` means this server fetches
no pages. It does not mean nobody here sees a preview: previews inside other
people's messages still appear. And it means nobody here can add one to a
message, because adding one is a fetch. Somebody who turns previews off to
keep the server from reaching out has also decided that their own people send
no cards, whether they meant to or not.

With `urlPreview.enabled: false` the box offers nothing: this server fetches
no previews, so there is nothing to add. With previews off in Synapse
(Level 2 below) the box says *There is no preview for this link*, and the
message goes without one.

### Privacy implications (GDPR)

- The user's **browser IP is never exposed** to the third-party website.
- The **Synapse server's IP** contacts the external site. Under GDPR this counts as processing personal data (the URL may contain identifiers) on behalf of your users, even though it is server-side.
- A preview is fetched when somebody **asks for it**, under a link or in the message box, or when its domain is listed, or, with `openRooms: "automatic"`, when anyone **renders** a message with the link in a room Synapse can read. Synapse caches results to limit repeated requests, but a first fetch per URL (per cache TTL) does occur.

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

Reload the page. No link shows a preview button or a card of its own, the message box offers none, and no preview API calls are made from the client. The Privacy panel says so.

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

Neither level hides a preview that came inside a message from another
client: showing it fetches nothing, so there is nothing to switch off. See
[Previews that come with the message](#previews-that-come-with-the-message).

**Recommendation:** disable at both levels for a GDPR-conservative deployment. Enable only if users have been informed and consent has been obtained via your privacy notice.

---

## Reading messages aloud

```json
{ "readAloud": { "enabled": true } }
```

Default: `true`. Only a real `false` turns it off.

People can have a message read out to them, or have new messages in the open
channel read out as they arrive. The speech is made by the browser on the
device. Browsers also list voices that are not on the device: Chrome's
*Google* voices and Edge's *Online* voices send the text to Google or
Microsoft to be spoken. Trapez never offers or uses those. It speaks only with a
voice the browser reports as installed locally, and on a device that has
none, the function does not appear. So reading aloud sends nothing anywhere,
including messages from end-to-end encrypted rooms.

**Chrome on Linux** is the case to know about: it may report no installed voice
even where the system can speak (`spd-say hello` is heard), and reading aloud is
then missing. Seen on a Linux laptop on 1 January 2027, and solved there by
starting Chrome with a switch that connects it to the system's speech service:

```bash
google-chrome --enable-speech-dispatcher
```

Close every Chrome window first, or the switch is ignored. On managed machines
it belongs in the launcher. To see what a browser reports, run
`speechSynthesis.getVoices().filter(v => v.localService).length` in its
console: `0` means there is nothing Trapez may use.

What it does do is make a message audible to anyone near the speaker. Set
`false` where that matters more than the function, for instance on shared
machines in an open office; the button on each message and the panel in the
channel header then disappear. Each person's choice of voice, speed and pitch
is kept in their browser, not in their account, because voices differ from
one device to the next.

---

## Language

```json
{ "language": { "default": "device" } }
```

Default: `"device"`. Also possible: `"en"`, `"de"` (German, addressing people
as "Sie") or `"de-x-informal"` (German with "du").

The language for everybody who has not chosen one. `device` follows each
browser's own languages, and English where Trapez has none of them; a German
browser gets the formal German. `de` speaks German to everybody until they
choose otherwise, which suits an
installation whose people mostly read German but whose browsers are set to
English.

It is a default, not a lock: everybody can choose their language in the
Display panel or on the sign-in screen, and that choice wins. Somebody who
picked *Same as this device* keeps it when the default changes later;
somebody who never picked follows the new default on the next page load. An
unknown value, a typo included, means `device`.

How the choice is stored, and what the server can read of it, is in
[doc/i18n.md](i18n.md#how-the-language-is-chosen).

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

**Desktop notifications do not change this.** Trapez registers no pusher and no push
gateway, and the production proxy refuses one from any other app unless `TRAPEZ_PUSH=on`
(see [configuration.md](operations/configuration.md)). A notification is raised by the browser tab that is already open, from the
`/sync` stream it is already running, so no message text, room name or user identifier
reaches a third party. The cost is stated rather than hidden: notifications arrive only
while a Trapez tab is open. A phone that buzzes with the application closed would need a
push gateway, and a push gateway is somebody else's server.
See [search-and-notifications.md](search-and-notifications.md).

> **Previews are fetched on request.** In every room a preview waits for somebody to
> press the button under the link, because Synapse visiting the page tells the site
> that its link was shared here; in an encrypted room it would also tell Synapse the
> link. Domains on the operator's list or a person's own preview without the question,
> and the operator can make rooms Synapse can read preview by themselves. Either way it
> is Synapse that fetches, never the browser.
> See [Every link asks first](#every-link-asks-first).

---

## Authenticated media

Synapse is configured with `enable_authenticated_media: true` (the default from Synapse ≥ 1.118). All media — including avatars and file attachments — requires a valid Bearer token to access. Unauthenticated `/_matrix/media/v3/` endpoints are disabled.

Do **not** set `enable_authenticated_media: false`. Doing so would allow any unauthenticated party with a direct media URL to download files without logging in, which is incompatible with GDPR data minimisation requirements and relevant sector regulations (e.g., DORA).
