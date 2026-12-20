# Calls

> **There are no calls in the client yet.** What exists today is the backend
> they will run on, and a check that proves it works. Nothing in the interface
> starts a call, because nothing has been built that could. See
> [ROADMAP.md](../ROADMAP.md#m2--calls) for the rest.
>
> This page is written now rather than later because the backend is the part an
> administrator has to understand, and because what it does with people's audio
> is a question that deserves an answer before anyone is asked to trust it.

## What carries what

Matrix is good at saying who is in a conversation and bad at carrying sixty
frames a second. So the two jobs are split, and the split is the whole design:

| | Carried by | Visible to the homeserver |
|---|---|---|
| Who is in the call, and when they joined or left | Matrix, as `m.rtc.member` state events | Yes — it is ordinary room state |
| The audio and the video | LiveKit, over its own connection | No |

LiveKit is a **selective forwarding unit**. Each participant sends their audio
and video once, to the SFU, which forwards it to the others. A call with six
people therefore needs six connections rather than thirty, and a laptop on a
domestic connection can take part in a meeting it could not otherwise carry.

The cost is that the media passes through a server. That server is yours: it
runs in the same stack as the homeserver, and no part of a Trapez call travels
through anyone else's infrastructure. Element stopped offering a free shared
backend for other people's homeservers in April 2025, but that is not why we
self-host — it is the same reason the homeserver is self-hosted at all.

## Who is allowed to hear a call

This is the part worth reading twice, because it is the answer to "can somebody
listen in".

A LiveKit server accepts nobody without a signed token. Tokens are issued by
one service, **lk-jwt-service**, and it issues one only after asking the
homeserver a single question: *is this person joined to this Matrix room?* If
the answer is no, there is no token, and without a token the SFU does not
listen. Room membership is the whole access model. There is no separate list of
who may call, no password on the SFU, and nothing that can be shared out of
band.

Two consequences, both deliberate:

- **Leaving the room ends the ability to rejoin the call.** Not immediately for
  someone already connected — their token lasts an hour — but they cannot get
  another one.
- **If the service cannot reach the homeserver, nobody gets in.** It was broken
  on purpose to find out which way it fails: with membership look-ups turned
  off, every request is refused with `Unable to verify room membership`,
  including requests from people who really are in the room. It fails closed.
  That is the right way round, and it is checked rather than assumed — see
  below.

What this does **not** give you is end-to-end encryption of the media. The SFU
forwards streams it can see. MatrixRTC has a per-member encryption scheme that
changes this, and it belongs with the rest of the encryption work in
[M3](../ROADMAP.md#m3--security-and-compliance), not here. Until then, the
honest statement is: the media is encrypted in transit, and the server you own
can see it. That sentence belongs in front of anyone deciding whether to use
this for a conversation that matters.

## The three services

```
browser ──── WebSocket + media ────▶  LiveKit SFU          (port 7880, 7881, 7882/udp)
   │
   └──── "may I have a token?" ────▶  homeserver  ──────▶  lk-jwt-service
                                       (checks the room membership,
                                        then signs with the shared secret)
```

| | What it is |
|---|---|
| **LiveKit** | The media server. `rtc-config/livekit.yaml`. Creates no rooms of its own: `auto_create` is off, so a room exists only because a token was issued for it. |
| **lk-jwt-service** | Registered with the homeserver as an application service. Turns a room membership into a LiveKit token, and tells the homeserver when somebody's connection drops so that their call membership can be withdrawn. |
| **Synapse** | Tells clients where calls happen (`/rtc/transports`), answers the membership question, and forwards `/rtc/livekit/*` to the token service so that clients only ever talk to the server they already trust. |

**No coturn.** The original plan listed a separate TURN server for participants
behind restrictive firewalls. LiveKit has one built in, so the third service was
dropped — one fewer thing to run, configure and keep patched. It is not switched
on in development, where there is no firewall to get past.

## The strings that have to match

The SFU's URL is written down twice: as `LIVEKIT_URL` in `docker-compose.yml`
and as the transport `url` in `rtc-config/matrix-rtc.yaml`. lk-jwt-service
compares them character by character before it issues anything.

This is worth knowing because of how it fails. With a single trailing slash on
one of them, all three services start, all three log that they are fine, the
homeserver cheerfully tells clients where to call — and every token request
comes back `400 M_INVALID_PARAM`. Nothing points at the cause.

So the comparison is a check rather than a comment: `just rtc-config-check`
reads both files and refuses a mismatch, and CI runs it on every pull request.

## Checking that it works

```bash
just generate-rtc-config   # once: the shared secret and the service's tokens
just up
just smoke-rtc
```

`just smoke-rtc` walks the whole chain against the running stack and says what
it found:

- the homeserver advertises the stable MatrixRTC endpoints
- it names an SFU
- a member of a room is issued a token that lets them join, be heard and hear
- **somebody who is not in the room is refused, with `403 M_FORBIDDEN`**

The last line is the one that matters. A happy path that works proves the
plumbing; a stranger being turned away proves the access model. When the check
fails it names the likely cause, because the three ways this breaks all produce
errors that point somewhere else — it was broken three ways deliberately to
find out which message goes with which cause.

`just rtc-config-check` is the part that needs no running services, and is what
CI runs.

## Secrets in development

`just generate-rtc-config` writes two files, both gitignored:

| | |
|---|---|
| `rtc-config/keys.yaml` | The secret LiveKit and the token service share. One file, read by both, so there is no second copy to drift. |
| `rtc-config/lk-jwt-service-registration.yaml` | The application service registration, holding two tokens that are, between them, access to the homeserver on behalf of any local user. |

**Both are world-readable (0644), on purpose, and only in development.** Synapse
runs in its container as uid 991 while the files belong to the developer, and
there is no way to narrow the permissions from the host without root. With 0600
Synapse does not start at all. These are secrets for a homeserver on
`localhost` that `just wipe-db` throws away; treating them as though they
guarded something would be a ceremony, not a protection. Production does it
differently, and that is written down where production is.

## Ports

| | |
|---|---|
| 7880 | The signalling WebSocket the browser connects to |
| 7881 | Media over TCP — the fallback where UDP is blocked |
| 7882/udp | Media. One port, not a range: a range means one Docker port proxy per port, and publishing a hundred of them makes starting the stack slow for no gain on a machine with one SFU |

Production needs these reachable from the internet and the WebSocket behind
TLS. That belongs to the production stack, which does not carry the call
services yet.
