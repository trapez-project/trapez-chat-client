#!/usr/bin/env python3
"""Check that the call backend actually works, end to end.

Run through `just smoke-rtc` against the running development stack, or with
`--static` for the half that needs no containers — which is what CI runs,
since CI has no SFU.

Three services have to agree before anybody can be heard in a call: the
homeserver, which says where calls happen and who is in a room; the token
service, which turns a room membership into a LiveKit credential; and the SFU,
which only accepts credentials it signed. Each one looks healthy on its own
while the chain is broken — a URL that differs by a scheme, a shared secret
that was regenerated on one side, a configuration file the homeserver cannot
read. So this asks the chain, not the services.

The check that matters most is the last one. A LiveKit token is handed out
because Matrix says the person is in the room, and for no other reason. If a
stranger can get one, the room is open to anyone who can reach the SFU, and
nothing in the interface would show it.

Exits non-zero on the first failure, and says what to look at.
"""

import json
import sys
import time
import urllib.error
import urllib.request

# The development stack, by default. TRAPEZ_HOMESERVER points this at another
# one — a deployed instance reached through a forwarded port, say. The checks
# below register two users, so whatever it points at has to allow registration:
# this is a check for a stack being brought up, not one to run against a server
# people are using.
HOMESERVER = __import__("os").environ.get("TRAPEZ_HOMESERVER", "http://localhost:8008")
PASSWORD = "smoke-test-password-not-a-secret"

ROOT = __import__("pathlib").Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------------------
# The static half: strings in different files that have to be the same string
# ---------------------------------------------------------------------------

