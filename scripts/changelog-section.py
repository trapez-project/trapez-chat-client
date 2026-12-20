#!/usr/bin/env python3
"""Pull one version's section out of CHANGELOG.md.

Used by the release workflow as the body of the GitHub release, so that the
release notes are the sentences somebody wrote for the reader — not a list of
commit titles.

    scripts/changelog-section.py 0.2.0

Exits non-zero when there is no such section, which is the right moment to
notice: a release with no changelog entry is a release nobody can read.
"""

import pathlib
import re
import sys


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: changelog-section.py <version>", file=sys.stderr)
        return 2

    version = sys.argv[1].lstrip("v")
    changelog = pathlib.Path(__file__).resolve().parent.parent / "CHANGELOG.md"
    text = changelog.read_text(encoding="utf-8")

    # Headings look like `## [0.2.0] — 2026-12-24` or `## [Unreleased]`.
    headings = list(re.finditer(r"^## \[([^\]]+)\].*$", text, re.MULTILINE))

    for index, heading in enumerate(headings):
        if heading.group(1) != version:
            continue
        start = heading.end()
        end = headings[index + 1].start() if index + 1 < len(headings) else len(text)
        body = text[start:end].strip()
        if not body:
            print(f"CHANGELOG.md has a [{version}] heading but nothing under it.",
                  file=sys.stderr)
            return 1
        print(body)
        return 0

    found = ", ".join(h.group(1) for h in headings[:5])
    print(f"CHANGELOG.md has no [{version}] section. It has: {found}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
