# Agent Context & Guardrails: Project Trapez

## 1. System Architecture & Core Motivation
This project is a 100% open-source, federated enterprise chat platform named **Trapez**. The primary goal is to bridge the UX gap of Slack while enforcing absolute digital sovereignty, fully compliant with **DORA** (Digital Operational Resilience Act) and **GDPR** regulations.

### Host Isolation & Runtime Environment:
- **Development Directive:** The host machine (macOS/Linux) MUST NOT be cluttered with local Node.js, NPM, or project-specific dependencies.
- **Orchestrated Environment:** Both the Matrix backend (Synapse) and the TypeScript/React frontend run completely isolated inside Docker containers via `docker-compose.yml`.
- **CLI Control:** All developer interactions with the containers must be channeled through the `justfile` using the `just` command runner.

### Technical Core Components:
- **Backend:** Pure Matrix protocol via a local **Synapse homeserver** (Port 8008). No proprietary modifications to the Matrix standard are allowed. (Conduit was evaluated first and dropped; anything still referring to Conduit or port 6167 is out of date.)
- **Client Interface:** Official `matrix-js-sdk` for state synchronization (`/sync` endpoint).
- **Frontend:** React (TypeScript), Vite, Tailwind CSS, running inside a `node:22-alpine` container (Port 5173). The local `./frontend` directory is mounted into the container.
- **Real-Time Media & Remote Support:** *(planned — M2, see ROADMAP.md. No call code exists yet.)* **MatrixRTC** with a self-hosted LiveKit SFU and a MatrixRTC authorization service, as specified in Matrix v1.20. Coturn handles firewall traversal. The hand-rolled peer-to-peer approach was considered and dropped: it does not scale past two participants.

## 2. Architectural Guardrails (Strictly Enforced)
1. **Single-Tenant per Design:** No centralized multi-tenant database. Every customer instance runs physically isolated. The agent must never write code that forces multi-tenancy at the backend layer.
2. **Containerized Package Management:** Any installation of NPM packages must be executed INSIDE the running frontend container (e.g., via `docker compose exec frontend npm install ...`). Never run NPM commands directly on the host.
3. **Cryptographic Abstraction:** *(built for messages and files, see [doc/encryption.md](doc/encryption.md); end-to-end encrypted calls are still planned, see ROADMAP.md.)* Complex Matrix key management (E2EE) must run automatically in the background of the UI, keeping it completely transparent for the end-user. Multi-device access is solved with cross-signing and Secure Secret Storage (4S), where the server holds only ciphertext.
4. **No Node in production.** The production image is nginx and the built files.
   Nothing that produced them — no package manager, no source, no toolchain — is
   allowed to remain in it. The development stack and the production stack are two
   separate compose files and stay that way.
5. **Operational changes come with their page.** Adding a service, a port, an
   environment variable or a volume means saying so in `doc/operations/` in the same
   pull request. A stack nobody can install is not finished, however well it runs on
   the author's machine.
6. **Compliance-Compliant Deletion:** Message deletion uses Matrix `Redaction` events; that part is built. For file attachments, the client must additionally trigger physical media deletion from the repository via the Admin API — *(planned, see ROADMAP.md: redacting the event hides the message, it does not remove the file from the media store)*.

## 3. UI/UX Directives (The Delphi Bridge)
- Follow Slack's three-column layout: Workspaces (Spaces) -> Channels (Rooms) -> Chat Timeline.
- **Thread Handling:** Replace the confusing thread UI of Slack/Mattermost with a clean, structured, tree-like sidebar concept referencing `m.thread` relations in the event graph.
- **Remote Support via WebRTC:** *(planned. Tier 1 is part of M2; tiers 2 and 3, and session recording, come after M3 and each need their own threat model before any code is written.)*
  - *Tier 1 (Screen Sharing):* Uses `navigator.mediaDevices.getDisplayMedia()`.
  - *Tier 2 (Co-Browsing):* Transmits mouse coordinates as visual laser-pointers.
  - *Tier 3 (Remote Control):* Enables the `RTCDataChannel` for input injection only after explicit user approval.
  - *Audit Trail:* Every support session must be cryptographically logged as an immutable event in the Matrix room. Session recordings via the `MediaRecorder API` are saved locally and uploaded as encrypted video to the room.

