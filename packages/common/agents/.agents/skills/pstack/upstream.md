# Upstream tracking

Ported and adapted from `cursor/plugins` (`pstack/`):

- **Repository:** `https://github.com/cursor/plugins`
- **Source path:** `pstack/`
- **Ported commit:** `8b41f6814e682e6c9614ab8537724a0dc72bdc3a`

## Refresh workflow

Point an agent at an up-to-date local checkout (for example `~/.local/share/cursor-plugins`) and diff from the recorded commit:

```bash
git -C ~/.local/share/cursor-plugins fetch --ff-only
git -C ~/.local/share/cursor-plugins log --stat 8b41f6814e682e6c9614ab8537724a0dc72bdc3a..HEAD -- pstack/
```

Review relevant updates, port them into this harness-neutral layout (preserving native subagents, `~/.config/dotfiles/agents/models.md`, and repo contract checks), and bump the recorded commit above.

## Intentional divergences

- **Harness-neutral native subagents:** Dropped `poteto-agent` and `comment-sicko` custom agent definitions so subagents keep each harness's native tool-use base prompt; workers read `worker.md` and `references/comment-sicko.md` by file path.
- **Model routing:** Per-profile defaults live in `~/.config/dotfiles/agents/models.md` with repo-local `.agents/models.md` overrides (`references/setup-models.md`). Feature/refactoring and prose/worker roles default to medium effort rather than high/xhigh.
- **Standalone extractions:** `arena` (`~/.agents/skills/arena/SKILL.md`), `unslop` (`~/.agents/skills/unslop/SKILL.md`), and `unpack` (`~/.agents/skills/unpack/SKILL.md`, adapted from `bro`) live as top-level universal skills.
- **Synthesized with personal skills:** UI prototypes route to `mockup`; skill authoring routes to `writing-for-agents`; handoffs and retrospectives route to `handoff` and `retro`.
- **Dropped Cursor-only skills/playbooks:** `automate-me`, `benny`, `ketchup`, `ketchup-video`, `make-bot-ui`, `poteto-help`, `recall`, `reflect`, `setup-pstack`, `autopilot-full`, `autopilot-stack`, `authoring-a-skill`.
