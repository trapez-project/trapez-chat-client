# Steuerzentrale für Trapez

# Startet die komplette Entwicklungsumgebung (Backend + Frontend + Anrufdienste)
up:
	#!/usr/bin/env bash
	set -euo pipefail
	# Ohne die Registrierungsdatei startet Synapse nicht, und die Meldung
	# ("Permission denied" bzw. "No such file") sagt niemandem, was zu tun ist.
	# Lieber hier eine Zeile, die es sagt.
	if [ ! -e rtc-config/lk-jwt-service-registration.yaml ] || [ ! -e rtc-config/keys.yaml ]; then
	  echo "Die Geheimnisse für die Anrufdienste fehlen." >&2
	  echo "Einmalig erzeugen mit:  just generate-rtc-config" >&2
	  echo "(Was sie sind, steht in doc/calls.md.)" >&2
	  exit 1
	fi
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

# Erzeugt die Geheimnisse für das Anruf-Backend (einmalig, wie generate-config).
# Schreibt rtc-config/keys.yaml und rtc-config/lk-jwt-service-registration.yaml;
# beide sind gitignored. Vorhandene Dateien werden NICHT überschrieben — sonst
# würde ein zweiter Aufruf die laufende Installation von ihren Diensten trennen.
#
# Die beiden Dateien bekommen bewusst UNTERSCHIEDLICHE Rechte, weil die beiden
# Dienste, die sie lesen, Gegenteiliges verlangen:
#
#   keys.yaml                        0600 — LiveKit weigert sich zu starten,
#                                    wenn "andere" die Datei lesen dürfen
#                                    ("key file others permissions must be set
#                                    to 0"). Der Container läuft als root und
#                                    kommt an 0600 heran.
#   lk-jwt-service-registration.yaml 0644 — Synapse läuft im Container als
#                                    uid 991, die Datei gehört dem Entwickler,
#                                    und ohne root auf dem Host gibt es keinen
#                                    Weg, die Rechte enger zu ziehen. Mit 0600
#                                    startet Synapse gar nicht erst
#                                    ("Permission denied").
#
# Beides ist auf die Entwicklungsumgebung beschränkt: Geheimnisse für einen
# Homeserver auf localhost, der mit `just wipe-db` weggeworfen wird. Der
# Produktionsweg macht das anders; siehe doc/calls.md. `just rtc-config-check`
# prüft die Rechte mit, damit dieser Fallstrick nicht ein zweites Mal
# unbemerkt bleibt.
generate-rtc-config:
	#!/usr/bin/env bash
	set -euo pipefail
	gen() { python3 -c "import secrets; print(secrets.token_urlsafe(48))"; }
	if [ -e rtc-config/keys.yaml ]; then
	  echo "rtc-config/keys.yaml besteht bereits — unverändert gelassen."
	else
	  # Das Format ist "Schlüsselname: Geheimnis". LiveKit liest es als key_file,
	  # lk-jwt-service als LIVEKIT_KEY_FILE — eine Datei, kein doppeltes Geheimnis.
	  printf 'lk-jwt-service: %s\n' "$(gen)" > rtc-config/keys.yaml
	  chmod 600 rtc-config/keys.yaml
	  echo "rtc-config/keys.yaml geschrieben."
	fi
	if [ -e rtc-config/lk-jwt-service-registration.yaml ]; then
	  echo "rtc-config/lk-jwt-service-registration.yaml besteht bereits — unverändert gelassen."
	else
	  sed -e "0,/REPLACE_WITH_RANDOM_SECRET/s//$(gen)/" \
	      -e "0,/REPLACE_WITH_RANDOM_SECRET/s//$(gen)/" \
	      rtc-config/lk-jwt-service-registration.yaml.example \
	      > rtc-config/lk-jwt-service-registration.yaml
	  chmod 644 rtc-config/lk-jwt-service-registration.yaml
	  echo "rtc-config/lk-jwt-service-registration.yaml geschrieben."
	fi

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
	docker compose exec -T frontend npm run lint

# Behebt, was ESLint selbst beheben kann
lint-fix:
	docker compose exec -T frontend npx eslint . --fix

# Rauchtest: prüft alle matrix-js-sdk-Aufrufe gegen die laufende Synapse
smoke:
	docker compose exec -T frontend node e2e/sdk-smoke.mjs

# Rauchtest für das Anruf-Backend: prüft die Kette Homeserver → Token-Dienst →
# SFU, einschließlich der Gegenprobe, dass ein Nicht-Mitglied kein Token bekommt.
# Braucht den laufenden Stack (`just up`).
smoke-rtc:
	python3 scripts/check-rtc.py

# Nur die Konfigurationsprüfung, ohne laufende Dienste — dieselbe, die die CI
# bei jedem Pull Request ausführt
rtc-config-check:
	python3 scripts/check-rtc.py --static

