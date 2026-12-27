# Contributing to Trapez

Thank you for looking. Trapez is an early-stage project, and the most useful thing you
can do right now is read [ROADMAP.md](ROADMAP.md) first — it says what exists, what is
being worked on, and what has deliberately been left out.

---

## Getting set up

You need **Docker** and **just**. Nothing else — no Node, no npm on your machine.

```bash
just generate-config   # once, creates the Synapse configuration
cp synapse-config/secrets.yaml.example synapse-config/secrets.yaml
just up                # Synapse on :8008, the client on :5173
```

Open <http://localhost:5173> and register a user.

```bash
just test        # unit tests
just typecheck   # types
just lint        # ESLint; a warning fails it, as in CI
just down        # stop everything
```

Every npm command runs **inside the container**. There are `just` recipes for the common
ones; for anything else use `just shell` or `just npm-install <package>`. This keeps the
project from leaving anything behind on your machine, and it keeps everyone on the same
Node version.

CI is the exception: there the runner is the disposable container, so it runs npm
directly.

---

## Definition of Done

A change is finished when all six hold. The CI checks three of them; the others are
on you.

1. **Tests exist.** Pure functions are written test-first — see below. Every user-facing
   path gets a browser test once Playwright is in place.
2. **CI is green.** Types, lint, translations, unit tests, build. Text that a person
   reads goes through Lingui and is translated into German in the same pull request
   ([doc/i18n.md](doc/i18n.md)).
3. **Documentation is updated in the same commit.** README, `doc/`, `ROADMAP.md`.
   Not in a follow-up.
4. **`CHANGELOG.md` has an entry** under `[Unreleased]`, describing what is different
   for the person using Trapez — not which files moved.
5. **Nothing is described as present that does not exist.** If you are adding a feature
   in stages, mark it *planned* until the last stage lands.

Rule 5 exists because the project broke it badly. The README once listed end-to-end
encryption, screen sharing and session recording as features while the client had no
cryptography, no WebRTC and no recording code at all. For a project whose entire pitch is
that you can trust it with regulated data, that is not a documentation bug.

6. **Nothing is described as missing that now exists.** The opposite of rule 5, and the
   one the tooling cannot see: `scripts/check-docs.py` looks for claims that overreach,
   not for claims that have gone stale. So when a package lands, re-read the README's
   opening warning and its *What does not exist yet* table by hand — the roadmap row you
   just ticked is not the only place that made a promise about it.

   This has happened: the README still said "There is no encryption, and nobody is rung
   when a call starts" after both had shipped, while its own feature list a few lines
   below described the ringing. A reader who believes the warning never gets to the
   list, and a reader who believes the list stops trusting either.

---

## Writing tests

The approach is set out in [doc/testing.md](doc/testing.md). The short version:

**Pure functions are written test-first.** Anything in `src/utils/` or `src/matrix/`
that transforms data without touching a browser or a Matrix connection. Write the test,
watch it fail, then make it pass.

**Test the property, not the string.** Assert that nothing can execute, rather than that
the output contains a particular sequence of characters. String assertions break when a
library changes its markup, which trains people to loosen them.

**Test the invariant between two pieces of code.** The bugs worth finding usually live in
the gap between two components that each look correct on their own. The first run of this
project's test suite found three such bugs in one function.

**A failing security test is a finding.** The *escaping hostile input* block in
`markdown.test.ts` guards the boundary between messages from servers nobody here controls
and this client's DOM. If one goes red, do not relax it.

---

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`,
`test:`, `refactor:`, `chore:`, `ci:`.

Write the body for someone who has to understand the change in six months without the
context you have today. Say what was wrong and why the fix is the right one — not what
the diff already shows.

---

## What `main` allows

`main` carries a ruleset with five rules:

| Rule | Effect |
|---|---|
| `non_fast_forward` | No force-push. History on `main` cannot be rewritten. |
| `deletion` | `main` cannot be deleted. |
| `required_linear_history` | No merge commits. Squash or rebase. |
| `pull_request` | Nothing reaches `main` except through a pull request. No approvals are required — one person cannot review their own work into existence, and pretending otherwise would be theatre. |
| `required_status_checks` | Every CI and security check must be green, **on the current `main`**: a branch that has fallen behind is brought up to date before it can merge. |

The last two went on when the parallel waves started. Until then work landed on `main`
directly and both would have blocked it — a status check cannot have run on a commit
that was never pushed. From several branches at once, the pull request is how the work
is coordinated, and a green run before merging stops being a rule people follow and
becomes one the server enforces.

The required checks are: types, lint and unit tests; the production build; the
production image; documentation; the browser regression suite; the build against the
shared library's `main`; the dependency audit; the secret scan; and CodeQL.

---

## Security

**Never open a public issue for a security problem.** Write to
[contact@trapez.chat](mailto:contact@trapez.chat).

Two commitments the project will not revisit, so you do not have to wonder:

- **No key escrow, no master key, no back door** — not for operators, not for
  administrators, not on customer request. Where content must be archived, that is done
  by a recording member everyone in the room can see in the member list. If a requirement
  seems to need a master key, the requirement is wrong; ask rather than build it.
- **Single tenant by design.** No shared multi-tenant database, ever.

---

## Architecture rules

[agents.md](agents.md) holds the full set. The ones people trip over:

- **No npm on the host.** Containers only.
- **No custom backend.** Business logic belongs in the Matrix standard or in frontend
  state. There is no Node or Python service to add things to, and that is deliberate.
- **Tailwind utility classes, not hand-written CSS.**
- **Nothing React or DOM in `src/matrix/`.** That directory becomes
  `trapez-matrix-core`, a library that also runs in Node, because the archiving service
  uses it. ESLint enforces this.

### The shared library has to stay public

The client takes `trapez-matrix-core` from its git repository. `package.json` says
`github:trapez-project/trapez-matrix-core#main`, and `package-lock.json` pins a commit
as `git+ssh://…`. **Nothing that builds the client holds a key for it.** CI brings none,
the Dockerfiles bring none, and the test instance's build host deliberately has no
private key at all. It works only because the repository is public: when SSH gets
nowhere, npm fetches the `github:` shorthand anonymously over HTTPS.

