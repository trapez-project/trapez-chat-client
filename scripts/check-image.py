#!/usr/bin/env python3
"""Check what the production image actually serves.

Run through `just prod-check`, which builds the image, starts it and points
this script at it.

Why a script and not a careful read of `deploy/nginx.conf`: nginx's
`add_header` does not merge. A location block that sets one header throws away
every header inherited from the server block, silently. The configuration
looks right either way, and the only way to tell is to ask the running server
what it sends. This script asks.
"""

import sys
import re
import urllib.error
import urllib.request

# Every response must carry these, whichever location served it.
REQUIRED_HEADERS = {
    "Content-Security-Policy": None,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": None,
}


def fetch(url: str):
    request = urllib.request.Request(url, headers={"User-Agent": "trapez-image-check"})
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, dict(response.headers), response.read()
    except urllib.error.HTTPError as error:
        return error.code, dict(error.headers), error.read()


# What a call needs the browser to allow. An empty allowlist, `camera=()`, bans
# the feature for every origin including this page, and a browser then refuses
# it without ever prompting — which is how a deployment once joined calls muted
# and blind while reporting a missing microphone. See deploy/security-headers.conf.
CALL_FEATURES = ("camera", "microphone", "display-capture")


def check_headers(where: str, headers: dict, problems: list[str]) -> None:
    for name, expected in REQUIRED_HEADERS.items():
        value = headers.get(name)
        if value is None:
            problems.append(f"{where}: no {name}. An add_header in a location block drops the inherited ones.")
        elif expected is not None and value != expected:
            problems.append(f"{where}: {name} is {value!r}, expected {expected!r}")

    policy = headers.get("Permissions-Policy")
    if policy is not None:
        for feature in CALL_FEATURES:
            match = re.search(rf"\b{re.escape(feature)}=\(([^)]*)\)", policy)
            if match is None:
                problems.append(
                    f"{where}: Permissions-Policy does not mention {feature}. "
                    f"Calls need it, and leaving it to the browser's default hides the decision."
                )
            elif "self" not in match.group(1):
                problems.append(
                    f"{where}: Permissions-Policy has {feature}=({match.group(1)}), which does not "
                    f"allow this page. A browser that enforces it refuses without prompting, and "
                    f"calls fail saying no device was available. Enforcement is not uniform — the "
                    f"deployment that found this had both blocked on Chrome and neither blocked "
                    f"on iOS — so a policy that bans what the product needs is wrong whether or "
                    f"not today's browsers all act on it."
                )


def main() -> int:
    base = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8099").rstrip("/")
    problems: list[str] = []

    # 1. The page itself.
    status, headers, body = fetch(f"{base}/")
    if status != 200:
        problems.append(f"/: {status}, expected 200")
    if b"<div id=\"root\"" not in body and b"<div id='root'" not in body:
        problems.append("/: does not look like the built index.html")
    check_headers("/", headers, problems)

    # 2. A path only the application knows about. Without the single-page
    #    fallback this is a 404, and every deep link into Trapez breaks.
    status, headers, _ = fetch(f"{base}/some/room/that/only/the/app/knows")
    if status != 200:
        problems.append(f"deep link: {status}, expected 200 — the SPA fallback is not working")
    check_headers("deep link", headers, problems)

    # 3. The administrator's settings. Cached, an edit appears whenever the
    #    browser feels like it.
    status, headers, body = fetch(f"{base}/config.json")
    if status != 200:
        problems.append(f"/config.json: {status}, expected 200")
    if "no-store" not in headers.get("Cache-Control", ""):
        problems.append(f"/config.json: Cache-Control is {headers.get('Cache-Control')!r}, expected no-store")
    check_headers("/config.json", headers, problems)

    # 4. index.html must not be the stale part after an upgrade. Keep the body:
    #    the asset checked below is read out of it, rather than guessed.
    status, headers, body = fetch(f"{base}/index.html")
    if "no-cache" not in headers.get("Cache-Control", ""):
        problems.append(f"/index.html: Cache-Control is {headers.get('Cache-Control')!r}, expected no-cache")
    check_headers("/index.html", headers, problems)

    # 5. A hashed asset, taken from index.html rather than guessed.
    asset = None
    for piece in body.decode("utf-8", "replace").split('"'):
        if piece.startswith("/assets/") and piece.endswith(".js"):
            asset = piece
            break
    if asset is None:
        problems.append("index.html names no /assets/*.js — did the build produce anything?")
    else:
        status, headers, _ = fetch(f"{base}{asset}")
        if status != 200:
            problems.append(f"{asset}: {status}, expected 200")
        if "immutable" not in headers.get("Cache-Control", ""):
            problems.append(f"{asset}: Cache-Control is {headers.get('Cache-Control')!r}, expected immutable")
        check_headers(asset, headers, problems)

    # 6. The service worker that holds the access token. Its name carries no
    #    hash, because a service worker lives at a fixed path, so a cached
    #    copy would mean a change to the part of Trapez that handles the
    #    credential arriving whenever a browser happened to look again. The
    #    content type matters as much: a browser refuses to run a service
    #    worker that is not served as JavaScript, and then nobody can sign in.
    status, headers, body = fetch(f"{base}/session-worker.js")
    if status != 200:
        problems.append(f"/session-worker.js: {status}, expected 200 — without it nobody can sign in")
    if "javascript" not in headers.get("Content-Type", ""):
        problems.append(
            f"/session-worker.js: Content-Type is {headers.get('Content-Type')!r};"
            " a browser will not run a service worker served as anything but JavaScript"
        )
    if "no-cache" not in headers.get("Cache-Control", ""):
        problems.append(f"/session-worker.js: Cache-Control is {headers.get('Cache-Control')!r}, expected no-cache")
    check_headers("/session-worker.js", headers, problems)

    # 6b. The guard that reloads a page whose build has gone. It runs inside a
    #    page that is stale already, so a cached copy of it would be stale the
    #    same way; and a browser runs no script served as anything else.
    status, headers, body = fetch(f"{base}/stale-page.js")
    if status != 200:
        problems.append(f"/stale-page.js: {status}, expected 200 — a page whose build has gone then hangs")
    if "javascript" not in headers.get("Content-Type", ""):
        problems.append(f"/stale-page.js: Content-Type is {headers.get('Content-Type')!r}, expected JavaScript")
    if "no-cache" not in headers.get("Cache-Control", ""):
        problems.append(f"/stale-page.js: Cache-Control is {headers.get('Cache-Control')!r}, expected no-cache")
    check_headers("/stale-page.js", headers, problems)

    # 7. Dotfiles are never part of the build output.
    status, _, _ = fetch(f"{base}/.env")
    if status != 403:
        problems.append(f"/.env: {status}, expected 403")

    # 8. The version of the web server is nobody's business.
    _, headers, _ = fetch(f"{base}/")
    server = headers.get("Server", "")
    if any(character.isdigit() for character in server):
        problems.append(f"Server header gives a version away: {server!r}")

    for problem in problems:
        print(problem, file=sys.stderr)
    if problems:
        print(f"\n{len(problems)} problem(s) with what the image serves.", file=sys.stderr)
        return 1

    print("The production image serves what it should: the application on every "
          "path, settings that are never cached, a session worker that is always "
          "revalidated, assets that are cached forever, security headers on all of "
          "them, and no dotfiles.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
