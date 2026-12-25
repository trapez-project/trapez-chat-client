# Encryption

> **What exists today:** conversations and private channels are end-to-end
> encrypted, every room says which mode it is in, and a device that lacks the
> keys says so and asks for them. Open channels are not encrypted, on purpose.
> What is not built: the recording member of mode B, the history question when
> inviting, and link previews in encrypted rooms. See
> [ROADMAP.md](../ROADMAP.md).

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

## What this costs, and where it is said

| Feature | In an encrypted room |
|---|---|
| Search | The homeserver cannot index what it cannot read. A search that skipped a room says so rather than reporting no results. |
| Link previews | Not fetched. The homeserver fetches previews so that nobody's address reaches the far site — and asking it for one would hand it a link out of a conversation it cannot read. A whitelist and a tap-to-load are planned; until then an encrypted room shows the link and nothing else. |
| History for latecomers | Keys are shared forward. Somebody who joins later does not see earlier messages. Choosing otherwise when inviting is planned, not built. |
| Notifications | Unaffected. Trapez builds them from the synced timeline, which this device has already decrypted, rather than from the push payload. |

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

## No spare key

Trapez does not build key escrow. Not for operators, not for administrators,
not on a customer's request. Where message contents have to be archived, the
answer is a recording device that joins the room as a visible member — so that
everybody in the room can see it is there — not a back door nobody can see.

That is a standing rule for this project, written down in
[agents.md](../agents.md), and it is not up for renegotiation feature by
feature.
