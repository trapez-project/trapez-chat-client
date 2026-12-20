# Changelog

All notable changes to Trapez are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the major
version is 0, the minor version is raised for new features *and* for breaking changes;
`1.0.0` will not be tagged until the client does what the README says it does.

Entries are written by hand, in the same pull request as the change, and describe what
is different **for the person using Trapez** — not which files moved.

## [Unreleased]

Nothing yet.

---

## [0.1.0] — 2026-12-20

The first release, and the first container image. It is an early one: the warning
in the README stands, and [What does not exist yet](README.md#what-does-not-exist-yet)
is the longer half of the story — there are no calls and no encryption.

Where it started, before this changelog existed: accounts, channels, spaces, direct
and group messages, Markdown with syntax highlighting, threads, file attachments,
server-side link previews, federated invitations with consent, presence, and profiles.
Everything below was built on top of that.


### Added

- **A browser test for hiding a conversation and its return.** The README has claimed
  archiving since before this release; the behaviour was covered by unit tests in the
  shared library and by nothing that drove the actual interface. The new test hides a
  conversation, checks that the other person sees no change — hiding is one person's
  view — and then has them write, which brings it back. Proved it catches something by
  breaking the return: the test failed, and passed again once it was restored.

- **Search.** Press **Search messages** above the channel list, or **Ctrl+K**, and find
  something that was said — anywhere, or in one channel, or from one person. The search
  runs on the homeserver, which is the only way to reach a message this browser has
  never loaded — a channel opens on its last thirty events, and scrolling up fetches
  the rest a page at a time.

  It is also built for the day it stops being enough. A homeserver cannot index
  ciphertext, so once rooms can be encrypted ([M3](ROADMAP.md#m3--security-and-compliance))
  a server-side search through one will return nothing at all — not an error, just an
  empty list that reads like "nobody ever said that". Every result therefore carries the
  rooms the search could not look inside, and the panel says how many there were. The
  client-side fallback those rooms will need is written and tested; slotting it in is a
  change in one place. [doc/search-and-notifications.md](doc/search-and-notifications.md)
  says what search will and will not find, before anybody has to find out.

- **Desktop notifications, and muting a channel.** Open the bell above the channel list
  and choose whether to hear about every message or only the ones that name you. **The
  browser is asked for permission at that moment and at no other** — never on page load,
  which is the habit that got the whole feature buried in browser menus, because the
  answer to a question nobody asked is "block", for ever.

  Nothing is sent anywhere. There is **no pusher and no push gateway**: the notification
  is raised by the tab that is already open, from the sync it is already running, so no
  message, room name or user id reaches a third party. `doc/admin-configuration.md`
  promises that Trapez contacts no external service, and that promise was not worth
  spending on a convenience. The cost is stated rather than hidden — notifications
  arrive only while a Trapez tab is open.

  Your own messages, edits, muted rooms and the channel you are already looking at are
  all kept quiet. Muting writes a push rule on your account rather than a note in this
  browser, so it holds on every device you sign in from.

  A notification can already say **"New message from Anna" with no message text at all**.
  That is not a fallback for a failure: in an encrypted room nothing on the notification
  path ever sees a body, so M3 needs that shape to exist. It exists now, with tests.

- **Mentions.** Type `@` and the people in the room are offered; arrow keys choose,
  Enter or Tab completes, Escape dismisses — and while the list is open, Enter completes
  the name rather than sending a half-written message. A mention reaches the person
  named: Trapez reads `m.mentions` where a sender attached one and otherwise matches the
  written form, which is exactly what the homeserver's own push rules do. Trapez does
  not attach `m.mentions` to what it sends yet; the reading side is ready for the day it
  does.

- **Typing indicators.** You can see that somebody is writing, above your own message
  box. The homeserver is told at most once every five seconds however fast anybody
  types — one request per keystroke would be one round trip per character for everyone
  in the room — and is told immediately when the message goes or the typing stops.

- **Components that read the Matrix context can now be tested.** `src/test/matrix.tsx`
  provides a fake context where every action is a spy and every value can be
  overridden, so a component can be rendered without a client, a context provider or a
  server. It is typed as the real context, on purpose: when the context gains a method,
  that file stops compiling until somebody decides what the fake should do — rather
  than returning `undefined` and failing deep inside a component.

  The spaces rail is the first component tested through it, with eight tests. They were
  shown to catch something rather than merely pass: removing the account button's
  accessible name failed five of them, including the one about the name itself.

- **A release is now a tag and nothing else.** Pushing `vX.Y.Z` builds the image,
  attaches a bill of materials and a build attestation to it, publishes it to
  `ghcr.io/trapez-project/trapez-client:X.Y.Z`, asks the published image what it
  serves, and writes the release notes from the matching `CHANGELOG.md` section — the
  sentences somebody wrote for the reader, not a list of commit titles. It refuses a
  tag that disagrees with `frontend/package.json`, and it refuses a version the
  changelog says nothing about, before anything is built. It never moves `latest`:
  an administrator who pins `latest` would get an upgrade nobody decided on. The
  procedure is in [CONTRIBUTING.md](CONTRIBUTING.md).

- **The rest of the conversation.** Until now a channel began at its last thirty
  messages and there was nothing above them: a week-old question was simply gone, and
  the roadmap called this the most serious gap in the project. Scrolling up now fetches
  the messages before the ones on screen, and **your place is held while they arrive** —
  the list grows above you and the text you were reading stays where it was. There is a
  button for the same thing, for anyone not using a wheel, and a second one that goes
  straight to the first message anybody ever sent in the channel. When there is nothing
  older left, the client says so instead of offering a button that fetches nothing.

  One thing quietly got better with it: the conversation no longer jumps to the newest
  message every time anybody sends one. It follows the end only while you are already
  at the end. Reading back through yesterday is no longer interrupted by today.

- **A line where you stopped reading.** Come back to a channel and there is a marker
  across it, a count of what is below — "3 new messages" — and a button that takes you
  there. The line is fixed where you left off and does not creep down the screen as you
  read, which is the thing it is for. Your own message counts as having read everything
  above it, so answering twelve messages does not leave you looking at "12 new".

  The count is worked out from a marker this client keeps, not from the server's
  notification counts. That is deliberate: a deployment with read receipts switched off
  never tells the server anything, so the server's counts would stay frozen for ever.
  The cost is honest — the marker lives in the browser you read in, so reading a channel
  on a laptop does not clear it on a phone.

- **Read receipts, with the switch a works council will ask for.** Trapez can tell
  other people in a channel that you have read their message. It does not, unless
  somebody turns it on. Whether that choice is yours is an administrator's decision,
  written in `config.json`, and it has **three** states rather than two: forced on,
  forced off, or left to each person. Presence — whether others can see you are at your
  desk — is a second switch of the same shape, because a works council that agreed to
  one has not agreed to the other. Where the choice is yours, it is under **Privacy** in
  the conversation header.

  [doc/admin-configuration.md](doc/admin-configuration.md) says plainly how far the
  switch reaches, because this is the kind of setting an agreement gets signed on.
  Trapez can stop *this* client sending `m.read`. It cannot stop Element on the same
  account, and there is no Synapse setting that can — read receipts are part of the
  Matrix client-server API. Presence is different: it can be switched off properly, in
  the homeserver, and the page says to do both. An agreement that reads "the system does
  not record who read what" would be wrong the first time somebody installs another
  Matrix app, and nobody should discover that afterwards.

- **Trapez can now be operated without a mouse, and announces itself to a screen
  reader.** The groundwork for WCAG 2.2 AA — the benchmark EN 301 549 and BITV 2.0 use,
  and the one that turns up in tenders — brought forward out of
  [M4](ROADMAP.md#m4--usability-and-accessibility), because retrofitting it later would
  have cost several times as much.

  What is different for the person using Trapez:

  - **Controls say what they do.** The sidebars were full of buttons announced as
    "plus", "right arrow", "cloud" or a single letter. They now have names — and where
    a name repeats down a list, it says which row it belongs to: *Join #general*,
    *Leave channel #design*, not five identical *Join*s.
  - **Dialogs behave like dialogs.** Five of the seven were `<div>`s drawn over a dim backdrop:
    a screen reader read straight past them into the page behind, and so did Tab. They
    are now announced as modal dialogs with a name, Tab stays inside them, and closing
    one puts the focus back on the control that opened it instead of dropping it at the
    top of the page.
  - **A skip link**, the first thing Tab reaches, jumping past both sidebars into the
    conversation. On a busy account that saves dozens of presses on every page load.
  - **The account menu is a menu**: one tab stop, arrow keys between the items, Escape
    to leave.
  - **Controls that only appeared on hover can be reached.** The leave, add-user and
    convert buttons on a sidebar row could be focused but stayed invisible — a keyboard
    user pressed Tab and watched nothing happen.
  - **Every new reply is announced**, in a thread as well as in a channel, and without
    cutting the reader off mid-sentence.
  - **Text that was too faint to read is readable.** Twenty elements across five
    screens sat at about 2.8:1 where the standard asks 4.5:1 — the grey-on-grey of
    section headings, member counts, hints and the unselected sign-in tab. Sixteen are
    fixed and the sign-in screens are clear; the rest is in the conversation area and
    the message bubble, which belong to other work in flight, and each remaining
    element is now named in the budget rather than being a number.
  - **A focus outline you can see**, on the dark sidebars and the white conversation
    alike; small controls grown to at least 24×24 px; and `prefers-reduced-motion`
    respected, so transitions and smooth scrolling stop for anyone who has asked their
    system for less movement.

  **It is not conformant, and the documentation says so.** The two controls that
  could not be reached with a keyboard when this landed — the formatting toolbar in
  the message box, and the one that opens a thread — have both since been fixed,
  in this same release. A burst of twenty messages is still read out twenty times, and nobody
  has yet sat down with NVDA or VoiceOver.
  [doc/accessibility.md](doc/accessibility.md) is exact about what holds, what the
  automated gate can and cannot see, and what is left — including the two things the
  gate has already been caught missing, a placeholder standing in for an unlinked
  label and a screen nobody thought to scan.

  Tested at three levels: the axe gate now covers eight screens instead of five, a new
  browser suite operates the client from the keyboard alone, and component tests cover
  the focus behaviour no scanner can see. Proven to catch rather than merely pass:
  moving the "where did the focus come from" capture out of render and into an effect —
  the mistake that looks correct and silently drops the focus on `<body>` — made
  exactly one test go red, *ProfileModal › gives the focus back to the button that
  opened it*, and left the dialog shell's own tests green. Which is why both exist.

- **A way to run Trapez in production.** `docker-compose.prod.yml` brings up four
  containers — PostgreSQL, Synapse, the client, and Caddy getting TLS certificates on
  its own — and `.env.example` explains every setting it reads. The client is an nginx
  image containing the built files and nothing that built them: **no Node runs in
  production**. It carries OCI labels saying which commit it came from, because the
  first thing anyone asks about an image is what is in it.

  [doc/operations/installation.md](doc/operations/installation.md) goes from an empty
  virtual machine to a working instance. It was walked through on the stack it
  describes rather than written from memory, which is how three mistakes in it were
  found: a step that fails with a permission error, a file an administrator cannot
  edit without `sudo`, and — the one that mattered — a homeserver that **refuses to
  start** if link previews are on without `url_preview_ip_range_blacklist`. Synapse is
  right to refuse: without that list, anyone who can post a message can make the
  homeserver fetch an address inside your own network.

  The guide opens with the decision that cannot be taken back. The Matrix server name
  is fixed at the homeserver's first start and is then part of every user ID, every
  room ID and every signature the server has made. There is no migration from a wrong
  one — only a new server, leaving every account and room behind. Both options and what
  each costs are spelled out before the first command.

- **`homeserver.default` in `config.json`.** Administrators can set which homeserver the
  sign-in screen offers, so nobody signing in has to know their own server's address.
  The field stays editable, so somebody from another federated server can still sign in
  — and if you have started typing, a configuration file that arrives late no longer
  overwrites what you typed. A configuration file that sets only some settings now
  keeps the defaults for the rest instead of blanking them, which is what a hand-edited
  file on a production machine actually looks like. Six tests.

- **`just prod-check`**, which also runs in CI: it builds the production image, starts
  it, and asks it what it serves — the application on every path, settings that are
  never cached, assets cached forever, a refused dotfile, and five security headers on
  all of it. It is there for one nginx rule that catches everybody: `add_header` does
  not merge, so a `location` block that sets a single header silently discards every
  header inherited above it. Proven to catch that, by removing one `include` and
  watching it name all five missing headers on exactly that path.


- **An accessibility gate in CI.** axe-core now runs over the login form, the
  registration form, a channel with a conversation in it, and both tabs of the channel
  dialog, against WCAG 2.0 A/AA and WCAG 2.1 AA. Any violation fails the build —
  except colour contrast, which is held on a recorded budget (`e2e/fixtures/a11y-budget.ts`)
  so the existing debt cannot grow while the palette waits for M4. The budget fails just
  as loudly when debt *drops* without being recorded, so it cannot quietly go stale.

  Its limits were measured, not assumed. Unlinking a form label did **not** trip it,
  because a `placeholder` supplies a fallback name; the functional tests caught that
  instead. Removing a switch's label did not trip it either, until the create tab of the
  channel dialog was given its own scan — a screen that is never visited is never
  checked. Both findings are written up in `doc/testing.md`.

- **Component tests.** Testing Library is set up, and the message box has seventeen
  of them: every formatting button, Ctrl+B and Ctrl+I, Enter and Shift+Enter, refusing
  to send nothing, refusing to send twice, and keeping what was typed while the previous
  message was still on its way. The formatting itself moved to `utils/formatting.ts` and
  has forty-nine tests of its own, most of them about where the cursor ends up.

- **Browser tests for the paths the refactor will touch.** Being invited into a
  private channel and landing in it without searching; leaving a channel, confirmed
  through its dialog, and still gone after a reload; a direct message that reaches the
  other person and is filed as a conversation rather than a channel, including after a
  reload; a group conversation that reaches all three people and is named after them;
  and threads both ways — a reply that also goes to the channel, and one that stays in
  the thread when the switch is turned off.

  Twenty browser tests in all. They exist because `MatrixContext.tsx` is about to be
  split apart, and all of this behaviour is decided by the client: nothing on the server
  would notice if it stopped working.

- **Browser regression tests.** `just test-e2e` starts an empty Synapse, builds the
  client, and drives a real browser through signing up, signing in, a refused password,
  a mistyped confirmation, a reload that keeps you signed in, and a logout that does not
  come back after a reload. The homeserver is created and destroyed per run, so one run
  never depends on what another left behind, and it uses its own ports so it can run
  while you are working. The suite also runs in CI on every push.

  Proven to catch something rather than merely pass: logout was temporarily altered to
  leave the access token in place, and exactly one test failed — the one that reloads
  after logging out. The other five stayed green.


- **`just docs-check`**, which also runs in CI. It checks three things: that every
  internal link in the documentation resolves, that nothing unbuilt is described in the
  present tense, and — new — that `ROADMAP.md` agrees with `package.json`. The third
  check exists because the roadmap drifted twice in one change: it promised TypeScript 7
  when the project stopped at 6, and it still said *planned* after the work had shipped.
  Both are mechanical mistakes that a careful read-through missed and a script catches.


- Continuous integration. Every push and pull request is checked: types, lint, unit
  tests, coverage and a production build. Two of the checks guard the documentation
  rule — every change needs a changelog entry, every internal link has to resolve, and
  nothing may be described as present while the roadmap still lists it as planned.
- A weekly security workflow: dependency audit (high and critical fail the build),
  CodeQL, and a check that no Synapse signing key or shared secret has been committed.
- Dependabot for npm, GitHub Actions and Docker. The project fell eleven major versions
  behind on matrix-js-sdk because nothing was watching.
- ESLint. The code carried `eslint-disable` comments but had no linter configured, so
  they did nothing. One real finding, now fixed. A rule keeps `src/matrix/` free of React
  and DOM imports, so it can be extracted as a library that also runs in Node.
- `CONTRIBUTING.md`, with the Definition of Done, and templates for pull requests and
  issues.
- A unit test suite: Vitest, with 44 tests covering Markdown rendering, the HTML
  sanitiser boundary, and task-list toggling. Run it with `just test`.
  `doc/testing.md` describes the approach.
- `just test`, `just test-watch`, `just coverage` and `just typecheck`.
- `ROADMAP.md`, the single source of truth for what exists and what is planned. If any
  document describes a feature as present and the roadmap does not mark it **Done**, the
  other document is wrong.
- `CHANGELOG.md` — this file.
- Guardrails in `agents.md` covering documentation honesty, the testing obligation, and
  the security commitments: **no key escrow, no master key, no back door**, for anyone,
  including administrators.

- **Everything you can now do to a message**: react to it, reply to it, edit it,
  delete it, pin it. Each control appears on the message itself and each one has a
  name a screen reader can announce. Written up in
  [doc/message-actions.md](doc/message-actions.md).

  **Reactions** show the emoji with the number of *people* behind it — somebody who
  reacts twice from two devices counts once — and your own is drawn as pressed;
  pressing it again takes it back. **The picker fetches nothing.**
  `doc/admin-configuration.md` promises Trapez talks to no outside service, and an
  emoji picker is the usual place that promise quietly breaks: most of them load a
  sprite sheet from somewhere. An emoji here is a Unicode code point drawn by your
  own operating system's font, and the search box reads a catalogue that is in the
  bundle.

  **Replies** quote the message they answer, and pressing the quote goes to it. A
  reply is not a thread and the interface will not let the two blur: they are
  different controls with different names, and inside the thread pane the inline
  reply is not offered at all, because a reply sent from there would land in the
  channel.

  **Editing** has been possible on the wire since the autumn — `m.replace` sent and
  rendered — with nothing in the interface using it except ticking a task-list
  checkbox. Your own text messages can now be edited from the message, Enter to save
  and Escape to give up, the same two keys as the message box.

  **Deleting** asks first and then redacts: the message goes for everyone, on every
  client. What is left is drawn as *"message deleted"* rather than an empty bubble,
  because in a room that has to stand up to an audit, "something was removed" is
  information. **A deleted attachment's file is not deleted from the server**, and
  the confirmation says so in the moment it matters. Removing it needs Synapse's
  Admin API and server-administrator rights, which a person using a chat client does
  not have and should not be given; it is on the roadmap with the rest of the
  compliance work, and until then nobody should tell a customer otherwise.

  **Pinned messages** are the channel's, not yours: one piece of room state holding
  the whole list, so everybody sees the same pins and whoever may change room state
  may change them. The channel header says how many there are, beside the member
  count, and opens the list.

  Where the room would refuse — deleting somebody else's message, pinning without
  the power level for it — there is no button at all. A control that is offered and
  then refused by the server is worse than no control.

  55 new unit tests and 40 component tests, plus six browser tests covering each
  path end to end. Reactions and reply quotes are recomputed when older history
  arrives, so a message fetched by scrolling up carries both. Proven to catch
  something rather than merely pass: dropping the thread guard from `replyTargets`
  and the one-person-one-reaction guard from `aggregateReactions` failed exactly two
  tests and no others.

  Two bugs the browser tests found that no unit test could. A **redaction never
  reaches the timeline event everything else listens to**, so a deleted message
  stayed on screen and a reaction taken back kept its count; the session now
  listens for redactions as well. And **a room's creator is not listed in its own
  power levels** — Synapse makes version 12 rooms, where that power is implicit —
  so the pin control was missing for the one person certain to have it. Both are
  written up in `doc/message-actions.md`, because the second will catch the next
  permission check written in this client too.

### Changed

- **Hiding a conversation is now called hiding, everywhere.** The control in the sidebar
  said "Leave conversation", the dialog it opened said "Hide", and what actually happens
  is neither: the conversation is tagged out of sight, both people stay in it, and it
  comes back by itself when the other person writes. The control is named after what it
  does.

- **Changelog entries no longer collide when several people work at once.** Write
  `changelog.d/<your-branch>.md` instead of editing `CHANGELOG.md`, and
  `scripts/collect-changelog.py` folds every fragment in when the branches have landed.
  Nothing changes for a single branch: an entry in `CHANGELOG.md` is still accepted, and
  still the normal way.

  This comes out of the first wave of parallel work. Four packages were built at the same
  time without once colliding in the components they owned — and then three of them had
  to be dragged onto the new `main` one after another, because they had all written in
  the same four shared files. The saving from working in parallel is real, but it is
  smaller than it looks, and it shrinks with every shared file a package touches.
  [agents.md](agents.md) section 8 now says who owns the shared layout files during a
  wave, in what order branches are merged, and why a number in the documentation is
  recounted from a run rather than reconciled with another stale number.
- **The same thing is no longer written in several places.** A pass over the client
  before the next round of work, looking for the one kind of fault that no test catches
  because both copies run: a rule written out more than once.

  `initials` existed twice, in two components, and the two did not agree — for somebody
  with no display name one drew a question mark and the other drew an avatar with no
  letter in it. A third spelling sat inline in the sidebar. All three took their letters
  from the whole user id, so `@alice:example.org` was shown as **AE**, where the E is the
  homeserver. There is now one `initialsOf`, it uses only the name part, and the letter
  in the sidebar follows the display name like every other avatar in the client.

  The rule "the name they chose, else the name part of their id, else something else"
  existed three times with three different fallbacks; it is now `displayNameFor`, and the
  fallback is the parameter. Taking an identifier apart is the library's job: six call
  sites did it by hand, one of them a verbatim copy of the library's own `serverOf`.

- **The message box no longer reaches for a Matrix client of its own.** It was given one
  during the parallel work, as a fallback, because the component that renders it belonged
  to a different package at the time. It takes everything as props again — one way in
  instead of two — and `useComposerExtras` is gone.

- **`main` now requires a pull request and a green run.** Both were deliberately left
  off while work landed on `main` directly — a status check cannot have run on a commit
  that was never pushed. With several branches in flight at once, the pull request is
  how they are coordinated, and the green run before merging stops being a rule people
  follow and becomes one the server enforces. No approvals are required: one person
  cannot review their own work into existence. [CONTRIBUTING.md](CONTRIBUTING.md) lists
  the nine checks.


- **Generated coverage reports are no longer in the repository.** Every run that
  touched one line rewrote thousands of lines of HTML, in every commit, for a report
  nobody reads from a git checkout. CI keeps it as a build artefact instead.

- **The development container no longer downloads git every time it is created.** git is
  needed because the shared Matrix library is installed straight from its repository,
  and it used to be fetched over the network by the container's start-up command. It is
  now a cached layer in `Dockerfile.dev`. Nothing was being fetched from the library's
  `main` at start-up — the lockfile pins a commit, and `npm install` on an existing
  container takes about half a second — but the package manager had no business reaching
  out at every start either. Use `just rebuild` after changing that file.


- **Dependabot now leaves TypeScript on 6 in all three repositories.** It
  proposed TypeScript 7 in both new ones within minutes of their existing, and
  their builds failed for the reason already written in the roadmap:
  `typescript-eslint` cannot read the rewritten compiler's API, so taking 7
  would mean giving up linting. It also no longer has to write changelog
  entries — whoever takes a bump writes that sentence.

- **The Matrix logic now lives in its own repository.**
  [`@trapez-project/matrix-core`](https://github.com/trapez-project/trapez-matrix-core)
  holds nine of the eleven modules — rooms, members, profiles, channels,
  membership, conversations, identifiers, sessions and client setup — with 111
  tests, and this client installs it like any other dependency. The point is
  the [archivar](https://github.com/trapez-project/trapez-archivar): an archive
  that renders a message differently from the client is not evidence of
  anything, so both read the same code.

  The library proves it runs outside a browser rather than claiming it: its
  compiler has no DOM library configured, lint bans browser globals, and a
  script imports the built package in plain Node and calls into it. This
  client's CI additionally builds against the library's `main` on every run,
  so a break there shows up here within the hour.

  Two notes for anyone running the stack: the development and test containers
  now install `git`, because npm needs it to fetch the library, and
  `just workspace` checks all three repositories out side by side when you want
  to work on them together.

  **Two modules did not move.** `timeline` and `messages` go through DOMPurify
  to sanitise HTML, which needs a DOM, so they stay here until that works
  headless. The archivar needs them too; it is written down in the library's
  architecture note rather than quietly left out.

- **`MatrixContext.tsx` is 171 lines, from 1025.** The last of it became five hooks
  under `src/hooks/`: the room list, the open room and its timeline, pending
  invitations, the session, and the actions that create and leave rooms. Each knows
  nothing of the others, and what is left in the context is the wiring between them —
  the three places where doing one thing has to mean something to another. Nothing
  about the client behaves differently; the browser suite passed three times running
  over the rewiring, which is what it is for. The point of the split is that the next
  round of work can happen in five files instead of queueing on one.

- **Setting up the client has left the context.** Building it, listening to the
  server and deciding what each thing means is `src/matrix/client.ts`; the React side
  is handed five callbacks and does nothing but put the answers on screen. Two
  decisions that used to be buried in an event handler now have names and tests:
  which message brings a hidden conversation back into the list (the other person's,
  not your own, and not an edit of an older one), and which invitation is joined
  without asking (this server's; another server's waits, because joining publishes
  your presence there). 16 tests. `MatrixContext.tsx` is 452 lines, from 1025.

- **Signing in, registering and signing out have left the context.** They are now
  `src/matrix/session.ts`, which does not know what a browser is: it is handed a small
  store with `get`, `set` and `remove`, and the client passes it one backed by
  `localStorage` (`src/utils/browserStore.ts`). That is what lets the archivar sign in
  from Node later, and it is why a stored session is now read as all four parts or
  none — three parts out of four used to produce a client that failed on its first
  call, which looked like a server problem instead of a credentials problem.
  12 tests. `MatrixContext.tsx` is 504 lines, from 1025.

- **Conversations and the room list have left the context too.** Starting a
  conversation, starting a group one, adding somebody to a group and turning a group
  into a channel are in `src/matrix/dms.ts`; deciding what each room is — a space, a
  channel, a conversation — is `sortRooms` in `src/matrix/rooms.ts`. 26 more tests, and
  `MatrixContext.tsx` is 532 lines, from 1025.

- **Two more domain modules.** Creating channels, reading the room directory, inviting,
  joining, leaving and accepting invitations are now in `src/matrix/channels.ts` and
  `src/matrix/membership.ts`, with 33 tests. `MatrixContext.tsx` is 660 lines, from 1025.

- **The channel sidebar is nine files instead of one.** It was 896 lines holding nine
  components, four of them dialogs. The dialogs are now under `components/modals/`, the
  list rows under `components/sidebar/`, and the switch under `components/ui/`; what is
  left in `ChannelSidebar.tsx` is 189 lines of assembling them. Nothing about the
  sidebar behaves differently — the browser tests that drive these dialogs pass
  unchanged, which is what the split was waiting for.

- **Six domain modules have left `MatrixContext.tsx`.** Identifiers, room mapping, the
  timeline, sending messages and files, room members and the user's own profile. They now live in `src/matrix/`, as plain functions that take a
  room or a client and return data — no React, no DOM, enforced by a lint rule. That is
  the shape they need to move to `trapez-matrix-core`, where the archivar will use them
  from Node. The context is 747 lines, down from 1025, and the moved code has 66 tests
  of its own where it had none.

  Moving them also merged two copies of the same event-to-message mapping — which is how
  the channel timeline and the thread pane had come to disagree about edits — and three
  copies of the thread relation that decides whether a reply reaches the channel.


- **The toolchain has been brought up to date**, in stages, with the type checker, the
  linter, the test suite and a production build run after each one:
  matrix-js-sdk 34 → 45, React 18 → 19, Vite 5 → 8, Vitest 3 → 5, Tailwind CSS 3 → 4,
  TypeScript 5 → 6, ESLint 9 → 10. Three changes were needed in our own code: ten
  `'m.direct'` string literals became `EventType.Direct`, because matrix-js-sdk 45 types
  account-data keys; `JSX.Element` became `ReactElement`, because React 19 removed the
  global `JSX` namespace; and a `vite-env.d.ts` was added, because from TypeScript 6 on a
  side-effect import of a CSS file needs a declaration. Tailwind's own migration tool
  renamed the utilities it had to rename (`flex-shrink-0` → `shrink-0`,
  `outline-none` → `outline-hidden`, `shadow-sm` → `shadow-xs`) and kept v3's default
  border colour through a compatibility layer, so nothing should look different.
- **TypeScript stops at 6, not 7**, even though 7 is released. TypeScript 7 is the
  rewritten compiler, and `typescript-eslint` cannot read its API yet
  ([#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940)).
  Choosing 7 would mean giving up linting, which is the worse trade.
- The README now separates what the client actually does from what is planned. Four
  things it previously listed as features do not exist: end-to-end encryption, voice and
  video calls, screen sharing, and audit trail with session recording. Each now links to
  the milestone that will deliver it.
- `agents.md` corrected: the backend is Synapse on port 8008, not Conduit on 6167.
  Real-time media is specified as MatrixRTC with a LiveKit SFU rather than a hand-rolled
  peer-to-peer stack. Unimplemented directives are marked as planned.
- `TODO.md` is now only for notes that do not belong on the roadmap. Its claim that
  presence was unimplemented was wrong — presence has worked since the DM work.

### Fixed

- **Loading a channel's whole history no longer gets slower the more there is.** It
  rebuilt the entire conversation after every page it fetched, and threw all but the last
  one away: the work grew with the square of the history. On a room with five thousand
  messages that is fifty walks of twenty-five hundred events each, to show one result. It
  now fetches, then builds once.

- **The formatting buttons can be reached from a keyboard.** The eight buttons above the
  message box — bold, italic, code and the rest — carried `tabIndex={-1}`, which suits a
  mouse and strands everybody else: Tab walked straight past them and there was no other
  way in. The row is now an ARIA toolbar. It costs one tab stop, and the arrow keys move
  between the buttons once you are in it, so reaching *Quote* is Tab then four presses
  rather than seven tab stops between the message box and *Send*.

- **The documentation check examined nothing and called it a pass.** Keeping it out of
  the agent worktrees under `.claude/` was done by matching absolute path components —
  and those worktrees live *inside* the project, so inside one, every file's path
  contained `.claude` and every document was skipped. It printed "Checked 0 documents"
  and exited 0, which is the worst available answer: anyone running `just check` on a
  branch was told their documentation was fine when none had been read. It now matches
  on the path relative to the project, and a run that finds no documents at all fails
  instead of passing.


- **Switching to another space now closes the thread pane.** It cleared the room and
  its messages but left the thread beside them on screen — a thread belonging to a
  room that was no longer open, in a space it was not in.

- **A channel named only in punctuation no longer takes the alias `-`.** The address
  was derived by stripping everything outside `a-z0-9_-`, so a channel called `???` was
  published as `#-:server` — an address that says nothing and, worse, is taken, so the
  next such channel could not be created at all. Such a name now gets no alias.

- **Typing straight on after sending a message now works.** The message box used to
  disable itself while a message was on its way. A browser blurs an element it disables,
  so the box lost the focus and whatever was typed next went nowhere — and on a slow
  connection that was a whole sentence. It now stays usable; the guard that refuses a
  second send was always the real protection against double-posting.

- **The formatting buttons say what they do.** They are drawn as glyphs — `B`, `</>`,
  `❝` — and a glyph was all a screen reader announced. Each now carries a name that
  keeps the glyph in front of the words, because WCAG 2.5.3 asks that a control's
  visible text be part of the name it is addressed by. The accessibility gate caught the
  first attempt, which dropped the glyph.

- **`just docs-check` no longer inspects test artefacts.** Playwright writes an
  `error-context.md` next to every failed test, and the check was reading them as
  documentation — so a failing browser test changed what the documentation check
  covered.

- **The button that starts a conversation says what it does.** It is drawn as an
  arrow, and an arrow was all a screen reader announced. It now carries the name
  "Start conversation", or "Start group conversation" when more than one person is
  named.

- **An open direct message now has a header again.** The conversation area looked for
  the open room only among channels, and the context deliberately keeps direct messages
  in a separate list. So opening a conversation with a person left the top bar empty —
  no name, no member count, no way to invite anyone — and the message box said "Send a
  message…" instead of naming them. The messages themselves were there, which is
  probably why it went unnoticed.


- **Edits were sent but never shown.** A message edit arrives in Matrix as a separate
  `m.replace` event carrying the new text; the original event is never rewritten. The
  timeline filtered those events out with a comment saying they were "folded into the
  original" — and nothing folded them in. The visible message therefore kept its first
  wording for ever.

  The one place this reached a user was task lists: ticking a checkbox sends an edit, so
  the tick was written to the server correctly and then vanished on the next render. You
  ticked a box, nothing happened, and nothing said why. Both the channel timeline and
  thread replies were affected.

  Found by the first browser test written for task lists, which is also why it was
  written: the unit tests check that `toggleCheckbox` rewrites the right line, and that
  was never the broken part.

- **The README said messages can be edited.** They cannot — there is no control for it.
  The only thing that sends an edit is ticking a task-list checkbox. The entry now says
  that, and editing a message has been added to the roadmap as planned.

- **Three further accessibility faults**, on top of the login screen (below): the add
  button beside *Channels* and *Direct messages* was announced as "plus", because text
  content beats `title` when a browser works out an accessible name; the public-channel
  and federation switches were unnamed buttons with no state, so a screen reader could
  not say whether they were on; and the message list was not a live region, so an
  arriving message was announced to nobody. It is now `role="log"` with
  `aria-live="polite"` — a start, not the finished job, since a burst of messages will
  still be read one at a time until M4 summarises them.

- **Three accessibility faults on the login screen**, all found by writing the browser
  tests rather than by auditing the markup:
  - The *Homeserver*, *Username*, *Password* and *Confirm password* labels were not tied
    to their fields. A screen reader announced four unnamed boxes.
  - The account button was announced as a single letter — the initial drawn inside it —
    which says nothing about what pressing it does. It now has a name and reports
    whether its menu is open.
  - *Sign in* and *Register* were plain buttons rather than tabs, so *Sign in* named two
    different controls at once: the tab and the submit button. They are now real tabs
    with a tab panel, which tells a screen reader where you are and removes the
    ambiguity.

  None of this was cosmetic: a control with no accessible name cannot be addressed by a
  test either, which is why the tests found them first.


- **Clicking a task-list checkbox could tick the wrong one, or edit a code block.**
  The checkbox you click is identified by its position among the rendered boxes, but
  the code that flipped it counted boxes with a regular expression over the raw
  Markdown. The two disagreed in three cases: numbered task lists (`1. [ ] …`) rendered
  a box the toggler could not see, a `- [ ]` line inside a fenced code block was
  invisible to the renderer but counted by the toggler, and a task list inside a
  blockquote was rendered but not counted. Each mismatch shifted every later index, so
  a click landed on a different line than the one you pressed — and where the phantom
  box sat inside a fenced block, the click silently edited the code. Found by the first
  run of the new test suite.

### Security

- **Every dependency with a known vulnerability has been upgraded.** `npm audit` went
  from 26 findings — 3 critical, 5 high — to none. The one that mattered most is
  **DOMPurify**, which was two patch releases behind a set of XSS-bypass fixes. DOMPurify
  is the boundary that decides which HTML a message may contain, so a bypass there is a
  bypass of the only thing standing between a hostile message and your session. The other
  criticals were in the build toolchain (Vite, Vitest, tinypool) and never reached a
  browser, but they are gone too.
- **`vite-plugin-node-polyfills` has been removed**, and with it 142 packages including
  the last six advisories (`elliptic`, `crypto-browserify`, `browserify-sign` and
  relatives). The plugin shimmed Node's `Buffer`, `process` and `global` for an older
  matrix-js-sdk; version 45 is browser-native and needs none of them. The built bundle
  contains no reference to any of the three.

### Known gaps

Recorded here because they are not obvious from the UI:

- Only the most recent 30 events of a room are reachable. There is no way to load older
  messages.
- There is no encryption of any kind in this client.
- Deleting a message removes it for everyone, but the file behind an attachment stays
  in the homeserver's media store until an administrator removes it.
- The client has not been tested against WCAG and is not usable with a screen reader.
