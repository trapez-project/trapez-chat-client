### Changed

- **Written down: `trapez-matrix-core` has to stay public.** Every build of the client,
  in CI, in the Dockerfiles and on the test instance's build host, fetches core from git
  with no credentials at all. That works only because the repository is public. Made
  private, every build would fail at `npm ci` with an SSH error that points at keys
  rather than at the setting that changed. The test instance's operator found this from
  a lockfile that says `git+ssh` on a machine with no key. CONTRIBUTING.md now says so,
  and notes that a later move to GitHub's npm registry needs tokens on every build host,
  even for a public package.
