# Interrogate

Adversaries try to break a change or a design. A finding survives only when a run proves it. Report the findings. Do not apply fixes.

## Frame

The scope is what the user names. Otherwise it is the branch diff from its merge base with the base branch, through the working tree. Restate the intent in your own words, from the user's message, the commits, and the PR description. Ask the user when the intent is unclear.

## Fan out

Reuse the seat-picking, worktree, and fan-out mechanics of `~/.agents/skills/arena/SKILL.md`, with these changes:

- Seats come from the `panel` role in `~/.config/dotfiles/agents/models.md` (a repo `.agents/models.md` overrides it). Spawn each as a native subagent. On Claude Code, non-Claude seats dispatch through the `delegate` skill.
- Give each adversary its own worktree, and copy the scope's uncommitted changes into it.
- In place of the arena task and rubric, give each adversary the scope, the intent, and this brief:

> Break this change. Prove each finding with a run against the real code, such as a failing test, a repro script, or command output that shows the wrong behavior. For a design or plan, run a prototype or probe the current tree. Keep repros in your own worktree. Report each finding with a title, the exact command, the output it printed, and the output the intent requires. Leave out anything you did not run. That covers style, naming, structure, and risks that need a future change to matter. No findings is a valid result.

## Verify

Verify each finding by rerunning its command yourself. Keep a finding when the output shows the failure and the failure breaks the intent. Drop the rest. Merge findings that share a root cause.

Skip arena's cross-judging, base pick, and graft. Adversaries find different failures, so the verdict keeps every verified finding, not one adversary's list. There is no winner.

## Output

- **Intent**: the restatement.
- **Findings**: for each verified finding, the command, its output, how it breaks the intent, and the adversaries that found it. Say "no verified findings" when none survive.
- **Dropped**: for each adversary, the count of dropped findings and why.
