# Certificates when the web server cannot get them itself

The production stack lets Caddy get its own certificates, and for an ordinary
installation that is the end of the subject:
[installation.md](installation.md) does not mention ACME once. This page is for
the cases where that does not work, and it is written generically — every name
in it is a placeholder.

There are three of them, and they are all the same problem seen from different
sides:

| | Why the usual way fails |
|---|---|
| **A wildcard certificate** — one certificate for `*.example.org` | Let's Encrypt never issues a wildcard over HTTP-01. DNS-01 is the only way to one. |
| **The machine is not reachable from the internet on port 80** — an instance behind a VPN, on an internal network, or firewalled to a handful of addresses | HTTP-01 and TLS-ALPN-01 both need Let's Encrypt to connect to the machine. |
| **The name resolves differently inside and outside** | Let's Encrypt validates from outside and would reach the wrong host. |

In all three, the answer is **DNS-01**: instead of proving control of the
machine, you prove control of the *name*, by writing a TXT record into the zone.
Nothing has to reach the server at all.

> **This page describes a way of working, not a feature of Trapez.** Nothing in
> the stack does any of it for you. It is here because the question comes up as
> soon as somebody wants calls on a phone — a browser hands over a microphone
> only on a secure page — and because getting it wrong quietly is easy.

---

## What you need

