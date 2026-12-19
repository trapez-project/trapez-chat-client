#!/usr/bin/env python3
"""Documentation checks, run both in CI and by `just docs-check`.

Two checks:

1. Every internal link in every Markdown file resolves — the file exists, and
   where the link carries a `#fragment`, the target really has that heading.
2. No feature is described in the present tense while the roadmap still lists
   it as planned.

The second is coarse on purpose. It cannot read intent, and it is not meant
to. It catches the one failure that made the rule necessary: a README that
claimed end-to-end encryption, calls and screen sharing while none of the three
existed in the code.

Exits non-zero when something is wrong. Pass --github to emit GitHub Actions
error annotations as well as plain output.
"""

import argparse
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
    skip = {"node_modules", ".git", "dist"}
    return sorted(
        p for p in root.rglob("*.md") if not skip.intersection(p.parts)
    )


def check_links(docs: list[pathlib.Path]) -> list[str]:
    problems = []
    for doc in docs:
        text = doc.read_text(encoding="utf-8")
        for link in re.findall(r"\]\(([^)\s]+)\)", text):
            if link.startswith(("http://", "https://", "mailto:", "#")):
                continue
            path_part, _, frag = link.partition("#")
            if not path_part:
                continue
            target = (doc.parent / path_part).resolve()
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


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--github", action="store_true",
                        help="emit GitHub Actions error annotations")
    args = parser.parse_args()

    root = pathlib.Path(__file__).resolve().parent.parent
    docs = markdown_files(root)

    problems = check_links(docs) + check_claims(root)

    for problem in problems:
        if args.github:
            print(f"::error::{problem}")
        print(problem, file=sys.stderr)

    if problems:
        return 1

    print(f"Checked {len(docs)} documents: every internal link resolves, "
          f"and nothing unbuilt is described as present.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
