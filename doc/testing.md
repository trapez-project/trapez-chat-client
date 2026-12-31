# Testing

Trapez is being developed quickly, by several people and agents working in parallel.
The tests are what keeps that from turning into regressions. This page says what we
test, how, and which parts are written test-first.

---

## Three repositories, one share of the work each

Trapez is three repositories, and each checks what it owns. Nothing is checked
twice: duplicating the slow parts would double the wait without finding
anything new.

| Repository | What its CI runs |
|---|---|
| [trapez-matrix-core](https://github.com/trapez-project/trapez-matrix-core) | Unit tests for the shared Matrix logic, types with no DOM library, lint, and a script that imports the built package in plain Node. Under a minute, no browser |
| **trapez-chat-client** (here) | Component tests, the browser suite against a real Synapse, the accessibility gate, the production build and the image around it, documentation — and a separate job that builds against the library's `main` so a break there is visible here at once |
| [trapez-archivar](https://github.com/trapez-project/trapez-archivar) | Types, lint and documentation. It has no behaviour yet, so it has no tests yet |

The tests for anything in `@trapez-project/matrix-core` belong in that
repository. What stays here are the tests that need a screen, a browser or a
homeserver.

## Running the tests

All npm commands run inside the frontend container — never on the host. The `just`
recipes take care of that.

```bash
just test        # unit tests, once
just test-watch  # unit tests, re-running as you edit
just coverage    # unit tests with a coverage report
just typecheck   # tsc --noEmit
just lint        # ESLint
just smoke       # SDK integration smoke test against the dev Synapse
just docs-check  # documentation links, claims and roadmap drift
```

One more does not use the containers at all, because it tests the container we
ship:

```bash
just prod-check  # build the production image and ask it what it serves
```

The browser tests bring up their own stack and do not use the development one:

```bash
just test-e2e    # Playwright against a throwaway Synapse
just e2e-down    # tear the stack down if a run was interrupted

# While writing one spec, run only that one. A full run brings up Synapse,
# LiveKit and a production build of the client every time, which is minutes
# you do not need to spend on one test.
TRAPEZ_E2E_ONLY=specs/verification.spec.ts just test-e2e
```

The containers have to be up (`just up`).

---

## The three layers

### 1. Unit tests — written test-first

**Scope:** pure functions. No browser, no Matrix connection, no React.
**Rule:** the test is written before the implementation. No exceptions.

These are the functions that transform data: Markdown rendering, room mapping,
timeline assembly, identifier normalisation, policy evaluation. They are cheap to test,
they are where the subtle bugs live, and they have no excuse.

```
frontend/src/utils/markdown.test.ts    rendering and the sanitiser boundary
```

Most of these tests run in Node. A test that genuinely needs a DOM — anything touching
DOMPurify, for instance — opts in per file:

```ts
// @vitest-environment jsdom
```

**One file is tested by running it, not by importing it.** The service worker that
holds the access token —
[`frontend/public/session-worker.js`](../frontend/public/session-worker.js) — is a
plain file served at a fixed path, because that is what a service worker has to be: a
build that renamed it would leave the browser unable to find the one it registered.
That would normally put it beyond the unit tests, which is not acceptable for the file
that decides where a credential goes. So it reaches for nothing but the `self` it is
handed, and
[`sessionWorkerScript.test.ts`](../frontend/src/matrix/sessionWorkerScript.test.ts)
hands it one of its own — a database in a `Map`, a `fetch` that answers from a script,
clients that collect what they are told. The tests then run the bytes that get served,
not a copy of them.

What that cannot answer is whether a browser starts the thing at all, or whether the
page is really under its control. That is `e2e/specs/session.spec.ts`.

### 2. Component tests — written alongside

**Scope:** a single React component against a fake Matrix client, in jsdom.
**Rule:** test and component are written together; the test may follow the first render.

Two kinds of component, two ways to test them.

A component that takes everything as props needs nothing special — `MessageInput` is
rendered on its own, with a spy for `onSend`. That is the better shape, and worth
keeping where it is already true.

Most of the client is not like that: it calls `useMatrix()` and reads the context
directly. For those, `src/test/matrix.tsx` provides the context:

```tsx
const { matrix, user } = renderWithMatrix(<WorkspaceSidebar />, {
  spaces: [aRoom({ name: 'Engineering', isSpace: true })],
})

await user.click(screen.getByTitle('Engineering'))
expect(matrix.selectSpace).toHaveBeenCalledWith('!engineering:example.org')
```

Every action in the fake context is a spy and every value can be overridden, so a test
passes in exactly what it is about and nothing else. The defaults describe a signed-in
person with an empty client.

The fake is typed as the real `MatrixContextValue`, deliberately: when the context
gains a method, this file stops compiling until somebody decides what the fake should
do about it. A stub that quietly returns `undefined` for a new method fails inside the
component instead, a long way from the cause.

`aRoom()` and `aMessage()` build the shapes with everything you did not care about
filled in.

### 3. Browser regression tests — the safety net

**Scope:** whole user journeys, in a real browser, against a real throwaway Synapse.
**Rule:** every user-facing path has one. Two browser contexts where two people are
involved.

More than 150 tests, from the first ones — signing up and signing in, a refused password, a mistyped
confirmation, a reload that keeps the session and a logout that does not come back;
two people exchanging messages, Markdown rendered and a script tag that is not, a
task-list checkbox that rewrites the right message; invitations, leaving a channel,
direct messages and group conversations; threads both ways; two people reacting to one
message and one of them taking it back, a reply that quotes what it answers, editing a
message, deleting one, pinning one; the history above what is on screen, the line
where you stopped reading, and the privacy switches that decide what this client
publishes; a search that finds a message on the homeserver and opens where it was
said; a mention completed from the member list and the other person seeing that
somebody is writing; a notification raised for a channel
nobody is looking at, a permission prompt that appears only when somebody asks for one,
and a mute that survives a reload; the accessibility gate; and operating the client from
the keyboard alone — to calls, encryption and recovery. Run them with
`just test-e2e`.

In CI the suite runs in three parts at once, each on its own machine with its
own homeserver (`--shard=1/3` and so on), and a fourth job named *Browser
regression tests* turns green only when all three are. On one machine the suite
had grown to eight minutes; split, the wait is about a third of that plus the
setup. Every test still runs before every merge. To run one part locally the
same way: `TRAPEZ_E2E_ONLY=--shard=2/3 just test-e2e`.

Two of those need the browser's own APIs taken out of the picture, and say so where
they do it. `notifications.spec.ts` replaces `window.Notification` before the page
loads — Chromium only exposes it in a secure context, and the test stack talks plain
HTTP between containers, so without a stand-in the feature would report itself
unsupported and nothing would be tested. The stand-in also records what a real one
cannot be asked: every request for permission, and every notification raised.

Every test that touches an existing message reloads the page first. Until the sent
event comes back through a sync the SDK holds a local echo whose id is provisional, and
any event referring to it — a reaction, an edit, a redaction, a reply — is refused with
"refers to unsent local echo".

Playwright rather than Selenium, because two browser contexts in one test, scriptable
microphone and screen-share permissions, fake media devices and an accessibility
snapshot all come built in; with Selenium each of those is something you build.

Each run creates an empty Synapse, uses it and throws it away, so a run never depends on
what an earlier one left behind. The stack lives in
[`e2e/docker-compose.e2e.yml`](../e2e/docker-compose.e2e.yml) and uses its own ports —
Synapse 8018, frontend 5273 — so it can run while you are working in the development
stack.

Playwright runs in its own container: it ships no browser builds for musl, and the
frontend container is Alpine. The image tag in the compose file has to match the
`@playwright/test` version in `e2e/package.json`, or the runner refuses the browsers
that are already in the image.

**The tests address controls the way a screen reader does** — `getByLabel('Username')`,
`getByRole('tab', { name: 'Sign in' })` — never by CSS class. A class changes whenever
someone restyles a page, and a test built on one breaks for no reason. More useful
still: a control with no accessible name cannot be addressed at all, so writing these
tests finds accessibility bugs before anyone goes looking. Writing the first six found
three: the login labels were not tied to their inputs, the account button was announced
as a single letter, and the two tabs shared a name with the submit button.

---

### Two things the browser suite cannot reach

The suite runs against one throwaway Synapse with no route to the outside world. Two
claims in the README therefore rest on unit tests and on a person having tried them,
not on a browser test, and it is better to say so here than to let the count imply a
coverage it does not have.

**Federation.** "An invitation from another Matrix server asks before it joins you"
is tested for invitations within the one homeserver the stack runs. The part that is
specifically *federated* — two servers, a signed invite crossing between them — is not,
because there is only one server. Testing it would mean a second Synapse and a working
federation path between the two containers. Worth doing before anyone relies on
federation in production; not worth pretending in the meantime.

**Link previews.** `fetchUrlPreview` has unit tests, and Synapse fetching the page
rather than the browser is the whole point of the feature — but the preview of a real
page needs a real page. A stubbed one would test the stub.

---

### The accessibility gate

[`e2e/specs/a11y.spec.ts`](../e2e/specs/a11y.spec.ts) runs
[axe-core](https://github.com/dequelabs/axe-core) over eight screens — the login form,
the registration form, a channel with a conversation in it, both tabs of the channel
dialog, the profile dialog, the leave-channel dialog and an open thread — against the
WCAG 2.0 A/AA, WCAG 2.1 AA and WCAG 2.2 AA rule sets.

**Every violation fails the build outright**, colour contrast included. Contrast sat on
a ratchet while the debt from before the check was paid off: a budget file recorded how
many elements per screen might still fail it, and the test failed when a number went up
or quietly came down. The last six were fixed in M4 and the file was deleted, as it said
it should be once empty. A new contrast failure is now a failure like any other.

A second browser spec, [`e2e/specs/keyboard.spec.ts`](../e2e/specs/keyboard.spec.ts),
covers what a scanner cannot see at all — signing in without a mouse, the skip link
moving the focus rather than only the scroll position, Tab failing to escape an open
dialog, a hover-only control being reachable and visible from the keyboard, and a thread
opened, answered and closed without a mouse. The full
picture, including what is still missing, is in
[accessibility.md](accessibility.md).

Two limits, both found by deliberately breaking things and watching what happened:

- **axe does not replace a human.** Unlinking a `<label>` from its input did not fail
  this gate, because the input's `placeholder` gives it a fallback accessible name. The
  functional tests caught it — they address controls by accessible name, so a control
  without one cannot be driven. That is the second line of defence, and it is why those
  tests use `getByRole` and `getByLabel` rather than CSS selectors.
- **A screen that is not scanned is not checked.** The first version of this file
  scanned only the browse tab of the channel dialog, so the two switches on the create
  tab — at that point unnamed buttons — were never looked at, and removing their labels
  changed nothing. Hence the separate `creating` test. When a new screen or tab appears,
  it needs its own scan; nothing will tell you otherwise.

The search panel is a screen of its own and carries its own scan, in
[`e2e/specs/search.spec.ts`](../e2e/specs/search.spec.ts) rather than here. It is held
to **zero** violations, contrast included: the budget above records debt that predates
the check, and a new screen has no business joining it.

---

### An extra layer: the SDK smoke test

`just smoke` runs [`e2e/sdk-smoke.mjs`](../e2e/sdk-smoke.mjs) against the development
Synapse. It registers two throwaway users and exercises every matrix-js-sdk call the
client depends on: login, sync, room creation, invite and join, sending, receiving
through the live timeline, `m.direct`, edits, thread replies, room tags, profile,
presence, the public room directory and leaving. Fifteen checks, about twenty seconds.

It sits outside the three layers on purpose, because it answers a question none of them
can: **is the SDK still compatible?** A unit test mocks the SDK away. A browser test
would catch a break, but blames the UI. This talks to a real server with the browser
taken out of the picture, so when it fails the SDK is the suspect.

It earned its place during the jump from matrix-js-sdk 34 to 45: the type checker found
one issue, and this found none — which is the reassurance a type checker cannot give,
because an SDK can keep its types and change its behaviour. Run it after any
matrix-js-sdk upgrade, before trusting the upgrade.

The users it leaves behind are named `probe_a_<timestamp>` and `probe_b_<timestamp>`.
`just wipe-db` clears them.

### Another: what the production image serves

`just prod-check` builds the production image, starts it, and asks it for nine
things: the application on `/`, the application on a path only the router knows
about, `config.json` with `Cache-Control: no-store`, `index.html` with
`no-cache`, `session-worker.js` and `stale-page.js` served as JavaScript and
likewise `no-cache`, a hashed asset marked immutable, a `403` for a dotfile, and the five security
headers on every one of those responses.

The worker is there because nobody can sign in without it — it holds the access
token — and because its two failure modes are both silent in the configuration:
a cached copy means a change to the part of Trapez that handles the credential
arrives whenever a browser feels like looking again, and a wrong content type
makes the browser refuse to run it at all.

It exists because of one nginx rule that catches everybody: `add_header` does
not merge. A `location` block that sets a single header silently throws away
every header inherited from the server block. The configuration looks correct
either way, and no page in a browser reports the loss — the Content-Security
Policy is simply gone for that path.

Proven to catch it rather than merely pass: the `include` was taken out of one
location block and the check reported all five missing headers on exactly that
path, naming the cause. The same check runs in CI on every push.

---

## What a good test looks like here

**Test the property, not the string.** An early version of the sanitiser test asserted
that the output contained the literal text `&lt;script&gt;`. It failed — not because the
escaping was broken, but because highlight.js splits the escaped tag across `<span>`s.
The assertion was about the shape of a string when it should have been about whether
anything could execute:

```ts
const doc = parse(toHtml(payload))
expect(doc.querySelector('script')).toBeNull()
```

**Test the invariant between two pieces of code, not each in isolation.** The bugs worth
catching usually live in the gap between two components that each look correct.
`toggleCheckbox` counted checkboxes with a regular expression; the UI counted them in
the DOM. Both were reasonable. They disagreed in three cases, and the test that found
them asserts the agreement directly:

```ts
const before = renderedCheckboxes(md)
const after = renderedCheckboxes(toggleCheckbox(md, i))
expect(after.map((v, j) => v !== before[j])).toEqual(before.map((_, j) => j === i))
```

That one test found three real bugs on its first run — ordered task lists, task lines
inside fenced code blocks, and task lines inside blockquotes.

**A failing security test is a finding, not a broken test.** The block in
`markdown.test.ts` headed *escaping hostile input* guards the only boundary between
messages from a federated server nobody here controls and this client's DOM. If one of
those goes red, do not relax the expectation.

---

## Coverage

Coverage is measured for `src/utils/`, `src/matrix/` and `src/appConfig.ts` only — the
code we have decided to hold to a standard — with thresholds of 90% lines and 90%
functions.

The number is not the goal. The goal is that every pure function has tests and every
user path has a browser test. Coverage just makes it visible when that slips.

---

## Current state

| Layer | State |
|---|---|
| Unit tests | 244 tests covering `utils/`, `src/matrix/` and the runtime configuration, against a stand-in for the SDK in `src/test/fakes.ts`. The shared library's own 216 — search, notifications, mentions and identifier handling among them — live in its repository |
| Component tests | 126 tests covering `MessageInput` (formatting, mentions, typing), `WorkspaceSidebar`, `ProfileModal`, `ChatArea`, `PrivacySettings`, `SearchPanel`, `NotificationSettings`, `ChannelBell`, `MessageBubble`, the pinned-messages list and the dialog shell in `src/a11y/`; `src/test/matrix.tsx` renders anything that reads the context |
| Browser regression | More than 150 tests, among them: sign-up and session handling, two users exchanging messages, channel membership, direct messages including hiding one and its return, threads, reactions, replies, editing, deleting, pinning, history, privacy switches, search, mentions and typing, desktop notifications, the accessibility gate over eight screens, and keyboard operation |
| SDK smoke test | 15 checks, `just smoke` |
| Documentation | Links, feature claims and roadmap drift, `just docs-check` |
| Production image | What it serves, `just prod-check` |
| Accessibility | axe over eight screens, plus a keyboard suite and component tests for focus behaviour; contrast on a recorded budget, everything else hard. [accessibility.md](accessibility.md) says what the gate cannot see |
| CI | Types, lint, unit tests with coverage in one run, build, the production image, docs, the browser suite in three parallel parts, and security checks on every push |

See [ROADMAP.md](../ROADMAP.md).
