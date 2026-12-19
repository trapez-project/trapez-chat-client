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