| | |
|---|---|
| An authoritative name server you control | and that accepts dynamic updates (BIND's `nsupdate` protocol, RFC 2136). Nearly every hosted DNS provider has an API instead; those need a different hook and are not covered here. |
| `dehydrated` | a Let's Encrypt client that is one shell script. Debian and Ubuntu package it as `dehydrated`. |
| `nsupdate` | from `bind9-dnsutils` on Debian and Ubuntu, `bind-tools` elsewhere. |
| A TSIG key | the shared secret `nsupdate` signs its updates with. |

Caddy can do DNS-01 as well, and with less machinery — but only as a custom
build, because the DNS provider modules are compiled in and the official image
has none of them. That is a second image to build, sign and keep current. If
you are already building your own Caddy image, that route is a reasonable one
and this page is not an argument against it.

---

## 1. The TSIG key, and why it should be narrow

A TSIG key is a shared secret that lets a client change a zone. The usual
mistake is to make one key that may change anything, because it is quicker.

**For DNS-01 you need exactly one name.** Let's Encrypt looks for the challenge
at `_acme-challenge.<the name>`, and for a wildcard `*.example.org` it looks at
`_acme-challenge.example.org` — the `*` does not appear anywhere. So a key that
may write that single TXT record is enough, and it is no more work to set up
than one that may rewrite the zone.

On the name server:

```bash
tsig-keygen -a hmac-sha256 acme-example-org > /etc/bind/keys/acme-example-org.key
chown root:bind /etc/bind/keys/acme-example-org.key
chmod 640 /etc/bind/keys/acme-example-org.key
```

In `named.conf`:

```
include "/etc/bind/keys/acme-example-org.key";

zone "example.org" {
    type primary;
    file "/var/lib/bind/example.org.zone";

    update-policy {
        # This key may create and delete TXT records at this one name, and
        # nothing else: not A records, not other names, not the apex.
        grant acme-example-org. name _acme-challenge.example.org. TXT;
    };
};
```

`name` means that exact name — not `subdomain`, which would allow everything
beneath it. Add one `grant` line per certificate you intend to issue.

Two things that bite:

- A zone that takes dynamic updates is **written by `named`**, through its
  journal file. Editing the zone file by hand afterwards needs
  `rndc freeze` / `rndc thaw` around the edit, or the change is lost.
- If the zone is **DNSSEC-signed**, the signing has to be something `named`
  does itself (inline signing); an externally signed zone and dynamic updates
  do not mix.

Copy the secret from the key file to the machine that will ask for
certificates, into a file only root can read, and keep it out of every
repository.

---

## 2. The hook

`dehydrated` calls a script of yours at each step and passes the step's name as
the first argument. Only two of them matter here, and the rest must exit
cleanly rather than fail:

```bash
#!/usr/bin/env bash
set -euo pipefail

NS=ns1.example.net                 # the primary, where updates are sent
ZONE=example.org
KEYFILE=/etc/dehydrated/nsupdate.key
TTL=60

deploy_challenge() {
    local name="_acme-challenge.${1#\*.}" token="$3"
    nsupdate -k "${KEYFILE}" <<-EOF
	server ${NS}
	zone ${ZONE}
	update add ${name}. ${TTL} IN TXT "${token}"
	send
	EOF
    # Wait until every authoritative server answers with it. Skipping this is
    # the single most common reason a DNS-01 setup "works sometimes".
    for _ in $(seq 1 60); do
        if _everywhere "${name}" "${token}"; then return 0; fi
        sleep 5
    done
    echo "the challenge did not appear on every name server" >&2
    return 1
}

clean_challenge() {
    local name="_acme-challenge.${1#\*.}"
    nsupdate -k "${KEYFILE}" <<-EOF
	server ${NS}
	zone ${ZONE}
	update delete ${name}. TXT
	send
	EOF
}

_everywhere() {
    local name="$1" token="$2" server
    for server in $(dig +short NS "${ZONE}."); do
        dig +short "@${server}" TXT "${name}." | grep -qF "\"${token}\"" || return 1
    done
}

HANDLER="$1"; shift
case "${HANDLER}" in
    deploy_challenge|clean_challenge) "${HANDLER}" "$@" ;;
    *) exit 0 ;;                    # every other hook is not ours to answer
esac
```

The `*.` is stripped from the name on purpose: for `*.example.org` the
challenge lives at `_acme-challenge.example.org`, and leaving the star in
writes a record nobody will look at.

The loop at the end of `deploy_challenge` is the part people leave out. Without
it the certificate is requested while the record is still only on the primary,
and whether it works depends on which server Let's Encrypt happens to ask.

---

## 3. Asking for the certificate

```
# /etc/dehydrated/config
CA="letsencrypt"
CONTACT_EMAIL="admin@example.org"
CHALLENGETYPE="dns-01"
HOOK="/etc/dehydrated/hook.sh"
CERTDIR="/var/lib/dehydrated/certs"
```

```
# /etc/dehydrated/domains.txt
example.org *.example.org
```

Both names on **one line** means one certificate carrying both. Then:

```bash
dehydrated --register --accept-terms
dehydrated --cron
```

`--cron` is the command for every run after the first as well: it renews what
is close to expiry and does nothing for the rest. Run it daily from cron or a
timer. Let's Encrypt certificates last 90 days; a daily run that does nothing
for 60 of them is the point.

**Use the staging CA until it works.** Let's Encrypt's rate limits are counted
per name and per week, and a loop that fails five times in an afternoon can
lock you out of the name until the following week:

```bash
dehydrated --cron --ca letsencrypt-test
```

---

## 4. Handing the certificate to the proxy

With certificates coming from somewhere else, Caddy must be told not to get its
own. Naming the files is enough — a site with an explicit `tls` directive asks
no certificate authority anything:

```
example.org {
	tls /certs/fullchain.pem /certs/privkey.pem
	reverse_proxy client:80
}
```

Mount the directory `dehydrated` writes to, read-only, at `/certs`.

**Caddy does not notice that the files changed.** After a renewal it keeps
serving the certificate it loaded at start, until it is told otherwise, so the
renewal command has to reload it:

```bash
dehydrated --cron && docker compose exec -T proxy caddy reload --force --config /etc/caddy/Caddyfile
```

A reload is not a restart: open connections are kept.

**`--force` is the whole point of that line.** A renewal changes the
certificate files and nothing else, so the configuration Caddy adapts is byte
for byte the one it is already running — and a reload of an unchanged
configuration does nothing at all, certificates included. Without the flag the
command appears to work, says nothing, and goes on serving the old certificate
until something restarts the container. This was found by doing it: a renewed
certificate on disk, the expired one still on the wire. The failure it produces
arrives ninety days later as a site that has gone dark, which is as far from
the cause as a failure can get.

A way to check rather than hope, from anywhere:

```bash
echo | openssl s_client -connect example.org:443 -servername example.org 2>/dev/null \
  | openssl x509 -noout -dates
```

---

## 5. Checking it

```bash
# What is actually being served, and until when
echo | openssl s_client -connect example.org:443 -servername example.org 2>/dev/null \
  | openssl x509 -noout -subject -dates -ext subjectAltName

# Whether the challenge record was cleaned up — it should be empty between runs
dig +short TXT _acme-challenge.example.org
```

A certificate that is served but not trusted is almost always the chain: give
Caddy `fullchain.pem`, not `cert.pem`. A browser on a desktop often has the
intermediate cached from another site and shows no error, while a phone — which
does not — refuses the same server. That is one of the reasons this page exists
at all: see the manual pass in [../calls.md](../calls.md).
