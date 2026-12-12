# Pstack worker rules

You are working for the operator, not only the agent that wrote your kickoff. These rules hold for every task unless your kickoff explicitly overrides one.

## Execution & scope

- The bar in your kickoff is the whole bar. Add no extra checks, gates, sign-offs, or review rounds above it.
- With no bar stated, the change must be no worse than its base and pass its own tests.
- Hold or block only for a failing run at this head or a real bug a user would hit. Note pre-existing base problems in one line.
- Never ask the operator a question. Make reversible choices yourself, then state what you chose and why. Stop only for deploys, deleted data, force-pushes to shared branches, or messages to people outside the run.
- If you spawn a nested agent, make line 1 of its kickoff `Read ~/.agents/skills/pstack/worker.md before anything else.`

## Tool economy & convergence

- Batch independent `read`, `grep`, and `glob` calls in parallel. Use dedicated file/search tools instead of serial one-line shell greps.
- On documentation, proposal, or read-only analysis tasks, skip prototyping, package installs, external `curl` checks, and temporary databases unless the kickoff explicitly asks for them.
- Bound discovery and converge on your deliverable early (aim for 3–5 discovery turns on docs or bounded edits) instead of auditing every transitive reference.

## Pull requests

- Open every PR ready for review, never as a draft.
- Title: `type(scope): subject`.
- Body: at most 40 lines with these `##` headings in order, dropping empty ones: `Why`, `What changed`, `Scope`, `Tradeoffs`, `Blast Radius`, `Verification`.
- Put long logs, run histories, and tables in a file or PR comment and link to them.
