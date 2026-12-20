### Added

- **The release image is built for ARM as well.** From the next release,
  `ghcr.io/trapez-project/trapez-client` carries linux/arm64 beside
  linux/amd64, so it runs on Hetzner's CAX machines, AWS Graviton and an Apple
  Silicon laptop without building anything locally. `0.1.0` stays as it was
  published — amd64 only — because a tag is never rebuilt.

  It costs almost nothing. The heavy part of the build, `npm ci` and
  `vite build`, now runs on the build machine's own architecture rather than
  the target's: what it produces is JavaScript, CSS and HTML, the same bytes
  whichever processor serves them later. Only the nginx stage is built per
  architecture, and that stage runs no command — it copies files. Nothing is
  emulated, and the measured release run was no slower than the
  single-architecture one it replaces.

### Fixed

- **`just prod-build` keeps working without the buildx component.** Pinning the
  build stage to the build machine's architecture uses `$BUILDPLATFORM`, which
  Docker's classic builder does not define — a bare reference to it fails on
  the `FROM` line, on any machine where `docker build` falls back to that
  builder. It now has a default, so both builders work.
