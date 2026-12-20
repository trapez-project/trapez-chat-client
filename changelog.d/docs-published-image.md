### Changed

- **The production stack pulls the client instead of building it.** `v0.1.0` is
  published as `ghcr.io/trapez-project/trapez-client:0.1.0`, and `.env.example`
  now pins it, so an administrator installing Trapez waits for a download rather
  than for a build. The image is built by CI from the tag with a bill of
  materials and a build attestation attached. That release is linux/amd64 only;
  on an ARM machine, commenting the pin out gives you the old behaviour from
  the same compose file.
- **The installation guide starts by checking out the release.** The compose
  file, the Caddy configuration and the published image belong to one version,
  and staying on `main` quietly mixes two. Upgrading is now moving the tag and
  the pin together and pulling, instead of pulling `main` and building.

### Added

- **`just docs-check` compares the pinned client image against
  `frontend/package.json`.** A version written into a tracked file is a version
  that goes stale the next time somebody releases without thinking of it. Now
  it cannot: a pin that disagrees with the manifest fails the check, and so does
  a pin to `latest`, which the release workflow never publishes.
- **`CONTRIBUTING.md` says what the release workflow cannot do for you.** A
  newly created package in the GitHub container registry is private until a
  human makes it public — GitHub's default, once per package, and invisible in a
  run that otherwise succeeded.

### Fixed

- **Folding changelog fragments in works again after a release.** Cutting
  `0.1.0` left the words "Nothing yet." under `[Unreleased]`, and
  `scripts/collect-changelog.py` refused to run against it — an entry above the
  first heading is a mistake in a fragment, but a placeholder left by a release
  is not. The placeholder is now dropped, and the script says that it did so;
  the rule still holds for fragments themselves. The horizontal rule between
  versions survives the rebuild, which it did not on the first attempt.
