### Prototype

**You own the design decision, not the code. The prototype is a throwaway instrument. The real build follows Feature.**

For UI/UX decisions (layout, interaction, density, visual variants), use the `mockup` skill (`~/.agents/skills/mockup/SKILL.md`) instead. This playbook covers non-UI forks: behavior, API shape, or timing, settled by running a small throwaway script.

The one playbook where `principles/laziness-protocol.md`'s "smallest change" and the verification bar invert. Speed over polish, code quality does not matter, no planning. The rigor is in picking the right design cheaply. Propose variations the user didn't ask for, throw an approach away and try another.

1. Scope the decision the prototype exists to make: which behavior, which API shape, which timing, which approach. No decision means no prototype. Route to Feature.
2. Gather prior art when the design space is open: search for existing libraries, patterns, and known pitfalls. Skip when the direction is set.
3. Build throwaway in an isolated scratch dir (e.g. `/tmp/<slug>-proto/`), separate from production source. The smallest script that exercises the question. No production framework, no tests, no abstractions.
4. When comparing alternatives, build each as a labeled variant runnable by one command or flag, so they run side by side on the same input. This is `principles/exhaust-the-design-space.md` made cheap.
5. Observe the thing you are deciding: log the timing, print the output, capture the error behavior. The observation is the test here, not an assertion.
6. Present alternatives, tradeoffs, and a recommendation. The output is the decision plus the throwaway artifact, not shippable code. Hand the chosen direction to **Feature** (`playbooks/feature.md`, or `references/architect.md` for the shape) for the real build.

**Reply:** the variants explored, the evidence (observed output or timing), tradeoffs, your recommendation, and the scratch path. Say plainly that the prototype is throwaway.
