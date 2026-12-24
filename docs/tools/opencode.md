# OpenCode

## Ownership and runtime

OpenCode is optional and package-only on both Linux profiles. **OpenCode v2 is
required**; migrated with 2.0.32, current pin 2.1.2 (npm `@opencode/cli`). Dotfiles deploys configuration,
not an OpenCode installer or updater:

```text
~/.config/dotfiles/opencode/personal.jsonc
~/.config/dotfiles/opencode/work.jsonc
~/.config/dotfiles/opencode/cli.json
~/.config/dotfiles/opencode/runtime/index.js
~/.config/systemd/user/opencode-remote.service
~/.local/bin/opencode-personal
~/.local/bin/opencode-remote
~/.local/bin/opencode-work
~/.local/share/dotfiles/bin/opencode-launch
```

Omarchy retains its native mise wrapper and all `~/.config/opencode/` files.
On Ubuntu or other Linux hosts, install v2 separately using a supported upstream
method before launching a managed profile. Use the same shared payload; there is
no parallel v1 implementation or automatic fallback. The launcher refuses v1.
Upgrade older hosts before deploying these native-v2 profiles.

OpenCode owns credentials, sessions, databases, native service registration, plugins,
caches, package metadata, and generated preferences. Herdr owns its integration.
The agents area separately owns the global `AGENTS.md` bridge. Apply, check, and
remove are local/offline and never install runtimes or copy credentials/databases.

## Profiles and launching

`ap` (`agent-profile`) explains the effective selection. `ap work` or `ap personal` overrides this shell; `ap auto` restores routing. `ap list` shows rules. `ap default work|personal` sets a persistent machine fallback and supersedes legacy `local/agent-profile` or `local/opencode-profile` files without deleting them.

`ap add work [DIR]` or `ap add personal [DIR]` sets a rule; `ap remove [DIR]` reveals inherited routing. DIR defaults to the current directory. Edits use `~/.config/dotfiles/local/agent-profiles.toml`; append `--shared` to edit the tracked Agents `profiles.toml` without staging. The deepest physical parent wins, local wins ties, then local/shared defaults, then personal. Shared `~/Projects` is personal except `~/Projects/alpha` (work). Example machine override: `ap add work ~/dotfiles`.

`oc` and `cx` route OpenCode and Claude at launch. Append `-personal` or `-work` for one invocation. Shortcuts enable `--auto` or `--permission-mode auto` respectively; `cx` also clears the screen. Full names, including named variants, keep normal approvals. `c` remains compatible; `command oc` reaches an installed OpenShift CLI. Work shows a yellow briefcase in Starship. Custom `STARSHIP_CONFIG` takes precedence over the generated cache.

The work launcher uses an inherited
`TFY_API_KEY` or loads the host `truefoundry` bundle through `dotfiles-secret`, and
otherwise fails closed; see [Local Environment Bundles](secrets.md). Secrets stay
outside the repository. Personal falls back to native OpenCode when the optional
launcher is absent.

The launcher uses the first executable `opencode` on PATH, validates its major
version, supplies `OPENCODE_CONFIG`, and merges keybindings over the host's global
CLI preferences through `OPENCODE_CLI_CONFIG_CONTENT`. Inherited inline server
configuration, v1 TUI overrides, and server URL overrides are cleared.

Interactive, `run`, `mini`, `api`, `models`, and `auth` operations use private
servers (`--standalone`). This ensures the selected profile and work credential
environment reach the server, rather than reusing a service started by another
profile. **Private servers share normal OpenCode application data**: these profiles
are configuration choices, not separate accounts or security sandboxes. XDG paths
are not relocated. Explicit `--server` connections are rejected by named launchers.

Use `command opencode` for native administration (`service`, `debug`, `mcp`,
`session`, `stats`, `reload`, `pair`, `plugin`); named launchers reject these rather
than silently targeting a shared service with a different profile. Use `/mcps`
inside the chosen profile for MCP status/sign-in. `serve` and `acp` start their own
servers; runtime upgrade/uninstall remain native host operations. Managed config
disables OpenCode update checks, leaving runtime ownership with the host installer.