## 4. Documentation and Honesty (Strictly Enforced)

The project once described encryption, calls, screen sharing and session recording in its
README as if they existed. None of them did. That is how trust in a security product is
lost, so the rule is now explicit:

1. **[ROADMAP.md](ROADMAP.md) is the single source of truth.** Never describe a feature as
   present anywhere unless the roadmap marks it **Done**.
2. **Documentation ships with the change, in the same pull request** — README, `doc/`,
   `ROADMAP.md`. Never in a follow-up.
3. **Every change gets a `CHANGELOG.md` entry** under `[Unreleased]`.
4. **Anything not yet built is marked *planned*, with a link to the milestone.**
   An aspiration written in the present tense is a defect.

## 5. Testing (Strictly Enforced)

- **Pure functions are written test-first.** Everything in `trapez-matrix-core` and
  `src/utils/` — room mapping, timeline building, Markdown rendering, identifier
  normalisation. These have no browser dependency and no excuse.
- **A test belongs to the repository that owns the code.** The shared library's unit
  tests run in `trapez-matrix-core`; this repository runs component tests, the browser
  suite, the accessibility gate and the build. Do not run the same tests in two places:
  it doubles the wait and finds nothing new.
- **Every user-facing path gets a Playwright test.** Two browser contexts where the
  scenario involves two people.
- **The accessibility gate is a gate.** `@axe-core/playwright` violations fail the build.
- A change is not finished until both exist.

## 6. Security Commitments (Never To Be Revisited)

- **No key escrow. No master key. No back door.** Not for operators, not for
  administrators, not on customer request, not "just for debugging". Where content must be
  archived, that is done by a recording member visible to everyone in the room's member
  list — `trapez-archivar`, separate software with its own threat model. If a requirement
  seems to need a master key, it is the requirement that is wrong; ask rather than build it.
- **Secrets never reach the repository.** Not in code, not in tests, not in fixtures.
- **Security-relevant changes are argued in writing** in `doc/security.md`, not decided in
  a commit message.

## 7. Anti-Patterns for the Agent
- **NEVER** call `npm` or `npx` directly on the host system.
- **DO NOT** build a custom Node.js/Python backend for business logic. Everything belongs in the Matrix standard or the frontend state.
- **DO NOT** write complex, manual CSS files; exclusively use Tailwind utility classes directly within the React components.
- **DO NOT** import React, `react-dom` or DOM globals into `trapez-matrix-core`. It has to
  run in Node as well, because `trapez-archivar` uses it. The library checks this three
  ways — no DOM library in its compiler, lint rules, and a plain-Node check — so the
  failure is loud, not subtle.
- **DO NOT** add a module to `src/matrix/` that could live in `trapez-matrix-core`.
  Only two are left here, `timeline` and `messages`, and they stay until work on the
  archivar starts (decided 2026-12-29): both still lean on code only the client has —
  calls, encryption, polls, the session worker. Anything new that is about Matrix rather than about the
  screen belongs in the library, with its tests.
- **Every repository carries its own documentation**: README, `doc/`, `CHANGELOG.md`,
  `CONTRIBUTING.md` and a CI that checks them. The roadmap is the one exception — it
  lives here, once, and the others link to it.
- **DO NOT** write an installation or operations page without walking through it. The
  installation guide was run step by step on the stack it describes, and three of its
  steps were wrong — including one that produced a homeserver which refuses to start.
  None of them were visible by re-reading.
- **DO NOT** give the page the access token.** It belongs to the service worker in
  `frontend/public/session-worker.js`; the Matrix client is built with a placeholder and
  the worker swaps in the real one. Anything that needs the homeserver and does not go
  through the Matrix client uses `authedFetch`. A `getAccessToken` anywhere in the
  client, or a token written into any browser store, undoes the whole arrangement — see
  `doc/security.md`.
