---
name: arena
description: Spawn N parallel candidates at the same task, cross-judge against a rubric, pick a base, and graft the strongest parts of the losers.
disable-model-invocation: true
---

# Arena

Spawn N parallel candidates at the same task, pick a base, and graft the strongest parts of the losers into it. Composes cleanly with any task or skill (`mockup`, `pstack`, architecture sketches, implementations).

Track progress across the six phases (Frame, Fan out, Cross-judge, Pick, Graft, Verify) using the todo tool when available.

## Phase A: Frame

Every candidate gets the same prompt, so the prompt is the contract.

1. State the exact artifact each candidate is producing (code diff, design doc, HTML mockup variant, etc.).
2. Derive the rubric: 3–6 concrete, gradeable criteria for what success looks like on *this* task. The picker and judge use the rubric; candidates see only the task.
3. Read `.agents/models.md` if present in the repo root, otherwise `~/.config/dotfiles/agents/models.md`. Pick the runners from the `panel` role for the active harness and profile.
   - Spawn more entries for multiple design directions, or repeat one model when the work is generation-bound rather than judgment-sensitive.
   - On Claude Code, dispatch non-Claude family entries (`gpt-sol`, `gemini-neon`) through `~/.claude/skills/delegate/SKILL.md`.
   - If a model is rejected or unavailable, use the closest valid model of the same family or drop the seat, keep at least two runners, and say so.
4. Give each candidate an isolated output location so concurrent writers never collide:
   - For repo edits: one git worktree per candidate (in OpenCode, `tools.opencode.worktree_create`; otherwise `git worktree add`).
   - For standalone artifacts or mockups: one dedicated directory or file per candidate (e.g., `/tmp/arena-<slug>/candidate-<n>/` or `<mockup-dir>/variant-<word>.html`).

## Phase B: Fan out

Spawn all N candidates in parallel using the harness's native subagent (`general` in OpenCode, `Agent` in Claude Code, native in Codex, or `delegate` for cross-vendor CLI seats).

Every candidate brief includes:
- The first line: `Read ~/.agents/skills/pstack/worker.md before anything else.` (or inline its key rules for headless CLI dispatches that cannot read outside the workspace).
- The goal, the task, paths to shared grounding or any composed skill (for example, `PLAN.md` and `controls.js` when composing with `mockup`), and the candidate's isolated output path.
- An instruction to return the artifact plus a short rationale naming alternatives considered and rejected.

If a candidate drops out or produces no output, proceed with N-1 and note the dropout.

## Phase C: Cross-judge

After Phase B completes, spawn one read-only judge (`explore` or `review` in OpenCode, read-only `Agent` or `delegate` in Claude Code) using the `cross-judge` role from the models file.

- Pick the first entry from a vendor different from the parent session's model. If no cross-vendor model is available on this profile, note that cross-vendor diversity was unavailable and either use the listed judge or skip Phase C.
- Give the judge the rubric and the candidate paths by anonymous label (`candidate-a`, `candidate-b`, ...). Ask it to score each candidate criterion by criterion and recommend a base.

## Phase D: Pick a base

Read every candidate end to end before picking. Score each against the rubric criterion by criterion, not on holistic feel, and compare with the cross-judge's verdict when Phase C ran. Agreement confirms the pick; disagreement signals bias or an ambiguous rubric—read both rationales before deciding.

Pick the base a future maintainer can extend most easily without breaking invariants. When two feel tied, prefer the cleaner boundary or smaller surface.

## Phase E: Graft

Walk each losing candidate once more for what is worth porting into the base—usually one or two concrete ideas per candidate, not most of it. Fold each graft in cleanly so the result stays coherent under one mental model; do not paste mechanically.

If candidates converge on one shape, note the convergence and ship it without grafting. If they wildly diverge, Phase A was under-specified—reframe and re-run rather than averaging the divergence.

## Phase F: Verify

Verify the synthesized artifact on the real target (run its tests, command, or live surface). If verification exposes a flaw the arena missed, re-frame or fold in the missed graft instead of papering over it. Clean up throwaway worktrees when done.

## Outputs

Return the synthesized artifact plus a short synthesis note naming:
- The chosen base and why
- The cross-judge's verdict (or why Phase C was skipped)
- Each graft and its source candidate
- What was rejected and why
- Any convergence or dropouts, and the verification result
