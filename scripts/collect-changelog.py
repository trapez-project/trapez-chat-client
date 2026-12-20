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


def split_sections(body: str, *, strict: bool = True) -> tuple[str, dict[str, str]]:
    """Split a block of markdown into (preamble, {heading: text}) by its ### headings.

    `strict` is for fragments, where an entry written above the first heading is a
    mistake and saying so is more use than guessing which heading was meant.

    The [Unreleased] section of CHANGELOG.md is read with `strict=False`, because a
    release leaves a placeholder line there — "Nothing yet." — and a placeholder is
    not an entry that went astray. It is returned rather than dropped quietly, so
    that the caller can say what became of it.
    """
    preamble: list[str] = []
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
            if strict:
                raise SystemExit(
                    f"Text before the first '### ' heading: {line.strip()[:60]!r}. "
                    "Every entry belongs under a heading."
                )
            preamble.append(line)
    if current is not None:
        sections[current] = "\n".join(buf).strip("\n")
    return "\n".join(preamble).strip("\n"), sections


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

    block = lines[start + 1 : end]

    # A horizontal rule before the next version belongs to the document's layout, not
    # to the entries. Held back here so that it is neither read as a stray line of
    # text nor lost when the section is rebuilt — it was both, on the first attempt.
    suffix: list[str] = []
    while block and not block[-1].strip():
        suffix.insert(0, block.pop())
    if block and block[-1].strip() == "---":
        suffix.insert(0, block.pop())
        while block and not block[-1].strip():
            suffix.insert(0, block.pop())

    preamble, merged = split_sections("\n".join(block), strict=False)
    if preamble:
        # Whatever stood under [Unreleased] without a heading is about to stop being
        # true — the usual case is the "Nothing yet." a release cut leaves behind, and
        # there are about to be entries. It goes, and it goes visibly.
        print(f"  dropping the headingless text under [Unreleased]: {preamble.strip()[:60]!r}")

    for path in files:
        _, fragment = split_sections(path.read_text(encoding="utf-8"))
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

    # The rebuilt section already ends in a blank line; do not add a second one.
    while suffix and not suffix[0].strip():
        suffix.pop(0)

    result = "\n".join(lines[:start] + rebuilt + suffix + lines[end:]).rstrip("\n") + "\n"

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
