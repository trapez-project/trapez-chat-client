# Encryption

> **What exists today:** conversations and private channels are end-to-end
> encrypted, every room says which mode it is in, and a device that lacks the
> keys says so and asks for them. Files sent there are encrypted before they are
> uploaded. Open channels are not encrypted, on purpose.
> Link previews in an encrypted room are fetched only when somebody presses for
> one, or by themselves for the domains on a list. What is not built: the
> recording member of mode B. See [ROADMAP.md](../ROADMAP.md).

## The order this had to happen in

The engine runs, and switching a room on takes one line. That line came last,
and the reason is worth keeping written down.

Matrix hands out message keys per device. A device that is signed out loses
them, and signing out is exactly when Trapez now deletes what the browser
stored — rooms, messages and the keys alike. Turn encryption on before keys
can survive that, and the first person to sign out loses the contents of every
encrypted conversation they were in, permanently and with no way back.

So the order is:

| | What | State |
|---|---|---|
| 1 | The engine starts, and unreadable messages say so | **done** |
| 2 | Cross-signing, a recovery key, and a key store the server cannot read | **done** |
| 3 | Verifying one device from another, face to face | **done** |
| 4 | Encryption switched on for direct messages and private channels, with the room's mode visible in the interface | **done** |

Step 2 is not a nicety: without it, switching encryption on would be a way of
losing data. That is why it came second and this came fourth.

## The recovery key

Setting recovery up does three things at once, because they are useless apart:

- **cross-signing**, so this account can vouch for its own devices;
- **secret storage**, so the signing keys have somewhere to live that the
  server cannot read;
- **a key backup**, so the messages this device can read stay readable from the
  next one.

What the person gets is one recovery key, shown once. It is the only copy. The
server holds the keys it protects, encrypted with it, and cannot open them —
which is how the no-spare-key rule below is kept while still letting somebody
move to a new laptop.

Setting it up asks for the account password. That is not a formality: uploading
signing keys changes which devices the account trusts, and the homeserver makes
you prove yourself for it. The password is used for that one request and not
kept.

On a device that does not have the keys — a second machine, or the same one
after signing out — the interface says so and asks for the recovery key. Until
then that device is *locked*: it is signed in and can read unencrypted
channels, and it has no part in anything encrypted.

*Ready* means two things, and the interface only says it when both hold: the
device has the account's signing keys, and the account has signed the device.

### Signing out keeps the keys first

Signing out deletes this device's keys (see [security.md](security.md#signing-out-deletes-it)),
so the backup must hold them by then. matrix-js-sdk uploads keys in a loop it
starts when backup is switched on (also at every page load) and when a key
arrives from somebody else, but not when this device makes one by sending. On
the test instance that cost two messages: one written and one scheduled, each
followed by a sign-out with no page load in between, and their keys were never
uploaded. The sender could not read either of them on the next sign-in; the
recipient could.

So *Log out* now starts that upload itself and waits until it reports nothing
left, then signs out on its own. That takes a few seconds: the SDK starts the
upload up to ten seconds late, on purpose, so that many devices do not upload
at once. It asks instead of signing out when something would be lost:

| | What the dialog says | Choices |
|---|---|---|
| The device was never unlocked | it saves no keys, so what was written or received here becomes unreadable, also for the person | Cancel, Log out anyway |
| The account has no recovery | the same, and that recovery is the way to keep it | Cancel, Log out anyway |
| The upload did not finish in 30 seconds | the server may be out of reach | Cancel, Try again, Log out anyway |

Nothing is asked when there is no encrypted conversation.
Keys alone are not enough. A device that got them from another device, after
comparing pictures, could hold them and still be unsigned, and an unsigned
device is one the key backup does not trust: it read along and never sent a
single message key to the backup. On the test instance that cost two
scheduled messages for good, because the only key to them lived in such a
browser when it was signed out. So a device that finds the keys here and no
signature signs itself, and only then counts as ready; if the signature does
not go through, it stays locked and says so.

