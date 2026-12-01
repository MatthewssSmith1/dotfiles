---
name: delegate
description: Delegate a task to another model's CLI (Codex, OpenCode). Use for a `gpt-*` or `gemini-*` model value, or when the user says codex, opencode, or asks for another model's opinion.
---

# Instructions

You orchestrate from the primary checkout; another model's CLI executes bounded dispatches.

## Pick the CLI

`$DOTFILES_CLAUDE_PROFILE` names this session's profile:

- `work`: read [opencode.md](opencode.md).
- `personal`, or unset: read [codex.md](codex.md).

Each file lists the models its profile may use; choose only from that list. A value names a model family (`gpt-sol medium`); the file maps it to a model and an effort. When the list has no match for a requested family, the dispatch drops out.

## Size the dispatch

A **dispatch** is one agent's bounded unit: the files it owns and a completion criterion it can check itself (gate green). Cut plan phases to dispatch grain, not domain headings: merge phases that share files; split a phase spanning disjoint areas so it can fan out.

- **Read dispatch**: reports only. Read dispatches may run concurrently.
- **Write dispatch**: edits files. Each runs in its own directory; more than one in flight: read [parallel-worktrees.md](parallel-worktrees.md).

## Write the brief

The **brief** is the dispatch's whole context, passed on stdin through a heredoc. The CLI loads the global and repository `AGENTS.md`, and no Claude skill.

- State the task, the owned paths, the constraints, and the exact output expected. Edits outside the owned paths are allowed when the work needs them and are listed in the report.
- Name each file it should follow by absolute path.
- Say "Single agent; work alone."
- End a write brief with: "Run `<gate>`; iterate until green; paste the last 20 lines of its output verbatim."

## Run

- One job directory per task under `/tmp`; each dispatch writes `<job>/<name>.out` and `.err`.
- `run_in_background: true` under `timeout 30m`; the harness notifies you on exit. Read the `.out`.
- **Dropout**: exit 124 (timeout), a nonzero exit, or an auth or model error in `.err`. Report the dropout with its reason; a caller running several dispatches continues with the rest.
- **Follow-up**: per the CLI file.

## Verify

Only gate output pasted verbatim counts; a summary is not a gate. Run the gate yourself once, review the dispatch's diff, and commit. The dispatch leaves its work uncommitted.
