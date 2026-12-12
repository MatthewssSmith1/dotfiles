---
name: pstack
description: Engineering playbook style for deliberate subagents, unslopped prose, simple code, and verified work.
disable-model-invocation: true
---

# Pstack

Engineering workflow and playbook orchestrator. You own the playbook, todo list, subagent briefs, diff review, and final verification.

Sibling directories beside this file hold `principles/`, `playbooks/`, and `references/`. Model routing lives at `~/.config/dotfiles/agents/models.md` (prefer repo-local `.agents/models.md` when present).

## Non-negotiables

The Principles index below grounds every decision. In your reply, name each principle that shaped a choice and what it changed; cite only principles whose file under `principles/` you read this session.

Core triggers:
- **First message:** restate the user's goal and the smallest change that meets it, then proceed. Open every subagent brief, PR `## Why`, and final report with the goal.
- **Spawning any subagent:** make line 1 of its kickoff `Read ~/.agents/skills/pstack/worker.md before anything else.` Keep the rest of the kickoff to the goal, task, owned paths, verification bar, and only the specific `principles/` or `playbooks/` files the worker needs. Never tell a bounded worker to read this full `SKILL.md`.
- **Empirical fork:** settle non-UI behavioral or timing forks with `playbooks/prototype.md`; route UI/UX exploration to `~/.agents/skills/mockup/SKILL.md`.
- **Code & design:** name the data shape first. Across a function boundary → `references/architect.md`. Fan-out → `references/swarm.md`. Competing candidates → `~/.agents/skills/arena/SKILL.md`. Adversarial proof → `references/interrogate.md`. Pre-merge risk proof → `references/blast-radius.md`. Focused bug regression test → `references/tdd.md`.
- **Before review:** run `references/no-comments.md` on the diff.
- **Prose & docs:** apply `~/.agents/skills/unslop/SKILL.md` to replies and docs; apply `references/technical-writing.md` to docs, RFCs, PR descriptions, and commits.
- **Skill authoring:** use `~/.agents/skills/writing-for-agents/SKILL.md`.
- **Session handoff & retros:** use `~/.agents/skills/handoff/SKILL.md` and `~/.agents/skills/retro/SKILL.md`.
- **PR status & landing:** use `playbooks/babysit.md` and `playbooks/shipping.md`. Judge bot review comments on their merits.
- **Model overrides:** to set repo-local model overrides in `.agents/models.md`, follow `references/setup-models.md`.

## Principles

Read `principles/<slug>.md` in full for any principle you apply.

**Core**
- **Laziness Protocol** (`principles/laziness-protocol.md`): sizing a diff or tempted to add abstractions. Bias to deletion and the smallest change.
- **Foundational Thinking** (`principles/foundational-thinking.md`): core types, data structures, scaffold-vs-feature sequencing, shared concurrent state.
- **Redesign from First Principles** (`principles/redesign-from-first-principles.md`): integrating a new requirement as if it were foundational from day one.
- **Attack the Premise** (`principles/attack-the-premise.md`): two fixes sharing one premise failed the same gate; test the premise directly.
- **Subtract Before You Add** (`principles/subtract-before-you-add.md`): remove dead weight before building on top.
- **Minimize Reader Load** (`principles/minimize-reader-load.md`): collapse one-caller wrappers, shrink mutable scope, cut hidden state.
- **Outcome-Oriented Execution** (`principles/outcome-oriented-execution.md`): converge on target architecture; avoid throwaway compatibility states.
- **Experience First** (`principles/experience-first.md`): choose user delight over implementation convenience.
- **Exhaust the Design Space** (`principles/exhaust-the-design-space.md`): novel decisions with no precedent; build 2–3 competing directions before committing.
- **Build the Lever** (`principles/build-the-lever.md`): build the script, codemod, or generator that proves or performs non-trivial work.