What a device is told is not only read when it starts. Another device can
change it without this one doing anything, by comparing pictures, or by
setting recovery up or resetting it, so the device listens for signatures,
keys and account settings arriving and reads recovery again once they have
settled. Before that, a device that had just been verified went on asking
for a recovery key it no longer needed until the page was reloaded.

Nobody goes looking for either step, and nobody but the person can take it:
an administrator holds no copy of the key. So the screen shown while no
conversation is open, which is the first screen after a first sign-in and the one
the name at the top of the channel list leads back to, offers
*Set up recovery* or *Unlock this device* beside the ways to start, each with
its reason, until it is done. It is an offer. Nothing is held back from
somebody who ignores it, except what the key itself is for.

### When a typed key does not unlock

A key that does not work has four causes. The first two get one message
together, the others one each:

| What happened | What the person is told |
|---|---|
| What was typed is not a recovery key at all | the key does not open this account's recovery: check for a missing or swapped character, and that it is the newest key, since a recovery set up again only opens with the newer one |
| It is a recovery key, but not this account's | the same words |
| The server holds no recovery for this account | there is nothing a key could open; set recovery up again from a device that can still read the messages |
| The key is right, but fetching what it opens failed | try again, and tell whoever runs the server if it keeps failing |

The first two are told apart in the code (a typo is caught by the key's own
check digits before anything is sent) but not on the screen. Saying "a
recovery key, but not this account's" would confirm that what was typed is a
real key, and Peter decided that a wrong key is refused in the same words
whatever it is. The check digits are public, so this keeps nothing from
somebody who computes them; the screen simply says no more than it has to.

The second and third are found out before the engine is handed the key: the
account keeps a check value next to its key store, and the typed key is
compared against it first. A wrong key therefore never leaves a half-finished
state behind, and a failure after that check is never reported as a wrong key.
If the server cannot be asked for the check value at all, that is said as a
plain failure too, not as a wrong key.

If the key backup cannot be created but the rest worked, the key is still shown
along with a warning, rather than being swallowed by a general failure. The
alternative is the worst outcome available: an account with recovery set up and
nobody holding the key.

## If the recovery key is lost

There is no second copy. Not with us, not on the server, not with an
administrator — that is the no-spare-key rule below, and this is its price,
paid by the person who loses the key rather than by the company that promised
it.

What is lost is the encrypted history: the messages in conversations and
private channels, as far back as they go. What is not lost is the account.
Signing in still works, open channels still read, and recovery can be set up
again from a device that still has the keys — or from scratch on a device that
does not, which starts a new chapter that later devices can reach and leaves
the old one closed for good.

**No administrator can reset it.** There is no command, no support procedure
and no escalation path, because any of those would be the spare key we say
does not exist. An administrator who could restore a person's history could
also read it, and so could anybody who could make an administrator do it.

**This belongs in the rollout, not only in the dialogue.** One sentence in a
dialogue is not how people come to write a key down; it is how they come to
press *I have written it down* without doing so. The handling of the key —
where it is kept, what happens when somebody leaves, who notices that a new
starter never set one up — is an organisational question with a technical
answer attached, and it belongs in the introduction people are given and in
the administrator's handbook. See
[doc/operations/installation.md](operations/installation.md).

## Verifying a device

A recovery key gets the keys onto a second device. It does not answer the
other question: is the thing calling itself my laptop actually my laptop?

Two devices cannot settle that between themselves. Whatever they agree on,
they agree through a server that could in principle be relaying both sides.
What breaks the deadlock is a person who can see both screens: the devices
derive seven pictures from the exchange, and if somebody were sitting in the
middle, the two sets would differ.

So verification asks a question rather than reporting a result. The device
that is not trusted yet asks the account's other devices, with *Verify this
device*; a device that already is trusted does not offer it, because it is
the one being asked. Whichever device answers first carries it out; both
show the same seven pictures in the same order, and each person presses
*They match* or *They do not match*. Saying they do not match is not the same
as cancelling: it tells the other side why, which is the one signal that
means somebody may be in the middle.

