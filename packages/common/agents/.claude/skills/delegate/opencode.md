# OpenCode (work)

`opencode-work` selects the work profile, loads the TrueFoundry key, and starts a private server. A missing key fails the launcher: that is a dropout.

## Models

Choose only from these; each route is `truefoundry-gateway/<route>`:

| Family | Route | When |
| --- | --- | --- |
| `gpt-sol` | `openai-group/gpt-6.2-sol` | Default for every dispatch. |
| `gemini-neon` | `gemini-group/gemini-4-neon` | Gemini seats. |
| `gpt-astra` | `openai-group/gpt-6.2-astra` | Only when the user asks for Astra. |

The effort is the variant: `-m truefoundry-gateway/<route>#<effort>`, one of `low`, `medium`, `high`; run `xhigh` and `max` as `high`.

## Pick the agent

- **Read dispatch**: `--agent plan`. It reads, searches, and refuses edits.
- **Code review**: `--agent review`. Read-only; it replies with a verdict, findings, and unverified areas.
- **Write dispatch**: the default agent with `--auto`, started in the directory the caller assigned. `--auto` approves every permission not explicitly denied, so that directory is the boundary.

## Invoke

```bash
cd <dir> && timeout 30m opencode-work run --archived --title <name> \
  -m truefoundry-gateway/<route>#<effort> <--agent plan | --agent review | --auto> \
  > <job>/<name>.out 2> <job>/<name>.err <<'EOF'
...
EOF
```

It runs inside the Bash sandbox. The `.out` holds the answer after tool-trace lines; the `.err` names the agent and model.

**Follow-up**: start a fresh dispatch and paste the earlier `.out` into its brief.
