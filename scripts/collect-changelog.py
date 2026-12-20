#!/usr/bin/env python3
"""Fold the fragments in changelog.d/ into the [Unreleased] section of CHANGELOG.md.

During a wave several agents write at once. Each writes its own fragment, so no two
branches ever touch the same file and there is nothing to resolve when they land. This
script is what turns those fragments back into one changelog, on main, after the wave.

It merges headings — four fragments with "### Added" become one "### Added" — and it
never reorders or rewrites what is already in CHANGELOG.md.

    python3 scripts/collect-changelog.py            # fold in and delete the fragments
    python3 scripts/collect-changelog.py --dry-run  # show what it would do
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHANGELOG = ROOT / "CHANGELOG.md"
FRAGMENTS = ROOT / "changelog.d"

# Keep a Changelog's own order, plus the one heading this project adds.
CANONICAL = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security", "Known gaps"]

HEADING = re.compile(r"^### +(.+?)\s*$")
SECTION = re.compile(r"^## +")


def split_sections(body: str) -> dict[str, str]:
    """Split a block of markdown into {heading: text} by its ### headings."""
    sections: dict[str, str] = {}
    current: str | None = None
    buf: list[str] = []
    for line in body.splitlines():
        m = HEADING.match(line)
        if m:
            if current is not None:
                sections[current] = "\n".join(buf).strip("\n")
            current = m.group(1)
            buf = []
        elif current is not None:
            buf.append(line)
        elif line.strip():
            raise SystemExit(
                f"Text before the first '### ' heading: {line.strip()[:60]!r}. "
                "Every entry belongs under a heading."
            )
    if current is not None:
        sections[current] = "\n".join(buf).strip("\n")
    return sections


def order(headings: list[str]) -> list[str]:
    known = [h for h in CANONICAL if h in headings]
    unknown = sorted(h for h in headings if h not in CANONICAL)
    return known + unknown


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="show the result, change nothing")
    args = ap.parse_args()

    if not FRAGMENTS.is_dir():
        print(f"No {FRAGMENTS.relative_to(ROOT)}/ — nothing to fold in.")
        return 0

    files = sorted(p for p in FRAGMENTS.glob("*.md") if p.name != "README.md")
    if not files:
        print("No fragments to fold in.")
        return 0

    text = CHANGELOG.read_text(encoding="utf-8")
    lines = text.splitlines()

    start = next((i for i, l in enumerate(lines) if l.strip().lower().startswith("## [unreleased]")), None)
    if start is None:
        raise SystemExit("CHANGELOG.md has no '## [Unreleased]' section to fold into.")
    end = next((i for i in range(start + 1, len(lines)) if SECTION.match(lines[i])), len(lines))

    merged = split_sections("\n".join(lines[start + 1 : end]))

    for path in files:
        fragment = split_sections(path.read_text(encoding="utf-8"))
        if not fragment:
            raise SystemExit(f"{path.relative_to(ROOT)} has no '### ' heading — nothing to fold in.")
        for heading, body in fragment.items():
            if not body.strip():
                continue
            merged[heading] = f"{merged[heading]}\n\n{body}" if merged.get(heading, "").strip() else body
        print(f"  {path.relative_to(ROOT)}: {', '.join(fragment)}")

    rebuilt = ["## [Unreleased]", ""]
    for heading in order(list(merged)):
        if merged[heading].strip():
            rebuilt += [f"### {heading}", "", merged[heading], ""]

    result = "\n".join(lines[:start] + rebuilt + lines[end:]).rstrip("\n") + "\n"

    if args.dry_run:
        print(f"\n--- {len(files)} fragment(s) would be folded in; CHANGELOG.md unchanged ---")
        return 0

    CHANGELOG.write_text(result, encoding="utf-8")
    for path in files:
        path.unlink()
    print(f"\nFolded {len(files)} fragment(s) into CHANGELOG.md and removed them.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
