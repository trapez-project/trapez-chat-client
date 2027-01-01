# Trapez Roadmap

This file is the single source of truth for what Trapez can do today and what is
still ahead. If a feature is described anywhere else in this repository as if it
existed, and it is not marked **Done** here, that other place is wrong — please
open an issue.

**Status key:** ✅ Done · 🚧 In progress · 📋 Planned · 💭 Under consideration

Last reviewed: 2026-12-20

---

## Where the project stands

Trapez is an early-stage prototype. It is a working Matrix client: you can register,
create channels and conversations, send formatted messages and files, use threads, and
call each other with sound, camera and a shared screen. Conversations and private
channels are end-to-end encrypted, and so are calls in them. A call in an open
channel is encrypted on the way to the media server, which can see it. It is **not** yet a product: it has been run by the
people building it, not yet set up by somebody new, and not yet used by a team for its
daily work.

The sections below are honest about that.

---

## M0 — Foundation

Making the project safe to develop quickly. Nothing user-visible, everything else
depends on it.

| | Item |
|---|---|
| ✅ | Honest documentation: README, `doc/`, this roadmap |
| ✅ | Splitting `ChannelSidebar.tsx` — 896 lines became 189, with the four dialogs under `components/modals/`, the list rows under `components/sidebar/` and the switch under `components/ui/` |
| ✅ | Splitting `MatrixContext.tsx` — 1025 lines became 171. Eleven modules under `src/matrix/` hold the Matrix logic, with 263 tests between them and no React or DOM in any of them; five hooks under `src/hooks/` hold the React state; the context itself is the wiring between the five |
| ✅ | Test harness — Vitest unit and component tests, a shared fake Matrix context (`src/test/matrix.tsx`) so a component that reads the context can be rendered without a server, the SDK smoke test (`just smoke`), the Playwright browser suite (`just test-e2e`, twenty-one tests covering sign-up and sessions, messaging between two people, channel membership, direct messages, threads and accessibility), and a check on what the production image serves (`just prod-check`). Most components still have no tests; the means to write them is no longer the obstacle |
| ✅ | CI on every push and pull request — types, lint, unit tests, build, documentation, the browser suite and the axe accessibility gate |
| ✅ | Dependabot, `npm audit` and CodeQL |
| ✅ | Dependency upgrade: matrix-js-sdk 34 → 45, React 18 → 19, Vite 5 → 8, Vitest 3 → 5, Tailwind 3 → 4, ESLint 9 → 10, TypeScript 5 → 6. `npm audit` went from 26 findings to none. TypeScript stops at 6 because `typescript-eslint` cannot read the TypeScript 7 compiler API yet |
| ✅ | Repository split into `trapez-matrix-core`, `trapez-chat-client`, `trapez-archivar` — nine of eleven modules live in the library, which builds and tests in Node with no DOM. `timeline` and `messages` stay in the client until work on the archivar starts, decided on 2026-12-29: both still lean on code only the client has (calls, encryption, polls, the session worker), and moving them now would make every change to them three steps, library, lockfile and client, for a second user of the library that does not exist yet. The archivar is a scaffold, as planned until M5 |
| ✅ | Release policy: semantic versioning, a hand-written changelog, and a workflow where a tag is the only way to a release — it builds the image, attaches a bill of materials and a build attestation, publishes it to `ghcr.io`, checks what the published image serves, and writes the release notes from the changelog. It has run: `v0.1.0`, published as `ghcr.io/trapez-project/trapez-client:0.1.0`, which the production stack now pulls instead of building. That one is linux/amd64; from the next release the image also carries linux/arm64, built without emulation because the bundle it serves is the same bytes on either |
| ✅ | Production packaging: an nginx image with no Node in it, a four-container production stack (PostgreSQL, Synapse, the client, Caddy for TLS), `.env.example`, and an installation guide that was walked through step by step on the stack it describes |

---

## M1 — Core chat

The things whose absence stops anyone from using Trapez daily.

