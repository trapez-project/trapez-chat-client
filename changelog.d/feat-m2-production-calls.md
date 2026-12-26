### Added

- **Calls in the production stack.** `docker-compose.prod.yml` now carries the
  LiveKit media server and the token service that guards it, alongside the
  homeserver and the client. Caddy puts TLS in front of the signalling socket
  under a third name, `TRAPEZ_RTC_DOMAIN`, because a page served over https
  will not open an unencrypted WebSocket. The media ports go straight to the
  machine and have to be opened in the firewall — 7882/udp above all, since
  without it every call quietly falls back to TCP and sounds worse.
- **Getting a certificate when the web server cannot** —
  [doc/operations/dns-01-certificates.md](doc/operations/dns-01-certificates.md).
  A wildcard certificate, or a machine Let's Encrypt cannot reach, needs DNS-01
  rather than the usual check, and nothing in the stack does it for you. The
  page describes the way of working with `dehydrated` and an `nsupdate` hook,
  including the part most setups leave out: a TSIG key that may write exactly
  one record rather than the whole zone, and waiting until every name server
  answers with the challenge before asking for the certificate.

### Changed

- The suggested `SYNAPSE_VERSION` pin in `.env.example` is now `v1.167.1`. It
  was `v1.145.0`, which is too old for MatrixRTC — and the way it is too old is
  the problem: Synapse ignores experimental features it does not know, starts
  normally, and simply does not advertise them, so the client offers no call
  and nothing anywhere says why. Found by deploying it.

- The production stack passes Synapse a third configuration file,
  `data/synapse/matrix-rtc.yaml`, and **does not start without it**. Existing
  installations: copy `deploy/rtc/matrix-rtc.yaml.example` into the data
  directory, set the transport URL to your own `wss://` address, and create the
  two call secrets. [doc/operations/installation.md](doc/operations/installation.md#7-calls)
  is the step, and it is written out rather than assumed.
- `scripts/check-rtc.py --static` now checks the production stack as well as the
  development one: that the SFU's address is spelled the same way in the Caddy
  configuration, the compose file and the homeserver's example, that the token
  service is reachable under the name the production stack gives it, and that
  the published media ports are the same numbers as the configured ones. The
  last of those is a failure with no error message anywhere — LiveKit
  advertises the port it was configured with, so a port Docker remapped is
  advertised as one nothing can reach, and a call connects in silence.
- [doc/calls.md](doc/calls.md) has a section on running this in production, and
  one on getting through a firewall that argues the absence of coturn instead of
  leaving it to be discovered. The page no longer says that the production stack
  does not carry the call services, and the note that a phone needs a real
  certificate now points at how to get one.

- The LiveKit configuration now warns that `node_ip` takes one address and is
  usually the IPv4 one. A deployment set up that way advertised no IPv6
  candidate at all on a machine with a perfectly good public v6, and said so in
  a startup line nobody was reading. Every device that called it happened to
  have v4; one without would have failed with nothing to go on.
