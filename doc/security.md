# What this client keeps, and where

> **Partial.** This page covers what the browser stores today. The threat model
> and the reporting route for security problems are M3 work and are not written
> yet — see [ROADMAP.md](../ROADMAP.md).

Trapez runs in a browser, and a browser is a machine other people also use. So
the question is not only what the server knows, but what stays behind on the
desk after somebody closes the lid.

## The two places

| | What | Survives a reload | Survives signing out |
|---|---|---|---|
| `localStorage` | The session: server, user id, access token, device id | yes | **no** — deleted |
| IndexedDB | Everything synced: rooms, members, messages, sync position | yes | **no** — deleted |
| IndexedDB | This device's encryption keys | yes | **no** — deleted |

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

## A browser that refuses

Firefox in a private window has an `indexedDB` that exists and then throws the
moment it is used; Safari has had its own ways of saying no. That must not stop
anybody signing in, so the store is opened and tried *before* the client is
built. A refusal is answered with a shrug: the session starts without a store
and syncs from scratch, slower but working, exactly as every session did before.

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

## The access token is still in `localStorage`

It should not be: any script on the page can read it. Moving it is on the
roadmap for M3 and the variant — a service worker holding it in memory, or an
`httpOnly` cookie with a narrow intermediary — is not decided yet. The storage
already sits behind one small interface
([`browserStore`](../frontend/src/utils/browserStore.ts)), so the change is
meant to be one file rather than a search through the codebase.
