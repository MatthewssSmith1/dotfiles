# Agent model routing

Shared per-profile model map read on demand by multi-agent skills (`pstack`, `arena`).

## Resolution order

1. If `.agents/models.md` exists in the repository root, prefer its entries over this file.
2. Otherwise use the table below matching the active harness and profile.

Detect the active profile:
- **OpenCode:** check available providers (`truefoundry-gateway` = `work`; `openai` ChatGPT OAuth = `personal`), or read `$DOTFILES_LAUNCH_PROFILE`.
- **Claude Code:** read `$DOTFILES_CLAUDE_PROFILE` (`work` or `personal`; unset = `personal`).
- **Codex:** single-vendor (`codex` table below).

## Roles

- **`heavy`**: `bug-fix`, `perf-issue`, `hillclimb`, or genuinely subtle single-loop debugging/architecture.
- **`default`**: `feature`, `refactoring`, general code/design delegates.
- **`worker`**: `swarm`, docs, proposals, prose, judgment, verification, `no-comments`, `how`, routine edits.
- **`panel`**: `arena` candidates and `interrogate` adversaries (one subagent per entry).
- **`cross-judge`**: `arena` read-only judge (first entry from a vendor other than the parent session's model).

## OpenCode — work (TrueFoundry)

Pass values directly as `model` on `subagent` calls.

| Role | Value |
| --- | --- |
| `heavy` | `truefoundry-gateway/openai-group/gpt-6.3-astra#high` |
| `default` | `truefoundry-gateway/openai-group/gpt-6.3-astra#medium` |
| `worker` | `truefoundry-gateway/gemini-group/gemini-4-hydrogen#medium` |
| `panel` | `truefoundry-gateway/openai-group/gpt-6.3-astra#medium`, `truefoundry-gateway/gemini-group/gemini-4-neon#medium` |
| `cross-judge` | `truefoundry-gateway/claude-group/claude-opus-5-6#high`, `truefoundry-gateway/openai-group/gpt-6.3-astra#high`, `truefoundry-gateway/gemini-group/gemini-4-neon#high` |

## OpenCode — personal (ChatGPT OAuth)

Personal exposes OpenAI models only; multi-vendor panels run single-vendor (note when cross-vendor diversity is unavailable).

| Role | Value |
| --- | --- |
| `heavy` | `openai/gpt-6.3-astra#high` |
| `default` | `openai/gpt-6.3-astra#medium` |
| `worker` | `openai/gpt-6.2-sol-fast#medium` |
| `panel` | `openai/gpt-6.3-astra#medium`, `openai/gpt-6.2-sol#medium` |
| `cross-judge` | `openai/gpt-6.3-astra#high` |

## Claude Code — work and personal

Claude seats run through native `Agent` (`model` + effort). Non-Claude family seats (`gpt-sol`, `gemini-neon`) run through the `delegate` skill (`~/.claude/skills/delegate/SKILL.md`), which picks `opencode-work` on `work` and `codex` on `personal` (where Gemini seats drop out cleanly).

| Role | Value |
| --- | --- |
| `heavy` | `opus` (`high`) |
| `default` | `opus` (`medium`) |
| `worker` | `opus` (`medium`) |
| `panel` | `opus` (`medium`), `gpt-sol` (`medium`), `gemini-neon` (`medium`) |
| `cross-judge` | `gpt-sol` (`medium`), `gemini-neon` (`medium`) |

## Codex

Native subagents, single-vendor.

| Role | Value |
| --- | --- |
| `heavy` | `gpt-6.2-sol` (`high`) |
| `default` | `gpt-6.2-sol` (`medium`) |
| `worker` | `gpt-6.2-sol` (`medium`) |
| `panel` | `gpt-6.2-sol` (`medium`), `gpt-6.2-sol` (`high`) |
| `cross-judge` | `gpt-6.2-sol` (`high`) |

## Fallbacks

- `inherit-parent` or `auto`: omit `model` so the subagent inherits the parent session's model.
- If a harness rejects a configured model slug, fall back to the closest available model in the same family, or omit `model`, and report the fallback.