- **DO NOT** act on a state event the moment the server acknowledges it. Writing one
  returns when the *homeserver* has it; the local room follows later, down the sync, and
  the SDK reads the local copy. Inviting somebody straight after setting
  `m.room.history_visibility` therefore acted on the old rule, and a channel that said it
  was holding its past back handed it over. Read the value back from `client.getRoom()`
  until it is what you wrote, and fail rather than proceed on one you cannot confirm.
- **DO NOT** let the test environment be kinder than the real one. Twice in one week
  the browser suite was green while real devices failed, and both times the difference
  was something the suite supplied for free. The development server sends no security
  headers, so a `Permissions-Policy` that forbade the microphone never met a test. And
  Chrome's fake microphone beeps without pause, so somebody was always "speaking" — which
  was, by accident, the only thing that ever put a remote camera on the screen; a quiet
  room left it black. When a real device disagrees with a green suite, ask first what the
  suite is giving away, and take it away in a test (`just prod-check` for the headers, a
  silent microphone in `calls.spec.ts`).
- **DO NOT** describe something as working because it is about to be written.
- **DO NOT** trust a green browser test on a crypto path until you have seen it go red.
  The test that proved the past stays hidden passed for weeks of work for the wrong
  reason: the keys were never arriving at all, so withholding them was indistinguishable
  from sending them. Both halves of a two-way promise have to be exercised, and each one
  has to fail when the other is broken.
## 8. Working serially, and what to do when you nonetheless do not

**The default from wave 2 on is one package at a time.** Decided 2026-12-20, after
wave 1.

Wave 1 ran four agents in parallel. The parallel part worked: each owned its own
components and they never collided there. What cost real time was the end — three of
them had to edit the same handful of shared files, so every branch had to be dragged
onto the new `main` and its overlaps resolved by hand, one after another. Time won by
working at the same time is lost again to blurred ownership and tidying up, and the
exchange is a bad one: the tidying arrives later, when the context that would make it
cheap is gone.

Wave 2 is serial also on its own merits. Calls need the key-exchange interface that
encryption defines, and encryption touches `client.ts`, which everything sits on — half
of that wave would be waiting anyway.

The rules below are binding whenever work *is* split, and worth following even when it
is not: rule 3 and rule 5 are about documentation going stale, which one agent working
alone manages perfectly well on its own.

1. **Nobody edits `CHANGELOG.md` during a wave.** Write one file instead:
   `changelog.d/<branch-or-package>.md`, holding only your own entries under the usual
   headings. Two agents never touch the same fragment, so there is nothing to resolve.
   `scripts/collect-changelog.py` folds every fragment into `CHANGELOG.md` when the wave
   is merged. The CI changelog check accepts a fragment in place of an entry.

2. **`MainView.tsx` and the other layout scaffolding have one owner per wave.** Everyone
   else says what they need mounted and where; the owner mounts it. In wave 1 three
   agents edited that one file and the last of them ended up discarding its own version
   entirely — the work was thrown away, not merged.

3. **A number in the documentation is recounted from a real run, never reconciled.**
   Test counts in `doc/testing.md` were wrong in both directions after three agents each
   added their own figure to a total nobody had verified. Take them from `just check` at
   the moment you rebase, and only then.

4. **The merge order is settled before the wave starts, not discovered at the end.**
   Branches are merged one at a time, and the next agent rebases only after the previous
   one has landed. Two agents rebasing at once resolve the same conflicts against each
   other, and one of the two resolutions is wasted.

5. **Whoever makes a sentence false corrects it, even in someone else's entry.** A
   changelog entry saying "the formatting toolbar and the thread control cannot be
   reached with a keyboard" was true when it was written and false two packages later.
   Sibling ownership does not survive the sentence going wrong: the agent whose work
   made it false fixes it, and says in the pull request that it did.

6. **A file outside your package is still reported, not silently taken** — but fixing
   what *your own* change broke is yours. When a rename of yours breaks another
   package's test locator, repair the locator and say so. Do not leave a red gate for
   the next agent and call it respecting a boundary.
