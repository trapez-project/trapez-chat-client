#!/usr/bin/env python3
"""Documentation checks, run both in CI and by `just docs-check`.

Three checks:

1. Every internal link in every Markdown file resolves — the file exists, and
   where the link carries a `#fragment`, the target really has that heading.
2. No feature is described in the present tense while the roadmap still lists
   it as planned.
3. The versions the documentation names agree with the manifest: the roadmap's
   dependency upgrades, and the client image pinned in `.env.example`.

The second is coarse on purpose. It cannot read intent, and it is not meant
to. It catches the one failure that made the rule necessary: a README that
claimed end-to-end encryption, calls and screen sharing while none of the three
existed in the code.

Exits non-zero when something is wrong. Pass --github to emit GitHub Actions
error annotations as well as plain output.
"""

import argparse
import json
import pathlib
import re
import sys

# The features the README once claimed and the code did not have. A feature
# leaves this list when ROADMAP.md marks it done, not when someone is tired of
# the check failing.
UNBUILT_FEATURES = [
    "end-to-end encryption",
    "screen sharing",
    "session recording",
    "video call",
]

CLAIM = re.compile(
    r"(supports|provides|features|includes|offers)[^.]*?(" +
    "|".join(re.escape(f) for f in UNBUILT_FEATURES) + ")",
    re.IGNORECASE,
)

# Words that turn a claim into a statement about the future or the absence of
# the thing, which is exactly what we want the docs to say.
HEDGED = re.compile(r"planned|roadmap|will|does not|do not|not yet|no ", re.IGNORECASE)


def slug(text: str) -> str:
    """GitHub's heading-anchor algorithm.

    Lowercase, drop anything that is not a word character, space or hyphen,
    then replace *each* space with a hyphen. The last part matters: an em dash
    surrounded by spaces leaves two spaces behind and therefore two hyphens,
    which is why `## M1 — Core chat` anchors as `m1--core-chat`.
    """
    text = text.strip().lower()
    text = re.sub(r"[^\w\s-]", "", text)
    return text.replace(" ", "-")


def anchors(path: pathlib.Path) -> set[str]:
    found = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^#{1,6}\s+(.*)$", line)
        if m:
            found.add(slug(m.group(1)))
    return found


def markdown_files(root: pathlib.Path) -> list[pathlib.Path]:
    # Playwright writes an error-context.md next to every failed test. Those
    # are generated artefacts, not documentation: left in, a failing browser
    # test would quietly change what this script checks — and the count it
    # prints — which is how the omission was noticed.
    # `.claude` holds tool state, and in particular the worktrees that parallel
    # agents work in — each a full checkout of somebody else's branch. Left in,
    # this script would report their problems as ours, and the number of
    # documents it says it checked would depend on who happened to be working.
    skip = {"node_modules", ".git", ".claude", "dist", "test-results",
            "playwright-report"}

    # Matched on the path *relative to the project*, not the absolute one.
    # Those worktrees live at `<repo>/.claude/worktrees/<agent>/`, so inside one
    # the project's own location contains `.claude` — and matching absolute
    # parts skipped every file in it. The script then reported "Checked 0
    # documents" and exited 0, which is the worst possible answer: an agent
    # running `just check` was told its documentation was fine when nothing had
    # been read. Found by the first agent of wave 1, in the commit that added
    # the skip for its benefit.
    return sorted(
        p for p in root.rglob("*.md")
        if not skip.intersection(p.relative_to(root).parts)
    )


def check_links(docs: list[pathlib.Path]) -> list[str]:
    problems = []
    for doc in docs:
        text = doc.read_text(encoding="utf-8")
        # A changelog fragment is written in changelog.d/ and ends up in
        # CHANGELOG.md at the root, so its links have to be right where the
        # text will live, not where the file sits. Measured against the
        # fragment's own directory, a correct link reads as broken — which is
        # how this was found, by a fragment that linked to doc/calls.md.
        base = doc.parent.parent if doc.parent.name == "changelog.d" else doc.parent
        for link in re.findall(r"\]\(([^)\s]+)\)", text):
            if link.startswith(("http://", "https://", "mailto:", "#")):
                continue
            path_part, _, frag = link.partition("#")
            if not path_part:
                continue
            target = (base / path_part).resolve()
            if not target.exists():
                problems.append(f"{doc}: {link} → file not found")
                continue
            if frag and target.suffix == ".md" and frag not in anchors(target):
                problems.append(f"{doc}: {link} → no such heading")
    return problems