def check_config():
    """Compare the values that are written down twice.

    The call backend is held together by a handful of strings repeated across
    files that nothing links: the SFU's URL lives in the compose file and in
    the homeserver's configuration, and lk-jwt-service compares the two before
    it will issue anything. A trailing slash on one of them is enough — the
    services start, the logs are clean, the homeserver happily tells clients
    where to call, and every token request comes back 400.

    This needs no containers, so it runs on every pull request, where the
    chain itself cannot.
    """
    try:
        import yaml
    except ImportError:
        # Not skipped. A check that examined nothing is not a check that
        # passed, and this one is the only thing standing between a one-
        # character edit and a call backend that refuses every token.
        print(
            "FAILED: PyYAML is not installed, so the configuration could not be "
            "read. Install it (`pip install pyyaml`, or python3-yaml) and run "
            "this again.",
            file=sys.stderr,
        )
        return 1

    problems = []

    compose = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
    services = compose.get("services", {})
    jwt = services.get("lk-jwt-service", {})
    environment = jwt.get("environment", {})
    compose_url = environment.get("LIVEKIT_URL")

    rtc = yaml.safe_load((ROOT / "rtc-config/matrix-rtc.yaml").read_text(encoding="utf-8"))
    transports = [t for t in rtc.get("matrix_rtc", {}).get("transports", [])
                  if t.get("type") == "m.livekit"]

    if not compose_url:
        problems.append("docker-compose.yml: lk-jwt-service has no LIVEKIT_URL.")
    elif len(transports) != 1:
        problems.append(
            f"rtc-config/matrix-rtc.yaml: expected one m.livekit transport, found {len(transports)}."
        )
    elif transports[0].get("url") != compose_url:
        problems.append(
            f"The SFU URL is written down twice and the two disagree:\n"
            f"        docker-compose.yml LIVEKIT_URL:        {compose_url!r}\n"
            f"        rtc-config/matrix-rtc.yaml transport:  {transports[0].get('url')!r}\n"
            f"        lk-jwt-service compares them exactly, so every token request "
            f"would be refused with M_INVALID_PARAM."
        )

    # The token service has no network name of its own, because it shares the
    # SFU's namespace. So the homeserver has to be told to reach it under the
    # SFU's name — and if someone gives it a namespace back, this is the line
    # that would silently stay wrong.
    shared_with = str(jwt.get("network_mode", ""))
    registration = yaml.safe_load(
        (ROOT / "rtc-config/lk-jwt-service-registration.yaml.example").read_text(encoding="utf-8")
    )
    proxy_url = registration.get("io.element.msc4512.proxy_url", "")

    # Checked in both directions, because the first version of this check only
    # looked at the sharing case: deleting `network_mode` made the arrangement
    # wrong everywhere and the check went on saying it was fine.
    if shared_with.startswith("service:"):
        expected_host = shared_with.split(":", 1)[1]
        why = f"lk-jwt-service shares the network namespace of {expected_host!r}"
    else:
        expected_host = "lk-jwt-service"
        why = "lk-jwt-service has a network namespace of its own"
    if f"//{expected_host}:" not in proxy_url:
        problems.append(
            f"{why}, so the homeserver must reach it at //{expected_host}:…, "
            f"but the registration example says {proxy_url!r}."
        )

    # And the reason the sharing exists at all: one URL has to be true for the
    # browser and for the service. `localhost` is only true for both when they
    # are in the same namespace.
    if compose_url and "localhost" in compose_url and not shared_with.startswith("service:"):
        problems.append(
            f"LIVEKIT_URL is {compose_url!r}, but lk-jwt-service does not share the SFU's "
            f"network namespace. Inside its own container `localhost` is itself, so it "
            f"would look for the SFU in the wrong place — see the comment in "
            f"docker-compose.yml."
        )

    # Both halves of the shared secret come from one file, so the only thing
    # that can disagree is the key's name.
    keys = ROOT / "rtc-config/keys.yaml"
    if keys.is_file():
        livekit = yaml.safe_load((ROOT / "rtc-config/livekit.yaml").read_text(encoding="utf-8"))
        key_names = list(yaml.safe_load(keys.read_text(encoding="utf-8")) or {})
        webhook_key = livekit.get("webhook", {}).get("api_key")
        if webhook_key and key_names and webhook_key not in key_names:
            problems.append(
                f"rtc-config/livekit.yaml signs its webhooks with the key {webhook_key!r}, "
                f"which is not in rtc-config/keys.yaml ({key_names}). The SFU could not "
                f"tell the token service that somebody hung up."
            )

        # LiveKit refuses to start when anyone but the owner can read its key
        # file — "key file others permissions must be set to 0". It says so
        # once, on stdout, and then restarts forever, which is a slow way to
        # find out. A running SFU does not notice a later change, so the stack
        # can look healthy for days and fail on the next restart. That is
        # exactly how this got into the repository in the first place.
        mode = keys.stat().st_mode & 0o777
        if mode & 0o007:
            problems.append(
                f"rtc-config/keys.yaml is mode {mode:04o}: readable by other users on this "
                f"machine. LiveKit will refuse to start — `chmod 600 rtc-config/keys.yaml`. "
                f"(The registration file beside it is 0644 on purpose; Synapse runs as "
                f"another user and has to read it.)"
            )

    problems += check_production_config()

    for problem in problems:
        print(f"FAILED: {problem}", file=sys.stderr)
    if problems:
        return 1
    print("  the SFU URL and the service names agree across the configuration files")
    print("  and the production stack's do too, including the media ports")
    return 0


# ---------------------------------------------------------------------------
# The same question, asked of the production stack
# ---------------------------------------------------------------------------

