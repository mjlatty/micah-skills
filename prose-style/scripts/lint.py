#!/usr/bin/env python3
"""Flag the mechanical prose problems the prose-style skill names.

Usage: lint.py [FILE ...]    reads stdin when no files are given

Skips YAML frontmatter, fenced code blocks, inline code, URLs, and text inside
double quotes, so a style guide can quote the phrases it bans. Every hit is a
prompt to reread the sentence, not an order to change it. Exits 1 on any hit.
"""
from __future__ import annotations

import re
import sys
from dataclasses import dataclass

APOS = "['’]"

# (rule, pattern, hint). Checked in order; a later match overlapping an earlier
# one on the same line is dropped, so "due to the fact that" reports once.
# Multi-word patterns come before single words so "it's not just X, it's Y"
# reports as a contrast rather than as the hedge "just".
RULES: list[tuple[str, str, str]] = [
    ("wordy", r"\bdue to the fact that\b", 'use "because"'),
    ("wordy", r"\bin order to\b", 'use "to"'),
    ("wordy", r"\bat this point in time\b", 'use "now"'),
    ("wordy", r"\b(?:is|are|was|were) able to\b", 'use "can"/"could"'),
    ("wordy", r"\bin the event that\b", 'use "if"'),
    ("wordy", r"\bprior to\b", 'use "before"'),
    ("wordy", r"\bwith (?:regard|respect) to\b", 'use "about"'),
    ("wordy", r"\bfor the purpose of\b", 'use "to" or "for"'),
    ("wordy", r"\ba (?:large |small )?number of\b", 'use "some", "many", or the number'),
    ("wordy", r"\bwhether or not\b", 'use "whether"'),
    ("wordy", r"\bin terms of\b", "name the actual relation"),
    ("wordy", r"\bthe fact that\b", "rewrite around the fact itself"),
    ("wordy", r"\butiliz(?:e|es|ed|ing|ation)\b", 'use "use"'),
    ("contrast", rf"\b(?:it|this|that)(?:{APOS}?s not| is not| was not| isn{APOS}t| wasn{APOS}t)"
     rf" (?:just |only |merely |about |really )?[^.!?\n]{{1,60}}?[,;:—–]\s*"
     rf"(?:but\b|(?:it|this|that)(?:{APOS}?s| is| was)\b)",
     "state the positive claim directly"),
    ("contrast", r"\bnot (?:just|only|merely) [^.!?\n]{1,60}?,? but\b", "state the claim directly"),
    ("hedge", r"\b(?:might|may|could) (?:potentially|possibly)\b", "pick one hedge"),
    ("hedge", r"\b(?:basically|essentially|actually|simply|really|very|quite|just)\b",
     "cut unless it changes the meaning"),
    ("stock", r"\b(?:robust|seamless(?:ly)?|leverag(?:e|es|ed|ing)|delv(?:e|es|ing)|cutting-edge"
     r"|game-chang\w*|streamlin\w*|comprehensive|crucial|powerful|tapestry|testament)\b",
     "name the specific property, or cut"),
    ("signpost", rf"\b(?:let{APOS}?s dive in|dive into|deep dive|here{APOS}?s the thing"
     rf"|(?:it{APOS}?s|it is) (?:worth noting|important to note)(?: that)?)\b", "start with the point"),
    ("recap", r"\b(?:in conclusion|in summary|to summarize|great question|i hope this helps"
     r"|let me know if)\b", "cut the opener or closer"),
    ("zombie", r"\bthe (\w{3,}(?:tion|ment))s? of\b", "use the verb"),
]

# Concrete -ment nouns that aren't hiding a verb.
ZOMBIE_EXEMPT = {
    "comment", "document", "element", "moment", "environment", "argument", "department",
    "segment", "payment", "apartment", "fragment", "attachment", "statement", "equipment",
    "government", "instrument", "garment", "sentiment", "experiment", "increment",
}

COMPILED = [(rule, re.compile(pattern, re.IGNORECASE), hint) for rule, pattern, hint in RULES]

# Replaced with spaces before matching so columns stay accurate.
MASKS = [
    re.compile(r"`[^`\n]*`"),
    re.compile(r"https?://\S+"),
    re.compile(r'"[^"\n]*"'),
    re.compile("“[^”\n]*”"),
]

EM_DASH = "—"
BLOCK_START = re.compile(r"^\s*(?:[-*+]\s|\d+[.)]\s|#|\|)")


@dataclass
class Hit:
    line: int
    col: int
    rule: str
    text: str
    hint: str


def mask(line: str) -> str:
    for pattern in MASKS:
        line = pattern.sub(lambda m: " " * len(m.group()), line)
    return line


def prose_lines(text: str):
    """Yield (line number, masked line), skipping frontmatter and fenced code."""
    lines = text.splitlines()
    start = 0
    if lines and lines[0].strip() == "---":
        for i in range(1, len(lines)):
            if lines[i].strip() == "---":
                start = i + 1
                break
    fence = None
    for i in range(start, len(lines)):
        stripped = lines[i].lstrip()
        if fence:
            if stripped.startswith(fence):
                fence = None
            continue
        if stripped.startswith(("```", "~~~")):
            fence = stripped[:3]
            continue
        yield i + 1, mask(lines[i])


def lint_text(text: str) -> list[Hit]:
    hits: list[Hit] = []
    dashes_in_block: list[int] = []

    def close_block():
        # One em dash per paragraph is fine; flag the extras.
        for lineno in dashes_in_block[1:]:
            hits.append(Hit(lineno, 0, "em-dash", EM_DASH, "more than one em dash in this paragraph"))
        dashes_in_block.clear()

    for lineno, line in prose_lines(text):
        if not line.strip() or BLOCK_START.match(line):
            close_block()
        dashes_in_block.extend([lineno] * line.count(EM_DASH))

        taken: list[tuple[int, int]] = []
        for rule, pattern, hint in COMPILED:
            for m in pattern.finditer(line):
                if rule == "zombie" and m.group(1).lower() in ZOMBIE_EXEMPT:
                    continue
                if any(m.start() < end and start < m.end() for start, end in taken):
                    continue
                taken.append((m.start(), m.end()))
                hits.append(Hit(lineno, m.start() + 1, rule, m.group(), hint))
    close_block()
    hits.sort(key=lambda h: (h.line, h.col))
    return hits


def main(argv: list[str]) -> int:
    sources = [(path, open(path, encoding="utf-8").read()) for path in argv] or [("<stdin>", sys.stdin.read())]
    total = 0
    for path, text in sources:
        for hit in lint_text(text):
            where = f"{path}:{hit.line}" + (f":{hit.col}" if hit.col else "")
            print(f'{where}: {hit.rule}: "{hit.text}" -> {hit.hint}')
            total += 1
    if total:
        print(f"{total} hit{'s' if total != 1 else ''}. Each is a prompt to reread, not an order to change.")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
