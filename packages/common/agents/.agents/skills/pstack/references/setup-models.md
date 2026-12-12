# Setup models

Create or update a repo-local `.agents/models.md` that overrides roles from the global baseline for this repo only. Never edit dotfiles.

## Steps

1. Read the baseline `~/.config/dotfiles/agents/models.md`. If it is missing, stop and say so. Read the repo's existing `.agents/models.md` if present.
2. Show the user each role with its baseline value and any current override. Ask which roles to override for this repo and to what model and effort. Unmentioned roles keep the baseline.
3. Validate every chosen model against what the active harness exposes:
   - OpenCode: the models listed by the harness model search or `opencode models`.
   - Claude Code: aliases the `Agent` tool accepts. Non-Claude seats must resolve through the `delegate` skill.
   - Codex: models its profiles or `codex` CLI accept.
   Reject unknown models and ask again. Never guess a substitute silently.
4. Write `.agents/models.md` at the repo root with only the overridden roles, in the baseline's line format, plus a one-line header naming the baseline it overrides. If no roles differ from the baseline, delete the file instead of writing an empty override.
5. Show the final diff of `.agents/models.md`. Do not commit unless asked.
