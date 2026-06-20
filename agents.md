# Agent Context & Guardrails: Project SovChat

## 1. System Architecture & Core Motivation
This project is a 100% open-source, federated enterprise chat platform named **SovChat**. The primary goal is to bridge the UX gap of Slack while enforcing absolute digital sovereignty, fully compliant with **DORA** (Digital Operational Resilience Act) and **GDPR** regulations.

### Host Isolation & Runtime Environment:
- **Development Directive:** The host machine (macOS/Linux) MUST NOT be cluttered with local Node.js, NPM, or project-specific dependencies.
- **Orchestrated Environment:** Both the Matrix backend (Conduit) and the TypeScript/React frontend run completely isolated inside Docker containers via `docker-compose.yml`.
- **CLI Control:** All developer interactions with the containers must be channeled through the `justfile` using the `just` command runner.

### Technical Core Components:
- **Backend:** Pure Matrix protocol via a local **Conduit homeserver** (Port 6167). No proprietary modifications to the Matrix standard are allowed.
- **Client Interface:** Official `matrix-js-sdk` for state synchronization (`/sync` endpoint).
- **Frontend:** React (TypeScript), Vite, Tailwind CSS, running inside a `node:22-alpine` container (Port 5173). The local `./frontend` directory is mounted into the container.
- **Real-Time Media & Remote Support:** Native browser WebRTC stack. Signaling is handled via standard Matrix events. External TURN/STUN (Coturn) handles firewall traversal.

## 2. Architectural Guardrails (Strictly Enforced)
1. **Single-Tenant per Design:** No centralized multi-tenant database. Every customer instance runs physically isolated. The agent must never write code that forces multi-tenancy at the backend layer.
2. **Containerized Package Management:** Any installation of NPM packages must be executed INSIDE the running frontend container (e.g., via `docker compose exec frontend npm install ...`). Never run NPM commands directly on the host.
3. **Cryptographic Abstraction:** Complex Matrix key management (E2EE) must run automatically in the background of the UI, keeping it completely transparent for the end-user.
4. **Compliance-Compliant Deletion:** Message deletion must use Matrix `Redaction` events. For file attachments, the client must additionally trigger physical media deletion from the repository via the Admin API.

## 3. UI/UX Directives (The Delphi Bridge)
- Follow Slack's three-column layout: Workspaces (Spaces) -> Channels (Rooms) -> Chat Timeline.
- **Thread Handling:** Replace the confusing thread UI of Slack/Mattermost with a clean, structured, tree-like sidebar concept referencing `m.thread` relations in the event graph.
- **Remote Support via WebRTC:**
  - *Tier 1 (Screen Sharing):* Uses `navigator.mediaDevices.getDisplayMedia()`.
  - *Tier 2 (Co-Browsing):* Transmits mouse coordinates as visual laser-pointers.
  - *Tier 3 (Remote Control):* Enables the `RTCDataChannel` for input injection only after explicit user approval.
  - *Audit Trail:* Every support session must be cryptographically logged as an immutable event in the Matrix room. Session recordings via the `MediaRecorder API` are saved locally and uploaded as encrypted video to the room.

## 4. Anti-Patterns for the Agent
- **NEVER** call `npm` or `npx` directly on the host system.
- **DO NOT** build a custom Node.js/Python backend for business logic. Everything belongs in the Matrix standard or the frontend state.
- **DO NOT** write complex, manual CSS files; exclusively use Tailwind utility classes directly within the React components.