Once both sides confirm, the devices sign each other through cross-signing
and the account trusts both. Only one verification runs at a time — a second
request arriving mid-comparison would swap the pictures on screen, and
somebody halfway through comparing would confirm an exchange they never
looked at.

## Seeing what the server holds

Every message has *View the message source* among its controls. In an
encrypted room it shows the event twice: as this device decrypted it, and as
the server holds it, which is an `m.room.encrypted` event with a ciphertext and
the routing around it — sender, room, time, the session it belongs to — and
nothing of what was said. The claims on this page can be checked there,
message by message, without a database or an administrator.

The keys to a message's files are left out of both halves, wherever they sit:
`file.key` on an attachment and on the picture of a preview sent with it.
Source is what people paste into a ticket or a chat with support, and whoever
has a file's key and the file can open it. What is left is what a fault is
found in. The key stays on this device, where the file opens as usual.

## Which rooms are encrypted

Decided when the room is made, and never afterwards. Matrix will let a room be
switched on later, and it is worse than it sounds: everything said before the
switch stays in plaintext on the server for good, and nothing in the room shows
where the line falls. So the question is asked once, while the room can still
be a different room.

| | Encrypted | Who decides |
|---|---|---|
| A conversation, one to one or in a group | yes, always | nobody — there is no switch, because this is the case where somebody would be most surprised to learn the server could read along |
| A private channel | yes, unless turned off | the person creating it, in the dialogue, where the cost of turning it off is written beside the switch |
| An open channel | no | nobody — it is not offered |

An open channel is not offered encryption because it would protect nothing from
the people it lets in — anybody may join, and is handed the keys from then on —
while costing search and link previews for everybody in it.

Rooms that already existed are left alone. They were made before any of this
and are what they were; switching them would hand their members a line in the
middle of their own history with nothing to mark it.

The room's mode sits beside its name: two words, and a sentence behind them
saying what they mean and what follows. Not a padlock on its own — clients
disagree about what a padlock means, and some use one for "invitation only",
which here is deliberately not the same thing.

## What a newcomer may read

When somebody is invited into an encrypted channel, Trapez asks what they may
read of what was said before them: **everything that was said before them**, or
**only what is said once they are in**.

It asks nowhere else, and the reason is worth setting out, because the obvious
implementation of this feature does not work and looks as though it does.

### Why the question only makes sense in an encrypted channel

Matrix has a state event for this, `m.room.history_visibility`. The temptation
is to set it to `joined` before inviting somebody and call the past hidden.
That is not what it does. From the specification:

> These options are applied at the point an event is *sent*. Checks are
> performed with the state of the `m.room.history_visibility` event when the
> event in question is added to the DAG. This means clients cannot
> retrospectively choose to show or hide history to new users if the setting at
> that time was more restrictive.

So in a channel the homeserver can read, the question was answered long ago, one
message at a time, as each was sent. A dialogue offering a choice there would be
offering one that changes nothing for the person being invited — they will read
the whole backlog whatever it says. Trapez therefore states that plainly instead
of asking.

In an **encrypted** channel it comes out the other way round. The homeserver
hands over the old messages either way; it only ever had ciphertext. What makes
them readable is the keys, and the keys travel only if the inviting client sends
them. There the choice is real, and it reaches backwards as well as forwards.

### What each answer does

| Answer | What happens |
|---|---|
| Everything that was said before them | The channel is set to `shared`, and the invitation carries a bundle of the keys to what has been said so far. |
| Only what is said once they are in | The channel is set to `joined`, and no keys travel. The newcomer sees that there are earlier messages and that this device of theirs cannot open them. |

Matrix has two further values that Trapez does not offer. `world_readable` lets
anybody read the channel without joining it, which is a far larger decision than
this one. `invited` starts the newcomer at the moment they were *invited* — so
"from now on" would quietly include a week of messages that arrived while an
invitation sat unanswered, and the keys would go to a device that has accepted
nothing.

The answer is a property of the channel, not of the one invitation: it starts on
whatever the channel already does, so that inviting a colleague never silently
rewrites the rule for everybody who comes after.

### Both people need recovery set up