def check_claims(root: pathlib.Path) -> list[str]:
    targets = [root / "README.md"]
    targets += sorted((root / "doc").rglob("*.md")) if (root / "doc").is_dir() else []

    problems = []
    for doc in targets:
        if not doc.is_file():
            continue
        for number, line in enumerate(doc.read_text(encoding="utf-8").splitlines(), 1):
            match = CLAIM.search(line)
            if match and not HEDGED.search(line):
                problems.append(
                    f"{doc}:{number}: '{match.group(2)}' is described as present. "
                    f"Mark it planned, or mark it Done in ROADMAP.md."
                )
    return problems



# ---------------------------------------------------------------------------
# The roadmap must agree with package.json
# ---------------------------------------------------------------------------

# A roadmap row may say "React 18 → 19". These names are how a human writes the
# package, mapped to how npm spells it. A name that is not here is skipped: the
# check verifies what it can, and says nothing about the rest.
PACKAGE_NAMES = {
    "react": "react",
    "vite": "vite",
    "vitest": "vitest",
    "tailwind": "tailwindcss",
    "tailwindcss": "tailwindcss",
    "typescript": "typescript",
    "eslint": "eslint",
    "matrix-js-sdk": "matrix-js-sdk",
    "jsdom": "jsdom",
    "dompurify": "dompurify",
}

UPGRADE = re.compile(r"([A-Za-z][A-Za-z0-9.-]*)\s+(\d+)\s*→\s*(\d+)")


def installed_majors(root: pathlib.Path) -> dict[str, int]:
    """The major version of every dependency, from the frontend manifest."""
    manifest = root / "frontend" / "package.json"
    if not manifest.is_file():
        return {}
    import json
    data = json.loads(manifest.read_text(encoding="utf-8"))
    spec = {**data.get("dependencies", {}), **data.get("devDependencies", {})}
    out = {}
    for name, version in spec.items():
        m = re.search(r"(\d+)", version)
        if m:
            out[name] = int(m.group(1))
    return out


def check_roadmap(root: pathlib.Path) -> list[str]:
    """Catch a roadmap that has drifted from the code.

    Two ways it drifts, both seen in practice:

    1. A row promises a version the project did not land on. The roadmap said
       "TypeScript 5 → 7" while the project stopped at 6, because
       typescript-eslint cannot read the TypeScript 7 compiler API.
    2. A row is still marked planned after the work shipped. Every version it
       named was already installed and the marker had not been moved.

    Neither is catchable by reading the roadmap on its own, which is why both
    survived a careful read-through.
    """
    roadmap = root / "ROADMAP.md"
    if not roadmap.is_file():
        return []

    majors = installed_majors(root)
    if not majors:
        return []

    problems = []
    for number, line in enumerate(roadmap.read_text(encoding="utf-8").splitlines(), 1):
        claims = []
        for name, _old, new in UPGRADE.findall(line):
            package = PACKAGE_NAMES.get(name.lower())
            if package is None or package not in majors:
                continue
            claims.append((name, package, int(new), majors[package]))

        if not claims:
            continue

        for name, package, wanted, actual in claims:
            if wanted != actual:
                problems.append(
                    f"{roadmap}:{number}: roadmap says {name} → {wanted}, "
                    f"but package.json has {package} {actual}. "
                    f"Change the roadmap, or finish the upgrade."
                )

        # Marked planned, yet every version it names is already installed.
        if "📋" in line and all(wanted == actual for _n, _p, wanted, actual in claims):
            done = ", ".join(f"{n} {w}" for n, _p, w, _a in claims)
            problems.append(
                f"{roadmap}:{number}: row is marked 📋 planned, but package.json "
                f"already has {done}. Mark it ✅ done, or say what is still missing."
            )

    return problems


# ---------------------------------------------------------------------------
# The pinned image must agree with package.json
# ---------------------------------------------------------------------------

PINNED_IMAGE = re.compile(
    r"^\s*TRAPEZ_CLIENT_IMAGE\s*=\s*\S*/trapez-client:(\S+)\s*$", re.MULTILINE
)


def project_version(root: pathlib.Path) -> str | None:
    manifest = root / "frontend" / "package.json"
    if not manifest.is_file():
        return None
    import json
    return json.loads(manifest.read_text(encoding="utf-8")).get("version")


