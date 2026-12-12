# Architect

Before writing code, trace every system the change touches, then sketch two different shapes for it (types, signatures, module boundaries) and pick the one where each piece of state has one owner, each task has one way to do it, and callers need to know least. Redesign instead of patching if workarounds repeat.

Stay in the loop while implementation fills in the sketch. If the code starts fighting the shape, return to the sketch instead of patching around it.

For a large or contested design, run `~/.agents/skills/arena/SKILL.md` instead of sketching alone.
