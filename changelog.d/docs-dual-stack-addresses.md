### Fixed

- **Visitors who come over IPv6 keep their own address.** On a dual-stack host, Docker's
  userland proxy took every IPv6 connection and passed it on from the bridge gateway. So
  Caddy and Synapse saw all IPv6 visitors as one address, and all of them shared one budget
  in Synapse's per-address sign-in and registration limits. `docker-compose.prod.yml` can
  now ask for IPv6 on the stack's network: `TRAPEZ_IPV6=true` in `.env`, off by default.
  On an IPv4-only host Docker gives it an unused private subnet, and nothing else changes.
  Tested with **Docker Engine 27, 28 and 29**, and not supported below 27: Docker 26 refuses
  to create the network, and then nothing starts. Debian 13's own `docker.io` is a 26, and
  enterprise distributions can be older, which is why the switch is off unless turned on and
  Docker 27 is not a requirement for the stack itself. The guide gives the error text, which
  reads like an address conflict. The installation guide
  explains the second half, `"userland-proxy": false` in Docker's daemon configuration, and
  what that changes for programs on the host itself. It also covers how to check the
  outcome rather than the setting, and why an existing stack has to be taken down once for
  its network to gain IPv6. Found and measured on the test instance. The troubleshooting
  table also notes that LiveKit reads its configuration only when it starts.
