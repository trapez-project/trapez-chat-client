# Trapez – Federated Enterprise Collaboration Platform

**[trapez.chat](https://trapez.chat)** · [Source on GitHub](https://github.com/trapez-project/trapez-chat-client) · [contact@trapez.chat](mailto:contact@trapez.chat)

> **Work in progress — early stage.**
> This project is under active development. Features are incomplete, APIs may change without notice, and it is not yet suitable for production use.

Trapez is a highly secure, 100% open-source collaboration platform designed to merge the slick user experience of modern messengers (like Slack) with the strict regulatory requirements of **DORA** and **GDPR**.

To maintain absolute system hygiene, the entire development environment is completely dockerized. Both the backend and frontend run isolated within containers—keeping your host system pristine.

## Key Features

- **Digital Sovereignty:** Single-tenant architecture by design. Every instance runs physically isolated for each customer.
- **Matrix-Powered Backend:** Built on top of the decentralized, open Matrix protocol, featuring native server-to-server federation for secure cross-company collaboration.
- **Compliance-Safe Screen Sharing:** WebRTC-based screen sharing and remote support directly in the browser—no agent installations or background daemons required on the client machine.
- **Audit Trail & Session Recording:** Tamper-proof logging of all support sessions within the Matrix event graph, including automated video archiving via the MediaRecorder API.
- **Host-Clean Development:** Zero local Node.js/NPM requirements on the developer's host machine.

## Tech Stack

- **Frontend (Containerized):** React, TypeScript, Vite, Tailwind CSS, `matrix-js-sdk`
- **Backend (Containerized):** Synapse (Matrix Homeserver)
- **Orchestration & CLI:** Docker Compose & `just` (Command Runner)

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

### 2. Start the environment

```bash
just up
```

This starts the Synapse Matrix backend (port 8008) and the Vite dev server (port 5173).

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
| `just npm-install <pkg>` | Install an NPM package inside the frontend container |
| `just shell` | Open a shell in the frontend container |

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
- **Bugs and feature requests:** please open an [issue](https://github.com/trapez-project/trapez-chat-client/issues) rather than sending mail, so the discussion stays public and searchable

Please report security issues by e-mail only, never in a public issue.

---

## About this Project

This project is being developed with the assistance of **Claude Code** (Anthropic AI) and is supervised and directed by a human author. All architectural decisions, requirements, and final reviews remain under human control.
