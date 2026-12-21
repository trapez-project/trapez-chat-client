# Encryption

> **What exists today:** the encryption engine starts on every device, and a
> message this device cannot read is shown as such instead of vanishing.
> **No room is encrypted yet**, and that is deliberate — the reason is below.
> The rest is M3 work; see [ROADMAP.md](../ROADMAP.md).

## Why nothing is encrypted yet

The engine runs. Switching it on for a room would take one line. It is not
there, because of the order things have to happen in.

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
| 4 | Encryption switched on for direct messages and private channels, with the room's mode visible in the interface | planned |

Step 2 is not a nicety: without it, switching encryption on would be a way of
losing data. It is done now — see below.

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

If the key backup cannot be created but the rest worked, the key is still shown
along with a warning, rather than being swallowed by a general failure. The
alternative is the worst outcome available: an account with recovery set up and
nobody holding the key.

## Verifying a device

A recovery key gets the keys onto a second device. It does not answer the
other question: is the thing calling itself my laptop actually my laptop?

Two devices cannot settle that between themselves. Whatever they agree on,
they agree through a server that could in principle be relaying both sides.
What breaks the deadlock is a person who can see both screens: the devices
derive seven pictures from the exchange, and if somebody were sitting in the
middle, the two sets would differ.

So verification asks a question rather than reporting a result. One device
asks the account's other devices; whichever answers first carries it out;
both show the same seven pictures in the same order, and each person presses
*They match* or *They do not match*. Saying they do not match is not the same
as cancelling: it tells the other side why, which is the one signal that
means somebody may be in the middle.

Once both sides confirm, the devices sign each other through cross-signing
and the account trusts both. Only one verification runs at a time — a second
request arriving mid-comparison would swap the pictures on screen, and
somebody halfway through comparing would confirm an exchange they never
looked at.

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

## What will break when rooms are encrypted

Not a surprise to discover later — these are known now and planned for:

| Feature | In an encrypted room |
|---|---|
| Search | The homeserver cannot index what it cannot read. Server-side search stops working; what remains is a search across what this device has. |
| Notifications | The push path sees no text. "New message from Anna", not the message. |
| URL previews | Today the homeserver fetches the page, so a user's address never reaches the foreign server. Encrypted, it cannot see the link. Either the preview goes, or the browser fetches it and gives away exactly what we were protecting. |
| History for latecomers | Keys are shared forward. Somebody who joins later does not see earlier messages unless keys are deliberately shared. |

## No spare key

Trapez does not build key escrow. Not for operators, not for administrators,
not on a customer's request. Where message contents have to be archived, the
answer is a recording device that joins the room as a visible member — so that
everybody in the room can see it is there — not a back door nobody can see.

That is a standing rule for this project, written down in
[agents.md](../agents.md), and it is not up for renegotiation feature by
feature.
