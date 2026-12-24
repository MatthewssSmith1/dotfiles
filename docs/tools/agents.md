# Agents

## Ownership

The `agents` area deploys one shared personal package on every profile. It owns its Git-versioned universal skills beneath `~/.agents/skills/`, Claude-only skills beneath `~/.claude/skills/`, Codex CLI profiles beneath `~/.codex/<name>.config.toml`, the canonical `~/.agents/AGENTS.md` link, and exact harness bridges:

```text
~/.config/opencode/AGENTS.md -> ../../.agents/AGENTS.md
~/.claude/CLAUDE.md          -> ../.agents/AGENTS.md
~/.claude/skills/<universal> -> ../../.agents/skills/<universal>
```

Agents also owns `~/.config/dotfiles/agents/models.md`, `~/.config/dotfiles/claude/{personal,work}.json`, `~/.local/bin/claude-dotfiles`, and the `claude-personal`/`claude-work` launchers described below.

OpenCode configuration is independently owned only when the optional `opencode` area is applied; see [OpenCode](opencode.md). OpenCode plugins, credentials, sessions, generated state, other Claude configuration (including `~/.claude/settings.json`), synced Claude skills, unrelated skills, and the rest of `~/.codex/` (including `config.toml`) remain host-owned. Managed skill names are whole-directory boundaries: an unmanaged same-name directory or an extra entry refuses before mutation. Universal skill names are also exact Claude aliases and cannot overlap Claude-only skill names. Other skill names coexist as external directories or symlinks and survive apply, check, reapply, and removal. In particular, the Omarchy-native `omarchy` and `diagnose-crash` skill symlinks remain native-owned.

## Claude Code Settings

The minimal, repository-owned personal overlay sets `autoMemoryEnabled` to `false`, empties `attribution.commit` and `attribution.pr` (so Claude adds no co-author trailer to commits and no generated-by footer to pull requests), and grants read permission for `~/.agents/skills/**`, `~/.config/dotfiles/agents/**`, and their dotfiles package source so subagents can read shared skill files without prompting. Each overlay also sets `DOTFILES_CLAUDE_PROFILE` (`personal` or `work`) in the session environment, so skills can tell which profile launched the session; it is unset in IDE/Desktop launches, which skills treat as personal. The work overlay is the personal overlay plus TrueFoundry routing (below). The launcher passes the selected overlay through `--settings`, merging it above normal user/project settings; organization-managed settings retain higher precedence. Plugins, credentials, and writable user preferences stay host-owned.

```text
claude                        -> managed interactive Bash dispatch by agent-profile
cx-personal / cx-work         -> explicit named profile
claude-personal|claude-work   -> claude-dotfiles <profile> -> native claude
command claude                -> native bypass from interactive Bash
```