def check_production_config():
    """The strings the production stack repeats, and the ports it repeats.

    Production has one failure development cannot have. LiveKit writes its
    media ports into the addresses it offers the browser, so a port that is
    remapped on the way through Docker is advertised as a port nothing can
    reach. The call connects, the signalling succeeds, and no sound arrives —
    from the browser's point of view, silence with no error. So the published
    port and the configured port are compared here, and they are the same
    number on purpose.

    The URL is the other one, and it is the same trap as in development: the
    SFU's address is written in the Caddy configuration, in the compose file
    and in the homeserver's, and lk-jwt-service compares them character by
    character.
    """
    import re

    try:
        import yaml
    except ImportError:
        return []  # already reported by the caller

    problems = []

    compose = yaml.safe_load(
        (ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8")
    )
    services = compose.get("services", {})

    env_example = (ROOT / ".env.example").read_text(encoding="utf-8")

    def setting(name, default):
        """What .env.example says a value is, commented out or not."""
        m = re.search(rf"^#?\s*{re.escape(name)}=(\S*)\s*$", env_example, re.MULTILINE)
        return m.group(1) if m and m.group(1) else default

    rtc_domain = setting("TRAPEZ_RTC_DOMAIN", "")
    if not rtc_domain:
        problems.append(
            ".env.example does not set TRAPEZ_RTC_DOMAIN, so an administrator "
            "copying it has no name for the media server and the stack refuses "
            "to start."
        )

    # 1. The SFU URL, in the compose file and in the homeserver's example.
    jwt_env = services.get("lk-jwt-service", {}).get("environment", {})
    livekit_url = jwt_env.get("LIVEKIT_URL", "")
    expected_url = "wss://${TRAPEZ_RTC_DOMAIN" if rtc_domain else None
    if expected_url and not livekit_url.startswith(expected_url):
        problems.append(
            f"docker-compose.prod.yml: lk-jwt-service has LIVEKIT_URL={livekit_url!r}, "
            f"which is not built from TRAPEZ_RTC_DOMAIN. The browser, the token "
            f"service and the homeserver must all name the SFU the same way."
        )

    rtc_example = yaml.safe_load(
        (ROOT / "deploy/rtc/matrix-rtc.yaml.example").read_text(encoding="utf-8")
    )
    transports = [t for t in rtc_example.get("matrix_rtc", {}).get("transports", [])
                  if t.get("type") == "m.livekit"]
    if len(transports) != 1:
        problems.append(
            f"deploy/rtc/matrix-rtc.yaml.example: expected one m.livekit transport, "
            f"found {len(transports)}."
        )
    elif rtc_domain and transports[0].get("url") != f"wss://{rtc_domain}":
        problems.append(
            f"The SFU URL in deploy/rtc/matrix-rtc.yaml.example is "
            f"{transports[0].get('url')!r}, but .env.example names the SFU "
            f"{rtc_domain!r}. An administrator who follows the example and fills in "
            f"their own names would end up with two different strings, and "
            f"lk-jwt-service refuses every token when they differ."
        )

    # 2. Caddy must actually serve that name, or the WebSocket has no TLS in
    #    front of it and the browser refuses to open it.
    caddyfile = (ROOT / "deploy/Caddyfile").read_text(encoding="utf-8")
    # A site block, not a mention: the comment above the block names the same
    # address, so searching for the string alone passed a Caddyfile that had
    # had the site deleted. Found by deleting it.
    has_site = re.search(r"^\{\$TRAPEZ_RTC_DOMAIN\}[^\n]*\{\s*$", caddyfile, re.MULTILINE)
    if not has_site:
        problems.append(
            "deploy/Caddyfile has no site for {$TRAPEZ_RTC_DOMAIN}. The SFU's "
            "signalling socket would have no TLS in front of it, and a browser on "
            "an https page refuses a ws:// connection."
        )
    elif "reverse_proxy livekit:7880" not in caddyfile:
        problems.append(
            "deploy/Caddyfile serves {$TRAPEZ_RTC_DOMAIN} but does not forward it "
            "to livekit:7880, which is the port LiveKit's signalling socket "
            "listens on in deploy/rtc/livekit.yaml."
        )

    # 3. The media ports: published and configured have to be the same number.
    livekit_yaml = yaml.safe_load(
        (ROOT / "deploy/rtc/livekit.yaml").read_text(encoding="utf-8")
    )
    configured = {
        "udp": livekit_yaml.get("rtc", {}).get("udp_port"),
        "tcp": livekit_yaml.get("rtc", {}).get("tcp_port"),
    }
    defaults = {
        "udp": setting("TRAPEZ_RTC_UDP_PORT", "7882"),
        "tcp": setting("TRAPEZ_RTC_TCP_PORT", "7881"),
    }
    published = services.get("livekit", {}).get("ports", [])
    for protocol, port in configured.items():
        wanted = defaults[protocol]
        if str(port) != str(wanted):
            problems.append(
                f"deploy/rtc/livekit.yaml says the {protocol.upper()} media port is "
                f"{port}, but .env.example says TRAPEZ_RTC_{protocol.upper()}_PORT is "
                f"{wanted}. LiveKit advertises the configured port to the browser, so "
                f"the two must be the same number."
            )
        suffix = "/udp" if protocol == "udp" else ""
        expected = (
            "${TRAPEZ_RTC_" + protocol.upper() + "_PORT:-" + str(wanted) + "}:"
            "${TRAPEZ_RTC_" + protocol.upper() + "_PORT:-" + str(wanted) + "}" + suffix
        )
        if expected not in [str(entry) for entry in published]:
            problems.append(
                f"docker-compose.prod.yml does not publish the {protocol.upper()} media "
                f"port as {expected!r}. The published port and the container port have "
                f"to be the same number: LiveKit puts the port into the addresses it "
                f"offers the browser, and a remapped one points at nothing."
            )

    # 3b. One network for the SFU. On two, it has two addresses per family:
    #     it binds its media socket to one and routes out of the other, and
    #     the host drops the packets it starts itself. Whoever joins second
    #     then gets no media, and over IPv4 nothing shows, because masquerade
    #     rewrites the source. Found on the test instance; see
    #     doc/operations/installation.md, "When it does not work".
    sfu_networks = services.get("livekit", {}).get("networks") or []
    if len(sfu_networks) > 1:
        problems.append(
            f"docker-compose.prod.yml puts the livekit service on {len(sfu_networks)} "
            f"networks ({', '.join(sorted(sfu_networks))}). Give it one: on two, the SFU "
            f"sends media out of one address while its socket is bound to the other, "
            f"and the second person to join a call hears and sees nothing."
        )

    # 4. The SFU's webhook has to reach the token service by the name the
    #    compose file gives it, and sign with a key that exists.
    webhook_urls = livekit_yaml.get("webhook", {}).get("urls", [])
    if not any("//lk-jwt-service:" in url for url in webhook_urls):
        problems.append(
            f"deploy/rtc/livekit.yaml sends its webhooks to {webhook_urls}, but in the "
            f"production stack the token service answers at //lk-jwt-service:8080. "
            f"Without the webhook, somebody who closes their laptop stays in the call's "
            f"member list until their membership expires."
        )

    registration = yaml.safe_load(
        (ROOT / "deploy/rtc/lk-jwt-service-registration.yaml.example").read_text(
            encoding="utf-8"
        )
    )
    proxy_url = registration.get("io.element.msc4512.proxy_url", "")
    if "//lk-jwt-service:" not in proxy_url:
        problems.append(
            f"deploy/rtc/lk-jwt-service-registration.yaml.example tells the homeserver "
            f"to reach the token service at {proxy_url!r}, but in the production stack "
            f"it has a network namespace of its own and answers as `lk-jwt-service`. "
            f"(The development file says `livekit` on purpose — there the service "
            f"shares the SFU's namespace.)"
        )

    secrets = [
        value for value in (registration.get("as_token"), registration.get("hs_token"))
        if value != "REPLACE_WITH_RANDOM_SECRET"
    ]
    if secrets:
        problems.append(
            "deploy/rtc/lk-jwt-service-registration.yaml.example has a real-looking "
            "token in it. The example is tracked; only placeholders belong in it."
        )

    return problems


def call(path, token=None, body=None, method=None):
    """Returns (status, parsed json or raw text)."""
    url = f"{HOMESERVER}{path}"
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(url, data=data, method=method or ("POST" if data else "GET"))
    request.add_header("Content-Type", "application/json")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            return error.code, json.loads(raw)
        except ValueError:
            return error.code, raw.decode(errors="replace")
    except urllib.error.URLError as error:
        fail(f"{url} is not answering: {error.reason}. Is `just up` running?")


def fail(message):
    print(f"FAILED: {message}", file=sys.stderr)
    sys.exit(1)


def register(name):
    status, body = call(
        "/_matrix/client/v3/register",
        body={"username": name, "password": PASSWORD, "auth": {"type": "m.login.dummy"}},
    )
    if status != 200 or "access_token" not in body:
        fail(f"could not register {name}: HTTP {status} {body}")
    return body["access_token"]


def main():
    if "--static" in sys.argv:
        # Without a running stack: only the things that can be read off disk.
        return check_config()

    if check_config() != 0:
        return 1

    unique = str(int(time.time()))

    # 1. The homeserver has to say it serves the stable MSC4195 endpoints. It
    #    only does so when an application service claims them and the
    #    administrator has confirmed that the service implements them —
    #    `advertise_msc4195_stable` in rtc-config/matrix-rtc.yaml.
    status, versions = call("/_matrix/client/versions")
    if status != 200:
        fail(f"/_matrix/client/versions answered HTTP {status}")
    features = versions.get("unstable_features", {})
    if not features.get("org.matrix.msc4195.stable"):
        fail(
            "the homeserver does not advertise org.matrix.msc4195.stable. "
            "Check matrix_rtc and experimental_features in rtc-config/matrix-rtc.yaml, "
            "and that Synapse is at least 1.167.0."
        )
    print("  the homeserver advertises the stable MatrixRTC endpoints")

    alice = register(f"rtcsmoke-a-{unique}")
    bob = register(f"rtcsmoke-b-{unique}")

    # 2. It has to name an SFU. An empty list here means a client would have
    #    nowhere to connect and would simply show no call button.
    status, transports = call("/_matrix/client/v1/rtc/transports", token=alice)
    if status != 200:
        fail(f"/rtc/transports answered HTTP {status}: {transports}")
    livekit = [t for t in transports.get("transports", []) if t.get("type") == "m.livekit"]
    if not livekit:
        fail(f"no m.livekit transport is configured; the server returned {transports}")
    url = livekit[0].get("url")
    if not url:
        fail(f"the m.livekit transport has no url: {livekit[0]}")
    print(f"  it points calls at {url}")

    status, room = call(
        "/_matrix/client/v3/createRoom",
        token=alice,
        body={"name": f"rtc smoke {unique}", "preset": "private_chat"},
    )
    if status != 200:
        fail(f"could not create a room: HTTP {status} {room}")
    room_id = room["room_id"]

    token_request = {
        "url": url,
        "room_id": room_id,
        "slot_id": "smoke_slot",
        "member_id": "smoke_member",
    }

    # 3. A member gets a credential, and it has to be one the SFU will accept
    #    for this room — signed by the shared secret, naming a LiveKit room,
    #    and allowing the holder to be heard rather than only to listen.
    status, issued = call(
        "/_matrix/client/v1/rtc/livekit/get_token", token=alice, body=token_request
    )
    if status != 200 or "jwt" not in issued:
        fail(
            f"a member of the room was refused a token: HTTP {status} {issued}.\n"
            f"        {diagnose(issued)}"
        )
    claims = decode_claims(issued["jwt"])
    grants = claims.get("video", {})
    if not grants.get("roomJoin") or not grants.get("room"):
        fail(f"the token does not grant joining a room: {grants}")
    if not grants.get("canPublish") or not grants.get("canSubscribe"):
        fail(f"the token would not let the holder be heard or hear: {grants}")
    print(f"  a member of the room is issued a token that lets them join, be heard and hear")

    # 4. And the one that matters: somebody who is not in the room is refused.
    status, refusal = call(
        "/_matrix/client/v1/rtc/livekit/get_token", token=bob, body=token_request
    )
    if status == 200:
        fail(
            "A STRANGER WAS ISSUED A TOKEN for a room they are not in. "
            "Anyone who can reach the homeserver can listen to any call. "
            "Check io.element.msc4502.scopes in the registration file and "
            "msc4502_enabled in rtc-config/matrix-rtc.yaml."
        )
    if status != 403:
        fail(f"a stranger was refused, but with HTTP {status} rather than 403: {refusal}")
    print("  somebody who is not in the room is refused, with 403 M_FORBIDDEN")

    print(
        "\nThe call backend works end to end: the homeserver names an SFU, "
        "membership of a Matrix room is what turns into a LiveKit credential, "
        "and nothing else does."
    )
    return 0


# The three ways this fails in practice, each with a distinct errcode, and each
# with a cause that is nowhere near the error. Printing the right one is the
# difference between a minute and an afternoon.
CAUSES = {
    "M_INVALID_PARAM": (
        "The SFU URL the client asked for is not the one the token service "
        "knows. LIVEKIT_URL in docker-compose.yml and `url` in "
        "rtc-config/matrix-rtc.yaml must be the same string — a trailing "
        "slash is enough to break it."
    ),
    "M_UNKNOWN": (
        "The token service could not ask the homeserver who is in the room. "
        "Check msc4502_enabled in rtc-config/matrix-rtc.yaml, the "
        "io.element.msc4502.scopes line in the registration file, and "
        "LIVEKIT_CS_API_URL_OVERRIDES in docker-compose.yml. The service "
        "refuses everybody when it cannot check, which is the right way round."
    ),
    # Not a membership problem, despite the errcode it shares with one. The
    # token service creates the LiveKit room before it signs anything — rooms
    # are not auto-created — and it reaches the SFU at LIVEKIT_URL, the same
    # public address the browser uses. So this is the service failing to reach
    # or trust that address from inside its own container. Seen for real when a
    # certificate did not verify; a name that does not resolve there produces
    # the same line.
    "SFU_UNREACHABLE": (
        "The token service could not reach the SFU's own API. It uses "
        "LIVEKIT_URL for that as well as for comparing what the client asked "
        "for, so that address has to work from inside its container: the name "
        "has to resolve there, and the certificate has to verify there. "
        "`docker compose logs lk-jwt-service` names which of the two it was."
    ),
    "M_UNRECOGNIZED": (
        "The homeserver does not know this endpoint at all. Check that Synapse "
        "is at least 1.167.0 and that matrix_rtc is configured."
    ),
}

# Two different services produce M_INVALID_PARAM here, with messages a line
# apart, and the causes have nothing to do with each other. Synapse says "of
# this server" when it is answering itself, which means it is *not* forwarding
# to the token service. lk-jwt-service says "this service's" when it is
# answering and the URL it was asked for is not the one it serves. Told apart
# by who is speaking, because the errcode cannot tell them apart.
NOT_PROXIED = (
    "The homeserver answered this itself instead of forwarding it to the "
    "token service, so it is judging a URL it does not serve. Check "
    "msc4512_enabled in rtc-config/matrix-rtc.yaml and the "
    "io.element.msc4512.proxy_prefix line in the registration file."
)


def diagnose(body):
    if not isinstance(body, dict):
        return (
            "Look at `docker compose logs lk-jwt-service` and "
            "`docker compose logs matrix-backend`."
        )
    if "SFU of this server" in str(body.get("error", "")):
        return NOT_PROXIED
    # Checked before the errcode, because this one arrives as M_UNKNOWN —
    # the same code as "could not ask who is in the room", with a cause that
    # has nothing to do with it.
    if "on SFU" in str(body.get("error", "")):
        return CAUSES["SFU_UNREACHABLE"]
    cause = CAUSES.get(body.get("errcode"))
    if cause:
        return cause
    return (
        "Look at `docker compose logs lk-jwt-service` and "
        "`docker compose logs matrix-backend`."
    )


def decode_claims(jwt):
    import base64

    payload = jwt.split(".")[1]
    payload += "=" * (-len(payload) % 4)
    return json.loads(base64.urlsafe_b64decode(payload))


if __name__ == "__main__":
    sys.exit(main())
