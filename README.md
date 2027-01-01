# Trapez – Federated Enterprise Collaboration Platform

**[trapez.chat](https://trapez.chat)** · [Source on GitHub](https://github.com/trapez-project/trapez-chat-client) · [contact@trapez.chat](mailto:contact@trapez.chat)

> **Early-stage prototype — not usable in production, and not yet a product.**
> It chats, it calls, and conversations are end-to-end encrypted. What it has not had
> is an outside security review, a screen-reader pass, or a day under real load — and
> the archiving half of the compliance story is not written at all. Read
> [What works today](#what-works-today) before you try it,
> [What does not exist yet](#what-does-not-exist-yet) before you rely on it, and
> [ROADMAP.md](ROADMAP.md) before you judge it.

Trapez aims to be a 100% open-source collaboration platform that brings the usability of
a modern messenger to organisations with strict regulatory obligations — **DORA** and
**GDPR** in particular. It is built on the Matrix protocol, so cross-company collaboration
works through open federation rather than through somebody else's cloud.

That is the goal. The list below is the state.

The whole development environment is dockerized: the Matrix backend and the frontend both
run in containers, so nothing is installed on the developer's machine.

## What works today

- **Accounts and sessions** — registration, login, and a session that survives a reload
- **Channels, spaces, direct messages and group DMs**, including archiving a conversation
- **Messages** with Markdown, syntax-highlighted code blocks with a Copy button, emoji
  shortcodes and task lists you can tick off — ticking one rewrites the message as a
  Matrix edit, so it stays ticked for everybody. Each message can show its source, the
  raw event; in an encrypted room both as this device decrypted it and as the server
  holds it, with the keys to its files left out
  ([why](doc/encryption.md#seeing-what-the-server-holds)). Web addresses in a message
  are links, also in messages other Matrix apps send without formatting
- **Links to a message** — copied from the message, they open this Trapez at that
  message, fetching older history if they have to and opening a thread reply in its
  thread. The link is Trapez's own address, not matrix.to, and the room and message
  after the `#` never reach a server. A link copied on another company's Trapez and
  posted in a room shared with it opens here too, if the reader is in the conversation
- **Slash commands** — `/me`, `/shrug`, `/topic`, `/invite`, `/join`, `/dm`, `/call` and
  `/poll`, offered as soon as `/` is typed, with a refusal explained under the box
  ([list](doc/formatting-messages.md#commands))
- **The files of a conversation in one list**: channel and threads, by kind (pictures,
  videos, audio, other), each with a way to the message it came with; further back on
  request ([how](doc/message-actions.md#the-files-of-a-conversation))
- **Polls** (MSC3381, as Element sends them): one answer per person, results shown while
  the poll runs or only at its end, ended by whoever started it. Every poll says that
  a vote is not anonymous ([how](doc/message-actions.md#polls))
- **Send later**: the homeserver sends the message at the time chosen, tomorrow or Monday
  morning or any time up to a month ahead, with no browser open; waiting messages can be
  sent now, edited or deleted ([how](doc/message-actions.md#sending-later))
- **Note to self** — an encrypted conversation with nobody but yourself, at the top of
  the direct messages and the same on every device
  ([how](doc/message-actions.md#note-to-self))
- **Reminders** — "Remind me about this message", in an hour, tomorrow or up to a month
  ahead; it arrives in your note to self with a link to the message
  ([how](doc/message-actions.md#reminders))
- **Quick access** on Ctrl+K — go to a conversation or open a panel by a few letters of its
  name, or search for what was typed ([keys](doc/keyboard.md))
- **Threads** (`m.thread`), with the option to also post a reply to the channel
- **Reactions** (`m.reaction`) — an emoji picker that fetches nothing from anywhere,
  counts of the people behind each emoji, and your own reaction taken back by pressing
  it again
- **Replies** (`m.in_reply_to`) — an inline answer that quotes what it responds to, kept
  deliberately distinct from threads
- **Editing and deleting your own messages**, with the room's own permissions deciding
  where the controls appear. Deleting is a Matrix redaction: the message goes for
  everyone, but the stored file behind an attachment stays until an administrator
  removes it — [why, and what that means](doc/message-actions.md#deleting-a-file-does-not-delete-the-file)
- **Pinned messages** (`m.room.pinned_events`) and the channel's list of them
- **Files** — images, audio, video and arbitrary attachments, served through authenticated
  media endpoints. In an encrypted room the file is encrypted before it is uploaded, so
  the server stores only ciphertext ([how](doc/encryption.md#files)). A picture is shown
  whole, in a frame its own size, and opens larger to be zoomed
  ([how](doc/message-actions.md#pictures)); a recording or a video is fetched only when
  play is pressed ([why](doc/message-actions.md#recordings-and-videos))
- **Link previews**, fetched by the Synapse server rather than by the browser, so a user's
  IP address is never exposed to the linked site
  ([how and why](doc/admin-configuration.md#every-link-asks-first)). Only when somebody
  presses for one, in every room, because the site learns that its link was shared — and
  in an encrypted room the server has to be told the link. By themselves for the domains
  on the administrator's list or the person's own, and in open rooms if the administrator
  sets it so. A preview added in the message box is fetched once by the sender's server
  and goes inside the message, encrypted with it in an encrypted room, so the readers'
  servers fetch nothing ([how](doc/admin-configuration.md#adding-a-preview-to-a-message)).
  Such a preview, from Trapez or from Beeper's clients and bridges, is shown with the
  name of whoever sent it
  ([why the name](doc/admin-configuration.md#previews-that-come-with-the-message))
- **Federated invitations** — an invitation from another Matrix server asks before it
  joins you to anything, rather than silently adding you
- **Search** — through the homeserver's own index, narrowed to a channel or a person; a
  result opens at the message, however far back it is
  ([what it will and will not find](doc/search-and-notifications.md))
- **Desktop notifications**, raised by the open tab and no push gateway anywhere, with
  per-room muting that holds on every device. The browser is asked for permission when
  you ask for notifications, or once when you first start or answer a call — never on
  page load
- **Mentions** — `@name` with autocomplete, and a mention that reaches the person named
- **Typing indicators** (`m.typing`)
- **Presence** — online, away, offline
- **The whole history of a channel** — scrolling up fetches the messages before the
  ones on screen, keeping your place while they arrive, and one button goes straight to
  the first message anybody ever sent
- **Exporting a conversation** — the whole history, from the first message, as a page that
  opens in any browser or as JSON, threads kept under their message. It holds what the
  person exporting can read, in an encrypted room in plain text, and says so before and
  inside the file
- **What you missed** — a line across the conversation where you stopped reading last
  time, a count of what is below it, and a way straight to it
- **Read receipts, off unless somebody turns them on**, with an administrator switch
  that can force them on, force them off, or leave the choice to each person — the same
  for presence, and the two are separate. What that switch can and cannot promise is
  written out in [the administration page](doc/admin-configuration.md)
- **Voice and video calls, and sharing a screen** — one call per channel, started
  from the channel header. Starting one rings everybody else in the channel,
  wherever they are looking, with Answer and Decline, and the ring stays in the
  channel afterwards as a line: a missed call, one you declined, one you took.
  Mute, a microphone and camera picker whose choice this device keeps for the
  next call, and who is speaking, muted or listening. The camera is off until
  you turn it on, and only cameras that are on get a picture, so a call in sound
  alone looks exactly as it did before video existed. The background can be
  blurred, on the device and with nothing loaded from
  anybody else's server ([how](doc/calls.md#blurring-the-background)). A shared screen
  takes the stage; everybody is the same size until there are more than six cameras on.
  A call in an encrypted conversation or channel is end-to-end encrypted:
  the media server forwards what it cannot open, and the call bar says so
  ([how](doc/calls.md#end-to-end-encryption)). The call bar stays
  across the top when you walk into another channel, and the channel's name takes you
  back. The page has to be `https` or `localhost`, because a browser gives the
  microphone to nothing else — [doc/calls.md](doc/calls.md) says what that means for
  testing on a second machine
- **Profiles** with display name and avatar
- **End-to-end encryption** for conversations and private channels. A conversation is
  always encrypted; a private channel is unless somebody turns it off as it is created;
  an open channel never is. Decided when the room is made and not afterwards, because a
  room switched on later keeps everything said before the switch in plaintext on the
  server for good ([doc/encryption.md](doc/encryption.md))
- **The room says which mode it is in**, beside its name — two words, and a sentence
  behind them saying what they mean and what they cost. Not a padlock alone: clients
  disagree about what one means
- **Cross-signing, a recovery key, and verifying one device from another** — one key,
  shown once, that brings the history back on the next device, and seven pictures on two
  screens for the part no server can forge. The server keeps the keys and cannot open
  them ([doc/encryption.md](doc/encryption.md))
- **A sign-in the page cannot read.** The access token is held by a service worker, not
  by the page and not in `localStorage`; by default it is written nowhere, so closing
  the browser ends the session and nothing on the disk is a credential. Signing in again
  keeps the device, its keys and its verification ([doc/security.md](doc/security.md))
- **An open tab says when Trapez has been updated**, with a button to reload — and
  says before it is pressed when reloading will end a call, or sign you out because
  the update changes how Trapez holds the sign-in. It looks when you come back to the
  tab and every five minutes; it never reloads by itself

## What does not exist yet

These are the things most often assumed to be present. They are not. Each links to the
roadmap entry that says when it is meant to arrive.

| | Status |
|---|---|
| **Searching an encrypted room** | Planned — [M3](ROADMAP.md#m3--security-and-compliance). The homeserver cannot index what it cannot read, so the search finds nothing there and says so. The device has the keys; what it lacks is the supply, and the index that fixes it is not built |
| **Signing in through a company identity provider** | Planned — [M3](ROADMAP.md#m3--security-and-compliance). Passwords only for now |
| **Encryption for rooms that already existed** | Not planned, on purpose. Encryption is set when a room is made. A room switched on later leaves everything said before the switch readable on the server for ever, with no line in the conversation to show where ([why](doc/encryption.md)) |
| **Being seen by other Matrix clients in a call** | Not planned. Ringing needs call memberships in the newer MSC4354 format, so a Trapez user and an Element user in one room may not see each other in a call. Federation in Trapez is server to server; the client is ours ([why](doc/calls.md#what-this-costs-and-the-one-thing-that-does-not-work-yet)) |
| **End-to-end encrypted calls in open channels** | Not planned. A channel that is not encrypted makes no such promise for its messages, and its call keeps it company: encrypted on the way to the media server, which can see and hear it ([doc/calls.md](doc/calls.md#end-to-end-encryption)) |
| **Audit trail and session recording** | Planned — after [M6](ROADMAP.md#after-m6). The recording service will be separate software, not part of this client |
| **Unread channels in the sidebar** | Planned — [M1](ROADMAP.md#m1--core-chat). The count exists and the open channel shows what is new; the channel list does not carry a badge yet |
| **Channel bookmarks** | Planned — [M1](ROADMAP.md#m1--core-chat) |
| **Removing the stored file when an attachment is deleted** | Planned — after [M6](ROADMAP.md#after-m6). Deleting the message works today; removing the file from the homeserver needs the Admin API and server-administrator rights ([why](doc/message-actions.md#deleting-a-file-does-not-delete-the-file)) |
| **The interface in German** | Partly built — [M4](ROADMAP.md#m4--usability-and-accessibility). The sign-in screen, the error messages, the Display panel and the screen after signing in (the channel list, the conversation's header and its empty screens) speak German, formally by default and informally for whoever chooses *Deutsch (Du)*, taken from the browser or chosen in a language menu that is on the sign-in screen too; the rest of the client is still English until it is translated area by area ([doc/i18n.md](doc/i18n.md)) |
| **Accessibility** | Partly built, and not yet conformant — [M4](ROADMAP.md#m4--usability-and-accessibility). The groundwork is in: accessible names, dialogs with focus management, landmarks, a skip link, arriving messages announced in one sentence rather than one by one, messages read aloud with voices installed on the device, display settings for low vision (high contrast — taken from the device's own setting unless chosen otherwise — large controls, text up to 200%), AA colour contrast across the sidebars and the dialogs, and a browser suite that operates the client from the keyboard. Still missing, among other things: nobody has yet sat down with a screen reader. [doc/accessibility.md](doc/accessibility.md) is exact about both halves |

## Design commitments

Two decisions that will not be revisited, so that nobody has to wonder:

- **Single tenant by design.** Every customer instance runs separately. There is no shared
  multi-tenant database, and the code is not allowed to introduce one.
- **No key escrow, no master key** — not for operators, not for administrators, not on
  customer request. Where content has to be archived, that is done by a recording member
  which everyone in the room can see in the member list. A back door is not an option,
  because a back door that exists for the right people exists for everyone.

## Three repositories

Trapez is split along a line that matters: what needs a browser, and what must
not have one.

| Repository | What it is |
|---|---|
| **trapez-chat-client** (this one) | The React client: components, hooks, styling, the browser tests |
| [trapez-matrix-core](https://github.com/trapez-project/trapez-matrix-core) | The Matrix logic as plain functions — rooms, members, sessions, invitations. No React, no DOM. Installed from git while the API still moves |
| [trapez-archivar](https://github.com/trapez-project/trapez-archivar) | The recording member described above. A scaffold today; implementation follows M5 |

The second exists because the third needs it: an archive that renders a message
differently from the client is not evidence of anything. The boundary is
checked in that repository three ways — no DOM library in the compiler, lint
rules against browser globals, and a script that imports the built package in
plain Node.

Each repository checks what it owns and does not repeat the others: unit tests
for the shared logic live in core, components, the browser suite and the
accessibility gate live here. See [doc/testing.md](doc/testing.md).

**Message rendering has not moved yet.** `toHtml` and `sanitizeHtml` go through
DOMPurify, which needs a DOM, so they and the two modules that use them are
still in this repository. It is written down rather than glossed over.

## Tech Stack

- **Frontend (Containerized):** React, TypeScript, Vite, Tailwind CSS, `matrix-js-sdk`
- **Shared logic:** `@trapez-project/matrix-core`, installed from git
- **Backend (Containerized):** Synapse (Matrix Homeserver)
- **Orchestration & CLI:** Docker Compose & `just` (Command Runner)
- **In production:** nginx serving the built files — no Node, no dev server

---

## Roadmap

[ROADMAP.md](ROADMAP.md) is the single source of truth for what exists and what is
planned. If any document in this repository describes a feature as present and the
roadmap does not mark it **Done**, the other document is wrong — please open an issue.

| Milestone | Contents |
|---|---|
| **M0** Foundation | Tests, CI, dependency upgrades, repository split, honest documentation |
| **M1** Core chat | Message history, reactions, read receipts, search, notifications |
| **M2** Calls | MatrixRTC with LiveKit — voice, video, screen sharing and ringing |
| **M3** Security | End-to-end encryption, device verification, key backup, per-room modes |
| **M4** Accessibility | WCAG 2.2 AA, low-vision mode, read-aloud, keyboard operation |
| **M5** Differentiators | Playbooks, polls, slash commands, webhooks, scheduled send |
| **M6** Operations | Container images, production stack, administrator handbook |

---

## Setting Up the Local Development Environment

The project uses `just` as its central control tool. You only need **Docker** and **just** installed on your host system.

### 1. First-time setup

Generate the Synapse configuration (only needed once):

```bash
just generate-config
```

Copy the secrets template and set the generated values:

```bash
cp synapse-config/secrets.yaml.example synapse-config/secrets.yaml
```

> The generated `homeserver.yaml` already contains the right secrets after `generate-config`.
> Copy them into `secrets.yaml` and remove them from `homeserver.yaml` so they stay out of git.
> Alternatively, generate fresh values with:
> ```bash
> python3 -c "import secrets; print(secrets.token_urlsafe(48))"
> ```

Generate the secrets the call services share (also once):

```bash
just generate-rtc-config
```

It writes `rtc-config/keys.yaml` and `rtc-config/lk-jwt-service-registration.yaml`,
both gitignored, and leaves them alone if they already exist. Without them the
homeserver will not start, because it is told to load a registration file that
is not there. [doc/calls.md](doc/calls.md) explains what they are for.

### 2. Start the environment

```bash
just up
```

This starts the Synapse Matrix backend (port 8008), the Vite dev server
(port 5173), and the two services calls will run on — a LiveKit media server
(7880) and the token service beside it. Nothing in the interface uses them yet;
[doc/calls.md](doc/calls.md) says what they are and how to check they work.

### 3. Open the app

Navigate to [http://localhost:5173](http://localhost:5173) and register a user.

---

## Common Commands

| Command | Description |
|---|---|
| `just up` | Start all containers |
| `just down` | Stop all containers |
| `just logs-fe` | Stream frontend logs |
| `just wipe-db` | Delete Synapse database and restart (dev reset) |
| `just test` | Run the unit tests |
| `just test-watch` | Run the unit tests, re-running as you edit |
| `just coverage` | Unit tests with a coverage report |
| `just typecheck` | Type-check without building |
| `just lint` | Run ESLint |
| `just smoke` | Check every matrix-js-sdk call against the running Synapse |
| `just generate-rtc-config` | Write the call services' shared secrets (once) |
| `just smoke-rtc` | Check the call backend end to end, including that a non-member is refused |
| `just rtc-config-check` | Only the part of that which needs no running services |
| `just tunnel <host>` | Reach the development stack from a second machine as `localhost`, so its browser will hand over the microphone |
| `just docs-check` | Check documentation links and claims |
| `just test-e2e` | Browser tests against a throwaway Synapse |
| `just e2e-down` | Tear the test stack down after an interrupted run |
| `just npm-install <pkg>` | Install an NPM package inside the frontend container |
| `just shell` | Open a shell in the frontend container |
| `just check` | Types, lint, unit tests and docs in a throwaway container, against the directory you are in — for working on a branch in a `git worktree` |
| `just rebuild` | Rebuild the development image (after a change to `Dockerfile.dev`) |
| `just prod-build` | Build the production image |
| `just prod-check` | Build it, start it, and check what it actually serves |

Tests run inside the container, like every other npm command. See
[doc/testing.md](doc/testing.md) for what is tested and how.

---

## Running it for real

The development stack above is Vite and SQLite: fine on a laptop, wrong
everywhere else. Next to it there is a production path.

```bash
git checkout v0.1.0      # the release the published image was built from
cp .env.example .env     # every setting is explained in that file
docker compose -f docker-compose.prod.yml up -d
```

Six containers: PostgreSQL, Synapse, the client as static files behind nginx,
the LiveKit media server with the token service that guards it, and Caddy
getting TLS certificates on its own. **No Node runs in production** — the image
contains the built files and a web server, and nothing that built them.

The client is pulled, not built: `.env.example` pins
`ghcr.io/trapez-project/trapez-client:0.1.0`, which CI built from the tag with
a bill of materials and a build attestation attached, and then checked by
asking the finished image what it serves. `latest` is never moved, so an
upgrade is something you decide rather than something that happens.

`0.1.0` was published for **linux/amd64 only**; releases after it carry
**linux/arm64** too, and a tag is never rebuilt, so this one stays as it was.
On an ARM machine today, comment the pin out and the same compose file builds
the client there instead.

**Start with [doc/operations/installation.md](doc/operations/installation.md),
not with the command above.** It goes from an empty virtual machine to a
working instance, and it opens with the one decision that cannot be taken back:
the Matrix server name, which is fixed at the homeserver's first start and ends
up inside every user ID, room ID and signature the server ever makes. There is
no migration from a wrong one.

Calls are part of it. The stack carries the media server and the token service
that guards it, Caddy puts TLS in front of the signalling socket, and the media
ports go straight through — which means a firewall has to let them. There is no
coturn: LiveKit has a TURN server built in, and
[doc/calls.md](doc/calls.md#getting-through-a-firewall) argues the case rather
than leaving it to be noticed.

What the production stack still does not include: anything that would let a certificate come from somewhere other
than Caddy asking for it. For that case — a wildcard, or a machine Let's Encrypt
cannot reach — there is
[doc/operations/dns-01-certificates.md](doc/operations/dns-01-certificates.md),
which is a way of working rather than a feature of the stack.

Once it runs, [doc/operations/configuration.md](doc/operations/configuration.md)
says which of the five configuration files holds which setting, and how a
change to each takes effect.

---

## Secrets Management

Synapse requires three secret keys (`registration_shared_secret`, `macaroon_secret_key`, `form_secret`).
These are stored in `synapse-config/secrets.yaml`, which is **gitignored**.

`docker-compose.yml` passes both config files to Synapse at startup:
```
--config-path=/data/homeserver.yaml --config-path=/data/secrets.yaml
```

**Never commit `secrets.yaml`.** The file `secrets.yaml.example` is the tracked template.

---

## Database

### Development: SQLite (default)

Zero configuration. The database lives at `synapse-config/homeserver.db` and is gitignored.
Wiping it is as simple as `just wipe-db`.

### Production: PostgreSQL

Synapse officially recommends PostgreSQL for any non-trivial workload (better performance,
concurrent writes, no WAL lock contention). Switching requires three steps:

#### Step 1 — Add a password to `.env`

```bash
# .env (gitignored)
POSTGRES_PASSWORD=a_very_strong_random_password
```

#### Step 2 — Enable the `db` service in `docker-compose.yml`

Uncomment the `db` service block, the `depends_on` entry in `matrix-backend`,
and the `volumes` block at the bottom of the file:

```yaml
services:
  db:
    image: postgres:16-alpine
    container_name: trapez_db
    environment:
      POSTGRES_DB: synapse
      POSTGRES_USER: synapse
      POSTGRES_PASSWORD: "${POSTGRES_PASSWORD}"
      POSTGRES_INITDB_ARGS: "--lc-collate=C --lc-ctype=C --encoding=UTF8"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    restart: unless-stopped

  matrix-backend:
    ...
    depends_on:
      - db

volumes:
  postgres_data:
```

#### Step 3 — Switch the database block in `synapse-config/homeserver.yaml`

Comment out the `sqlite3` block and uncomment the `psycopg2` block:

```yaml
# database:          # sqlite3 — comment out for production
#   name: sqlite3
#   args:
#     database: /data/homeserver.db

database:
  name: psycopg2
  txn_limit: 10000
  args:
    host: db
    port: 5432
    database: synapse
    user: synapse
    password: "${POSTGRES_PASSWORD}"
    cp_min: 5
    cp_max: 10
```

#### Step 4 — Migrate existing data (optional)

If you have existing data in SQLite that you want to preserve, use Synapse's built-in
migration tool **before** switching the config:

```bash
# Inside the running Synapse container:
docker exec -it matrix_synapse_dev python -m synapse.app.homeserver \
  --config-path /data/homeserver.yaml \
  --config-path /data/secrets.yaml \
  --migrate-database-to /data/secrets.yaml
```

> For a fresh production deployment, skip the migration and just start clean with PostgreSQL.

#### Step 5 — Restart

```bash
just down && just up
```

Synapse will connect to PostgreSQL on startup. Check logs with `docker compose logs matrix-backend`.

---

## Contact

- **Website:** [trapez.chat](https://trapez.chat)
- **E-mail:** [contact@trapez.chat](mailto:contact@trapez.chat) — general enquiries and security reports
- **Bugs and feature requests:** please open an [issue](https://github.com/trapez-project/trapez-chat-client/issues) rather than sending mail, so the discussion stays public and searchable. Check [ROADMAP.md](ROADMAP.md) first — a missing feature is probably already on it

Please report security issues by e-mail only, never in a public issue.

---

## About this Project

This project is being developed with the assistance of **Claude Code** (Anthropic AI) and is supervised and directed by a human author. All architectural decisions, requirements, and final reviews remain under human control.
