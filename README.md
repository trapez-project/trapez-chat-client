# SovChat – Federated Enterprise Collaboration Platform

SovChat is a highly secure, 100% open-source collaboration platform designed to merge the slick user experience of modern messengers (like Slack) with the strict regulatory requirements of **DORA** and **GDPR**.

To maintain absolute system hygiene, the entire development environment is completely dockerized. Both the backend and frontend run isolated within containers—keeping your host system pristine.

## 🚀 Key Features

- **Digital Sovereignty:** Single-tenant architecture by design. Every instance runs physically isolated for each customer.
- **Matrix-Powered Backend:** Built on top of the decentralized, open Matrix protocol, featuring native server-to-server federation for secure cross-company collaboration.
- **Compliance-Safe Screen Sharing:** WebRTC-based screen sharing and remote support directly in the browser—no agent installations or background daemons required on the client machine.
- **Audit Trail & Session Recording:** Tamper-proof logging of all support sessions within the Matrix event graph, including automated video archiving via the MediaRecorder API.
- **Host-Clean Development:** Zero local Node.js/NPM requirements on the developer's host machine.

## 🛠️ Tech Stack & Dev-Tools

- **Frontend (Containerized):** React, TypeScript, Vite, Tailwind CSS, `matrix-js-sdk`
- **Backend (Containerized):** Conduit (Lightweight Matrix Homeserver written in Rust)
- **Signaling & Media:** WebRTC (Native), Coturn (STUN/TURN)
- **Orchestration & CLI:** Docker Compose & `just` (Command Runner)

## 📦 Setting Up the Local Development Environment

The project uses `just` as its central control tool. You only need Docker and `just` installed on your host system.

### 1. Fire up the Environment
Start the Matrix backend and the containerized frontend with a single command:
```bash
just up