So making core private, even for a while before a release, would break every one of
those builds at `npm ci`. The error is about SSH keys, so the build host would look
broken when only a setting changed. Deploy keys are switched off for the organisation,
so there is no quick way round either. **Core stays public**, and anybody who wants to
change that is changing every build host with it.

The same applies when core is published as a versioned package later on. GitHub's npm
registry asks for a token even to install a public package, so that move needs
credentials on every build host first.

---

## Working on a branch of your own

`just test`, `just lint` and `just typecheck` talk to the running development
container, which is mounted on the main working directory. If you are working
in a `git worktree` on your own branch, that container holds somebody else's
code — so those recipes would check the wrong thing.

```bash
just check    # types, lint and unit tests in a throwaway container, against
              # the directory you are standing in, plus the documentation check
```

The browser suite is deliberately not part of it: `just test-e2e` binds fixed
ports, so two runs at once take each other's homeserver away. Run it from the
main working directory, one branch at a time.

### When several branches are open at once

Write your changelog entry as `changelog.d/<your-branch>.md` instead of editing
`CHANGELOG.md`. Everyone editing one file means every branch conflicts with every
other one in it, and the conflicts come back each time a branch lands — in wave 1
that was the single largest cost of working in parallel. CI accepts a fragment in
place of an entry. On `main`, after the branches are in:

```bash
python3 scripts/collect-changelog.py    # folds the fragments into CHANGELOG.md
```

[changelog.d/README.md](changelog.d/README.md) says how to write one, and
[agents.md](agents.md) section 8 has the rest of the rules for working in a wave —
who owns the shared layout files, and why test counts are recounted rather than
reconciled.

---

## Releasing

A tag is the only way to a release. Nothing is built or uploaded by hand, so
what is published is exactly what is in the repository at that tag.

1. Close `[Unreleased]` in `CHANGELOG.md`: rename the heading to
   `## [X.Y.Z] — YYYY-MM-DD` and open a fresh empty `[Unreleased]` above it.
2. Set the same version in `frontend/package.json`. The workflow refuses a tag
   that disagrees with the manifest.
3. Set the same version in the `TRAPEZ_CLIENT_IMAGE` pin in `.env.example`,
   which is what an administrator copies to `.env` and therefore what they end
   up running. `just docs-check` refuses a pin that disagrees with the
   manifest, so this step is not one you can forget quietly — but it is a step,
   and it belongs in this list rather than in a failing check.
4. Tag and push:

   ```bash
   git tag -a vX.Y.Z -m "Trapez X.Y.Z"
   git push origin vX.Y.Z
   ```

The workflow then builds the image, attaches a bill of materials and a build
attestation to it, pushes it to `ghcr.io/trapez-project/trapez-client:X.Y.Z`,
asks the published image what it serves, and creates a GitHub release whose
body is that changelog section — the sentences somebody wrote for the reader,
not a list of commit titles.

One thing the workflow cannot do for you: a newly created package in the GitHub
container registry is **private**, which is GitHub's default and not a mistake
in the run. The first release of a repository therefore needs somebody to open
the package's settings and make it public, or nobody outside the organisation
can pull the image the release notes point at. It is a one-off per package.

Two things it deliberately does not do:

- **It never moves `latest`.** An administrator who writes `latest` in a compose
  file would get an upgrade nobody decided on, at a moment nobody chose.
- **It never releases without a changelog section.** That check runs before
  anything is built, because noticing after the image is public is noticing too
  late.

To exercise the workflow without publishing anything, run it from the Actions
tab with **Dry run** ticked: it builds and checks, and pushes nothing.

While the major version is 0, releases are marked as pre-releases. `1.0.0` is
for when the client does what the README says it does.
