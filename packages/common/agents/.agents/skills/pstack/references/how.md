# How

Explore the codebase to answer "how does X work?" questions: code walkthroughs before changing something, subsystem architecture, runtime flow, onboarding mental models, and placement, ownership, or layering questions ("where should this live", "which package owns this", "is this the right layer"). Use `references/why.md` for motivation.

If the scope is ambiguous, state your interpretation and explore. The user can redirect.

## 1. Explain

Spawn one native read-only subagent at the `worker` role's effort from `~/.config/dotfiles/agents/models.md` (a repo `.agents/models.md` overrides it):

- OpenCode: the `explore` agent.
- Claude Code: a read-only `Agent`.
- Codex: a read-only subagent.

Give it the user's question and this brief:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and write an explanation that a senior engineer unfamiliar with this area could read and walk away with a solid mental model. They should understand the architecture well enough to start working in it confidently. You have read-only access to the codebase. Do not edit files.

## 2. Present

Present the subagent's output. Light edits for clarity or context from the conversation are fine. Do not substantially rewrite it.
