#!/usr/bin/env bash
# Agent skill package inventory, exact bridges, and lean lifecycle.

set -Eeuo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib/harness.sh"

fake_bin="$TEST_ROOT/bin"
install_fake_stow "$fake_bin"
export PATH="$fake_bin:$PATH"
CAPTURE_PATH_PREFIX="$fake_bin"
host="$(make_host agents linux)"

readonly MANAGED_SKILLS=(
  arena
  discuss
  grilling
  handoff
  mockup
  pstack
  retro
  schema-doc
  setup-repo-skills
  unpack
  unslop
  writing-for-agents
)
readonly MANAGED_SKILL_FILES=(
  arena/SKILL.md
  arena/agents/openai.yaml
  discuss/SKILL.md
  discuss/agents/openai.yaml
  grilling/SKILL.md
  grilling/agents/openai.yaml
  handoff/SKILL.md
  handoff/agents/openai.yaml
  mockup/SKILL.md
  mockup/agents/openai.yaml
  mockup/controls.js
  mockup/shadcn.css
  pstack/SKILL.md
  pstack/agents/openai.yaml
  pstack/playbooks/autonomous-run.md
  pstack/playbooks/babysit.md
  pstack/playbooks/bug-fix.md
  pstack/playbooks/eval.md
  pstack/playbooks/feature.md
  pstack/playbooks/hillclimb.md
  pstack/playbooks/investigation.md
  pstack/playbooks/multi-phase-plan.md
  pstack/playbooks/opening-a-pr.md
  pstack/playbooks/pause-safely.md
  pstack/playbooks/perf-issue.md
  pstack/playbooks/prototype.md
  pstack/playbooks/refactoring.md
  pstack/playbooks/runtime-forensics.md
  pstack/playbooks/session-pickup.md
  pstack/playbooks/shipping.md
  pstack/playbooks/trace-forensics.md
  pstack/playbooks/visual-parity.md
  pstack/playbooks/worktree-cleanup.md
  pstack/principles/attack-the-premise.md
  pstack/principles/boundary-discipline.md
  pstack/principles/build-the-lever.md
  pstack/principles/encode-lessons-in-structure.md
  pstack/principles/exhaust-the-design-space.md
  pstack/principles/experience-first.md
  pstack/principles/explain-the-number.md
  pstack/principles/fix-root-causes.md
  pstack/principles/foundational-thinking.md
  pstack/principles/guard-the-context-window.md
  pstack/principles/laziness-protocol.md
  pstack/principles/make-operations-idempotent.md
  pstack/principles/migrate-callers-then-delete-legacy-apis.md
  pstack/principles/minimize-reader-load.md
  pstack/principles/model-the-domain.md
  pstack/principles/never-block-on-the-human.md
  pstack/principles/outcome-oriented-execution.md
  pstack/principles/prove-it-works.md
  pstack/principles/redesign-from-first-principles.md
  pstack/principles/separate-before-serializing-shared-state.md
  pstack/principles/sequence-verifiable-units.md
  pstack/principles/subtract-before-you-add.md
  pstack/principles/test-behavior-not-implementation.md
  pstack/principles/type-system-discipline.md
  pstack/references/architect.md
  pstack/references/benchmark-checklist.md
  pstack/references/blast-radius.md
  pstack/references/comment-sicko.md
  pstack/references/how.md
  pstack/references/interrogate.md
  pstack/references/no-comments.md
  pstack/references/reframe.md
  pstack/references/setup-models.md
  pstack/references/sharpen.md
  pstack/references/swarm.md
  pstack/references/tdd.md
  pstack/references/technical-writing.md
  pstack/references/typescript-best-practices.md
  pstack/references/why.md
  pstack/upstream.md
  pstack/worker.md
  retro/SKILL.md
  retro/agents/openai.yaml
  schema-doc/SKILL.md
  schema-doc/agents/openai.yaml
  schema-doc/assets/app.js
  schema-doc/assets/inter-latin-wght-normal.woff2
  schema-doc/assets/styles.css
  schema-doc/diagram-kit.md
  schema-doc/editorial-guide.md
  schema-doc/schemas/diff.schema.json
  schema-doc/schemas/editorial.schema.json
  schema-doc/schemas/lifecycles.schema.json
  schema-doc/schemas/proposals.schema.json
  schema-doc/schemas/schema.schema.json
  schema-doc/scripts/diff.mjs
  schema-doc/scripts/extract-pg.mjs
  schema-doc/scripts/render.mjs
  schema-doc/scripts/validate.mjs
  schema-doc/scripts/verify.mjs
  setup-repo-skills/SKILL.md
  setup-repo-skills/agents/openai.yaml
  setup-repo-skills/template/.agents/skills/domain-language/GLOSSARY-FORMAT.md
  setup-repo-skills/template/.agents/skills/domain-language/SKILL.template.md
  setup-repo-skills/template/.agents/skills/domain-language/agents/openai.yaml
  setup-repo-skills/template/.agents/skills/indefensible-numbers/SKILL.template.md
  setup-repo-skills/template/.agents/skills/indefensible-numbers/agents/openai.yaml
  setup-repo-skills/template/.agents/skills/representation-first/RELATIONAL.md
  setup-repo-skills/template/.agents/skills/representation-first/SKILL.template.md
  setup-repo-skills/template/.agents/skills/representation-first/agents/openai.yaml
  setup-repo-skills/template/.agents/skills/representation-first/sources.md
  setup-repo-skills/template/GLOSSARY-MAP.md
  setup-repo-skills/template/GLOSSARY.md
  setup-repo-skills/template/docs/adr/AGENTS.md
  setup-repo-skills/template/docs/bdr/AGENTS.md
  unpack/SKILL.md
  unpack/agents/openai.yaml
  unslop/SKILL.md
  unslop/agents/openai.yaml
  writing-for-agents/SKILL.md
  writing-for-agents/agents/openai.yaml
  writing-for-agents/skill-mechanics.md
)
readonly CLAUDE_SKILLS=(
  delegate
)
readonly CLAUDE_SKILL_FILES=(
  delegate/SKILL.md
  delegate/codex.md
  delegate/opencode.md
  delegate/parallel-worktrees.md
)
readonly CODEX_PROFILE_FILES=(
  subagent.config.toml
)
readonly CLAUDE_OVERLAY='.config/dotfiles/claude/personal.json'
readonly CLAUDE_WORK_OVERLAY='.config/dotfiles/claude/work.json'
readonly CLAUDE_LAUNCHER='.local/bin/claude-dotfiles'
readonly CLAUDE_MANAGED_PATHS=(
  "$CLAUDE_OVERLAY" "$CLAUDE_WORK_OVERLAY" "$CLAUDE_LAUNCHER" .local/bin/claude-personal .local/bin/claude-work
  .config/dotfiles/agents/models.md .config/dotfiles/agents/profiles.toml
)