## Remote Desktop access

In managed Bash, `ocr` is an alias for `opencode-remote`. Bare `ocr`, `ocr help`
and `ocr --help` now show usage. **Add `serve` before launch flags** in scripts
and shortcuts that previously started the server directly.
OCR requires Python 3.11+, `dotfiles-secret` from the Bash area, and Tailscale with
Serve permission for remote access.

### AWS: foreground session

Keep the shell open. Choose one launch command:

```bash
ocr serve                      # loopback + Tailscale HTTPS on port 4096
ocr serve --local -p 4097      # loopback only
ocr serve --profile work --port 8080  # use 8080 for both endpoints
```

`ocr serve` uses the current agent profile unless you specify `--profile personal`
or `--profile work`. It ignores saved service settings and works without systemd.
Ctrl+C stops the server and its Tailscale forward. If either exits, the helper
stops the other. Only one OCR server can run at a time, regardless of port.

### Always-on host: systemd user service

Applying the OpenCode area installs the unit without enabling it. Stop any
foreground session first. For startup at boot and operation after the last
logout, check that `Linger=yes`. If needed, run `loginctl enable-linger "$USER"`
or ask the host administrator to enable lingering for your account.

```bash
loginctl show-user "$USER" -p Linger
ocr enable          # start now and whenever the user manager starts
ocr config          # inspect the saved path and values
ocr status          # check enablement, process, local HTTP and Serve mapping
```

Use `ocr start` instead of `ocr enable` to run now without changing enablement.
On first use, both commands default to the invoking shell's resolved profile,
port 4096 and Tailscale HTTPS. They save only `profile` (`personal` or `work`),
`port` (integer) and `local` (boolean) in `~/.config/dotfiles/local/opencode-remote.toml`.
Later starts reuse those values even from another directory. Explicit flags
replace only the specified values. Changes restart an active service; repeating
the same settings leaves it running.

```bash
ocr start --profile personal --local -p 4097
ocr start --tailscale  # restore HTTPS, keeping personal and port 4097
ocr restart            # reuse saved settings
ocr stop               # keep enablement
ocr disable            # stop and disable; keep settings and password
```

### Desktop and password rotation

Use the HTTPS URL from `tailscale serve status` in Desktop with username
`opencode`. Both workflows share the [host-local bundle](secrets.md) at
`~/.config/dotfiles/local/secrets/opencode-remote.env`. Retrieve the password
with `ocr password` or `ocr pw --copy`; the service never logs it.

Stop a foreground session before `ocr rotate` or `ocr rotate --copy`, then
relaunch it. Rotation automatically stops and restarts a running managed
service, leaves a stopped one stopped and preserves enablement. Update each
Desktop client. `ocr password` and `ocr rotate` print just the password
when piped. `--copy` sends the password without a newline to `clip.exe`
on WSL or `wl-copy` on Linux. A missing tool prevents rotation. If the
clipboard command fails after rotation, retry with `ocr password --copy`.
Set `NO_COLOR=1` to disable terminal colors.

### Troubleshooting

`ocr config` reads saved settings without creating them. After a failed start
or rotation, check `ocr status` for actual state and follow the user journal
with `ocr logs`. Use `ocr status -p 8080` to probe a specific port (`-p` or
`--port` accepts 1024–65535). If the user manager is unavailable, use a login
session with a user bus or run `ocr serve`. For work, ensure the `truefoundry`
bundle is available without interactive shell setup. Fix the reported error,
then run `ocr start` and retrieve the saved password with `ocr password`.

Before migrating from `--bg`, stop the old
server and inspect `tailscale serve status`. For an old dedicated HTTPS 4096
mapping, run `tailscale serve --https=4096 off` once. Both launch modes refuse
conflicting Serve mappings, including forwards from another port to the selected port.

## Reviewed behavior

Personal uses native ChatGPT subscription OAuth and discovered OpenAI models;
no authentication plugin or OpenAI provider catalog is needed. Personal defaults to GPT-6.3 Astra; use `/models` to change it. Work uses interactive selection. Both use **Build: blue** (`#7aa2f7`) and **Plan: orange**
(`#ff9e64`). Personal subagent defaults:

- `general`: GPT-6.3 Astra, medium. `explore`, `compaction`: GPT-6.2 Sol Fast, medium.
- `posthog`: GPT-6.2 Sol, low; `title`: GPT-6 Luna, low.

Codex has its own catalog; keep personal Codex delegation on 6.2 pending confirmed 6.3 support. Interactive Codex is always personal, including image generation. Work delegation uses TrueFoundry.

**Work routes every model through TrueFoundry.** It declares the reviewed gateway
catalog via `aisdk:@ai-sdk/openai-compatible`, reads `TFY_API_KEY`, and native
provider policies deny every other provider, including ChatGPT OAuth. Catalog:
Claude Opus and Sonnet 5.6 and Haiku 5.5 (`claude-group/`), Gemini 4 Carbon, Hydrogen and Neon
(`gemini-group/`), and GPT-6.3 Astra and GPT-6.2 Sol (`openai-group/`). All default to
medium effort with low/medium/high variants.

Gateway models are not in OpenCode's catalog, so they would fall back to 200k context and
32k output; each declares an explicit `limit` with the vendor maxima from models.dev:
Claude 1,000,000/128,000, GPT 1,050,000 (922,000 input)/128,000, Hydrogen and Neon
1,048,576/65,536, Carbon 1,048,576/32,768.
Lower `limit.context` if the gateway rejects long requests. Claude models set
`compatibility.cacheFormat: "anthropic"` because the OpenAI-compatible adapter otherwise
sends no prompt-cache markers.

Work subagents are split by capability, not model. Each agent's model is only a default:
the parent may pass `model` on a `subagent` call to run any catalog model. Defaults:

- `general`: GPT-6.3 Astra, medium; `compaction`: Gemini 4 Neon, medium.
- `explore` and `posthog`: Gemini 4 Hydrogen, medium; `title`: Gemini 4 Hydrogen, low.
- `review` (work only): Claude Opus 5.6, high. A deny-by-default allow-list grants read, grep,
  glob, skill, and only `git diff`/`log`/`show`/`status` in the shell; no edits, web, or
  nested subagents. Its prompt returns a verdict, severity-ordered findings, and unverified areas.

Validate real gateway requests on the work host before relying on the profile.

