# Codex (personal)

Codex runs on the ChatGPT login. Preflight: `codex login status`; otherwise tell the user and stop.

## Models

Choose only from these:

| Family | Model | When |
| --- | --- | --- |
| `gpt-sol` | `gpt-6.2-sol` | Default for every dispatch. |
| `gpt-astra` | `gpt-6.2-astra` | Only when the user asks for Astra. |

Gemini is unavailable on this profile. Efforts: `low`, `medium`, `high`, `xhigh`. The profile default is `gpt-6.2-sol` at `medium`. Pass `-m <model>` and `-c model_reasoning_effort="<effort>"` for other values.

## Invoke

Always `codex -p subagent exec` (profile: `~/.codex/subagent.config.toml`). Launch with the Bash sandbox off (`dangerouslyDisableSandbox: true`); Codex's own sandbox is the guard. Stacked sandboxes fail git and socket tests with EPERM, and Codex then reports a gate it never ran.

```bash
timeout 30m codex -p subagent exec --skip-git-repo-check \
  -c model_reasoning_effort="<effort>" -o <job>/<name>.out - <<'EOF' 2> <job>/<name>.err
...
EOF
```

- **Read dispatch**: the profile default sandbox, read-only.
- **Write dispatch**: `--sandbox workspace-write`, confined to cwd. Writes outside cwd: `--add-dir <dir>`. Different root: `-C <dir>`.
- **Follow-up**: `codex -p subagent exec resume --last -`. Flags are per invocation; repeat any override.
