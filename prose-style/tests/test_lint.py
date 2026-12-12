from __future__ import annotations

import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "lint.py"
sys.path.insert(0, str(SCRIPT.parent))

import lint  # noqa: E402


def rules(text: str) -> list[str]:
    return [hit.rule for hit in lint.lint_text(text)]


def matched(text: str) -> list[str]:
    return [hit.text for hit in lint.lint_text(text)]


class RuleTests(unittest.TestCase):
    def test_wordy_phrases(self):
        self.assertEqual(matched("We did it in order to ship."), ["in order to"])
        self.assertEqual(rules("Utilization of the pool is high."), ["wordy"])

    def test_longest_phrase_reports_once(self):
        self.assertEqual(matched("It failed due to the fact that the disk was full."),
                         ["due to the fact that"])

    def test_hedges(self):
        self.assertEqual(matched("This is very slow and might potentially break."),
                         ["very", "might potentially"])

    def test_hedge_matches_whole_words_only(self):
        self.assertEqual(rules("Adjust the justified, verynice value."), [])

    def test_contrast_beats_hedge_inside_it(self):
        self.assertEqual(rules("It's not just a cache, it's a database."), ["contrast"])
        self.assertEqual(rules("It wasn't really the code — it was the environment."), ["contrast"])
        self.assertEqual(rules("This isn't about speed: it is about cost."), ["contrast"])
        self.assertEqual(rules("We support not only Postgres but MySQL."), ["contrast"])

    def test_plain_negative_is_not_a_contrast(self):
        self.assertEqual(rules("It's not obvious which one to pick."), [])
        self.assertEqual(rules("It doesn't block the main thread."), [])

    def test_stock_signpost_and_recap(self):
        self.assertEqual(rules("We leverage a robust queue."), ["stock", "stock"])
        self.assertEqual(rules("Let's dive in. It's worth noting that X holds."), ["signpost", "signpost"])
        self.assertEqual(rules("Great question. In summary, yes."), ["recap", "recap"])

    def test_zombie_nouns_with_exemptions(self):
        self.assertEqual(matched("The implementation of caching helped."), ["The implementation of"])
        self.assertEqual(rules("The comment of the reviewer and the environment of the box."), [])


class EmDashTests(unittest.TestCase):
    def test_one_per_paragraph_is_allowed(self):
        self.assertEqual(rules("One aside — fine.\n\nAnother aside — also fine."), [])

    def test_extras_in_one_paragraph_are_flagged(self):
        hits = lint.lint_text("First — second — third.\nStill the same paragraph — yes.")
        self.assertEqual([(h.rule, h.line) for h in hits], [("em-dash", 1), ("em-dash", 2)])

    def test_list_items_are_separate_blocks(self):
        self.assertEqual(rules("- one — a\n- two — b\n- three — c"), [])


class MaskingTests(unittest.TestCase):
    def test_skips_quoted_code_and_urls(self):
        text = 'Never write "in order to". Run `utilize()` at https://x.dev/in-order-to/very.'
        self.assertEqual(rules(text), [])

    def test_skips_curly_quotes(self):
        self.assertEqual(rules("Avoid “very” and “just”."), [])

    def test_skips_frontmatter_and_fences(self):
        text = "---\ndescription: very robust\n---\n\n```\nin order to\n```\n\nClean prose."
        self.assertEqual(rules(text), [])

    def test_columns_survive_masking(self):
        hit = lint.lint_text('Say "x" then very.')[0]
        self.assertEqual((hit.col, hit.text), (14, "very"))


class CliTests(unittest.TestCase):
    def run_cli(self, *args: str, stdin: str = "") -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(SCRIPT), *args], input=stdin,
                              capture_output=True, text=True)

    def test_clean_stdin_exits_zero(self):
        result = self.run_cli(stdin="The cache was stale.\n")
        self.assertEqual((result.returncode, result.stdout), (0, ""))

    def test_hits_exit_one_with_location(self):
        result = self.run_cli(stdin="Ok.\nWe did it in order to ship.\n")
        self.assertEqual(result.returncode, 1)
        self.assertIn('<stdin>:2:11: wordy: "in order to"', result.stdout)
        self.assertIn("1 hit.", result.stdout)

    def test_skill_files_pass_their_own_lint(self):
        result = self.run_cli(str(ROOT / "SKILL.md"))
        self.assertEqual(result.returncode, 0, result.stdout)

    def test_worked_example_after_text_is_clean(self):
        example = (ROOT / "references" / "example.md").read_text(encoding="utf-8")
        after = example.split("## After", 1)[1].split("## What changed", 1)[0]
        prose = "\n".join(line.lstrip("> ") for line in after.splitlines())
        self.assertEqual(rules(prose), [])


if __name__ == "__main__":
    unittest.main()
