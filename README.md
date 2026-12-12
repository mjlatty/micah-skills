# micah-skills

Agent skills, kept in one place and installed into whichever harnesses are on the machine.

| Skill | What it's for |
|---|---|
| `brief-me` | Briefing on a PR before you review it, even in an unfamiliar area: a primer on the area, an architecture diagram, a worked example, ranked danger zones, convention drift, and where to spend review time |
| `copywriting` | Marketing and landing-page copy that sells one idea to one audience |
| `icp-definition` | Ranked, evidence-based customer profiles, written to the project as an `icps/` folder |
| `linked-prs` | Remembers the PRs a workspace opened, so a request about "the linked PRs" reaches every one of them, not just the checked-out branch's PR |
| `monetization-strategy` | Ranked revenue paths with unit economics, scoped to a solo founder's constraints |
| `ploi-script` | Root-level server changes as guarded, idempotent scripts you paste into Ploi, with every edit dry-run against the live file first |
| `post-deploy-checklist` | Captures manual post-deploy steps into a durable file that `pr-description` renders into the PR body |
| `pr-description` | Skimmable PR bodies covering why the change exists, the business context and concepts behind it, its tradeoffs, and its risks |
| `product-changelog` | User-facing feature announcements from a branch |
| `prose-style` | Editing pass that tightens prose and strips AI tells, with a linter for the mechanical ones |
| `reclaim-disk-space` | Traces a full disk or "out of application memory" to its real cause, then clears only what regenerates |
| `reddit-research` | Pulls real Reddit discussion via archive APIs, since direct scraping is blocked |
| `run-laravel-valet` | Cold-starts a Laravel app over HTTPS locally and verifies it serves real pages |
| `seo-improvement` | Audits a site for rank, clickthrough, and engagement, and applies the low-risk fixes |
| `skill-scout` | Records or audits friction, skill failures, and token waste, then harvests evidence into fixes |
| `teach-me` | Teaches one concept from your own repo's good and bad examples, quizzes you, checks version-specific facts, and logs what you've learned |
| `technical-blog` | Technical posts written from the conversation that produced the work |
| `variant-lab` | Five whole, ranked alternatives per round, compared against what exists today: pages on a local lab page, engineering approaches as working code through one shared test, or product decisions as side-by-side write-ups. On a lab page you can click any part of any variant and leave a comment, which the agent reads before ranking the next round. Rounds converge on your picks, and a taste log kept across projects shapes future labs |

`icp-definition` is the hub: it writes an `icps/` folder into a project, and `copywriting`,
`seo-improvement`, `monetization-strategy`, `product-changelog`, and `technical-blog` read it for
audience, queries, pricing anchors, and vocabulary instead of guessing. Each degrades gracefully when
the folder isn't there.

`skill-scout` is the only hook-driven skill. See its [hook setup](skill-scout/references/setup.md) to
collect evidence as it appears.

## Install

```sh
./install.sh                 # every skill into every detected harness
./install.sh brief-me        # just one
./install.sh --status        # what's installed where
./install.sh --uninstall     # remove what this repo owns
```

Useful flags: `--target=claude,codex`, `--copy`, `--dry-run`, `--force`, `--here`.

Skills are **symlinked** by default, so editing a `SKILL.md` here takes effect immediately in
every harness — no reinstall step, no drift between copies.

### Links that don't rot

A symlink dies with the directory it points at, and worktree checkouts are disposable — a Conductor
workspace is deleted the moment you close it, taking every skill linked from it. So the script links
from the **main checkout**, no matter which worktree you run it from, and says which one it picked.
Pass `--here` when you deliberately want a work-in-progress skill live in every harness; re-run
without it once the branch merges.

It also repairs on re-run rather than complaining. A link that dangles, or points into another
checkout of this repo, is recognized as this repo's and repointed without `--force`; leftover links
for skills that no longer exist here are pruned. Only an *edited* copy or a genuinely foreign entry
is left alone — those might be someone else's work.

## How this works

Claude Code and Codex converged on the same on-disk format: one directory per skill, containing a
`SKILL.md` whose YAML frontmatter carries `name` and `description`. The harness loads every
description up front and the model decides when a skill applies, so the description is the trigger —
write it as "use when…", covering the phrasings someone would actually type.

Only the install root differs:

| Harness | Root | Override |
|---|---|---|
| Claude Code | `~/.claude/skills/` | `$CLAUDE_CONFIG_DIR` |
| Codex | `~/.codex/skills/` | `$CODEX_HOME` |

That's the whole portability story — a skill is just a Markdown file in a directory, so the same
directory serves both. Nothing here is Claude- or Codex-specific.

`install.sh` treats this repo as the source of truth and refuses to clobber anything it doesn't own:
a target that has been edited away from the repo version, or a symlink pointing somewhere else, is
reported and skipped unless you pass `--force`. Skills in a harness that aren't in this repo are
never touched.

### Verified behavior

Claude Code follows symlinked skill directories — verified by installing one and watching it get
picked up.

Codex support for *symlinked* directories is **unverified**: `codex exec` requires `OPENAI_API_KEY`
even when a ChatGPT credential is present, so the loader couldn't be exercised here. Worth knowing
that OpenAI's own `skill-installer` copies (`shutil.copytree`) rather than links. If Codex doesn't
list a skill after install, fall back to copies:

```sh
./install.sh --target=codex --copy --force
```

Copies don't track edits, so re-run that after changing a skill.

## Backing up what skills learn

Some skills learn as they're used, and keep what they learn outside every repo so it's shared by
every harness and survives deleted worktrees:

| Skill | Data | Local path |
|---|---|---|
| `variant-lab` | Taste log: what your picks showed | `~/.local/share/variant-lab/` |
| `teach-me` | Learning log: what you've shown you know | `~/.local/share/teach-me/` |
| `skill-scout` | Friction notebook | `~/.claude/skill-ideas.md` (+ archive) |

`bin/skill-data` copies them onto this repo's `skill-data` branch, so they survive the machine too:

```sh
bin/skill-data status            # what exists, and whether a push is due
bin/skill-data sync              # commit what changed; push if the last push is a week old
bin/skill-data push              # commit and push now
bin/skill-data restore           # on a new machine: write back every file that's missing
bin/skill-data show              # print exactly what would be committed
```

Each skill calls it when it writes (`scripts/backup.sh` in the skill), and `skill-scout`'s
SessionStart hook runs `sync` in the background, so commits happen as data changes and pushes happen
about weekly. Snapshots are built with git plumbing on their own branch, so no checkout, index or
current branch is touched, and `master` holds only the skills.

**This repo is public, and so is the branch.** Every snapshot is scrubbed on the way in: the home
directory becomes `~`, and emails and secret-shaped strings are redacted. Project names, paths under
`~`, and your own notes go in as written. The local files are never modified. Run
`bin/skill-data show` to see exactly what would be published.

To add a skill's data, add it to `sources()` in `bin/skill-data` and give the skill a
`scripts/backup.sh` like `variant-lab`'s.

## Adding a skill

Create `<skill-name>/SKILL.md` with `name` and `description` frontmatter, then run `./install.sh`.
Discovery is automatic — any top-level directory containing a `SKILL.md` is treated as a skill.
Supporting files (`references/`, `scripts/`) can live alongside it and are linked with the rest.