# Den Entwicklungs-Stack auf einem zweiten Rechner erreichbar machen
#
# Aufruf auf dem zweiten Rechner (MacBook, Windows-Kiste): `just tunnel pdr@…`
# Danach ist Trapez dort unter http://localhost:5173 erreichbar — und zwar als
# localhost, was der Punkt der ganzen Übung ist: ohne sicheren Kontext gibt der
# Browser weder Mikrofon noch crypto.subtle heraus, und ein Anruf verbindet
# sich lautlos in einen leeren Raum. Siehe doc/calls.md.
#
# Die Medien laufen dabei über TCP (7881), weil ssh -L kein UDP kann. Dafür
# muss in rtc-config/livekit.yaml `node_ip: 127.0.0.1` gesetzt sein, sonst
# nennt der SFU eine Container-Adresse, die am anderen Ende niemand erreicht.
tunnel host:
	#!/usr/bin/env bash
	set -euo pipefail
	echo "Trapez auf http://localhost:5173 — zum Beenden Strg-C"
	ssh -N \
	  -L 5173:localhost:5173 \
	  -L 8008:localhost:8008 \
	  -L 7880:localhost:7880 \
	  -L 7881:localhost:7881 \
	  {{host}}

# Doku prüfen: Links auflösbar, nichts Ungebautes als vorhanden beschrieben
docs-check:
	python3 scripts/check-docs.py

# Die drei Trapez-Repos nebeneinander auschecken (core und archivar als Geschwister)
workspace:
	#!/usr/bin/env bash
	set -euo pipefail
	cd ..
	for repo in trapez-matrix-core trapez-archivar; do
	  if [ -d "$repo" ]; then
	    echo "$repo ist da."
	  else
	    echo "Hole $repo …"
	    git clone "git@github.com:trapez-project/$repo.git"
	  fi
	done
	echo
	echo "Der Client bindet die Bibliothek als Git-Abhängigkeit ein, nicht über diese"
	echo "Verzeichnisse — sie sind zum Daranarbeiten da, nicht zum Bauen."

# Prüfungen der Bibliothek, im Container (Unit-Tests, Typen, Lint, Node-Probe)
core-check:
	#!/usr/bin/env bash
	set -euo pipefail
	if [ ! -d ../trapez-matrix-core ]; then
	  echo "../trapez-matrix-core fehlt. Erst 'just workspace'." >&2
	  exit 1
	fi
	cd ../trapez-matrix-core
	docker run --rm -v "$PWD":/core -w /core node:22-alpine \
	  sh -c "npm install --no-audit --no-fund && npm run typecheck && npm run lint && npm test && npm run build && npm run node-check"

# E2E-Synapse-Konfiguration erzeugen (einmalig; test-e2e ruft das selbst auf)
e2e-config:
	#!/usr/bin/env bash
	set -euo pipefail
	if [ -f e2e/synapse-config/homeserver.yaml ]; then
	  echo "e2e/synapse-config/homeserver.yaml besteht bereits."
	  exit 0
	fi
	mkdir -p e2e/synapse-config
	# Nur die Grundkonfiguration und der Signierschlüssel. Alles Testspezifische
	# steht in e2e/synapse-test.yaml und wird Synapse als zweiter Konfigurations-
	# pfad gereicht — versioniert, statt hier per Skript angehängt.
	docker run --rm --volume ./e2e/synapse-config:/data \
	  -e SYNAPSE_SERVER_NAME=localhost -e SYNAPSE_REPORT_STATS=no \
	  matrixdotorg/synapse:latest generate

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

# Baut das Entwicklungs-Image neu (nötig nach einer Änderung an Dockerfile.dev)
rebuild:
	docker compose build frontend
	docker compose up -d

# Baut das Produktions-Image: nginx mit den gebauten Dateien, ohne Node
prod-build:
	#!/usr/bin/env bash
	set -euo pipefail
	# Die Labels beschreiben, woraus das Image entstanden ist. Ohne sie ist
	# später nicht mehr feststellbar, welcher Stand in einem Image steckt —
	# und genau das fragt ein Auditor als Erstes.
	docker build \
	  --build-arg TRAPEZ_VERSION="$(node -p "require('./frontend/package.json').version" 2>/dev/null || echo 0.1.0-dev)" \
	  --build-arg TRAPEZ_REVISION="$(git rev-parse HEAD)$(test -n "$(git status --porcelain)" && echo -dirty)" \
	  --build-arg TRAPEZ_CREATED="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
	  -t trapez-client:local .
	echo
	echo "Gebaut: trapez-client:local"

# Prüft das Produktions-Image: startet es und sieht nach, was es ausliefert
prod-check: prod-build
	#!/usr/bin/env bash
	set -euo pipefail
	name="trapez_prod_check_$$"
	trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
	docker run -d --name "$name" -p 8099:80 trapez-client:local >/dev/null
	for _ in $(seq 1 30); do
	  if curl -sf -o /dev/null http://localhost:8099/; then break; fi
	  sleep 0.5
	done
	python3 scripts/check-image.py http://localhost:8099

# Alle schnellen Prüfungen in einem Wegwerf-Container gegen DIESES Verzeichnis.
#
# `just test` und Freunde sprechen den laufenden Entwicklungscontainer an, und
# der kennt nur das Hauptarbeitsverzeichnis. Wer in einem git-worktree an einem
# eigenen Zweig arbeitet, braucht eine Prüfung, die den Code nimmt, der hier
# liegt — sonst prüft er den Stand von jemand anderem.
#
# Die Browser-Suite ist bewusst nicht dabei: sie belegt feste Ports, und zwei
# gleichzeitige Läufe nehmen einander den Synapse weg.
check:
	#!/usr/bin/env bash
	set -euo pipefail
	docker run --rm -v "$PWD/frontend":/app -w /app trapez-frontend-dev sh -c "
	  npm install --no-audit --no-fund &&
	  npx tsc --noEmit &&
	  npm run lint &&
	  npx vitest run --config vitest.config.ts"
	python3 scripts/check-docs.py