def check_pinned_image(root: pathlib.Path) -> list[str]:
    """Catch the pin in `.env.example` going stale.

    `.env.example` names the published client image, pinned to a version, so
    that an administrator who copies it gets a release rather than a build.
    That is the right default and it carries a duty: the number has to move
    when a release moves it, and nothing about cutting a release forces anyone
    to remember. A pinned version that nobody updates is the same failure this
    whole script exists for — documentation that was true once.

    So the pin is compared against `frontend/package.json`, which the release
    procedure already requires to carry the version being released. The two are
    allowed to disagree for exactly as long as it takes to notice.

    `latest` fails outright. The release workflow never moves it, so an
    administrator who pinned it would be pinned to nothing.
    """
    example = root / ".env.example"
    if not example.is_file():
        return []

    pins = PINNED_IMAGE.findall(example.read_text(encoding="utf-8"))
    if not pins:
        return []

    version = project_version(root)
    problems = []
    for pin in pins:
        if pin == "latest":
            problems.append(
                f"{example}: TRAPEZ_CLIENT_IMAGE is pinned to `latest`, which "
                f"the release workflow never publishes. Pin a version."
            )
        elif version and pin != version:
            problems.append(
                f"{example}: the client image is pinned to {pin}, but "
                f"frontend/package.json says {version}. A release moved one "
                f"and not the other — see the release steps in CONTRIBUTING.md."
            )
    return problems


SETTING_READ = re.compile(r"\$\{([A-Z][A-Z0-9_]*)|\{\$([A-Z][A-Z0-9_]*)")
SETTING_OFFERED = re.compile(r"^#? ?([A-Z][A-Z0-9_]*)=", re.MULTILINE)
JSON_BLOCK = re.compile(r"^\{\n.*?^\}$", re.MULTILINE | re.DOTALL)


def check_templates(root: pathlib.Path) -> list[str]:
    """Catch a setting that the templates an administrator copies leave out.

    A setting that is read but not offered is one nobody knows about, and
    nobody notices either when setting it has no effect. So `.env.example`
    must name every variable the production stack reads, commented out with its
    default where it is rarely changed. JSON has no comments, so the
    `config.json` in the guides spells out every setting at its default.

    That `frontend/public/config.json` is itself complete is checked against
    the code, in `frontend/src/appConfig.test.ts`.
    """
    problems = []
    example = root / ".env.example"
    offered = set(SETTING_OFFERED.findall(example.read_text(encoding="utf-8")))
    for name in ("docker-compose.prod.yml", "deploy/Caddyfile"):
        text = (root / name).read_text(encoding="utf-8")
        read = {a or b for a, b in SETTING_READ.findall(text)}
        if not read:
            problems.append(f"{root / name}: no settings found, so nothing was checked.")
        for setting in sorted(read - offered):
            problems.append(f"{example}: {setting} is read by {name} and missing here.")

    shipped = json.loads((root / "frontend/public/config.json").read_text(encoding="utf-8"))
    del shipped["homeserver"]
    for name in ("doc/admin-configuration.md", "doc/operations/installation.md"):
        found = False
        for block in JSON_BLOCK.findall((root / name).read_text(encoding="utf-8")):
            try:
                given = json.loads(block)
            except json.JSONDecodeError:
                continue
            # The one that sets the address is the whole file; the others on
            # the page show a single setting.
            if "homeserver" not in given:
                continue
            found = True
            del given["homeserver"]
            if given != shipped:
                problems.append(f"{root / name}: the config.json shown differs from "
                                f"frontend/public/config.json in its settings.")
        if not found:
            problems.append(f"{root / name}: no complete config.json found in it.")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--github", action="store_true",
                        help="emit GitHub Actions error annotations")
    args = parser.parse_args()

    root = pathlib.Path(__file__).resolve().parent.parent
    docs = markdown_files(root)

    # A check that examined nothing must not report success. This script found
    # no documents at all for a few hours and said so in a sentence nobody
    # reads, while exiting 0 — so every caller believed it had passed. Whatever
    # breaks the file list next time, it fails here instead.
    if not docs:
        print(f"::error::No documents found under {root}. The check examined "
              f"nothing, which is not the same as passing."
              if args.github else
              f"No documents found under {root}. The check examined nothing, "
              f"which is not the same as passing.", file=sys.stderr)
        return 1

    problems = (check_links(docs) + check_claims(root) + check_roadmap(root)
                + check_pinned_image(root) + check_templates(root))

    for problem in problems:
        if args.github:
            print(f"::error::{problem}")
        print(problem, file=sys.stderr)

    if problems:
        return 1

    print(f"Checked {len(docs)} documents: every internal link resolves, "
          f"nothing unbuilt is described as present, and the roadmap and the "
          f"pinned client image agree with package.json. The templates offer "
          f"every setting.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
