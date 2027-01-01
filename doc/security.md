# What this client keeps, and where

> **Partial.** This page covers what the browser keeps and where the access
> token lives. The threat model proper and the reporting route for security
> problems are still to be written — see [ROADMAP.md](../ROADMAP.md).

Trapez runs in a browser, and a browser is a machine other people also use. So
the question is not only what the server knows, but what stays behind on the
desk after somebody closes the lid.

## Where things are kept

| | What | Survives a reload | Survives the browser closing | Survives signing out |
|---|---|---|---|---|
| `localStorage` | Who you are: server, user id, device id | yes | yes | **no** — deleted |
| IndexedDB | Everything synced: rooms, members, messages, sync position | yes | yes | **no** — deleted |
| IndexedDB | This device's encryption keys | yes | yes | **no** — deleted |
| A service worker's memory | The access token | yes | **no** | **no** |
| `localStorage` | The display settings: contrast, controls, text size | yes | yes | yes — they are about the screen, not the person, and the sign-in screen is drawn with them |
| The account, on the homeserver | The same display settings, as account data (`chat.trapez.display`) | yes | yes | yes |
| The account, on the homeserver | The domains whose link previews load without asking, as account data (`chat.trapez.preview_domains`) | yes | yes | yes |
| `localStorage` | The language chosen, if one was: `en`, `de`, `de-x-informal` or `device` | yes | yes | yes — the sign-in screen speaks it |
| `localStorage` | The text of messages and [reminders](message-actions.md#reminders) scheduled from this browser and not yet sent, with their conversation and time. In plain text: in an encrypted conversation the server holds only ciphertext and could not show them back ([Sending later](message-actions.md#sending-later)) | yes | yes | **no** — deleted. The server still sends them |
| The account, on the homeserver | The same choice, as account data (`chat.trapez.language`) | yes | yes | yes |
| `localStorage` | Whether this device blurs the camera's background in calls, or was found too slow to (`trapez.call.blur`: `on` or `slow`; the call bar takes `slow` back on request) | yes | yes | yes — it is about this device's camera and what the machine can do, and the next person to use it starts blurred, which errs the safe way. Never in the account: see [Blurring the background](calls.md#blurring-the-background) |
| `localStorage` | The microphone and the camera last chosen in a call, under the account (`trapez.call.devices.v1:<user id>`): the browser's ids for them, not their names | yes | yes | **no** — deleted. Never in the account: a browser's id for a device names nothing on another machine. See [Choosing a microphone and a camera](calls.md#choosing-a-microphone-and-a-camera) |

The access token is the odd one out, and deliberately so. It is the only thing
in that list that is a credential, and it is the only thing that is not
written down. See [The access token is not in the page](#the-access-token-is-not-in-the-page).

## The display settings are plain values

High contrast, large controls and the text size are kept in the account, so that
a phone and a laptop look the same. Account data is not encrypted: whoever runs
the homeserver can read it in the database. A stored *"low-vision mode: on"*
would tell them something about a person's health, which the GDPR treats as a
special category (Art. 9). So the account holds only what the screen looks
like — `{"contrast": "high", "controls": "large", "text_scale": 150}` — and
never the name of the preset that chose it. High contrast and large text are
chosen for glare, a projector or a long day as often as for eyesight, and the
values do not say which.

Contrast has a third value, `device`, which is the default: high contrast then
comes on whenever the phone or computer asks for it (`prefers-contrast: more`,
which the browser tells every page it opens). What the device answered is
never stored, neither in the account nor in the browser — it is a fact about
one machine at one moment, and an accessibility setting of the device besides.
Only a choice somebody makes in Trapez is written down.

## The preview list is readable by the server

A link preview is fetched only when somebody asks; in an encrypted room that
matters most, because the homeserver fetches it and has to be told the link.
Each person can name
domains whose previews load without asking, and that list is kept in their
account, so that it applies on every device. Account data is not encrypted, so
whoever runs the homeserver can read which domains are on it. That was a
choice, against keeping the list on each device: the same server is told every
link on the list whenever a preview is fetched, so the list tells it little
that the previews do not. The administrator's list, in `config.json`, is
public to everybody using the installation, and the Privacy panel shows it.

## Why there is a database at all

Until M3 there was none. `createClient` was called without a store, which means
in-memory: every page load asked the homeserver for the world again and showed
nothing until it answered. On an account with a few busy channels that is
seconds of blank screen, every single time.

It is also a precondition rather than a convenience. Rust crypto will not start
without somewhere durable to keep this device's identity keys and the Megolm
sessions it has been given — so encryption, the rest of M3, could not begin
before this.

## One set of databases per account

The names are `matrix-js-sdk:trapez-<user id>` for what has been synced, and
`trapez-crypto-<user id>::matrix-sdk-crypto` for the keys — the user id
percent-encoded in both.

Per account, not per browser: two colleagues sharing a machine must not share a
store, and neither must one person's two accounts.

Percent-encoded rather than cleaned up, and that is not fussiness. A Matrix user
id is `@localpart:server`, and the obvious treatment — replace `@` and `:` with
an underscore — maps `@a:b.org` and `@a_b.org` onto the same name. Two accounts
would then open one database, and the second to sign in would be reading the
first one's rooms. Percent-encoding is reversible, so it cannot collide. There
is a test that says so.

The key store needs this more than the synced data does, and does not get it by
default: matrix-js-sdk names that database the same for every account, so two
people on one machine would be writing device keys into one place. Trapez names
it after the account instead.

## Signing out deletes it

Not tidiness — the point. Everything this account synced sits in a database that
outlives the page, and so do this device's encryption keys; the next person at
this machine can open both in the developer tools. So signing out deletes every database belonging to that account — the keys
above all — and a browser test checks that they are gone afterwards rather than
merely out of sight.

What it cannot do is reach another tab: if the same account is open elsewhere,
the deletion happens when that tab lets go. The sign-out does not wait for it.

What it does wait for is the key backup. Deleting the keys is safe only if the
backup holds them, so signing out first brings the backup up to date and goes
ahead by itself once it is, which takes a few seconds. It asks before deleting
anything the backup does not hold: on a device that was never unlocked, on an
account without recovery, or when the upload does not finish. See
[encryption.md](encryption.md#signing-out-keeps-the-keys-first).

## A browser that refuses

Firefox in a private window has had an `indexedDB` that exists and then throws
the moment it is used; Safari has had its own ways of saying no. That must not
stop anybody signing in. The store is opened once the client that owns it has
been built and before it starts syncing, and a refusal is answered with a
shrug: the half-opened store is swapped for one that keeps everything in
memory, and the session syncs from scratch, slower but working.

The order is not a detail. The store used to be opened *before* the client was
built, to catch a refusal earlier. Opening it reads everybody's stored
presence, and only a client can turn those into people, so it worked on the
first page load — an empty database — and threw on every load after it. The
throw was caught as a refusal, and every page load synced from scratch while
looking exactly like a working one. Found in a console log from the test
instance; the browser test *what was synced is kept* fails without the fix.

## The recovery key is never stored

The key that protects everything else is held in a variable for as long as the
page is open, and nowhere else: not in `localStorage`, not in IndexedDB, not in
a cookie. A wrong key is forgotten again immediately rather than lingering as a
half-answer to the next question.

That is deliberate, and it has a cost: close the tab, and the key has to be
typed again on the next device that needs it. The alternative — keeping it
somewhere a script could reach — would make the sign-out above a gesture, since
the keys would be gone but the means to fetch them again would not.

The server holds what the key protects, encrypted with it. It cannot open them,
and neither can an administrator. That is the no-spare-key rule in
[doc/encryption.md](encryption.md), kept by arithmetic rather than by promise.

Which also means there is nobody to ask when the key is gone. What that costs,
and what it does not, is written down in
[doc/encryption.md](encryption.md#if-the-recovery-key-is-lost) — and what an
organisation has to decide before it hands this to people is in
[doc/operations/installation.md](operations/installation.md).

## The access token is not in the page

Until M3 it was, in `localStorage`, and that was the weakest point in the
client. A token there is a full credential: one line of injected JavaScript
reads it, and the copy keeps working from anywhere in the world until somebody
revokes it. Nothing about it is tied to this browser, this device or this
session.

It now lives in a service worker —
[`frontend/public/session-worker.js`](../frontend/public/session-worker.js) —
and the page never sees it.

### How it works

The Matrix client is built with a placeholder where the token goes, so every
request it makes arrives at the worker carrying
`Authorization: Bearer trapez-session-worker`. The worker swaps that for the
real token on the way out. The same marker is used by the two places that ask
the homeserver directly rather than through the Matrix client — pictures and
file downloads — through `authedFetch`.

The token is taken straight out of the sign-in response, before the page is
handed the body: the worker reads the answer to `/login` or `/register`,
keeps `access_token`, `refresh_token` and `expires_in_ms`, and gives the page
what is left. So there is no moment at which the page held the credential and
then put it away. It was never given one.

Three rules the worker keeps, each with a test behind it:

- A request without the marker is none of its business and goes to the network
  untouched. This is not a cache and must never become one.
- A request *with* the marker that is not addressed to this session's
  homeserver is refused outright, and the marker is not passed on. That is the
  rule that keeps the session off every other server in the world.
- With no session, it answers the way the homeserver answers an expired token,
  and tells every open tab — so the screen goes back to the sign-in form
  rather than filling with requests that quietly fail.

A page the worker does not control sees none of this: its requests go
straight to the network, and a sign-in started there would hand the token to
the page. So the sign-in form waits until the worker is in charge. On a first
visit that happens when the worker activates. After a **forced reload**
(Ctrl+Shift+R, or Cmd+Shift+R) it does not: a forced reload is defined to
bypass service workers, so the page comes back uncontrolled while the worker
sits there active, and activation does not come again. The page then asks the
worker to take it over (`trapez-claim`, which calls `clients.claim()`). Until
that was added, a hard reload on the test instance left the form saying this
browser would not start the part of Trapez that holds the sign-in, and only a
second, ordinary reload got past it.

Asking is not always enough, and the page does two more things:

- **It fetches the current worker.** A browser looks for a new worker after an
  ordinary page load, never after a forced reload. A tab left open across an
  update and then force-reloaded still has the old worker, and a worker older
  than the question does not know what it is being asked. That is what
  happened on the test instance right after the fix above went out. The page
  therefore also calls `registration.update()`; a new worker takes pages over
  as it starts, and when the active one is current the call costs one request.
- **It reloads once, the ordinary way.** An ordinary reload is always handed
  to the active worker. If neither of the above worked within five seconds,
  the page reloads itself, and notes in the tab's `sessionStorage` that it did,
  so that a browser which never hands a page to a worker is not reloaded for
  ever. The second time it shows the message instead, and says to reload; if
  that does not help either, signing in is not possible in that browser.

And the password does not go out from a page the worker is not in charge of.
The button is disabled in that state, but a password manager that submits a
form by itself does not care about the button; the sign-in checks again, and
tries the same three things, before it sends anything. On the test instance
the form showed the refusal twice after a forced reload, once as the page's
condition and once as the answer to a sign-in that came back with the token
in it. Both are fixed: the token cannot get there any more, and the sentence
appears once.

### What this buys, and what it does not

It buys three things. The credential is out of `localStorage`, which is the
first place anything looking for one goes. No code in the page can leak it,
because no code in the page is given it — not a component, not a dependency,
not a stray `console.log`. And in the default mode it is written nowhere at
all, so there is nothing on the disk to take and nothing to find in a browser
profile copied off a machine.

It does not make Trapez immune to a script injected into the page. Such a
script could ask the worker to make requests in the user's name, exactly as
the real client does. What it could not do is carry the credential away — to
use later, from elsewhere, after the tab is closed, or against an API this
client never calls.

A service worker's storage is not a privilege boundary either. It is the same
origin, and a script on the page can open that database. The default mode's
claim is therefore the narrow, checkable one: there is nothing in there worth
taking. A browser test opens the worker's database from the page and reads it,
precisely to show that.

**The first line of defence is still the Content-Security-Policy and the
Markdown sanitiser.** This is the second. A page that can be injected into has
a serious problem whatever it does with its token; what this change decides is
how far that problem travels.

### Two modes, and the switch between them

| | Default | `session.keepSignedIn: true` |
|---|---|---|
| Where the token lives | the worker's memory | the same, plus a refresh token in its database |
| Written to disk | nothing | the refresh token |
| Survives a reload | yes | yes |
| Survives the browser closing | no | yes, until the homeserver's limit |
| Survives the browser pausing the worker | no | yes |

The default is the strict one, because the safe answer is the one that applies
to everybody who has not thought about the question. An installation whose
machines are managed — encrypted disks, a locked screen, software the company
controls — may decide that price is too high and turn the switch on; how to,
and what it is worth, is in
[admin-configuration.md](admin-configuration.md#staying-signed-in).

Worth saying plainly: managed clients argue for the switch less than they look
as though they do. Disk encryption and endpoint software protect a machine at
rest, and a credential on an encrypted disk is genuinely safer than one on a
bare disk. But the threat that decides where a token should live is a script
running inside the page, and for that script the disk is already unlocked and
the endpoint software is already satisfied.

### The browser may end a session before the person does

In the default mode the token is only ever in the worker's memory, and a
browser stops a worker that has had nothing to do for a while. While Trapez is
open and syncing that does not happen — the sync keeps the worker busy — but a
tab left in the background long enough can be frozen, and then the worker goes
and the session with it.

So in the default mode a session can end on its own, and not only when the
browser closes. Trapez handles it as a sign-out rather than as a fault: the
worker says so, the screen returns to the sign-in form, and **the device is
kept**. Signing in again reuses the same device id, so this device keeps its
encryption keys, its verification and its place in everyone else's device
list. The cost is a password, not a re-verification and not the recovery key.

The worker's word is a message to the page, and a message can miss a page
the phone had frozen at the time. So the page also listens to the Matrix
client itself: when any request finds its token refused, the client stops
syncing and says so, and that ends the session on screen the same way. The
form then says why it is there — *Your sign-in in this browser has ended* —
so that nobody is left wondering what they did.

A session can also stay valid while the server stops answering: a network
that drops idle connections, a server that is down, a laptop on a train.
Nothing is refused then, and the screen would keep showing what it last had
as if it were current. When no sync has come back for a minute and a half, or
the client has given up after several failures in a row, a bar says *Not
connected to the server*, and it goes by itself with the next answer. One
dropped answer does not set it off: a network that loses one idle request now
and then is common, and the next request makes up for it.

An update to the worker itself ends the session the same way. When a new
version of Trapez changes `session-worker.js`, the browser fetches the new
worker on the next page load and lets it take over at once, and the old
worker, with the token in its memory, is gone. In the default mode that
signs the person out, on the first reload after the update. The device is
kept, as above, and the notice an open tab shows for a new version says so
before its Reload button is pressed: the build writes a fingerprint of the
worker into `index.html`, so the tab can tell whether the update changes it. Most updates do not touch that file, and with the
switch on the session survives it, because the new worker finds the refresh
token in its database. Whether the old worker should hand the session over to
the new one, so that an update never costs a sign-in, is an open question in
[TODO.md](../TODO.md).

That cost is the honest argument for the switch above — and the reason
[SSO is on the roadmap](../ROADMAP.md). With an identity provider the browser
already has a session with, signing in again is a redirect rather than a
password, and the strict default stops costing anything at all. The work there
is not the client's side of it, which is small, but a test environment: an
identity provider in the browser-test stack, Synapse configured against it,
and accounts in both.

### Why not an `httpOnly` cookie

The other variant the plan weighed was a cookie the page cannot read, with a
small service in front of Synapse to set it and to turn it back into an
`Authorization` header. It was not built, for three reasons.

It needs a self-written component in the path of every request including every
`/sync`, which `agents.md` rules out and which is a poor thing to own. The
sign-in form lets a person type any homeserver, and a cookie set by our origin
is no use for a server somewhere else. And the property it adds over this
arrangement is narrow: the token is unreachable from JavaScript either way,
and a script on the page can make requests in the user's name either way —
with a cookie the browser attaches it without even being asked.

### Trapez needs https for this

A browser will not start a service worker on a page served over plain http.
Since the sign-in depends on one, Trapez cannot sign anybody in over http, and
it says so in the form instead of failing afterwards. `localhost` counts as
secure, so development is unaffected. Encryption already had the same
requirement — `crypto.subtle` is likewise refused in an insecure context — so
this adds a reason rather than a restriction. See
[operations/installation.md](operations/installation.md).

### What an upgrade does to somebody already signed in

It signs them out, once. A browser that ran an earlier version still has a
working token in `localStorage`; leaving it there would mean this change did
nothing for the people who were already using Trapez. So it is deleted on the
first start, and they sign in again — keeping their device, their keys and
their history.
