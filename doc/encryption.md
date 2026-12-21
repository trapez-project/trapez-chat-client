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
| 2 | Cross-signing, device verification, and a key store the server cannot read | planned |
| 3 | Encryption switched on for direct messages and private channels, with the room's mode visible in the interface | planned |

Step 2 is not a nicety. Without it, step 3 is a way of losing data.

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
