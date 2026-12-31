# Trapez on a phone — a concept

> **Nothing on this page exists yet**, apart from the push switch on the proxy. There is
> no app, no pusher and no push gateway.
> This is a proposal for the row *Ringing a locked phone* in
> [ROADMAP.md](../ROADMAP.md#after-m6), written to be argued with before any code is.
> What Trapez does today is in [calls.md](calls.md) and
> [search-and-notifications.md](search-and-notifications.md).

## Where this stands

Not a current task. Peter's view (31 December 2026): voice and video calls are only worth
offering if a call reaches somebody whose phone is in their pocket, and a browser cannot
ring reliably. So it will have to be something between a web app on the Home Screen and a
native app, which is the shape proposed below. Two conditions come with it, and both are
part of the plan, not afterthoughts:

- **What Apple, Google and anybody else learns is written down exactly**, before anything
  ships. See [Who learns what](#who-learns-what).
- **An operator can forbid the app** for their installation, for customers who cannot
  accept those parties. See [What an operator can switch off](#what-an-operator-can-switch-off).

Nothing is built until the implications on this page are decided.

## What it is for

A page that is not running cannot ring. Today a call reaches a phone only while Trapez
is open in front of somebody. The goal is that a locked phone rings, that Answer on the
lock screen leads to a conversation, and that a message is noticed with Trapez closed.

Seeing the same calls as other Matrix clients is not a goal, for the reasons in
[calls.md](calls.md#what-this-costs-and-the-one-thing-that-does-not-work-yet).

## Web app or store app

| | Web app on the Home Screen | App from the store |
|---|---|---|
| Message notification, app closed | Possible | Possible |
| Rings like a phone call on an iPhone | No | Possible, through PushKit and CallKit |
| Who carries the push | The browser maker | Apple, or Google |
| Whose push credentials | Each installation makes its own | One set, held by whoever publishes the app |

Web Push is the smaller step, and enough if a notification is enough. Only an app can
ring a locked iPhone like a phone call. The rest of this page is about the app.

## The proposed shape

The existing client in a native shell ([Capacitor](https://capacitorjs.com)), with three
parts written natively:

| Part | Where it runs |
|---|---|
| Conversations, encryption, call memberships, key exchange | The web client, as today |
| The session: holding and refreshing the token | Native |
| Push and the incoming-call screen | Native |
| Sound and picture of a call | Native, with LiveKit's Swift and Android SDKs |

Everything else stays one codebase. The browser client does not change its behaviour.

## Three things in the client that stand in the way

### 1. The sign-in depends on a service worker

The token lives in a service worker and the page never has it
([security.md](security.md#the-access-token-is-not-in-the-page)). Capacitor serves an
iPhone app from its own address scheme, and a service worker can only be registered from
http or https. The sign-in would refuse to start, as it does today on a page the worker
is not in charge of.

The app therefore needs a native part that does the same job and keeps the same promise:
it takes the token out of the sign-in answer, keeps it in the Keychain or Keystore, puts
it on requests to this session's homeserver and to no other, and never gives it to the
page. `src/matrix/sessionWorker.ts` is where the two would be swapped.

Two consequences:

- **The app has to stay signed in.** The browser's default, where nothing is written
  down, cannot work here: an app started by a push has nobody to ask for a password. The
  Keychain entry must be readable while the phone is locked, after it has been unlocked
  once since starting.
- **Only one part may refresh the token.** Two copies refreshing independently could
  invalidate each other. A homeserver with a short `refresh_token_lifetime` signs the
  phone out, and a signed-out phone does not ring. The app has to say so.

### 2. In an encrypted room, the ring is encrypted too

The homeserver sees an `m.room.encrypted` event and cannot tell a ring from a message
([calls.md](calls.md#ringing-in-an-encrypted-room)). Apple requires an app woken by a
call push to show a call, so guessing is not an option.

The proposal is one additional event, sent next to the encrypted ring and deliberately
not encrypted. It says that this room is being called, and nothing else: no name, no
text, no key. The encrypted ring stays the real one.

- **It is a wake-up, not a fact.** Any member of the room could send one. Once the client
  has the encrypted ring, that decides; if there is none, the call screen goes away.
- **The caller's name comes from the phone**, from a small list the app keeps of rooms
  and names. A room that is not on it reads *Incoming call*.
- **A muted room must stay silent.** Muting is a room rule, so the push rule for
  the signal has to be an *underride* rule, which ranks below it.

### 3. The keys of a call arrive only after joining

Each person has a key of their own, sent to the devices whose membership is visible, and
replaced when somebody joins or leaves
([calls.md](calls.md#how-it-works)). In `useCall.ts` the membership is published
first, then the pass for the media server is fetched, then the media connects. All of
that runs in `matrix-js-sdk`, in the web client.

So after Answer on a locked phone the web client has to start, sync, join and hand over
keys, and it has to **keep running for the whole call**, because the keys change during
it. Whether iOS lets a web view do that behind a locked screen is **the largest unknown
in this concept**, and the first thing to find out.

## Making the native media match the browser

Read from the source of the SDKs (Swift 2.21.0, and the Android SDK as of 2026-12-31),
not tried. Both can do what is needed, but their defaults do not match what `MatrixKeyProvider` in `callMedia.ts` does:

| Setting | Needed | Swift default | Android default |
|---|---|---|---|
| Shared key | `false` | `true` | `true` |
| Key derivation | HKDF | PBKDF2 | PBKDF2 |
| Key ring size | 256 | 16 | 16 |
| Ratchet window | 0 | 0 | 16 |

With separate keys, the Swift SDK does not switch to a new key of our own by itself:
`setCurrentKeyIndex` has to be called each time. Forgetting it would leave us sending
with a retired key, which is a fault nobody hears until somebody has left the call.

`CallMedia` in `callMedia.ts` is already an interface with a second implementation for
tests. A native one would be the third.

## The push gateway

The homeserver hands a push to a gateway, and the gateway hands it to Apple or Google.
The credentials belong to the published app, so **every installation whose people use
that app sends its pushes through the publisher's gateway**. That is a new kind of thing
for Trapez, which otherwise has no central service at all. Whoever builds the app
themselves uses their own credentials and their own gateway, so the address must be
configurable, and the credentials never go in the repository.

The gateway has to send a call as a call and a message as a message. Matrix sends every
notification to every pusher, and the format that carries only an event id does not say
which is which. The fuller format does, but gives the gateway more: the sender, the room,
and in a room that is not encrypted the text. What the gateway passes on to Apple or
Google should be the room and event id only.

Synapse confirms this: in the format that carries only an event id it drops the push
rule's tweaks on purpose, and the priority it sends is always high for an encrypted event
(read from its source, 2026-12-31). The fuller format adds the event type, the sender,
their display name and the room's name, and the event's content unless the operator sets
`push.include_content: false`. In an encrypted room the content is ciphertext anyway.

[Sygnal](https://github.com/element-hq/sygnal) does not make that distinction as it is:
for Apple, the kind of push is a fixed setting per app id, not a decision per event (read
from its source, 2026-12-31). It does load its senders as modules, so a small module of
ours looks possible and is preferable to writing a service, given the rule against
[a backend of our own](../CONTRIBUTING.md#architecture-rules). Sygnal is under the AGPL or
a commercial licence, unlike Trapez, so such a module belongs in a repository of its own.

## Who learns what

| | Today | With push |
|---|---|---|
| The operator's homeserver | That something encrypted was sent in a room | Also every ring: that a room was called, by whom and when, including calls nobody answered |
| The operator's media server | Who was in a call, from when to when ([calls.md](calls.md#what-the-media-server-still-knows)) | Unchanged |
| The push gateway | Does not exist | The device's push token, and for each push the room, the event id and when. The fuller format adds what is listed under [The push gateway](#the-push-gateway) |
| Apple or Google | Nothing | That a device got a push from the Trapez app, when, and whatever the gateway passes on, which should be the room and event id only |
| The app store | Nothing | Which store account installed the app and when it updates, as for any app |

The homeserver row is smaller than it looks. The operator already learns from the media
server who took part in a call; what is new is the ring itself, before anybody answers or
when nobody does.

This changes a promise. [search-and-notifications.md](search-and-notifications.md#nothing-is-sent-anywhere)
and [admin-configuration.md](admin-configuration.md) say that nothing is handed to a
third party. Push should therefore be off until an operator turns it on, the app should
say what it means, and both pages change in the same pull request. The threat model goes
into [security.md](security.md) first.

### Written down exactly, before anything ships

The table above is a plan. Before the first build reaches anybody, it is replaced by a
list of every field each party receives, taken from what is actually sent: captured at
the gateway and on a device, not read from intentions. The stores' privacy forms (Apple's
privacy details, Google Play's data safety section) are filled in from that list, and
whatever changes what is sent changes the list in the same pull request.

Three rules keep the list short:

- **No analytics, crash reporting or advertising SDK**, on either platform. On Android,
  Google's push library is part of Firebase; what it sends to Google beyond the push
  itself has to be checked and listed as well.
- **What the gateway passes to Apple or Google is the room and event id**, nothing more.
- **Push stays off** until an operator turns it on.

### What a shared gateway means for a customer

If the published app is used, its pushes go through the publisher's gateway. That makes
the publisher a processor of the customer's personal data, with a contract under Art. 28
GDPR, and, for a customer under DORA, an ICT third-party service in their register of
information. Apple and Google are the next link, outside the EU. A customer who cannot
accept that has three ways out: a build of their own under their own developer accounts
and with their own gateway, push switched off, or the app forbidden.

## What an operator can switch off

Customers will differ: some want the phone to ring, some cannot let Apple, Google or a
publisher learn anything at all. Privacy is offered, and the operator decides. Two
switches, and how far each one reaches:

| Switch | What it does | How far it reaches |
|---|---|---|
| **Push**, off by default. Exists: `TRAPEZ_PUSH` | No device registers for push. The app still works, and rings only while it is in front, like the browser | Enforced by the server. Trapez's proxy refuses `/_matrix/client/*/pushers/set`, and no client gets round that. Allowing only the operator's own gateway is harder: the gateway's address is in the request body, which the proxy does not read out of the box |
| **App allowed**, on by default | When it is off, the app reads that before signing in and refuses with one plain sentence that points to the browser | A promise of our app, not of the server. A homeserver cannot tell which program signs in, and a modified app or another Matrix client ignores it. On company phones the customer's device management enforces it, by blocking the app or never installing it. If sign-in moves to OpenID Connect, the app's client registration can also be turned off at the server |

The app carries its own copy of the client, so it cannot read these from `config.json`;
they belong in the server's `.well-known/matrix/client`, under the `chat.trapez.` prefix.
The app shows what the operator set, for example that push is off for this server, so
that nobody wonders why a locked phone stays silent.

Synapse's own `push.enabled: false` is not the push switch: it also stops the unread
counts the client shows.

The push switch came first, before any app of ours, because it closes a gap that
existed without one: somebody could sign in to a Trapez homeserver with another Matrix
app on their phone, and that app registered a pusher with its own publisher's gateway,
which hands the push to Apple or Google. *Trapez registers no pusher* was true of our
client; refusing `pushers/set` makes it true of the server. It is `TRAPEZ_PUSH` in
[configuration.md](operations/configuration.md).

With push off and the app allowed, nothing reaches a third party beyond what the store
knows about any installed app. That is why the app can be allowed by default and push
cannot. Both switches are described in
[admin-configuration.md](admin-configuration.md) once they exist, not before.

## Message notifications

The first version should say *New message*, with the room's name taken from the phone.
Showing the text means decrypting it in a separate native process, which cannot reach the
keys the web client keeps. That is a project of its own.

One problem comes earlier: in an encrypted room the homeserver cannot tell a message
from a reaction or a call membership, nor see who is mentioned. It may ask for a push for
each of them. *Mentions only* cannot be honoured by the server there, and a phone that
buzzes for reactions will be muted. This needs an answer before the first version.

A first version could push calls only. Messages would then notify as they do today, while
Trapez is open. That avoids the noise problem, and it keeps the list of what is sent at
its shortest.

## What the stores ask for

- **Reporting and blocking.** Apple and Google expect both from an app that shows what
  other people write. The client has neither today.
- **Deleting an account**, in the app, if an account can be made in the app. The sign-in
  screen offers *Register*. Leaving registration out of the app avoids this for Apple.
- **A server to test on**, with two accounts, so a reviewer can make a call.
- **A publisher.** An organisation is preferable to a person: its name is shown in the
  store, and it holds the signing keys and the push credentials.
- **A Mac**, or a build service with one, for the iPhone app.

The Apache licence is no obstacle. F-Droid's main repository does not accept Google's
push library, so a build for it would need another way, such as
[UnifiedPush](https://unifiedpush.org).

## The order of work

1. **A throwaway prototype on a real iPhone**, outside this repository. The app is
   closed and the phone locked. A call push arrives, somebody answers, the web client
   joins, the native SDK connects, and a browser is at the other end of an encrypted
   call. They talk for ten minutes while a third person joins and leaves, so the keys
   change. Measure the time from Answer to the first sound.
2. **Decide.** Cost the native path before the prototype, so that a no means a known
   price, not a stop. If the web client survives behind the lock screen, the shape above stands.
   If it does not, joining and key exchange have to be native too. The candidate is
   [matrix-rust-sdk](https://github.com/matrix-org/matrix-rust-sdk); whether it covers
   sticky memberships and call keys has to be checked before choosing it.
3. **Threat model and the exact list of who learns what**, then the signal event, the
   gateway and the two switches.
4. **Make the session and the call media replaceable** in the client.
5. **Reporting and blocking**, which the browser client gains from as well.
6. **Android, then iPhone.** Android needs no Mac and is the easier place to find out
   what is wrong with the gateway.

## Open decisions

- Is a store app wanted at all, or is Web Push enough for now? Peter's view: ringing
  is what makes calls worth offering, so something more than Web Push.
- Calls only in the first version, or messages too?
- Which customers need the app forbidden, and is switching push off enough for most of
  them?
- Who publishes it, and who runs the gateway, for how many installations?
- Is it acceptable that the homeserver learns of calls in encrypted rooms, if the
  operator chose it?
- What does a phone show for encrypted events that are not messages?
