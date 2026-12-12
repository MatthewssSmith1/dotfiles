### Bug fix

**You own this task. Plan, review, verify.** Delegate investigation and the fix to subagents, stay in the lead. Brief each subagent with `~/.agents/skills/pstack/worker.md` and pick its role model from `~/.config/dotfiles/agents/models.md` (repo `.agents/models.md` overrides).

Be scientific. Every shipped line traces to runtime evidence. Belt-and-suspenders that "might help" is a hypothesis, not a fix. It does not ship. When evidence refutes a hypothesis, revert what it motivated. The smallest change the evidence justifies ships, nothing more.

1. Reproduce it yourself on the matching surface (browser automation, CLI, test harness, live process), even when a debug or instrumentation protocol says to ask the user to reproduce. Ask the user only with a stated, specific reason no tool can reach the target, and only after driving it as far as it goes. If it won't reproduce directly, synthesize the trigger, tighten conditions, or instrument until it fires.
2. Binary-search the cause. Form the candidate hypotheses, then rule them out until one survives. Seed them with a trace of the affected subsystem and `references/why.md` for regression history. Each pass, take the split that cuts the most remaining problem space, get runtime evidence, eliminate. When program state is unclear, add instrumentation or logging and read it as the code runs. Don't guess. For a long or stubborn hunt, keep a decision log outside the tree (e.g. `/tmp/<slug>-decisions.md`). Confirm the surviving *mechanism* with runtime evidence before step 3's `references/architect.md` or a `references/interrogate.md` fan-out.
3. Plan the fix. If it crosses a function boundary, run `references/architect.md` first. Delegate implementation to a subagent on the `heavy` role model with a specific scope.
4. Verify on the same surface. The original repro now passes. "Inconclusive" or wrong-surface is not a pass. Flag it. Unit tests show branch behavior, not bug absence.
5. Order the commits so the failing repro lands before the fix in git history. See `references/tdd.md` for the failing-test-first cadence when the bug has a cheap local test path. Skip it when the test would be expensive, integration-heavy, or unclear.
   This is the canonical `principles/sequence-verifiable-units.md` case: the failing test first and the fix on top.
6. Run **Opening a PR** (`playbooks/opening-a-pr.md`).

**Reply:** what was broken, root cause, fix, how you verified. Paste failing-then-passing repro output verbatim.