run_agents_area() {
  local home="$1" operation="$2"
  HOME="$home" TARGET_ROOT="$home" DOTFILES_DIR="$REPO_DIR" SCRIPT_NAME=agents-test \
    SELECTED_PROFILE=ubuntu MODE="$operation" DOTFILES_TESTING=1 bash -c '
      set -Eeuo pipefail
      source "$DOTFILES_DIR/lib/common.sh"
      source "$DOTFILES_DIR/lib/lean_engine.sh"
      source "$DOTFILES_DIR/lib/areas/agents.sh"
      validate_area_manifest
      case "$MODE" in
        apply) preflight_agents; apply_agents ;;
        check) preflight_agents ;;
        remove) remove_agents ;;
      esac
    '
}

expect_agents_failure() {
  local expected="$1" home="$2" operation="$3"
  set +e
  TEST_OUTPUT="$(run_agents_area "$home" "$operation" 2>&1)"
  TEST_RC=$?
  set -e
  ((TEST_RC != 0)) || fail 'Agents command unexpectedly succeeded'
  assert_contains "$TEST_OUTPUT" "$expected"
}

# Verification derives the exact managed inventory and valid structure from the
# Git-versioned package.
"$REPO_DIR/scripts/agent-skills" verify >/dev/null
skill_root="$REPO_DIR/packages/common/agents/.agents/skills"
actual_skills="$(find "$skill_root" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | LC_ALL=C sort)"
expected_skills="$(printf '%s\n' "${MANAGED_SKILLS[@]}" | LC_ALL=C sort)"
[[ "$actual_skills" == "$expected_skills" ]] || fail 'managed skill inventory is not exact'
actual_skill_files="$(find "$skill_root" -type f -printf '%P\n' | LC_ALL=C sort)"
expected_skill_files="$(printf '%s\n' "${MANAGED_SKILL_FILES[@]}" | LC_ALL=C sort)"
[[ "$actual_skill_files" == "$expected_skill_files" ]] || fail 'managed skill file inventory is not exact'
claude_skill_root="$REPO_DIR/packages/common/agents/.claude/skills"
actual_claude_skills="$(find "$claude_skill_root" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | LC_ALL=C sort)"
expected_claude_skills="$(printf '%s\n' "${CLAUDE_SKILLS[@]}" | LC_ALL=C sort)"
[[ "$actual_claude_skills" == "$expected_claude_skills" ]] || fail 'Claude skill inventory is not exact'
actual_claude_skill_files="$(find "$claude_skill_root" -type f -printf '%P\n' | LC_ALL=C sort)"
expected_claude_skill_files="$(printf '%s\n' "${CLAUDE_SKILL_FILES[@]}" | LC_ALL=C sort)"
[[ "$actual_claude_skill_files" == "$expected_claude_skill_files" ]] || fail 'Claude skill file inventory is not exact'
codex_root="$REPO_DIR/packages/common/agents/.codex"
actual_codex_profiles="$(find "$codex_root" -type f -printf '%P\n' | LC_ALL=C sort)"
expected_codex_profiles="$(printf '%s\n' "${CODEX_PROFILE_FILES[@]}" | LC_ALL=C sort)"
[[ "$actual_codex_profiles" == "$expected_codex_profiles" ]] || fail 'Codex profile inventory is not exact'
overlay="$REPO_DIR/packages/common/agents/$CLAUDE_OVERLAY"
work_overlay="$REPO_DIR/packages/common/agents/$CLAUDE_WORK_OVERLAY"
launcher="$REPO_DIR/packages/common/agents/$CLAUDE_LAUNCHER"
for path in "${CLAUDE_MANAGED_PATHS[@]}"; do
  mode=644
  [[ "$path" != .local/bin/* ]] || mode=755
  [[ "$(stat -c %a "$REPO_DIR/packages/common/agents/$path")" == "$mode" ]] ||
    fail "Claude managed payload mode is not exact: $path"
done
jq -e 'type == "object" and keys == ["$schema", "attribution", "autoMemoryEnabled", "env", "permissions"] and
  .["$schema"] == "https://json.schemastore.org/claude-code-settings.json" and
  .attribution == {"commit": "", "pr": ""} and
  .autoMemoryEnabled == false and
  .env == {"DOTFILES_CLAUDE_PROFILE": "personal"} and
  .permissions == {"allow": [
    "Read(~/.agents/skills/**)",
    "Read(~/.config/dotfiles/agents/**)",
    "Read(~/dotfiles/packages/common/agents/**)"
  ]}' "$overlay" >/dev/null || fail 'Claude overlay is not exact'
jq -e --slurpfile personal "$overlay" 'del(.env, .modelOverrides) == ($personal[0] | del(.env)) and
  .env == {
    "DOTFILES_CLAUDE_PROFILE": "work",
    "ANTHROPIC_BASE_URL": "https://tfy.promptlens.trilogy.com",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "claude-opus-5-6",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "claude-sonnet-5-6",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "claude-haiku-5-5",
    "ANTHROPIC_DEFAULT_FABLE_MODEL": "claude-fable-5-2",
    "CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS": "1"
  } and
  .modelOverrides == ([.env | to_entries[] | select(.key | test("^ANTHROPIC_DEFAULT_.*_MODEL$")) |
    {key: .value, value: ("claude-group/" + .value)}] | from_entries)' "$work_overlay" >/dev/null ||
  fail 'Claude work overlay drifted from personal plus TrueFoundry routing'
for path in "$CLAUDE_LAUNCHER" .local/bin/claude-personal .local/bin/claude-work; do
  bash -n "$REPO_DIR/packages/common/agents/$path" || fail "Claude launcher syntax is invalid: $path"
done
fixture="$(copy_repo_fixture agents-invalid-package)"
printf 'invalid direct entry\n' > "$fixture/packages/common/agents/.agents/skills/UNDECLARED"
if TEST_OUTPUT="$("$fixture/scripts/agent-skills" verify 2>&1)"; then
  fail 'verification accepted an undeclared direct skill entry'
fi
assert_contains "$TEST_OUTPUT" 'direct skill entry is not a directory'
fixture="$(copy_repo_fixture agents-colliding-skill)"
mkdir -p "$fixture/packages/common/agents/.claude/skills/grilling"
cp "$fixture/packages/common/agents/.agents/skills/grilling/SKILL.md" \
  "$fixture/packages/common/agents/.claude/skills/grilling/SKILL.md"
if TEST_OUTPUT="$("$fixture/scripts/agent-skills" verify 2>&1)"; then
  fail 'verification accepted a Claude skill that conflicts with a universal skill'
fi
assert_contains "$TEST_OUTPUT" 'Claude skill conflicts with universal skill: grilling'
fixture="$(copy_repo_fixture agents-stray-codex-file)"
printf 'stray\n' > "$fixture/packages/common/agents/.codex/stray.txt"
if TEST_OUTPUT="$("$fixture/scripts/agent-skills" verify 2>&1)"; then
  fail 'verification accepted a non-profile file beneath .codex'
fi
assert_contains "$TEST_OUTPUT" 'package file is outside managed Agents payload: .codex/stray.txt'
pass

# Apply deploys the exact package closure and bridges without state, preserves
# native Omarchy skills, and is idempotent.
home="$(new_home agents-lifecycle)"
mkdir -p "$home/.agents/skills/unrelated" "$home/.config/opencode" \
  "$home/.claude/skills/unrelated" "$home/.claude/skills/synced"
native_root="$host/usr/share/omarchy/default/agents/skills"
mkdir -p "$native_root/omarchy" "$native_root/diagnose-crash"
printf 'native omarchy\n' > "$native_root/omarchy/SKILL.md"
printf 'native diagnose-crash\n' > "$native_root/diagnose-crash/SKILL.md"
ln -s "$native_root/omarchy" "$home/.agents/skills/omarchy"
ln -s "$native_root/diagnose-crash" "$home/.agents/skills/diagnose-crash"
printf 'keep skill\n' > "$home/.agents/skills/unrelated/KEEP"
printf 'keep opencode\n' > "$home/.config/opencode/settings.json"
printf 'keep claude\n' > "$home/.claude/settings.json"
cp "$home/.claude/settings.json" "$TEST_ROOT/claude-settings-reference"
printf 'keep Claude skill\n' > "$home/.claude/skills/unrelated/KEEP"
printf 'keep synced skill\n' > "$home/.claude/skills/synced/KEEP"

assert_native_skills() {
  [[ -L "$home/.agents/skills/omarchy" &&
    "$(readlink -- "$home/.agents/skills/omarchy")" == "$native_root/omarchy" &&
    "$(< "$home/.agents/skills/omarchy/SKILL.md")" == 'native omarchy' ]] ||
    fail 'native omarchy skill was changed'
  [[ -L "$home/.agents/skills/diagnose-crash" &&
    "$(readlink -- "$home/.agents/skills/diagnose-crash")" == "$native_root/diagnose-crash" &&
    "$(< "$home/.agents/skills/diagnose-crash/SKILL.md")" == 'native diagnose-crash' ]] ||
    fail 'native diagnose-crash skill was changed'
}

run_agents_area "$home" apply
assert_native_skills
for path in "${CLAUDE_MANAGED_PATHS[@]}"; do
  [[ -L "$home/$path" && "$(realpath "$home/$path")" == "$REPO_DIR/packages/common/agents/$path" ]] ||
    fail "missing exact Claude managed link: $path"
done
assert_same "$home/.claude/settings.json" "$TEST_ROOT/claude-settings-reference"
[[ -L "$home/.agents/AGENTS.md" && "$(realpath "$home/.agents/AGENTS.md")" == \
  "$REPO_DIR/packages/common/agents/.agents/AGENTS.md" ]] || fail 'canonical instructions are not package-owned'
for skill_file in "${MANAGED_SKILL_FILES[@]}"; do
  [[ -L "$home/.agents/skills/$skill_file" ]] || fail "missing skill package link: $skill_file"
done
for skill in "${MANAGED_SKILLS[@]}"; do
  [[ -L "$home/.claude/skills/$skill" &&
    "$(readlink -- "$home/.claude/skills/$skill")" == "../../.agents/skills/$skill" &&
    "$(realpath "$home/.claude/skills/$skill/SKILL.md")" == \
      "$REPO_DIR/packages/common/agents/.agents/skills/$skill/SKILL.md" ]] ||
    fail "Claude alias is not exact: $skill"
done
for skill_file in "${CLAUDE_SKILL_FILES[@]}"; do
  [[ -L "$home/.claude/skills/$skill_file" &&
    "$(realpath "$home/.claude/skills/$skill_file")" == \
      "$REPO_DIR/packages/common/agents/.claude/skills/$skill_file" ]] ||
    fail "missing Claude skill package link: $skill_file"
done
for profile in "${CODEX_PROFILE_FILES[@]}"; do
  [[ -L "$home/.codex/$profile" &&
    "$(realpath "$home/.codex/$profile")" == "$REPO_DIR/packages/common/agents/.codex/$profile" ]] ||
    fail "missing Codex profile package link: $profile"
done
[[ "$(readlink -- "$home/.config/opencode/AGENTS.md")" == '../../.agents/AGENTS.md' ]] || fail 'OpenCode bridge is not exact'
[[ "$(readlink -- "$home/.claude/CLAUDE.md")" == '../.agents/AGENTS.md' ]] || fail 'Claude bridge is not exact'
[[ "$(realpath "$home/.config/opencode/AGENTS.md")" == "$REPO_DIR/packages/common/agents/.agents/AGENTS.md" ]] ||
  fail 'OpenCode bridge has wrong provenance'
[[ ! -e "$home/.local/state/dotfiles/v1/agents.json" && ! -e "$home/.local/state/dotfiles/v2/agents.json" ]] ||
  fail 'package-only Agents wrote deployment state'
run_agents_area "$home" check
assert_native_skills
assert_same "$home/.claude/settings.json" "$TEST_ROOT/claude-settings-reference"
run_agents_area "$home" apply
assert_native_skills
assert_same "$home/.claude/settings.json" "$TEST_ROOT/claude-settings-reference"
run_agents_area "$home" check
assert_native_skills
assert_same "$home/.claude/settings.json" "$TEST_ROOT/claude-settings-reference"
pass

# Launcher injects the overlay, preserves operands/status, rejects competing
# options before --, and ignores functions while guarding recursive aliases.
launcher_home="$(new_home agents-launcher)"
mkdir -p "$launcher_home/.config/dotfiles/claude" "$launcher_home/native-bin"
cp "$overlay" "$work_overlay" "$launcher_home/.config/dotfiles/claude/"
printf '#!/usr/bin/env bash\nprintf "<%%s>\\n" "$@"\nexit "${FAKE_CLAUDE_STATUS:-0}"\n' > "$launcher_home/native-bin/claude"
chmod 0755 "$launcher_home/native-bin/claude"
set +e
output="$(HOME="$launcher_home" PATH="$launcher_home/native-bin:/usr/bin:/bin" FAKE_CLAUDE_STATUS=39 \
  "$launcher" personal 'two words' '' -- --settings operand 2>&1)"
status=$?
set -e
((status == 39)) || fail "Claude launcher changed native status: $status"
expected=$'<--settings>\n<'"$launcher_home"$'/.config/dotfiles/claude/personal.json>\n<two words>\n<>\n<-->\n<--settings>\n<operand>'
[[ "$output" == "$expected" ]] || fail 'Claude launcher changed settings order or operands'
for option in --settings '--settings=other.json'; do
  set +e
  output="$(HOME="$launcher_home" PATH="$launcher_home/native-bin:/usr/bin:/bin" "$launcher" work "$option" 2>&1)"
  status=$?
  set -e
  ((status == 2)) || fail "Claude launcher accepted competing option: $option"
  assert_contains "$output" 'cannot override the managed overlay'
done
set +e
output="$(HOME="$launcher_home" PATH="$launcher_home/empty" /bin/bash "$launcher" personal 2>&1)"
status=$?
set -e
((status == 127)) || fail 'missing native Claude did not return 127'
assert_contains "$output" 'no claude executable found on PATH'
for profile in '' other; do
  set +e
  output="$(HOME="$launcher_home" PATH="$launcher_home/native-bin:/usr/bin:/bin" "$launcher" $profile 2>&1)"
  status=$?
  set -e
  ((status == 2)) || fail "Claude launcher accepted profile: ${profile:-<none>}"
  assert_contains "$output" 'expected profile work or personal'
done
rm "$launcher_home/.config/dotfiles/claude/personal.json"
set +e
output="$(HOME="$launcher_home" PATH="$launcher_home/native-bin:/usr/bin:/bin" "$launcher" personal 2>&1)"
status=$?
set -e
((status == 1)) || fail 'missing Claude overlay did not fail'
assert_contains "$output" 'managed settings overlay is missing or unreadable'
cp "$overlay" "$launcher_home/.config/dotfiles/claude/personal.json"
ln -s "$launcher" "$launcher_home/native-bin/claude-recursive"
mv "$launcher_home/native-bin/claude" "$launcher_home/native-bin/claude-real"
ln -s "$launcher" "$launcher_home/native-bin/claude"
set +e
output="$(HOME="$launcher_home" PATH="$launcher_home/native-bin:/usr/bin:/bin" "$launcher" personal 2>&1)"
status=$?
set -e
((status == 126)) || fail 'recursive Claude alias was accepted'
assert_contains "$output" 'points to this launcher'
pass

# Work loads the key from the environment or the truefoundry bundle, exposes it
# only as the gateway token, and personal never inherits gateway credentials.
env_home="$(new_home agents-launcher-env)"
mkdir -p "$env_home/.config/dotfiles/claude" "$env_home/native-bin" "$env_home/secret-bin" "$env_home/empty-secret-bin"
cp "$overlay" "$work_overlay" "$env_home/.config/dotfiles/claude/"
printf '#!/usr/bin/env bash\nprintf "%%s=%%s\\n" settings "$2" auth "${ANTHROPIC_AUTH_TOKEN-unset}" tfy "${TFY_API_KEY-unset}" base "${ANTHROPIC_BASE_URL-unset}" api "${ANTHROPIC_API_KEY-unset}" oauth "${CLAUDE_CODE_OAUTH_TOKEN-unset}" guard "${DOTFILES_TFY_BUNDLE_LOADED-unset}"\nprintf "<%%s>" "${@:3}"\n' > "$env_home/native-bin/claude"
printf '#!/usr/bin/env bash\n[[ "$1 $2 $3" == "exec-env truefoundry --" ]] || exit 9\nshift 3\nTFY_API_KEY=bundle-key exec "$@"\n' > "$env_home/secret-bin/dotfiles-secret"
printf '#!/usr/bin/env bash\nshift 3\nexec "$@"\n' > "$env_home/empty-secret-bin/dotfiles-secret"
chmod 0755 "$env_home/native-bin/claude" "$env_home/secret-bin/dotfiles-secret" "$env_home/empty-secret-bin/dotfiles-secret"
work_settings="settings=$env_home/.config/dotfiles/claude/work.json"
output="$(HOME="$env_home" PATH="$env_home/native-bin:/usr/bin:/bin" TFY_API_KEY=env-key ANTHROPIC_API_KEY=old \
  CLAUDE_CODE_OAUTH_TOKEN=old "$launcher" work 'two words')"
[[ "$output" == "$work_settings"$'\nauth=env-key\ntfy=unset\nbase=unset\napi=unset\noauth=unset\nguard=unset\n<two words>' ]] ||
  fail 'Claude work launcher did not map the environment key to the gateway token'
output="$(HOME="$env_home" PATH="$env_home/native-bin:$env_home/secret-bin:/usr/bin:/bin" "$launcher" work 'two words')"
work_home="$env_home/.local/share/dotfiles/agents/work/claude"
[[ "$(readlink "$work_home/skills")" == "$env_home/.claude/skills" &&
   "$(readlink "$work_home/CLAUDE.md")" == "$env_home/.claude/CLAUDE.md" ]] ||
  fail 'isolated work home lacks shared skills or instructions'
[[ "$output" == "$work_settings"$'\nauth=bundle-key\ntfy=unset\nbase=unset\napi=unset\noauth=unset\nguard=unset\n<two words>' ]] ||
  fail 'Claude work launcher did not load the truefoundry bundle'
output="$(HOME="$env_home" PATH="$env_home/native-bin:$env_home/secret-bin:/usr/bin:/bin" ANTHROPIC_AUTH_TOKEN=old \
  TFY_API_KEY=leak ANTHROPIC_BASE_URL=http://wrong "$launcher" personal literal)"
[[ "$output" == "settings=$env_home/.config/dotfiles/claude/personal.json"$'\nauth=unset\ntfy=unset\nbase=unset\napi=unset\noauth=unset\nguard=unset\n<literal>' ]] ||
  fail 'Claude personal launcher inherited gateway credentials'
for secret_dir in empty-secret-bin missing-secret-bin; do
  expected='does not set TFY_API_KEY'
  [[ "$secret_dir" == empty-secret-bin ]] || expected='dotfiles-secret is unavailable'
  set +e
  output="$(HOME="$env_home" PATH="$env_home/native-bin:$env_home/$secret_dir:/usr/bin:/bin" "$launcher" work 2>&1)"
  status=$?
  set -e
  ((status == 1)) || fail "Claude work launcher did not fail closed: $expected"
  assert_contains "$output" "$expected"
done
pass

# The retired single-overlay and pstack-models links are reported by check and retired by apply.
retire_home="$(new_home agents-retire-overlay)"
run_agents_area "$retire_home" apply
mkdir -p "$retire_home/.claude/rules"
ln -s "$REPO_DIR/packages/common/agents/.config/dotfiles/claude/settings.json" \
  "$retire_home/.config/dotfiles/claude/settings.json"
ln -s "$REPO_DIR/packages/common/agents/.claude/rules/pstack-models.md" \
  "$retire_home/.claude/rules/pstack-models.md"
expect_agents_failure 'legacy managed Claude overlay or rule link remains' "$retire_home" check
run_agents_area "$retire_home" apply
[[ ! -e "$retire_home/.config/dotfiles/claude/settings.json" && ! -L "$retire_home/.config/dotfiles/claude/settings.json" ]] ||
  fail 'legacy Claude overlay link was not retired'
[[ ! -e "$retire_home/.claude/rules/pstack-models.md" && ! -L "$retire_home/.claude/rules/pstack-models.md" ]] ||
  fail 'legacy Claude pstack rule link was not retired'
run_agents_area "$retire_home" check
for relative in .agents/skills/writing-for-agents/SKILL-MECHANICS.md \
  .agents/skills/setup-domain-modeling/template/docs/adr/AGENTS.md \
  .claude/skills/codex-subagent/SKILL.md; do
  mkdir -p "$retire_home/${relative%/*}"
  ln -s "$REPO_DIR/packages/common/agents/$relative" "$retire_home/$relative"
done
ln -s ../../.agents/skills/setup-domain-modeling "$retire_home/.claude/skills/setup-domain-modeling"
printf 'mine\n' > "$retire_home/.claude/skills/codex-subagent/parallel-worktrees.md"
expect_agents_failure 'obsolete skill links' "$retire_home" check
run_agents_area "$retire_home" apply
[[ ! -L "$retire_home/.agents/skills/writing-for-agents/SKILL-MECHANICS.md" &&
   ! -d "$retire_home/.agents/skills/setup-domain-modeling" &&
   ! -L "$retire_home/.claude/skills/setup-domain-modeling" &&
   ! -L "$retire_home/.claude/skills/codex-subagent/SKILL.md" &&
   $(< "$retire_home/.claude/skills/codex-subagent/parallel-worktrees.md") == mine ]] ||
  fail 'retired skills did not converge safely'
run_agents_area "$retire_home" check
printf 'host-owned\n' > "$retire_home/.config/dotfiles/claude/settings.json"
mkdir -p "$retire_home/.claude/rules"
printf 'host-rule\n' > "$retire_home/.claude/rules/pstack-models.md"
run_agents_area "$retire_home" apply
[[ "$(< "$retire_home/.config/dotfiles/claude/settings.json")" == host-owned &&
  "$(< "$retire_home/.claude/rules/pstack-models.md")" == host-rule ]] ||
  fail 'unrelated Claude settings or rule file was retired'
pass

# Exact existing bridges are adopted derivably; any non-exact bridge refuses.
adopt_home="$(new_home agents-adopt-bridge)"
mkdir -p "$adopt_home/.agents" "$adopt_home/.config/opencode" "$adopt_home/.claude"
ln -s "$(realpath -m -s --relative-to="$adopt_home/.agents" -- \
  "$REPO_DIR/packages/common/agents/.agents/AGENTS.md")" "$adopt_home/.agents/AGENTS.md"
ln -s ../../.agents/AGENTS.md "$adopt_home/.config/opencode/AGENTS.md"
ln -s ../.agents/AGENTS.md "$adopt_home/.claude/CLAUDE.md"
run_agents_area "$adopt_home" apply
run_agents_area "$adopt_home" check

conflict_home="$(new_home agents-bridge-conflict)"
mkdir -p "$conflict_home/.config/opencode"
printf 'foreign\n' > "$conflict_home/.config/opencode/AGENTS.md"
expect_agents_failure 'unrelated destination conflict' "$conflict_home" apply
[[ "$(< "$conflict_home/.config/opencode/AGENTS.md")" == foreign ]] || fail 'bridge conflict was modified'
pass

# Managed skill names are directory boundaries; unrelated skill names survive.
conflict_home="$(new_home agents-skill-conflict)"
mkdir -p "$conflict_home/.agents/skills/grilling"
expect_agents_failure 'personal directory conflicts with managed skill' "$conflict_home" apply
printf 'extra\n' > "$home/.agents/skills/grilling/EXTRA"
expect_agents_failure 'extra file in managed skill directory' "$home" check
rm "$home/.agents/skills/grilling/EXTRA"
conflict_home="$(new_home agents-claude-alias-conflict)"
mkdir -p "$conflict_home/.claude/skills/grilling"
expect_agents_failure 'unrelated destination conflict' "$conflict_home" apply
pass

# Removal refuses a changed bridge before touching package links, then removes only exact ownership.
rm "$home/.claude/skills/handoff"
ln -s ../foreign "$home/.claude/skills/handoff"
expect_agents_failure 'unrelated destination conflict' "$home" remove
[[ -L "$home/.agents/AGENTS.md" && "$(readlink "$home/.claude/skills/handoff")" == ../foreign ]] ||
  fail 'refused removal changed Claude skill ownership'
rm "$home/.claude/skills/handoff"
ln -s ../../.agents/skills/handoff "$home/.claude/skills/handoff"
rm "$home/.config/opencode/AGENTS.md"
ln -s ../foreign "$home/.config/opencode/AGENTS.md"
expect_agents_failure 'unrelated destination conflict' "$home" remove
[[ -L "$home/.agents/AGENTS.md" && "$(readlink "$home/.config/opencode/AGENTS.md")" == ../foreign ]] ||
  fail 'refused removal changed Agents ownership'
rm "$home/.config/opencode/AGENTS.md"
ln -s ../../.agents/AGENTS.md "$home/.config/opencode/AGENTS.md"
run_agents_area "$home" remove
assert_native_skills
for skill in "${MANAGED_SKILLS[@]}"; do
  [[ ! -e "$home/.agents/skills/$skill" && ! -L "$home/.agents/skills/$skill" ]] ||
    fail "managed skill survived removal: $skill"
  [[ ! -e "$home/.claude/skills/$skill" && ! -L "$home/.claude/skills/$skill" ]] ||
    fail "managed Claude alias survived removal: $skill"
done
for path in "${CLAUDE_MANAGED_PATHS[@]}"; do
  [[ ! -e "$home/$path" && ! -L "$home/$path" ]] || fail "Claude managed link survived removal: $path"
done
assert_same "$home/.claude/settings.json" "$TEST_ROOT/claude-settings-reference"
for skill in "${CLAUDE_SKILLS[@]}"; do
  [[ ! -e "$home/.claude/skills/$skill" && ! -L "$home/.claude/skills/$skill" ]] ||
    fail "managed Claude skill survived removal: $skill"
done
for profile in "${CODEX_PROFILE_FILES[@]}"; do
  [[ ! -e "$home/.codex/$profile" && ! -L "$home/.codex/$profile" ]] ||
    fail "managed Codex profile survived removal: $profile"
done
[[ ! -e "$home/.agents/AGENTS.md" && ! -L "$home/.agents/AGENTS.md" ]] || fail 'canonical link survived removal'
[[ ! -e "$home/.config/opencode/AGENTS.md" && ! -L "$home/.config/opencode/AGENTS.md" ]] || fail 'OpenCode bridge survived removal'
[[ ! -e "$home/.claude/CLAUDE.md" && ! -L "$home/.claude/CLAUDE.md" ]] || fail 'Claude bridge survived removal'
[[ "$(< "$home/.agents/skills/unrelated/KEEP")" == 'keep skill' && \
  "$(< "$home/.config/opencode/settings.json")" == 'keep opencode' && \
  "$(< "$home/.claude/settings.json")" == 'keep claude' && \
  "$(< "$home/.claude/skills/unrelated/KEEP")" == 'keep Claude skill' && \
  "$(< "$home/.claude/skills/synced/KEEP")" == 'keep synced skill' ]] || fail 'removal changed unrelated content'
pass

# A conflict at either new destination refuses before creating any package link.
for path in "${CLAUDE_MANAGED_PATHS[@]}"; do
  conflict_home="$(new_home "agents-${path//\//-}-conflict")"
  mkdir -p "$(dirname "$conflict_home/$path")"
  printf 'foreign\n' > "$conflict_home/$path"
  expect_agents_failure 'conflict' "$conflict_home" apply
  [[ "$(< "$conflict_home/$path")" == foreign && ! -e "$conflict_home/.agents/AGENTS.md" ]] ||
    fail "Agents conflict mutated home: $path"
done
pass

# Legacy state is refused with cleanup guidance and never adopted or rewritten.
legacy_home="$(new_home agents-v1)"
mkdir -p "$legacy_home/.local/state/dotfiles/v1"
printf '{}\n' > "$legacy_home/.local/state/dotfiles/v1/agents.json"
expect_agents_failure 'use the legacy checkout to remove it, or clean it up manually' "$legacy_home" apply
[[ "$(< "$legacy_home/.local/state/dotfiles/v1/agents.json")" == '{}' && \
  ! -e "$legacy_home/.local/state/dotfiles/v2" ]] || fail 'v1 refusal mutated deployment state'
pass

printf 'PASS: %s Agents test groups\n' "$TEST_COUNT"