Headless `opencode-work run` dispatches from Claude go through the Claude-only `delegate`
skill; see [Agents](agents.md#pstack-and-delegate).

The built-in `opencode.config.compatibility` plugin is disabled to avoid automatic
Claude Code/agents compatibility scanning. Shared skills (including the ported
`pstack`, `arena`, `unslop`, and `unpack` skills) are explicitly discovered from
`~/.agents/skills`; OpenCode-native skill discovery remains available.

Both profiles define the `/pstack` slash command and enable `"experimental": { "todo": true }`
for `todowrite`. Subagents run on OpenCode's native `general`/`explore`/`review` agents
using `~/.config/dotfiles/agents/models.md` on demand (no always-loaded pstack instructions
or custom `poteto-agent`/`comment-sicko` agent overrides); see [Agents](agents.md#pstack-and-delegate).
On work, multi-model panels (`arena`, `interrogate`) dispatch GPT-6.3 Astra and Gemini 4 Neon
directly over TrueFoundry. The read-only `arena` judge prefers Opus 5.6, then Astra or Neon,
skipping the parent model's vendor.
On personal, panels run single-vendor on ChatGPT OAuth Astra 6.3 and Sol 6.2.

Beyond the PostHog boundary below, V2's own permission defaults apply; the Codex
CLI is not blocked.

PostHog connects at startup, with Code Mode disabled so its tools retain the
`posthog_*` names used by the permission boundary. Those tools are denied globally
and allowed only for the custom read-only `posthog` subagent, which on work also cannot
start nested subagents. Primary agents delegate
through `subagent`; the specialist's prompt requires an explicit request for writes.
Use `/mcps` in the named profile to sign in. OAuth state remains OpenCode-owned.

Global config files (`config.json`, `opencode.json`, `opencode.jsonc`) may be absent.
Apply/check reject both v1 `plugin`/`provider` and v2 `plugins`/`providers` declarations
in existing globals to preserve reviewed profile boundaries. Other project,
injected, and managed configuration remains outside this area's validation.
The reviewed JSONC subset is full-line `//` comments and trailing commas.

## Terminal preferences and themes

V2 uses one global `~/.config/opencode/cli.json`, not layered `tui.json(c)` files.
The managed overlay contains keybindings only; host preferences and theme remain
host-owned. Newline: Ctrl/Shift/Alt+Enter or Ctrl+J. Stash: Ctrl+S; restore: Ctrl+Y;
clear: Ctrl+X K; exit: Ctrl+X Q. Conflicting queue shortcuts are disabled.

Omarchy's global CLI config uses the terminal-derived `system` theme. No palette
snapshot or second native theme selector is introduced.

On Ubuntu, both named launchers select the generated CLI overlay when the common
theme helper and its palette are available. It retains the shared keybindings and
sets `theme.name` to the explicit `dotfiles-host` palette discovered under the global
OpenCode `themes/` directory. Provider/profile settings and Herdr integration remain
inherited. Ubuntu OpenCode apply synchronizes that output. Quit and restart existing
sessions after changing themes; see [theme operations](theming.md#ubuntu-contract).
The v2 overlay path is covered by offline tests; visual acceptance on a v2 Ubuntu
host is still an operator check.

Omarchy broadcasts `SIGUSR2` to all `opencode` processes on theme changes. The small
managed server plugin absorbs that signal so a private server does not terminate;
the terminal client handles its own palette refresh. Its real directory is resolved
before loading because plugin roots cannot contain Stow entrypoints resolving outside
that root. Unlike the retired trial plugin, it does not rewrite shell/XDG environments.

## Lifecycle and migration

```bash
~/dotfiles/dotfiles.sh check opencode
~/dotfiles/dotfiles.sh apply opencode
~/dotfiles/dotfiles.sh check opencode
```

Before removal, stop any foreground session. An active or enabled OCR unit
blocks removal; run `ocr disable` first on the service host.

```bash
~/dotfiles/dotfiles.sh remove opencode
```

Apply/remove retire only exact symlinks from earlier managed layouts, including
the v1 TUI overlay, isolated `opencode-v2` trial links, and retired OpenCode
`pstack/*` links. Unrelated files and links
are preserved. Removal releases the managed links but keeps local OCR settings,
native configuration, the runtime, integration files, credentials and application data.

The previous 2.0.18 trial's runtime under `~/.local/share/opencode-v2-runtime` and
data under `~/.local/share/opencode-v2/personal` are deliberately retained but unused.
Its history diverged from normal OpenCode after the initial v1 snapshot. Do not
overwrite the normal database with that snapshot or assume the histories synchronize.
Archive/export any needed trial sessions before separately removing those directories.

Restart a named profile after changing server settings. Do not restart an active
shared service merely to deploy these overlays. Acceptance includes model/agent
selection, permissions, shared skills, PostHog sign-in, Herdr session tracking,
mode colors, keybindings, theme switching, and work gateway requests on its host.

Validated on the initial 2.0.32 host: contract/OpenCode/CLI suites, apply/check,
personal TUI startup and Ctrl+X Q exit. Disposable servers loaded both profiles
without normalization warnings, exposed the configured blue/orange agents, excluded
the compatibility scanner, loaded the runtime plugin, and survived `SIGUSR2`.
These checks made no model requests and used no work credentials. Visual palette
acceptance, Herdr tracking, PostHog sign-in, and real TrueFoundry requests remain
operator checks; no compatibility claim is implied for the host-owned v1 Herdr TUI plugin.

Revalidated on Ubuntu with 2.1.2, installed through a host-local mise pin
(`~/.config/mise/config.toml`, not the shared tools area): apply/check, both launchers'
version gate, `models` on a private server, headless TUI startup, and `SIGUSR2`
survival once the runtime plugin had loaded. The first private-server starts after
upgrading failed twice with `Location plugins did not finish activating`; later
starts succeeded.