| | Item |
|---|---|
| ✅ | **Loading older messages.** Scrolling up fetches the previous batch and holds the reader's place while it arrives; a second control goes straight to the first message in the room. The client no longer stops at the last 30 events |
| ✅ | Reactions (`m.reaction`) — an emoji picker that fetches nothing, counts of the people behind each emoji, and your own taken back by pressing it again. See [doc/message-actions.md](doc/message-actions.md) |
| ✅ | Read receipts and unread counts, with an administrator policy switch (on / off / user decides). Two separate switches, for receipts and for presence, resolved by `policy` in the shared library; the open channel shows a "new messages" line, a count and a way to it, the channel list counts the unread messages beside each other conversation's name (and says it in the name for a screen reader), and the person's own choice sits under **Privacy** |
| ✅ | Typing indicators |
| ✅ | Search — server-side through Synapse, filtered by room and by sender. A result opens at the message itself, fetched if it is further back than the channel has loaded, or in its thread. Structured so the client-side fallback an encrypted room needs can be slotted in at M3, and so an incomplete answer says so ([doc/search-and-notifications.md](doc/search-and-notifications.md)) |
| ✅ | Desktop notifications, per-room muting, mentions with autocomplete. Raised by the open tab, with no push gateway; permission is asked for on a user action and never on load. A notification can already say "New message from Anna" with no body, which is the shape M3 forces |
| ✅ | Replies (`m.in_reply_to`) alongside threads — an inline answer that quotes what it responds to and goes to it when pressed, kept deliberately distinct from threads |
| ✅ | **Editing a message.** The machinery had worked for a while — `m.replace` sent and displayed — with nothing in the interface using it but a task-list checkbox. Your own text messages can now be edited from the message itself |
| ✅ | Deleting messages (redaction), with the room's power levels deciding where the control appears. **The stored file behind an attachment is not removed**: that needs the Admin API and server-administrator rights — see [doc/message-actions.md](doc/message-actions.md) and the row after M6 |
| 🚧 | Pinned messages (`m.room.pinned_events`) and the channel's list of them are done. **Channel bookmarks** — a personal list rather than the channel's — are not started |

---

## M2 — Calls

