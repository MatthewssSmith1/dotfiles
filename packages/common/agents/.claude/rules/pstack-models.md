# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model. Alias entries in a panel list still count toward its fan-out.
# Claude Code: pass `model` AND `effort` on every `pstack:poteto-agent` spawn; its frontmatter holds a Cursor slug the API rejects.
# A `gpt-*` or `gemini-*` value runs through the `delegate` skill, not `Agent`, and its vendor is its prefix. This replaces the adapter's session-model fallback for non-Claude values.
# defaults: 3
# budget: high (panels medium)
feature, refactoring: opus high
bug-fix: opus high
perf-issue: opus high
hillclimb: opus high
judgment and prose: opus high
arena runners: opus medium, gpt-sol medium, gemini-neon medium
arena cross-judge pool: gpt-sol medium, gemini-neon medium
swarm workers: opus medium
interrogate reviewers: opus medium, gpt-sol medium, gemini-neon medium
