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
#
# Pinned to the *build* machine's architecture, not the target's. What this
# stage produces is a directory of JavaScript, CSS and HTML, and those bytes
# are the same whichever processor will later serve them. Left unpinned, a
# build for arm64 would run `npm ci` and `vite build` under emulation to
# produce files identical to the ones the native build already made — minutes
# of emulated work for no difference in the result.
#
# Only the runtime stage below is built per target architecture, and it runs
# nothing: it copies files into an nginx image. That is what makes an image
# for a second architecture nearly free here.
# BuildKit defines BUILDPLATFORM itself and overrides the default below. The
# default is there for Docker's classic builder, which does not define it: a
# bare `$BUILDPLATFORM` expands to nothing there and the build fails on this
# very line. Not every machine has the buildx component installed, and
# `just prod-build` has to keep working on the ones that do not.
ARG BUILDPLATFORM=linux/amd64
FROM --platform=$BUILDPLATFORM node:26-alpine AS build

# Re-declared because an ARG from before the first FROM is not in scope inside
# a stage. Only used by the line below, which puts the architecture the bundle
# was built on into the build log rather than leaving it to be inferred.
ARG BUILDPLATFORM

# git, because the shared Matrix library is a git dependency until M3 gives it
# a version number. See Dockerfile.dev for the longer story.
RUN echo "Building the bundle on ${BUILDPLATFORM}." && apk add --no-cache git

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

# The commit the bundle is built from, for the line at the foot of the
# sidebar. Declared here and not at the top: a build argument that changes
# rebuilds every layer after it, and above `npm ci` that would mean a fresh
# dependency install on every rollout. The build context has no `.git`, so
# without it the line says the commit is unknown and shows only the time.
ARG TRAPEZ_REVISION=unknown
ENV TRAPEZ_REVISION=${TRAPEZ_REVISION}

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
