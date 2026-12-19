# Steuerzentrale für Trapez

# Startet die komplette Entwicklungsumgebung (Backend + Frontend)
up:
	docker compose up -d

# Stoppt alle Container
down:
	docker compose down

# Zeigt die Live-Logs des Frontends an
logs-fe:
	docker compose logs -f frontend

# Installiert ein neues NPM-Paket IM Container (z.B.: just npm-install lucide-react)
npm-install package:
	docker compose exec frontend npm install {{package}}

# Führt einen interaktiven Shell-Befehl im Node-Container aus
shell:
	docker compose exec -it frontend sh

# Löscht die Synapse-Datenbank (alle Rooms, User, Messages) für einen Neustart in der Entwicklung
wipe-db:
	docker compose down
	# Die DB-Dateien gehören dem Synapse-User im Container, nicht dem Host-User,
	# daher via Container löschen statt mit rm auf dem Host.
	docker run --rm --user root --volume ./synapse-config:/data alpine:latest \
		sh -c 'rm -f /data/*.db /data/*.db-shm /data/*.db-wal'
	docker compose up -d

# Generiert die Synapse-Konfiguration und aktiviert offene Registrierung (einmalig)
generate-config:
	docker run --rm --volume ./synapse-config:/data \
		-e SYNAPSE_SERVER_NAME=localhost \
		-e SYNAPSE_REPORT_STATS=no \
		matrixdotorg/synapse:latest generate
	docker run --rm --volume ./synapse-config:/data \
		--entrypoint sh matrixdotorg/synapse:latest \
		-c 'printf "\nenable_registration: true\nenable_registration_without_verification: true\n" >> /data/homeserver.yaml'

# Führt die Unit-Tests aus (im Container, wie alle npm-Aufrufe)
test:
	docker compose exec -T frontend npx vitest run --config vitest.config.ts

# Unit-Tests im Watch-Modus für die Entwicklung
test-watch:
	docker compose exec frontend npx vitest --config vitest.config.ts

# Testabdeckung der reinen Funktionen
coverage:
	docker compose exec -T frontend npx vitest run --config vitest.config.ts --coverage

# Prüft die Typen, ohne zu bauen
typecheck:
	docker compose exec -T frontend npx tsc --noEmit

# Prüft den Code mit ESLint
lint:
	docker compose exec -T frontend npx eslint .

# Behebt, was ESLint selbst beheben kann
lint-fix:
	docker compose exec -T frontend npx eslint . --fix

# Rauchtest: prüft alle matrix-js-sdk-Aufrufe gegen die laufende Synapse
smoke:
	docker compose exec -T frontend node e2e/sdk-smoke.mjs

# Doku prüfen: Links auflösbar, nichts Ungebautes als vorhanden beschrieben
docs-check:
	python3 scripts/check-docs.py

# E2E-Synapse-Konfiguration erzeugen (einmalig; test-e2e ruft das selbst auf)
e2e-config:
	#!/usr/bin/env bash
	set -euo pipefail
	if [ -f e2e/synapse-config/homeserver.yaml ]; then
	  echo "e2e/synapse-config/homeserver.yaml besteht bereits."
	  exit 0
	fi
	mkdir -p e2e/synapse-config
	docker run --rm --volume ./e2e/synapse-config:/data \
	  -e SYNAPSE_SERVER_NAME=localhost -e SYNAPSE_REPORT_STATS=no \
	  matrixdotorg/synapse:latest generate
	docker run --rm --volume ./e2e/synapse-config:/data \
	  --entrypoint sh matrixdotorg/synapse:latest -c '
	    printf "\nenable_registration: true\nenable_registration_without_verification: true\n" >> /data/homeserver.yaml
	    # Rate limits exist to protect a real server. Here they only make a
	    # parallel test suite fail for reasons that are not the code under test.
	    printf "\nrc_login:\n  address:\n    per_second: 1000\n    burst_count: 1000\n  account:\n    per_second: 1000\n    burst_count: 1000\n" >> /data/homeserver.yaml
	    printf "\nrc_registration:\n  per_second: 1000\n  burst_count: 1000\n" >> /data/homeserver.yaml
	    printf "\nrc_message:\n  per_second: 1000\n  burst_count: 1000\n" >> /data/homeserver.yaml
	  '

# Browser-Regressionstests gegen einen wegwerfbaren Synapse
test-e2e: e2e-config
	#!/usr/bin/env bash
	set -euo pipefail
	cd e2e
	# Immer von einer leeren Datenbank aus, damit ein Lauf nicht vom vorigen
	# abhängt. Die Dateien gehören dem Synapse-User im Container, nicht dem
	# Host-User — wie bei wipe-db muss das Löschen also im Container passieren.
	docker run --rm --user root --volume ./synapse-config:/data alpine:latest \
	  sh -c 'rm -f /data/*.db /data/*.db-shm /data/*.db-wal'
	trap 'docker compose -f docker-compose.e2e.yml down -v --remove-orphans' EXIT
	# --force-recreate, damit ein Lauf nie einen Container mit der Konfiguration
	# eines früheren Laufs wiederverwendet.
	docker compose -f docker-compose.e2e.yml up \
	  --force-recreate \
	  --abort-on-container-exit --exit-code-from playwright

# E2E-Stapel abräumen, falls ein Lauf hängen geblieben ist
e2e-down:
	cd e2e && docker compose -f docker-compose.e2e.yml down -v --remove-orphans
