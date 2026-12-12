### Session pickup

**You own the resume point. Read the prior trail, don't redo it.**

1. Locate the prior trail: a handoff or resume doc (e.g. from the `handoff` skill, `~/.agents/skills/handoff/SKILL.md`, or a `/tmp/<slug>-resume.md` from `playbooks/pause-safely.md`), a decision log, the branch and worktree, recent commits, or open PRs (`gh pr list --author @me`, `gh pr view <pr>`). Read the handoff summary and latest state first, then scan back for the decision points. Parse a long trail (big PR thread, long log) in a subagent on the `worker` role model from `~/.config/dotfiles/agents/models.md` (repo `.agents/models.md` overrides), briefed with `~/.agents/skills/pstack/worker.md`, and keep the reduced timeline in the main thread (`principles/guard-the-context-window.md`).
2. Reconstruct operational state. The branch and worktree (`git worktree list`, `git status`), what already landed (`git log`, `git diff` against the base), the open todos, the decisions made. The prior trail is authoritative input. Resist the bias to re-derive it.
3. Diff done vs pending. Compare what shipped against what was planned, name the resume point, do not re-run the prior repro or redo completed work. A "let me verify from scratch" pass means you're treating the trail as untrustworthy when it's authoritative.
4. Route the remaining work to the matching playbook and pick the verdict: continue the execution, ship a finished recommendation, ratify or override a prior conclusion, or postmortem a failed run. The pickup playbook ends here. The routed playbook owns the rest.
5. Verify the inherited claims against the original goal on the real artifact (`principles/prove-it-works.md`). A passing prior self-report is not the proof.

**Reply:** where the prior agent stopped, what you inherited vs redid (ideally nothing redone), the resume point, and the outcome.
