# Pi

## Ownership and runtime

Pi (`@earendil-works/pi-coding-agent`) is optional and package-only on both Linux profiles. Dotfiles deploys profile configuration, subagent definitions, prompts, and launchers, not a Pi installer or updater:

```text
~/.config/dotfiles/pi/common/keybindings.json
~/.config/dotfiles/pi/common/mcp.json
~/.config/dotfiles/pi/common/prompts/pstack.md
~/.config/dotfiles/pi/personal/settings.json
~/.config/dotfiles/pi/personal/agents/{explore,general,posthog}.md
~/.config/dotfiles/pi/work/models.json
~/.config/dotfiles/pi/work/settings.json
~/.config/dotfiles/pi/work/agents/{explore,general,posthog,review}.md
~/.local/bin/pi-personal
~/.local/bin/pi-work
~/.local/share/dotfiles/bin/pi-launch
```

The host owns the `pi` executable (installed separately via npm or mise), credentials (`auth.json`), sessions, caches, and installed Pi packages.

## Profiles and launching

Interactive Bash routes `pi` through the active `agent-profile` (`ap`) selection (`personal` or `work`), falling back to `command pi` when the managed launcher is not deployed. Named commands force a profile regardless of directory routing:

- `pi-personal` — personal profile (`openai-codex` ChatGPT subscription OAuth)
- `pi-work` — work profile (TrueFoundry OpenAI-compatible gateway)
- `command pi` — bypasses dotfiles wrappers and uses Pi's default `~/.pi/agent`

Each profile runs with an isolated `PI_CODING_AGENT_DIR`:

- Personal: `${XDG_STATE_HOME:-~/.local/state}/dotfiles/pi/personal`
- Work: `${XDG_STATE_HOME:-~/.local/state}/dotfiles/pi/work`

On launch, `pi-launch` ensures the profile state directory exists with mode `0700`, merges managed `settings.json` keys into the profile's regular `settings.json` (preserving Pi's runtime keys without touching tracked dotfiles), symlinks managed read-only config (`keybindings.json`, `mcp.json`, `prompts`, `agents`, plus `models.json` for `work`) and shared agent bridges (`~/.agents/AGENTS.md` and `~/.agents/skills`, when present), and scrubs ambient provider API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, etc.) from the launched environment. Unmanaged conflicting files or symlinks in the state directory are refused rather than overwritten. Sessions, `auth.json`, and installed npm packages stay local to each profile state directory.

### Personal profile

- Scopes model cycling to `openai-codex/*` and unsets `TFY_API_KEY` and ambient provider keys.
- Uses ChatGPT Codex subscription OAuth via `/login openai-codex` inside `pi-personal`.

### Work profile

- Scopes model cycling to `truefoundry-gateway/**` via `models.json` (`https://tfy.promptlens.trilogy.com`, `api: "openai-completions"`, `apiKey: "$TFY_API_KEY"`).
- Declares the reviewed TrueFoundry catalog (`claude-group/*` with `compat.cacheControlFormat: "anthropic"`, `gemini-group/*`, and `openai-group/*`).
- Loads `TFY_API_KEY` from the caller environment, from Claude work delegation (`ANTHROPIC_AUTH_TOKEN` when invoked from the managed TrueFoundry Claude overlay), or once via `dotfiles-secret exec-env truefoundry`; fails closed otherwise. See [Secrets](secrets.md).

## Packages and extensions

Both profiles disable `builtin:mcp` (`-builtin:mcp`) and declare five packages in `settings.json`:

- `npm:pi-mcp-adapter` — lazy MCP server lifecycle and OS keychain OAuth (configured via `mcp.json` with PostHog at `https://mcp.posthog.com/mcp`; available to the profile)
- `npm:pi-subagents` — specialist subagents (`explore`, `general`, `posthog`, plus `review` on `work`, which is prompt-instructed to stay read-only)
- `npm:pi-web-access` — web search and fetch (reuses `openai-codex` OAuth on `personal`)
- `npm:@juicesharp/rpiv-todo` — live TUI todo overlay
- `npm:@juicesharp/rpiv-ask-user-question` — structured interactive questionnaire tool

Pi's default execution mode is kept without a permission-gate extension; use the shared `discuss` skill for read-only planning.

## First-time host setup

1. Install Pi on the host (for example `npm install -g @earendil-works/pi-coding-agent`).
2. Deploy the area:
   ```bash
   ~/dotfiles/dotfiles.sh check pi
   ~/dotfiles/dotfiles.sh apply pi
   ```
3. Personal sign-in: launch `pi-personal` and run `/login openai-codex`.
4. Work verification: ensure the `truefoundry` secret bundle is configured (`dotfiles-secret check-env truefoundry` or `TFY_API_KEY` in env), then test one request per vendor group (`claude-group`, `gemini-group`, `openai-group`) in `pi-work`. If the gateway rejects any OpenAI-compatible field, tune `compat` in `models.json`.
5. Packages declared in `settings.json` install on first launch or via `pi-personal update` / `pi-work update`.
6. PostHog MCP sign-in: run `/mcp-auth posthog` in each profile that uses PostHog.

## Lifecycle

```bash
~/dotfiles/dotfiles.sh check pi
~/dotfiles/dotfiles.sh apply pi
~/dotfiles/dotfiles.sh remove pi
```

`remove pi` removes only the managed Stow links and preserves `${XDG_STATE_HOME:-~/.local/state}/dotfiles/pi/` (sessions, `auth.json`, and installed packages).