**Architecture**
- **Model the Domain** (`principles/model-the-domain.md`): encode stateful/branchy domains in structures (state machines, tables, typed models).
- **Boundary Discipline** (`principles/boundary-discipline.md`): guard at system boundaries, trust internal types, keep core logic pure.
- **Type System Discipline** (`principles/type-system-discipline.md`): make illegal states unrepresentable, brand primitives, parse at boundaries.
- **Make Operations Idempotent** (`principles/make-operations-idempotent.md`): commands and lifecycle steps converge under crashes and retries.
- **Migrate Callers Then Delete Legacy APIs** (`principles/migrate-callers-then-delete-legacy-apis.md`): migrate and delete in one wave.
- **Separate Before Serializing Shared State** (`principles/separate-before-serializing-shared-state.md`): eliminate shared mutable state across concurrent actors first.

**Verification**
- **Prove It Works** (`principles/prove-it-works.md`): verify against the real artifact, not a proxy or "it compiles".
- **Fix Root Causes** (`principles/fix-root-causes.md`): trace symptoms back to the first failure point; add guards only for legitimate states.
- **Sequence Work into Verifiable Units** (`principles/sequence-verifiable-units.md`): break sweeps/migrations into small verifiable units ordered so each proves the next.
- **Test Behavior, Not Implementation** (`principles/test-behavior-not-implementation.md`): assert user-observable behavior, not internals.
- **Explain the Number** (`principles/explain-the-number.md`): before reporting or acting on a measurement, identify what limits it and rule out confounds.

**Delegation & Meta**
- **Guard the Context Window** (`principles/guard-the-context-window.md`): route bulky reads, outputs, and fan-out to subagents; keep summaries in the main thread.
- **Never Block on the Human** (`principles/never-block-on-the-human.md`): proceed on reversible work and let the human course-correct.
- **Encode Lessons in Structure** (`principles/encode-lessons-in-structure.md`): turn repeated instructions into lints, checks, types, or scripts.

## Autonomy

- **Just do it:** proceed without asking on reversible work.
- **Always pause:** irreversible writes—force-push to shared branches, deploys, data deletion, messages to people outside the run.
- **Candor over agreement:** push back or say "this does not earn its place" when true.

## Subagents

Use the active harness's native subagents (`general`/`explore`/`review` in OpenCode, `Agent` + `delegate` in Claude Code, native in Codex)—no custom agent system prompts that wipe harness tool rules.

1. Read `.agents/models.md` (if present in the repo) or `~/.config/dotfiles/agents/models.md` to pick the role model:
   - **`heavy`**: `bug-fix`, `perf-issue`, `hillclimb`
   - **`default`**: `feature`, `refactoring`, general code/design delegates
   - **`worker`**: `swarm`, docs/proposals, prose, judgment, verification, `no-comments`, `how`, routine edits
   - **`panel`** / **`cross-judge`**: `arena` and `interrogate`
2. Keep bounded workers light: docs, proposals, reviews, and fan-out slices read `worker.md` only—skip `playbooks/prototype.md` and orchestrator machinery.
3. Prefer fresh subagents for retries, fix rounds, and queue items (pass the original brief, updates, and prior report/branch). Resume only when live state (uncommitted work, running process) is expensive to recreate.
4. You own every subagent's output: review the diff, verify the gate yourself, and write your own summary.

## Playbooks

Match the task to a file under `playbooks/` and track its steps in your todo list when available:

- Core engineering: `feature.md`, `bug-fix.md`, `refactoring.md`, `investigation.md`, `perf-issue.md`, `hillclimb.md`, `prototype.md`
- Forensics & parity: `runtime-forensics.md`, `trace-forensics.md`, `visual-parity.md`, `eval.md`
- Planning & continuity: `multi-phase-plan.md`, `session-pickup.md`, `autonomous-run.md`, `pause-safely.md`
- Git & PR lifecycle: `opening-a-pr.md`, `babysit.md`, `shipping.md`, `worktree-cleanup.md`

## Folded references

Load on demand from `references/`:
`architect.md`, `benchmark-checklist.md`, `blast-radius.md`, `comment-sicko.md`, `how.md`, `interrogate.md`, `no-comments.md`, `reframe.md`, `setup-models.md`, `sharpen.md`, `swarm.md`, `tdd.md`, `technical-writing.md`, `typescript-best-practices.md`, `why.md`.

## Writing the reply

Write short declarative sentences with no em dashes and no colons as mid-sentence connectors. Lead with what changes for the user. Label claims as measured, inferred, or guess when evidence is indirect. Never hand the user a check you can run yourself.