This is the part that will surprise people, so it is worth stating twice.
Handing the past over works only when **both** devices are vouched for by their
owner's own cross-signing identity — which in Trapez means that both people have
been through *Set up recovery*.

- Without one on the **inviter's** device, the engine refuses to build the key
  bundle at all.
- Without one on the **invitee's**, the bundle is built, uploaded, and then never
  sent: it goes out only to verified identities, and theirs is not one.

Neither failure raises an error. The invitation succeeds, a line goes into a log
nobody is reading, and the newcomer finds a channel full of messages they cannot
open. Trapez checks the inviter's side and says so in the dialogue rather than
pretending. It cannot check the invitee's before they are invited, so the
dialogue says what the keys depend on, and this page says it here.

The practical consequence for a rollout: **setting up recovery belongs at the
beginning, not the end.** A fresh account has no cross-signing identity, so for
anybody who has not done it, half of this feature is missing and looks like a
fault.

### Who may change it

Changing a channel's state usually takes more standing in it than inviting
somebody does, so an ordinary member can often invite a colleague and not touch
this. Where that is the case the dialogue says what the channel does and who can
change it, rather than offering a control that the server would refuse.

## What this costs, and where it is said

| Feature | In an encrypted room |
|---|---|
| Search | The homeserver cannot index what it cannot read. A search that skipped a room says so rather than reporting no results. |
| Link previews | Not fetched by themselves, here or anywhere else, and here not even when the administrator lets open rooms preview by themselves. The homeserver fetches previews so that nobody's address reaches the far site — and asking it for one hands it a link out of a conversation it cannot read. So under a link there is a button, *Show a preview of example.org*, with the line *Your server fetches it, and sees the link to do so*, and the homeserver is asked only when somebody presses it: their decision, about that one link. Domains on a list load without the question: the administrator's (`urlPreview.domains` in `config.json`, for the company's own intranet and tools) and each person's own, kept in their account and filled with *Always show previews from example.org* under a link. The Privacy panel shows both. See [admin-configuration.md](admin-configuration.md#domains-that-preview-without-asking). A preview that came inside the message from its sender is encrypted with it, picture included, and shown without asking anybody's server for anything; see [Previews that come with the message](admin-configuration.md#previews-that-come-with-the-message). Trapez sends one the same way: under the message box, *Add a preview of example.org* asks the sender's own server once, with the hint *It is encrypted with the message*, and the card and a copy of its picture go inside the encrypted message; see [Adding a preview to a message](admin-configuration.md#adding-a-preview-to-a-message). |
| Files | Encrypted in the browser before the upload, so the server stores ciphertext and cannot make a thumbnail of it: a picture is fetched whole and opened on the device. See [Files](#files). |
| History for latecomers | Asked when somebody is invited, and the answer is carried out by handing over the keys or not. See [What a newcomer may read](#what-a-newcomer-may-read). |
| Notifications | Unaffected. Trapez builds them from the synced timeline, which this device has already decrypted, rather than from the push payload. |

## Files

A room encrypts its events, and a file is not an event. It is uploaded to the
server's media store first, and the message only points at it. Uploaded as it
is, the file lies readable on the server, and on every server in the
federation that fetches it for one of its own users, next to a message that
nobody outside the room can read.

So in an encrypted room Trapez encrypts the file in the browser before the
upload, with a key made for that one file, and uploads the ciphertext under no
name. The key, the file's name and its type go into the message, which the
room's encryption covers. The scheme is the one the Matrix specification
defines (AES-256 in counter mode, with a SHA-256 hash of the ciphertext), so
the files of other clients that do the same, Element among them, open here as
well. A file whose ciphertext does not match its hash is not opened: counter
mode would turn altered bytes into altered content without a word, and the
hash is what notices.

What that costs:

- **No thumbnails from the server.** It cannot scale a picture it cannot read,
  so a picture is fetched whole and opened on the device. On a slow line a
  large photo takes as long as the photo. Opened larger, it is shown from what
  the page already has, without a second download
  ([Pictures](message-actions.md#pictures)).
- **Nothing for the server to scan.** A virus scanner or a data-loss filter on
  the media store sees ciphertext.

Files sent to an encrypted room before Trapez did this stay as they were:
readable on the server. Nothing re-encrypts them, because nothing could take
the readable copy back from the servers that already fetched it. Such a file,
and any file another client uploads that way, says so under it: *This file was
stored unencrypted: the server can read it.* The client is the only place that
can tell. An encrypted file points at its address next to its key, a readable
one points at its address alone.

An export of the conversation lists a file with its address and marks it
`encrypted`, but carries no key. The export is about what was said, and a key
in a file on somebody's disk would outlive the conversation's protection.

## What the engine does already

It starts before the first sync rather than after, so messages are decrypted as
they arrive instead of being patched up once they are on screen.

It keeps this device's keys in a database named after the account. Left to the
default, matrix-js-sdk names that database the same for everybody, so two
accounts on one machine would write their keys into one place. Signing out
deletes it — see [doc/security.md](security.md).

If it cannot start, nothing else stops. A browser outside a secure context has
no `crypto.subtle`, and a private window may refuse storage altogether; in both
cases the person can still read and write in channels that are not encrypted.
That is a deliberate choice: encryption failing should cost encrypted traffic,
not the whole application.

**Keys an earlier device left behind.** The keys in that database belong to one
device of the account, and the engine refuses to open them as any other. A
browser that forgets which device it was and signs in again becomes a new
device, sitting on the old one's keys. Earlier versions let that happen: a
session the server no longer accepted cleared the remembered
device but left its keys where they were, and from then on encryption failed in
that browser on every sign-in, with nothing the person could do about it.

Two things now prevent and repair that. Wherever the remembered device is
cleared, its stored data is deleted with it. And a browser that already holds
an earlier device's keys deletes them and starts the engine again, once. Nothing
is lost by that which was still reachable: this browser can no longer sign in
as that device, so nothing can open those keys. The history they opened comes
back through recovery, as it does on any new device. Only that one refusal
leads to deleting anything. When the engine fails for any other reason, the
keys stay.

The opposite case comes from the server's side. After a wipe, or a restore of
a backup older than the device, the server has forgotten a device that the
browser still remembers. The browser signs in as it, the server makes a new
device under the same name without keys, and the engine, which believes its
keys were handed over long ago, never sends them again. So before it opens
anything, the browser asks the server for this device's keys. When the server
has none, it deletes what it kept for the account, rooms and keys alike, and
starts the device afresh; the history comes back through recovery. A server
that cannot be asked is no answer, and nothing is deleted then.

## A message this device cannot read

The SDK decrypts in place, so a message it could read looks like any other by
the time the interface asks. One that is still encrypted is one this device has
no key for.

Until now the timeline dropped those events, which meant that being invited
into an encrypted room showed an empty channel and no reason — indistinguishable
from a broken client. They are shown now, with the actual reason: either that
encryption never started here, which the person can do something about, or that
the message was sent to a set of devices this one is not in, which is
end-to-end encryption working exactly as intended.

Not everything encrypted in a room is a message, and encryption hides which
is which. A call is the case that showed it: every join and every leave is an
event in the room, encrypted like everything else, so a device without the
keys drew a morning of calls as a dozen messages it could not read. On the test
instance, twelve of fifteen were the call's own signalling.

Two things stay readable on every encrypted event, because the server needs
them: whether it is a *sticky* event (MSC4354, which is what a call membership
is), and what other event it relates to. An unreadable event that is sticky,
or that refers to, annotates or edits another event, is left out. Read, none
of those would be a message of its own either. What remains is shown as
before: a message, or a reply, this device cannot open.

## No spare key

Trapez does not build key escrow. Not for operators, not for administrators,
not on a customer's request. Where message contents have to be archived, the
answer is a recording device that joins the room as a visible member — so that
everybody in the room can see it is there — not a back door nobody can see.

That is a standing rule for this project, written down in
[agents.md](../agents.md), and it is not up for renegotiation feature by
feature.