| | Item |
|---|---|
| ✅ | MatrixRTC with a self-hosted LiveKit SFU and authorization service, in both stacks. Development runs both services, the homeserver advertises the stable MSC4195 endpoints, and the chain is checked end to end by `just smoke-rtc` — including the part that matters, that somebody who is not in the room is refused a token. The production stack now carries them too, behind TLS, with the strings and the media ports checked statically by `scripts/check-rtc.py --static`. No coturn: LiveKit's own TURN replaces it ([doc/calls.md](doc/calls.md)) |
| 🚧 | **A production stack with calls that somebody has run.** It has been run. `testinstanz.live.trapez.chat` runs this repository's `docker-compose.prod.yml`, with an overlay for its hostname and certificate. Through it, two people on two machines have called each other over the internet: voice, video and a shared screen, with LiveKit's own TURN and no coturn. Two things are still open. Whether one instance that we run counts as production grade is a fair argument. And the stack has not yet been set up by somebody who does not know the project, from [doc/operations/installation.md](doc/operations/installation.md) alone, which is M6's test. Until both are settled, this row stays in progress |
| ✅ | **Voice calls**: start, join, leave, mute, microphone selection, kept on the device for the next call. Two people in two browsers join one call and hear each other, under test ([doc/calls.md](doc/calls.md)) |
| ✅ | **Video calls**: camera on and off, a choice of camera kept on the device for the next call ([doc/calls.md](doc/calls.md#choosing-a-microphone-and-a-camera)), a tile for everybody whose camera is on, and simulcast with adaptive streaming so a small tile is not sent at full resolution. A browser test proves frames actually arrive on the far side |
| ✅ | **The stage**: everybody the same size while six or fewer cameras are on, one person large past that, and a shared screen above all of it. Who stands on the stage is sticky, so it does not jump on every utterance ([doc/calls.md](doc/calls.md)) |
| ✅ | **Screen sharing**, with the browser's own picker and no error when somebody closes it without choosing. Sound from the shared screen is not carried: only Chromium-family browsers can capture it, and only for a tab |
| ✅ | Call bar that survives switching channels, with who is speaking, muted or listening |
| ✅ | **Ringing**: the first person into a call rings the channel; everybody else gets Answer and Decline wherever they are looking, plus a sound and a notification from the system where the browser allows them — on an iPhone, sound once the page has been touched and no system notification; on a locked phone, nothing, because there is no push gateway. A decline goes back to the caller, and the ringing stops by itself when nobody picks up or the caller gives up. A muted channel rings silently — the call is still shown, because muting is not the same as hiding. Needs MSC4354 memberships, which costs compatibility with other Matrix clients — a deliberate trade, written up in [doc/calls.md](doc/calls.md#what-this-costs-and-the-one-thing-that-does-not-work-yet) |
| ✅ | **A call left behind in the channel.** Each ring stays as a line between the messages: *Missed call from Anna*, marked, or *Call from Anna, declined*, *Call from Anna* when you joined, *You started a call*, and *Anna is calling* while it rings. Nothing is sent for it: the line is worked out from the ring, the memberships and the declines the room already holds, from the reader's side. A ring ends when its minute is up or the caller leaves, and a ring into a call somebody else was already in, sent by a device that joined late, is drawn as nothing ([doc/calls.md](doc/calls.md#joining-late-in-an-encrypted-room)). Sticky joins and declines are also looked for in the room's sticky section, so a call answered before a gap in the sync is not drawn as missed. Read aloud and exported as the fact that somebody started a call ([doc/calls.md](doc/calls.md#what-a-reader-sees-afterwards)) |
| 🚧 | A manual browser pass, and a call between two machines over a real network. The browser suite cannot do either, because it has no network in it. **The call has happened**, on the test instance above, laptop to iPhone and back, with voice, video and a shared screen. Testing on iOS needed a real certificate: the instance has one, by the route in [doc/operations/dns-01-certificates.md](doc/operations/dns-01-certificates.md). **The browser pass is partly done**: Chrome on Linux, and Chrome and Safari on both a Mac and an iPhone, have been used for testing on that instance, Safari on the iPhone at length. Firefox is not done yet, and the [table of what was tried in calls](doc/calls.md#browsers-we-have-actually-tried) is not filled in |
| 📋 | Splitting the tests in two: the ones that run on every pull request, and a heavier set at a release — a two-machine call, and an Android browser under QEMU, belong in the second |

---

## M3 — Security and compliance

| | Item |
|---|---|
| ✅ | **A client that remembers.** What has been synced is kept in IndexedDB instead of being fetched again on every page load — and deleted when you sign out. The groundwork encryption needs, see [doc/security.md](doc/security.md) |
| ✅ | **The encryption engine runs**, and a message this device cannot read says so instead of vanishing ([doc/encryption.md](doc/encryption.md)) |
| ✅ | **End-to-end encryption for conversations and private channels.** A conversation is encrypted always, a private channel unless somebody turns it off in the dialogue that creates it, an open channel never. Decided when the room is made, because a room switched on later keeps what was said before the switch in plaintext for good. Rooms that already existed are left as they are ([doc/encryption.md](doc/encryption.md)) |
| ✅ | **Files in encrypted rooms are encrypted too**, in the browser before the upload and under no name, with the key inside the encrypted message, so the server stores only ciphertext. Files other clients send that way open as well, and a file that lies readable on the server in an encrypted room says so ([doc/encryption.md](doc/encryption.md#files)) |
| ✅ | **End-to-end encryption for calls.** A call in an encrypted conversation or channel is encrypted end to end, with no switch: each person encrypts what they send with a key of their own, which matrix-js-sdk hands to the others over encrypted device messages and replaces when somebody leaves, and LiveKit encrypts each frame in the browser, in a worker that ships with the client. The media server forwards what it cannot open. The call bar says *End-to-end encrypted* only while everybody's media is, marks anybody whose client sends unencrypted, and a browser that cannot encrypt is told so and kept out. The browser suite lets itself into an encrypted call with the media server's own key and finds frames it cannot turn into a picture, and finds the picture in a call in an open channel, which shows the check works. Tested automatically in Chromium; Firefox and Safari are on the hand-checked list. A call in an open channel stays encrypted only on the way to the media server ([doc/calls.md](doc/calls.md#end-to-end-encryption)) |
| ✅ | **Cross-signing and a recovery key.** One key, shown once, that brings the signing keys and the message history back on the next device. The server stores them and cannot open them ([doc/encryption.md](doc/encryption.md)) |
| ✅ | **Verifying one device from another.** Seven pictures on both screens, and a person to compare them — the only part of this that a server cannot forge ([doc/encryption.md](doc/encryption.md)) |
| ✅ | **The room says which mode it is in**, beside its name: two words, and a sentence behind them saying what they mean and what they cost. Not a padlock alone — clients disagree about what one means, and some use it for "invitation only", which here is not the same thing |
| ✅ | Link previews in an encrypted room are fetched only when somebody presses the button under the link, which says that the server will see it. Before the press, nothing leaves |
| ✅ | **How much of a channel's past a newcomer gets**, asked when they are invited. Only in encrypted channels, because only there does the answer change anything: Matrix settles the question when a message is *sent*, so a channel the server can read has already answered it. Both answers need recovery set up on **both** devices ([doc/encryption.md](doc/encryption.md)) |
| 📋 | **Searching an encrypted room**, through an index this device builds as it decrypts — kept in IndexedDB, deleted on sign-out like everything else, and filled by paginating each room's history once. The seam is already there: the search is a strategy, and `localSearch` is the half that does not ask the server. What it lacks is not the key but the supply, since the client holds only the last thirty events of each room |
| ✅ | **Link previews for listed domains**, without the question, in every room. Two lists: the administrator's in `config.json` (`urlPreview.domains`) for the company's own intranet, ticket tracker and code forge, and each person's own, kept in the account and filled with one press under a link (*Always show previews from …*) or by hand. The Privacy panel shows both, and takes a person's own domain off again. An entry covers its subdomains |
| ✅ | **Link previews ask first in every room**, not only in encrypted ones: the server visiting a page tells the site that its link was shared here, and opens links meant for one person. The button says what pressing costs in that room. An administrator can let rooms the server can read preview by themselves again (`urlPreview.openRooms`); encrypted rooms ask either way. A preview the page already has is shown again in an open room, with the time it was loaded ([doc/admin-configuration.md](doc/admin-configuration.md#every-link-asks-first)) |
| ✅ | **Showing previews that come with the message** (`com.beeper.linkpreviews`, as Beeper's clients and bridges send them): nothing is fetched to show one, in an encrypted room its picture is opened like an encrypted file, and the card names the link's own site and the person who sent the preview, since a sender can write any title under any link ([doc/admin-configuration.md](doc/admin-configuration.md#previews-that-come-with-the-message)) |
| ✅ | **Sending a preview with the message.** The sender's server fetches it once, when they add it in the message box, and it goes along inside the message, encrypted with it in an encrypted room, picture included. Readers' servers then fetch nothing at all. The sender can remove it, and the message then says so, so no reader fetches one in its place ([doc/admin-configuration.md](doc/admin-configuration.md#adding-a-preview-to-a-message)) |
| 📋 | **When the server fetched a preview**, shown under the card. Synapse records it, but its preview API does not return it, so today the card can only say when this browser got the preview. Needs a change in Synapse, or a proposal to the Matrix spec |
| 📋 | The recording member of mode B — separate software in its own repository, see [doc/encryption.md](doc/encryption.md) |
| ✅ | **The access token is out of the page.** It lives in a service worker, which swaps it into every request on the way out; the page is given a placeholder and never sees the real thing. By default it is written nowhere at all, so a closed browser ends the session — with the device, its keys and its verification kept, so signing in again costs a password and nothing else. An administrator whose machines are managed can let a session survive, with a limit the homeserver sets ([doc/security.md](doc/security.md), [doc/admin-configuration.md](doc/admin-configuration.md)) |
| 📋 | **Signing in through an identity provider** (`m.login.sso`): a redirect to the company's own login and back with a one-time token. It is what makes the strict session default cost nothing — an existing identity-provider session turns signing in again into a redirect instead of a password — and enterprise buyers expect it regardless. The client's side is small; the work is a test environment, with an identity provider in the browser-test stack, Synapse configured against it, and accounts in both |
| ✅ | **Exporting a conversation**: the whole history from its first message, as a self-contained HTML page (its own content security policy: it runs nothing and fetches nothing when opened) or as JSON, threads under their message, files listed by name. It holds what the person exporting can read — in an encrypted room in plain text, said before and inside the file. No administrator switch, on purpose: anything on screen can be copied or photographed, and an export adds no way of reading that the person did not have |

---

## M4 — Usability and accessibility

Target: WCAG 2.2 level AA, the benchmark used by EN 301 549.

The groundwork was brought forward out of M4, because retrofitting it onto components
three people were extending at the same time would have cost several times as much.
[doc/accessibility.md](doc/accessibility.md) says exactly what holds today and what does
not. **The client is not conformant**, and the conformance report at the bottom of
this table is still the last row for a reason.

| | Item |
|---|---|
| ✅ | Accessible names for every control. The last unnamed one found, the cross on the member list, has one, and the message box is named outright rather than through its placeholder. The axe gate fails on any unnamed control on the screens it scans |
| ✅ | Dialogs with `role="dialog"`, focus trapping and focus restoration, through a shared shell in `src/a11y/` — every dialog in the client, the long member list last |
| ✅ | Landmarks, heading hierarchy, skip link. `main`, named `nav` and `aside` regions, an `h1`/`h2` hierarchy, the channel on screen among the `h2`s, and a working skip link |
| ✅ | Arriving messages announced without flooding the screen reader. Both timelines are a silent `role="log"`; a polite status line says one message in full and a burst as one sentence (*"3 new messages from Bob and Carol"*), and leaves out history and your own messages |
| ✅ | Going to the first message a summary counted. A shortcut of its own would collide on some keyboard: Option+N is how a Mac types ñ, Ctrl+Option belongs to VoiceOver, Ctrl+Alt is AltGr, and Alt+Shift switches the layout on Windows. The latest summary is therefore the first entry in quick access, so **Ctrl+K**, **Enter** puts the focus on the first message it counted, or the first reply in a thread |
| ✅ | Contrast, focus indicators and target sizes brought to AA. A `:focus-visible` indicator for the whole client, 24×24 targets, `prefers-reduced-motion`, and placeholder text at 4.5:1 or better, which axe does not measure |
| ✅ | Display settings for low vision: high contrast (re-reads the greys by surface, so the dark sidebars and the white conversation both go to black and white), which follows the device's own *Increase contrast* setting until somebody chooses Standard or High; large controls, and text from 100 to 200% without the layout breaking, both off until chosen — on a phone too, where the channel header now wraps instead of pushing its buttons off the screen. Presets named for the look (*Large text*, *High contrast, large text*). Kept in the account so every device follows, as plain values: an administrator reading account data learns a contrast and a size, never a word about somebody's eyesight |
| ✅ | The colour-contrast debt the axe gate recorded — 20 elements across five screens when the gate was written — is cleared, and the budget file that held it is gone. Contrast now fails the build like every other violation |
| ✅ | Read-aloud with the browser's own speech synthesis and only voices installed on the device: one message on request, or new messages as they arrive; voice, speed and pitch adjustable; an administrator can turn it off |
| ✅ | Full keyboard operation, documented. `e2e/specs/keyboard.spec.ts` covers signing in, the skip link, dialog focus, hover-only controls in the sidebar, the message box's formatting toolbar, opening, answering and closing a thread from the controls on a message, the settings panels, and starting, muting, leaving and answering a call. The key map is in [doc/keyboard.md](doc/keyboard.md) |
| ✅ | Plain-language errors. What the SDK throws (`MatrixError: [403] … (https://…/_matrix/…)`) is turned into one sentence by `src/utils/plainError.ts`, said for what the person was doing: signing in, registering, inviting, joining, creating a channel, starting or extending a conversation, saving the profile, searching. A server that cannot be reached is named; a failed join now says so instead of the button quietly turning back |
| ✅ | Matrix words out of the interface. The sign-in screen asks for the *Server*, not the *Homeserver*, and takes `chat.example.com` without `https://` in front. People are named by their display name; where two need telling apart, by the name they sign in with, and the server is added only for somebody elsewhere (*bob on partner.example*), never as `@bob:partner.example`. *Open to other servers* instead of *Federated*, conversations instead of rooms, no push rules and no "other Matrix servers". The full address stays where somebody needs it: in the profile, as what a partner on another server invites you by, and in the invite dialog, as the form to write it in |
| ✅ | The interface in more than one language: English and German — formal ("Sie") by default, and *Deutsch (Du)* for whoever chooses it — with [Lingui](https://lingui.dev) (the English text stays in the code, ICU plurals, PO catalogs), a CI check that fails when a catalog is out of step or a translation is missing, and a language menu in the Display panel and on the sign-in screen. The language follows the browser unless the person chooses, an administrator can set the default (`language.default`), and the choice is kept in the account as a plain language code. Translated so far: the sign-in screen, the error messages, the Display panel, and the screen people see first once they are signed in: the channel list, the workspace bar, search and notifications, the conversation's header with its encryption badge, the empty screens and the controls for older history, the messages with the message box and the link previews under them, the Privacy panel, the dialogs for finding, creating, leaving and inviting, the call: the ring with its notification, the call bar, the camera pictures and what is said when a call will not start, what is used while reading: the message search, the thread pane, the pinned messages and the emoji picker, and the panels: profile, recovery key, device verification, read aloud, export, and the notice of a new version. Every screen is translated, and so is what is read aloud and what the screen reader announces, with a voice in the page's language. Still English: the exported file, a record of the conversation rather than a screen ([doc/i18n.md](doc/i18n.md#what-is-translated-so-far)) |
| ✅ | **First-run onboarding.** The first screen after signing in asks where to start and offers the few ways to: browse or create a channel, write to somebody. And recovery, with the reason on the button, as long as it is not set up or this device is locked — the step nobody goes looking for and nobody else can take for them. Not a tour: a tour is clicked away, and an empty screen whose buttons do the thing is not. Every button is the quick-access list's own action, so this screen holds no logic of its own |
| 📋 | A screen-reader session — NVDA and VoiceOver, by a person. Until it has happened, nothing here should be read as "works with a screen reader" |
| 📋 | A conformance report: every WCAG 2.2 A and AA criterion with what holds, what does not, and what nobody has checked yet, kept in this repository and written after the screen-reader session. It is what a tender asks for and what an operator builds on. Not an accessibility statement: that is owed by whoever offers the service — a public body for its own installation under BITV 2.0, a business serving consumers under the BFSG — and names their contact and their installation. Trapez, as software one business runs for its own staff, has neither |

---

## M5 — What makes Trapez different

| | Item |
|---|---|
| 📋 | Playbooks: guided checklists whose steps are logged as room events — the audit trail DORA asks for |
| ✅ | **Polls** (MSC3381, under the names Element sends, so the two vote on each other's polls). Started from a dialog, the poll button, quick access or `/poll`, in the channel or in a thread; one answer per person; results while it runs or only at the end; ended by whoever started it or a moderator. Counted by the MSC's rules, votes this device cannot decrypt said as such, recorded in the export. Every poll says that a vote is not anonymous ([doc/message-actions.md](doc/message-actions.md#polls)) |
| ✅ | **Slash commands.** `/me`, `/shrug`, `/topic`, `/invite`, `/join`, `/dm`, `/call` and `/poll`, offered in a list as soon as `/` is typed. `/invite` opens the invitation dialog with the name filled in, so that the question of how much of the past to hand over is still asked. An action from another Matrix app shows as one now too ([doc/formatting-messages.md](doc/formatting-messages.md#commands)) |
| 📋 | More commands: `/away`, once there is a custom status to set (below); `/raw`, if *View source* on a message turns out not to be enough |
| ✅ | **Quick access (Ctrl+K).** Go to a conversation, or open a panel or dialog, by typing a few letters of its name; accents and a leading `#` don't matter. Each component offers its own actions while it is on screen, so the list only holds what can be done now. What was typed is always offered as a message search, so Ctrl+K, a word and Enter still searches, as Ctrl+K did before ([doc/keyboard.md](doc/keyboard.md#quick-access)) |
| 📋 | Incoming webhooks, so CI and alerting can post into a channel |
| ✅ | **Scheduled send.** The clock beside *Send* hands the message to the homeserver (MSC4140, delayed events), which sends it at the chosen time with no browser open: tomorrow morning, Monday morning or any time, each shown with its time zone, up to 31 days ahead as delivered (`max_event_delay_duration`). Waiting messages are listed above the box, to send now, edit or delete. In an encrypted room the server holds ciphertext, so the browser keeps the text until it is sent and forgets it on signing out ([doc/message-actions.md](doc/message-actions.md#sending-later)) |
| ✅ | **Note to self.** An encrypted conversation with nobody but yourself, at the top of the direct messages, made when it is first opened and the same on every device. No calls, invitations, polls, member list or bell there. It is listed in `m.direct` under your own ID, and stops being called a note to self once somebody else is invited with another app ([doc/message-actions.md](doc/message-actions.md#note-to-self)) |
| ✅ | **Reminders.** "Remind me about this message": in an hour, tomorrow morning, Monday morning or at a time of your own, up to a month ahead. The homeserver sends it to your note to self, encrypted, with an excerpt and a link to the message; it is notified and marked unread there, although it comes in your own name ([doc/message-actions.md](doc/message-actions.md#reminders)) |
| ✅ | **Code-block copy button and the message source.** Every code block, from Trapez or any other client, has a Copy button. *View the message source* shows the raw event; in an encrypted room both as this device decrypted it and as the server holds it, so anybody can see for themselves what the server has. Keys to attached files are left out of both, because source gets pasted into tickets ([doc/encryption.md](doc/encryption.md#seeing-what-the-server-holds)) |
| ✅ | **Message permalinks.** *Copy a link to this message* on every message. The link is this Trapez installation's own address with the room and the message after the `#`, not a matrix.to link: following it asks no third party, and the part after the `#` never reaches a server. Opening it selects the conversation and scrolls to the message, fetching older history if it is not loaded (up to 50 pages of 100 events; beyond that it says so and leaves scrolling to the reader). A thread reply opens its thread. Somebody not in the conversation is told so, and that somebody in it can invite them; a message the server will not show them is said to be not there, without guessing why. A link to this Trapez pasted into a message opens in the same tab. So does a link to a message on another company's Trapez, clicked in a message, typically in a room shared with that company: room and message IDs are the same on every server in a room, so it opens the conversation here if the reader is in it, and otherwise says which installation it is from and offers that page (a modifier key opens the page directly). Outside a chat, from a ticket for instance, such a link leads to the other company's page, where the reader has no account. Other Matrix apps are not catered for |
| ✅ | **The files of a conversation in one list**: the channel and its threads, newest first, by kind (pictures, videos, audio, other files), each with who shared it and when, saved or opened from the list, and a way to the message it came with. It lists what is loaded and says so: *Look further back* fetches older history until the next file, and the list says when it is complete. In an encrypted room it says how many messages it could not decrypt ([doc/message-actions.md](doc/message-actions.md#the-files-of-a-conversation)) |
| 📋 | Saved messages, custom status |
| ✅ | **Background blur** in video calls, with LiveKit's `@livekit/track-processors` on MediaPipe. The library would load MediaPipe's WebAssembly from jsDelivr and the model from Google's storage; Trapez serves both itself, the WebAssembly copied from the locked npm package and the model pinned by its checksum. Chosen before the camera is on, the camera is published only once the blur is on its picture. Kept per device. Tested automatically in Chromium; Safari and Firefox are on the [manual checklist](doc/calls.md#browsers-we-have-actually-tried) ([doc/calls.md](doc/calls.md#blurring-the-background)) |
| 📋 | Virtual backgrounds: a picture behind the person instead of the blur. The same processor does it; what it needs is a choice of pictures and where they come from |
| 💭 | Topic-based threads, in the spirit of Zulip, replacing the thread sidebar |
| 💭 | Shared notes per channel |

---

## M6 — Packaging and operations

| | Item |
|---|---|
| 🚧 | Published container images with SBOM. The image exists, carries OCI labels, and the release workflow attaches a bill of materials and a build attestation to it — but nothing has been tagged, so nothing is published |
| ✅ | Production compose stack — `docker-compose.prod.yml`, built in M0 so that there is a production path from the start rather than a retrofit |
| 🚧 | Administrator handbook. [Installation](doc/operations/installation.md) is written and tested, and [a map of the configuration](doc/operations/configuration.md) says which of the five places holds which setting. Backup and restore, monitoring, scaling, performance, storage, hardening, troubleshooting and upgrades are not written as pages of their own yet: backup, upgrading and the common faults are sections of the installation guide. A backup page waits for a restore that has actually been carried out |

---

## After M6

| | Item |
|---|---|
| 📋 | `trapez-archivar`: the compliance recording service. A visible room member with its own verified device that decrypts along with everyone else and writes a write-once archive. Needs its own threat model before any code is written. Its first step is moving `timeline` and `messages` from the client into `trapez-matrix-core`, so that the archive reads messages the way the client shows them |
| 📋 | **Bringing the history in from somewhere else.** Nobody replaces Slack, Teams or Mattermost on the promise that the last three years stay behind, so there has to be a way to read an existing service's export and land it in our homeserver once, at the start. This needs a concept before it needs code, and the concept is the hard part: which channels and people map onto which rooms and users, what happens to attachments and to threads, how a message keeps its original author and timestamp without pretending that person sent it from here, what an import does in a room that is encrypted, and what the GDPR position is when an import carries messages from people who never agreed to be on this server. Source formats worth planning for: Slack and Mattermost exports, a Microsoft Teams / Graph export, and a Matrix room export from another homeserver |
| 📋 | **Sharing a channel with named partner servers, not with everybody.** Today a channel is federated or not, decided once at creation, and a homeserver talks either to every other server or to one fixed list. Regulated customers ask for something narrower: this incident channel with our auditor's server, that project channel with one supplier, nothing else. Matrix has the parts: `m.room.server_acl` decides per room which servers may take part, and `federation_domain_whitelist` decides per homeserver which servers it talks to at all. What it lacks is the product around them. Who may name a partner? How does a channel show whom it is shared with? What happens to members from a server that is later removed? And how does a local channel become shared, when a room created with federation off can never be switched on (`m.federate` is fixed)? A concept first |
| 📋 | **Ringing a locked phone.** A page that is not running cannot ring, so today a call reaches a phone only while Trapez is open in front of somebody. Web Push changes that, and for a web app it costs no fee — that is a native app's problem, which is why Mattermost charged for its push proxy. What it costs is a push gateway (Sygnal, self-hosted), a manifest so that an iPhone accepts it at all (from the Home Screen only), and the browser maker's push service carrying the message: Google, Mozilla or Apple sees that a push went to a device and when, not what it says. What it should say is the design question — Matrix can push an event id only, and the service worker then needs a session to fetch it, which the default mode does not keep. Ringing like a phone call on a locked iPhone takes a native app; [doc/mobile.md](doc/mobile.md) is the concept for one, with two conditions: what Apple, Google and anybody else learns is written down exactly, and an operator can forbid the app. Peter: not a current task, but calls are only worth offering if they ring |
| 📋 | Session recording, with a consent flow and a retention rule designed first |
| 📋 | Remote control (input injection over a data channel), with its own threat model |
| 📋 | Removing stored media when an attachment is deleted. The redaction works today; removing the file needs the Synapse Admin API, which needs server-administrator rights an ordinary user neither has nor should be given. It needs a privileged component with its own threat model |

---

## Things we have decided not to do

**No key escrow. No master key. Not for operators, not for administrators, not on
customer request.** Where content must be archived, the way to do it is a recording
member that everyone in the room can see in the member list — not a back door.
See `doc/encryption.md` once it exists.
