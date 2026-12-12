### Opening a PR

Invoked at the end of every other playbook.

Work from a git worktree off trunk, and keep unrelated work out of it. Rebase into small, landable commits. Before commit, review the diff for slop: run `references/no-comments.md` over it and the `unslop` skill (`~/.agents/skills/unslop/SKILL.md`) over the PR prose.

Title: `type(scope): subject`, naming a real symbol when one carries the change. Body: a one-minute briefing under 40 lines with these `##` headings in order, dropping empty ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about), `## Blast Radius` (see `references/blast-radius.md`), `## Verification`.

Stack follow-ups by base branch. Open PRs ready, not draft: `gh pr create` without `--draft`, or `origin pr create --status open` when Origin's CLI is installed and resolves the repository. Opening a PR does not start a babysit.
