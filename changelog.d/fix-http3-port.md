### Fixed

- The production stack publishes 443/udp, so HTTP/3 works. Caddy offers
  HTTP/3 to every browser, but only TCP was published: each browser tried,
  waited, marked it broken and fell back to HTTP/2. Open 443/udp in the
  machine's firewall as well; [installation](doc/operations/installation.md)
  and [doc/calls.md](doc/calls.md#in-production) list it with the other
  ports.
