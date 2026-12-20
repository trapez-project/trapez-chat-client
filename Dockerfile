# The production image: nginx serving the built client. No Node, no npm, no
# source, no package manager — the browser gets static files, and nothing that
# builds them is left in the image to be attacked.
#
# Build it from the repository root, because the build stage needs
# `frontend/` and the runtime stage needs `deploy/nginx.conf`:
#
#   docker build -t trapez-client:dev .
#   just prod-build            # the same thing, with the labels filled in
#
# ---------------------------------------------------------------------------
# Stage 1 — build the bundle
# ---------------------------------------------------------------------------
FROM node:22-alpine AS build

# git, because the shared Matrix library is a git dependency until M3 gives it
# a version number. See Dockerfile.dev for the longer story.
RUN apk add --no-cache git

WORKDIR /app

# The manifests first, on their own. Everything below this line is rebuilt when
# a source file changes; this layer is not, so the dependency install is cached
# across ordinary edits.
COPY frontend/package.json frontend/package-lock.json ./

# `npm ci`, not `npm install`: it installs exactly what the lockfile pins and
# refuses when the lockfile and package.json disagree. An image must not be
# allowed to pick up a version nobody reviewed.
RUN npm ci --no-audit --no-fund

COPY frontend/ ./

# `npm run build` type-checks first (`tsc && vite build`), so an image cannot be
# produced from code that does not compile.
RUN npm run build

# ---------------------------------------------------------------------------
# Stage 2 — serve it
# ---------------------------------------------------------------------------
FROM nginx:1.31-alpine AS runtime

# Filled in by the release build; see `just prod-build`. The defaults are
# honest about an image built by hand.
ARG TRAPEZ_VERSION=0.1.0-dev
ARG TRAPEZ_REVISION=unknown
ARG TRAPEZ_CREATED=unknown

LABEL org.opencontainers.image.title="Trapez client" \
      org.opencontainers.image.description="Federated enterprise chat client for Matrix" \
      org.opencontainers.image.source="https://github.com/trapez-project/trapez-chat-client" \
      org.opencontainers.image.documentation="https://github.com/trapez-project/trapez-chat-client/blob/main/doc/operations/installation.md" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.vendor="Trapez" \
      org.opencontainers.image.version="${TRAPEZ_VERSION}" \
      org.opencontainers.image.revision="${TRAPEZ_REVISION}" \
      org.opencontainers.image.created="${TRAPEZ_CREATED}"

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/security-headers.conf /etc/nginx/trapez-security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html

# Busybox wget, because this image has no curl and adding one to run a health
# check would be a package more than it needs.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

EXPOSE 80