`agent-profile` selects personal or work for both `claude` and `opencode`; see [OpenCode](opencode.md#profiles-and-launching). Personal falls back to native Claude when the launcher is absent. The Bash function is not exported. `claude-dotfiles` requires `personal` or `work` first, preserves the remaining arguments and exit status, requires a native executable, and rejects caller `--settings` options before `--`; use the native bypass for an alternative settings file. Dotfiles does not install or require Claude during deployment.

### Work: TrueFoundry

Work sends every request through the TrueFoundry gateway using only the TFY key, on the metered `claude-group/` route (the same route OpenCode work uses). It does not use a Claude subscription seat. The overlay sets `ANTHROPIC_BASE_URL`, pins the opus/sonnet/haiku/fable aliases to Opus 5.6, Sonnet 5.6, Haiku 5.5 and Fable 5.2, maps those IDs to `claude-group/<id>` through `modelOverrides` so Claude Code still recognizes them, and disables experimental betas for the gateway.

The key is never in a settings file or argument list. The work launcher uses an inherited `TFY_API_KEY`, otherwise re-executes once through `dotfiles-secret exec-env truefoundry` (see [Local Environment Bundles](secrets.md)), otherwise fails closed. It exports the key only as `ANTHROPIC_AUTH_TOKEN`, which takes precedence over the stored claude.ai login without replacing it, and clears `TFY_API_KEY`, `ANTHROPIC_API_KEY`, and `CLAUDE_CODE_OAUTH_TOKEN`. Personal clears `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, and `TFY_API_KEY`, so it keeps the claude.ai login.

Work sets `CLAUDE_CONFIG_DIR=~/.local/share/dotfiles/agents/work/claude`, including separate login state, preferences and history. It links the shared skills and CLAUDE.md. Personal uses native account selection. Features tied to the claude.ai login (claude.ai connectors, Remote Control, cloud sessions, voice) are unavailable in work.

IDE/Desktop launches do not pass through this launcher. To apply the same preferences for clients reading user settings, set `"autoMemoryEnabled": false` and `"attribution": {"commit": "", "pr": ""}` in the host-owned `~/.claude/settings.json`, preserving its other keys. Existing memory files remain intact. Start a fresh shell after deploying Bash changes and restart Claude Code to load changed settings.

Apply and removal retire exact links left by earlier managed layouts (`~/.config/dotfiles/claude/settings.json` and `~/.claude/rules/pstack-models.md`); check reports them. Removing Agents deletes its exact overlay/launcher links along with its other managed payloads and bridges. It preserves the user settings file, so a manually configured user preference remains in effect.

## Personal Skills

The globally deployed universal inventory is `arena`, `discuss`, `grilling`, `handoff`, `mockup`, `pstack`, `retro`, `schema-doc`, `setup-repo-skills`, `unpack`, `unslop`, and `writing-for-agents`; Claude sees the same directories through exact aliases. The Claude-only inventory is `delegate`, with its references `codex.md`, `opencode.md`, and `parallel-worktrees.md`; see [pstack and delegate](#pstack-and-delegate). Their complete contents live in [`packages/common/agents`](../../packages/common/agents) and change through normal Git review. The repository-local `applying-dotfiles` and `updating-dependencies` skills remain project-scoped.

[`scripts/agent-skills`](../../scripts/agent-skills) verifies the package inventory, skill frontmatter, regular-file structure, and file modes offline. It does not use a separate lock or schema and does not fetch or update skills.

## pstack and delegate

`pstack`, `arena`, `unslop`, and `unpack` are first-party harness-neutral universal skills ported from upstream `cursor/plugins` (`pstack/`) so they work across OpenCode, Claude Code, and Codex with native subagents (no Cursor plugin adapters or custom subagent system prompts). Upstream provenance and refresh instructions live in `packages/common/agents/.agents/skills/pstack/upstream.md`.

Shared per-profile model routing lives in `~/.config/dotfiles/agents/models.md` (read on demand by multi-agent skills, never always-loaded). A repository-local `.agents/models.md` overrides it (`pstack`'s `references/setup-models.md` writes that override). On Claude Code, non-Claude seats (`gpt-sol`, `gemini-neon`) run through `delegate`, which picks the CLI from `DOTFILES_CLAUDE_PROFILE`:

- **work**: headless `opencode-work run` on the metered TrueFoundry gateway (GPT and Gemini).
- **personal** or unset: `codex -p subagent exec` on the ChatGPT login (GPT only; Gemini seats drop out).

Each `delegate` reference file is the single place that maps a family to a concrete CLI model, so a model refresh edits only that file and `~/.config/dotfiles/agents/models.md`. OpenCode runs multi-model panels natively on work without `delegate`; see [OpenCode](opencode.md#reviewed-behavior).

## Lifecycle

Apply and check are offline:

```bash
dotfiles.sh check agents
dotfiles.sh apply agents
scripts/agent-skills verify
```

The canonical instruction file, Claude-only skills, and Codex profiles are regular package content. Stow creates their home links and all universal skill-file links with `--no-folding`; the area creates instruction bridges and per-skill Claude aliases without clobbering existing paths. Exact link text and resolution are derivable ownership, so Agents writes no state. Apply adopts already exact bridges, check requires them, and removal deletes only exact bridges before removing the package closure.
