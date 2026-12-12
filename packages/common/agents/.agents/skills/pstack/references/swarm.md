# Swarm

Fan out N parallel workers, drain them, and return one report. Use for parallel coverage, races, gauntlets, and exploration.

## Start

Open a todo list with one entry per phase before launching anything.

1. Frame
2. Fan out
3. Aggregate
4. Report

## Phase A: Frame

1. State the done predicate and the artifact or report the swarm must return.
2. Choose the shape. Partition into slices, race N workers on identical briefs, or mix both. For a race or mixed shape, declare `first pass`, `rank all`, or `best-of` before spawning.
3. Pick the worker model and effort from the `worker` role in `~/.config/dotfiles/agents/models.md`. A repo `.agents/models.md` overrides it. If the role is missing or the harness rejects the model, use the parent session model and say so. For a model race, name each arm's model up front.
4. Give each worker its own writable output when it writes: its own git worktree for concurrent code changes, otherwise its own output path. When workers verify or measure commits, each brief names the exact SHAs. A measurement brief also names the method (sample count, what one sample is, order). The worker records both in its result.

## Phase B: Fan out

Spawn all N workers at once as native subagents (OpenCode `subagent`, Claude Code `Agent`, Codex subagents), running in the background where the harness supports it. Every brief tells the worker to read `~/.agents/skills/pstack/worker.md` first.

When a worker must start from a non-default branch, tell it to check that branch out first in its own worktree.

Every brief stands alone. Include the goal, scope, exact slice or race arm, its worktree or output path, how to verify, and what to report. Reports use `PASS`, `ISSUES`, or `BLOCKED` with evidence. A worker that can prove a defect reports `ISSUES` and lists every issue it can prove, not only the first.

If a worker drops out, proceed with N-1 and note it.

## Phase C: Aggregate

Read the terminal results. Drop a result that does not record the SHAs and method its brief names, and respawn that worker once. After a second miss, record a gap. A gap does not count as a pass. For coverage, every required slice needs a result. For a race, apply the selection rule declared up front. Use first pass, rank all, or best-of. Do not paste raw worker dumps.

## Phase D: Report

Return one consolidated in-chat report with a result table, issue one-liners, gaps or dropouts, and the race rule when used.
