#!/usr/bin/env bash
# Optional OpenCode profile overlays, native coexistence, and lifecycle.

set -Eeuo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib/harness.sh"

fake_bin="$TEST_ROOT/bin"
install_fake_stow "$fake_bin"
export DBUS_SESSION_BUS_ADDRESS="unix:path=$TEST_ROOT/no-bus" XDG_RUNTIME_DIR="$TEST_ROOT/runtime"
mkdir -m 700 "$XDG_RUNTIME_DIR"
cat > "$fake_bin/systemctl" <<'EOF'
#!/bin/bash
set -eu
echo "$*" >> "$HOME/systemctl.log"
[[ $1 == --user ]]
if [[ -e $HOME/no-manager ]]; then
  echo 'Failed to connect to bus: No medium found' >&2
  exit 1
fi
[[ $2 != daemon-reload ]] || exit 0
[[ $* == *opencode-remote.service* ]]
case $2 in
  show)
    if [[ -f $HOME/active ]]; then cat "$HOME/active"; fi
    [[ -e $HOME/active ]] && echo ActiveState=active || echo ActiveState=inactive
    [[ -e $HOME/enabled ]] && echo UnitFileState=enabled || echo UnitFileState=disabled
    ;;
  is-active) [[ -e $HOME/active ]] && echo active || echo inactive ;;
  is-enabled) [[ -e $HOME/enabled ]] && echo enabled || echo linked ;;
  enable) touch "$HOME/enabled"; [[ $* == *--now* ]] || exit 0 ;;&
  start|restart|enable)
    rm -f "$HOME/active"
    [[ ! -e $HOME/fail-start ]] || exit 1
    secrets="$HOME/.config/dotfiles/local/secrets"
    if [[ -d $secrets ]]; then flock -n "$secrets" true; fi
    python3 - <<'PY' > "$HOME/active"
from pathlib import Path
import tomllib
s = tomllib.loads((Path.home()/'.config/dotfiles/local/opencode-remote.toml').read_text())
print(f"StatusText={s['profile']} :{s['port']} {'local' if s['local'] else 'tailscale'}")
PY
    ;;
  stop) rm -f "$HOME/active" ;;
  disable) rm -f "$HOME/enabled" "$HOME/.config/systemd/user/opencode-remote.service" ;;
  *) exit 2 ;;
esac
EOF
chmod 0755 "$fake_bin/systemctl"
CAPTURE_PATH_PREFIX="$fake_bin"
ubuntu="$(make_host opencode-ubuntu linux ubuntu 24.04)"
native="$(make_host opencode-native linux omarchy 4)"
mkdir -p "$native/usr/share/omarchy"
printf '4.0.0\n' > "$native/usr/share/omarchy/version"
printf '#!/usr/bin/env bash\nexit 0\n' > "$native/usr/bin/omarchy"
chmod 0755 "$native/usr/bin/omarchy"
record_pacman_ownership "$native" 'omarchy 4.0.0-1' /usr/share/omarchy/version /usr/bin/omarchy

seed_native_home() {
  local home="$1"
  mkdir -p "$home/.local/bin" "$home/.config/opencode"
  cat > "$home/.local/bin/opencode" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == --version ]]; then printf '%s\n' "${FAKE_OPENCODE_VERSION:-opencode v2.1.2}"; exit; fi
[[ ! -v OPENCODE_TUI_CONFIG && ! -v OPENCODE_CONFIG_CONTENT && ! -v OPENCODE_SERVER && ! -v OPENCODE_SERVER_URL ]] || exit 99
[[ ! -v EXPECTED_XDG_CONFIG_HOME || "$XDG_CONFIG_HOME" == "$EXPECTED_XDG_CONFIG_HOME" ]] || exit 98
if [[ $DOTFILES_LAUNCH_PROFILE == personal ]]; then
  [[ ! -v TFY_API_KEY ]] || exit 97
else
  [[ $DOTFILES_LAUNCH_PROFILE == work && -n $TFY_API_KEY ]] || exit 97
  [[ ! -v EXPECTED_TFY_API_KEY || "$TFY_API_KEY" == "$EXPECTED_TFY_API_KEY" ]] || exit 97
fi
[[ ! -v DOTFILES_TFY_BUNDLE_LOADED ]] || exit 96
[[ ! -v ANTHROPIC_AUTH_TOKEN && ! -v ANTHROPIC_BASE_URL ]] || exit 95
printf '%s\n' "$OPENCODE_CONFIG" "$OPENCODE_CLI_CONFIG_CONTENT" "$DOTFILES_OPENCODE_PLUGIN_DIR"
printf '<%s>\n' "$@"
exit "${FAKE_OPENCODE_STATUS:-0}"
EOF
  chmod 0755 "$home/.local/bin/opencode"
  printf '{"$schema":"https://opencode.ai/config.json","autoupdate":false}\n' > "$home/.config/opencode/opencode.json"
  printf '{"theme":"system"}\n' > "$home/.config/opencode/tui.json"
  printf '{"theme":{"name":"system"},"animations":false}\n' > "$home/.config/opencode/cli.json"
  printf '{"plugin":["./herdr-tui-session.js"]}\n' > "$home/.config/opencode/tui.jsonc"
  printf 'export default {}\n' > "$home/.config/opencode/herdr-tui-session.js"
  printf 'instructions\n' > "$home/.config/opencode/AGENTS.md"
}

assert_managed_links() {
  local home="$1" path
  for path in \
    .config/dotfiles/opencode/personal.jsonc \
    .config/dotfiles/opencode/cli.json \
    .config/dotfiles/opencode/runtime/index.js \
    .config/dotfiles/opencode/work.jsonc \
    .config/systemd/user/opencode-remote.service \
    .local/bin/opencode-personal \
    .local/bin/opencode-remote \
    .local/bin/opencode-work \
    .local/share/dotfiles/bin/opencode-launch; do
    [[ -L "$home/$path" ]] || fail "OpenCode managed link is absent: $path"
  done
}

# Profiles retain reviewed boundaries, native V2 fields, and distinct mode colors.
personal_profile="$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/personal.jsonc"
work_profile="$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/work.jsonc"
cli_profile="$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/cli.json"
jq -e '
  (has("providers") | not) and .model == "openai/gpt-6.3-astra" and .policies[1].resource == "openai" and (has("instructions") | not) and
  .update == "disable" and
  .plugins == ["-opencode.config.compatibility", "{env:DOTFILES_OPENCODE_PLUGIN_DIR}"] and
  .skills == ["{env:HOME}/.agents/skills"] and
  .experimental == {"todo": true} and
  (.commands.pstack.description | type == "string" and length > 0) and
  (.commands.pstack.template | contains("pstack") and contains("$ARGUMENTS")) and
  .agents.build.color == "#7aa2f7" and .agents.plan.color == "#ff9e64" and
  .agents.explore.model == "openai/gpt-6.2-sol-fast#medium" and
  .agents.general.model == "openai/gpt-6.3-astra#medium" and
  .agents.compaction.model == "openai/gpt-6.2-sol-fast#medium" and
  .agents.title.model == "openai/gpt-6-luna#low" and
  .agents.posthog.model == "openai/gpt-6.2-sol#low" and
  (.agents | has("poteto-agent") | not) and
  (.agents | has("comment-sicko") | not) and
  .mcp.servers.posthog == {"type":"remote","url":"https://mcp.posthog.com/mcp","disabled":false,"codemode":false} and
  (.agents.posthog.system | type == "string" and length > 0)
' "$personal_profile" >/dev/null || fail 'personal OpenCode native ChatGPT OAuth profile drifted'
jq -e -s '
  .[0] as $personal | .[1] as $work |
  ($work | has("model") | not) and
  ($work | has("instructions") | not) and
  $work.permissions == $personal.permissions and
  $work.experimental == $personal.experimental and
  $work.commands == $personal.commands and
  ($work.agents | del(.explore, .general, .compaction, .title, .posthog, .review)) ==
    ($personal.agents | del(.explore, .general, .compaction, .title, .posthog)) and
  ($work.agents.posthog | del(.model, .permissions)) == ($personal.agents.posthog | del(.model, .permissions)) and
  $work.agents.posthog.permissions ==
    $personal.agents.posthog.permissions + [{"action":"subagent","resource":"*","effect":"deny"}] and
  $work.agents.explore.model == "truefoundry-gateway/gemini-group/gemini-4-hydrogen#medium" and
  $work.agents.general.model == "truefoundry-gateway/openai-group/gpt-6.3-astra#medium" and
  $work.agents.compaction.model == "truefoundry-gateway/gemini-group/gemini-4-neon#medium" and
  $work.agents.title.model == "truefoundry-gateway/gemini-group/gemini-4-hydrogen#low" and
  $work.agents.posthog.model == "truefoundry-gateway/gemini-group/gemini-4-hydrogen#medium" and
  $work.agents.review.model == "truefoundry-gateway/claude-group/claude-opus-5-6#high" and
  $work.agents.review.mode == "subagent" and
  ($work.agents.review.system | type == "string" and length > 0) and
  $work.agents.review.permissions[0] == {"action":"*","resource":"*","effect":"deny"} and
  $work.agents.review.permissions[-1] == {"action":"subagent","resource":"*","effect":"deny"} and
  ([$work.agents.review.permissions[] | select(.effect == "allow") | .action] - ["read","grep","glob","skill","external_directory","shell"]) == [] and
  ([$work.agents.review.permissions[] | select(.action == "shell") | .resource] ==
    ["git diff*","git log*","git show*","git status*"]) and
  ([$work.agents[].model | strings | select(startswith("truefoundry-gateway/") | not)] == []) and
  $work.plugins == $personal.plugins and
  $work.skills == $personal.skills and
  $work.mcp == $personal.mcp and
  ($work.providers | keys) == ["truefoundry-gateway"] and
  $work.policies == [
    {"action":"provider.use","resource":"*","effect":"deny"},
    {"action":"provider.use","resource":"truefoundry-gateway","effect":"allow"}
  ] and
  $work.providers["truefoundry-gateway"].package == "aisdk:@ai-sdk/openai-compatible" and
  $work.providers["truefoundry-gateway"].settings == {
    "baseURL":"https://tfy.promptlens.trilogy.com","apiKey":"{env:TFY_API_KEY}"
  } and
  ($work.providers["truefoundry-gateway"].models | keys) == [
    "claude-group/claude-haiku-5-5",
    "claude-group/claude-opus-5-6",
    "claude-group/claude-sonnet-5-6",
    "gemini-group/gemini-4-carbon",
    "gemini-group/gemini-4-hydrogen",
    "gemini-group/gemini-4-neon",
    "openai-group/gpt-6.2-sol",
    "openai-group/gpt-6.3-astra"
  ] and
  ([$work.providers["truefoundry-gateway"].models[] |
    .settings == {"reasoningEffort":"medium"} and
    .variants == [
      {"id":"low","settings":{"reasoningEffort":"low"}},
      {"id":"medium","settings":{"reasoningEffort":"medium"}},
      {"id":"high","settings":{"reasoningEffort":"high"}}
    ]] | all) and
  ([$work.providers["truefoundry-gateway"].models | to_entries[] |
    if (.key | startswith("claude-group/")) then
      .value.limit == {"context":1000000,"output":128000} and .value.compatibility == {"cacheFormat":"anthropic"}
    elif (.key | startswith("openai-group/")) then
      .value.limit == {"context":1050000,"input":922000,"output":128000} and (.value | has("compatibility") | not)
    elif .key == "gemini-group/gemini-4-carbon" then
      .value.limit == {"context":1048576,"output":32768} and (.value | has("compatibility") | not)
    elif (.key | startswith("gemini-group/")) then
      .value.limit == {"context":1048576,"output":65536} and (.value | has("compatibility") | not)
    else false end] | all)
' "$personal_profile" "$work_profile" >/dev/null || fail 'work OpenCode TrueFoundry-only profile drifted'
for profile in "$personal_profile" "$work_profile"; do
  jq -e '
    (has("permission") or has("agent") or has("provider") or has("plugin") | not) and
    .permissions == [
      {"action":"posthog_*","resource":"*","effect":"deny"}
    ]
  ' "$profile" >/dev/null || fail "OpenCode PostHog restrictions drifted: $profile"
done
jq -e '
  ([.agents | to_entries[] | select(.value | has("permissions")) | .key] == ["posthog"]) and
  .agents.posthog.permissions == [
    {"action":"posthog_*","resource":"*","effect":"allow"},
    {"action":"edit","resource":"*","effect":"deny"}
  ]
' "$personal_profile" >/dev/null || fail "OpenCode PostHog restrictions drifted: $personal_profile"
jq -e '
  ([.agents | to_entries[] | select(.value | has("permissions")) | .key] == ["posthog","review"]) and
  .agents.posthog.permissions == [
    {"action":"posthog_*","resource":"*","effect":"allow"},
    {"action":"edit","resource":"*","effect":"deny"},
    {"action":"subagent","resource":"*","effect":"deny"}
  ]
' "$work_profile" >/dev/null || fail "OpenCode PostHog restrictions drifted: $work_profile"
jq -e '.keybinds == {
  "app.exit":"<leader>q",
  "session.queued_prompts":"none",
  "prompt.clear":"<leader>k",
  "prompt.stash":"ctrl+s",
  "prompt.stash.pop":"ctrl+y",
  "prompt.queue":"none",
  "input.newline":"ctrl+return,shift+return,alt+return,ctrl+j"
}' "$cli_profile" >/dev/null || fail 'shared OpenCode CLI bindings drifted'
jq -e 'has("theme") | not' "$cli_profile" >/dev/null || fail 'managed CLI overlay must not override native Omarchy theme'
for profile in "$personal_profile" "$work_profile"; do
  jq -e 'has("theme") | not' "$profile" >/dev/null || fail "profile overrides native theme: $profile"
done
pass

# Both hosts deploy managed links while preserving native and integration files.
for profile_host in "$ubuntu" "$native"; do
  home="$(new_home "apply-${profile_host##*/}")"
  seed_native_home "$home"
  mkdir "$TEST_ROOT/reference-${profile_host##*/}"
  cp -a "$home/.local/bin/opencode" "$TEST_ROOT/reference-${profile_host##*/}/opencode"
  cp -a "$home/.config/opencode/." "$TEST_ROOT/reference-${profile_host##*/}/config"
  install_network_sentinels "$home"
  CAPTURE_PATH_PREFIX="$home/fake-bin:$fake_bin"
  expect_success "$home" "$profile_host" "$DOTFILES" apply opencode
  assert_managed_links "$home"
  [[ ! -s "$home/systemctl.log" ]] || fail 'apply contacted user manager'
  [[ ! -e "$home/enabled" && ! -e "$home/active" ]] || fail 'apply activated OCR'
  [[ -f "$home/.local/bin/opencode" && ! -L "$home/.local/bin/opencode" ]] ||
    fail 'OpenCode replaced the native executable'
  assert_same "$home/.local/bin/opencode" "$TEST_ROOT/reference-${profile_host##*/}/opencode"
  for path in opencode.json cli.json tui.json tui.jsonc herdr-tui-session.js AGENTS.md; do
    assert_same "$home/.config/opencode/$path" "$TEST_ROOT/reference-${profile_host##*/}/config/$path"
  done
  [[ ! -e "$home/.local/state/dotfiles/v2" && ! -e "$home/network-attempted" ]] ||
    fail 'package-only OpenCode wrote state or used the network'
  : > "$home/systemctl.log"
  expect_success "$home" "$profile_host" "$DOTFILES" check opencode
  [[ ! -s "$home/systemctl.log" ]] || fail 'check contacted user manager'
  for state in active enabled; do
    touch "$home/$state"
    expect_failure 'ocr disable' "$home" "$profile_host" "$DOTFILES" remove opencode
    assert_managed_links "$home"
    rm "$home/$state"
  done
  saved="$home/.config/dotfiles/local"
  mkdir -p "$saved/secrets"
  printf 'retain\n' > "$saved/opencode-remote.toml"
  printf 'retain\n' > "$saved/secrets/opencode-remote.env"
  expect_success "$home" "$profile_host" "$DOTFILES" remove opencode
  [[ ! -L "$home/.config/systemd/user/opencode-remote.service" &&
    $(< "$saved/opencode-remote.toml") == retain && $(< "$saved/secrets/opencode-remote.env") == retain ]] ||
    fail 'OCR removal retained unit or changed local files'
done
CAPTURE_PATH_PREFIX="$fake_bin"
pass

# Native theme staging can replace its directory; both profiles continue to use
# the host's system theme without snapshotting theme.name or writing generated state.
themed="$(new_home native-themed)"
seed_native_home "$themed"
touch "$themed/no-manager"
mkdir -p "$themed/.local/state/omarchy/current/theme"
printf 'everforest\n' > "$themed/.local/state/omarchy/current/theme.name"
expect_success "$themed" "$native" "$DOTFILES" apply opencode
for selection in everforest tokyo-night catppuccin unknown; do
  printf '%s\n' "$selection" > "$themed/.local/state/omarchy/current/theme.name"
  for profile in personal work; do
    output="$(HOME="$themed" TFY_API_KEY=fixture-work-key PATH="$themed/.local/bin:/usr/bin:/bin" "$themed/.local/bin/opencode-$profile")"
    [[ "$output" == "$themed/.config/dotfiles/opencode/$profile.jsonc"$'\n'"$(< "$cli_profile")"$'\n'"$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/runtime"$'\n<--standalone>' ]] ||
      fail "native theme change altered $profile launch overlay"
  done
  jq -e '.theme.name == "system"' "$themed/.config/opencode/cli.json" >/dev/null || fail 'native CLI theme was changed'
done
[[ ! -e "$themed/.local/state/dotfiles/theme/current.json" ]] || fail 'OpenCode persisted a second native theme selection'
expect_success "$themed" "$native" "$DOTFILES" check opencode
pass

# Exact links from the previous layout migrate without touching unrelated data.
legacy="$(new_home legacy-apply)"
mkdir -p "$legacy/.config/opencode/profiles" "$legacy/.local/bin"
ln -s "$REPO_DIR/packages/common/opencode/.config/opencode/base.jsonc" "$legacy/.config/opencode/base.jsonc"
ln -s "$REPO_DIR/packages/common/opencode/.config/opencode/dotfiles-tui.jsonc" "$legacy/.config/opencode/dotfiles-tui.jsonc"
ln -s "$REPO_DIR/packages/common/opencode/.config/opencode/profiles/personal.jsonc" "$legacy/.config/opencode/profiles/personal.jsonc"
ln -s "$REPO_DIR/packages/common/opencode/.config/opencode/profiles/work.jsonc" "$legacy/.config/opencode/profiles/work.jsonc"
ln -s "$REPO_DIR/packages/common/opencode/.local/bin/dotfiles-opencode-profile" "$legacy/.local/bin/dotfiles-opencode-profile"
ln -s "$REPO_DIR/packages/common/opencode/.local/bin/opencode" "$legacy/.local/bin/opencode"
ln -s base.jsonc "$legacy/.config/opencode/opencode.jsonc"
printf 'preserve\n' > "$legacy/.config/opencode/unrelated"
expect_success "$legacy" "$ubuntu" "$DOTFILES" apply opencode
assert_managed_links "$legacy"
[[ ! -e "$legacy/.config/opencode/base.jsonc" && ! -L "$legacy/.config/opencode/base.jsonc" &&
  ! -e "$legacy/.config/opencode/opencode.jsonc" && ! -L "$legacy/.config/opencode/opencode.jsonc" &&
  ! -e "$legacy/.local/bin/opencode" && ! -L "$legacy/.local/bin/opencode" &&
  "$(< "$legacy/.config/opencode/unrelated")" == preserve ]] ||
  fail 'OpenCode apply did not migrate exact legacy links safely'
legacy_remove="$(new_home legacy-remove)"
mkdir -p "$legacy_remove/.config/opencode" "$legacy_remove/.local/bin"
ln -s "$REPO_DIR/packages/common/opencode/.config/opencode/base.jsonc" "$legacy_remove/.config/opencode/base.jsonc"
ln -s base.jsonc "$legacy_remove/.config/opencode/opencode.jsonc"
ln -s "$REPO_DIR/packages/common/opencode/.local/bin/opencode" "$legacy_remove/.local/bin/opencode"
expect_success "$legacy_remove" "$ubuntu" "$DOTFILES" remove opencode
[[ ! -e "$legacy_remove/.config/opencode/base.jsonc" && ! -L "$legacy_remove/.config/opencode/base.jsonc" &&
  ! -e "$legacy_remove/.local/bin/opencode" && ! -L "$legacy_remove/.local/bin/opencode" ]] ||
  fail 'OpenCode removal retained exact legacy links'
pass

# Named launchers select exact overlays and preserve arguments and status.
home="$(new_home launcher)"
seed_native_home "$home"
expect_success "$home" "$ubuntu" "$DOTFILES" apply opencode
launcher_path="$home/.local/bin:/usr/bin:/bin"
set +e
output="$(HOME="$home" PATH="$launcher_path" OPENCODE_DISABLE_CLAUDE_CODE=0 FAKE_OPENCODE_STATUS=37 \
  "$home/.local/bin/opencode-personal" 'two words' '' -- '*' 2>&1)"
status=$?
set -e
((status == 37)) || fail "OpenCode launcher changed status: $status"
expected="$home/.config/dotfiles/opencode/personal.jsonc"$'\n'"$(< "$cli_profile")"$'\n'"$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/runtime"$'\n<--standalone>\n<two words>\n<>\n<-->\n<*>'
[[ "$output" == "$expected" ]] || fail 'personal launcher changed overlays or arguments'
output="$(HOME="$home" TFY_API_KEY=fixture-work-key PATH="$launcher_path" OPENCODE_DISABLE_CLAUDE_CODE=0 "$home/.local/bin/opencode-work" literal)"
[[ "$output" == "$home/.config/dotfiles/opencode/work.jsonc"$'\n'"$(< "$cli_profile")"$'\n'"$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/runtime"$'\n<--standalone>\n<literal>' ]] ||
  fail 'work launcher selected the wrong overlays'
set +e
mkdir "$home/no-runtime"
ln -s /usr/bin/{realpath,dirname} "$home/no-runtime/"
output="$(HOME="$home" PATH="$home/no-runtime" /bin/bash "$home/.local/share/dotfiles/bin/opencode-launch" personal 2>&1)"
status=$?
set -e
((status == 127)) || fail 'missing OpenCode executable did not return 127'
assert_contains "$output" 'no opencode executable found on PATH'
set +e
HOME="$home" PATH="$launcher_path" "$home/.local/share/dotfiles/bin/opencode-launch" invalid >/dev/null 2>&1
status=$?
set -e
((status == 2)) || fail 'invalid OpenCode profile did not return 2'
pass

# Every loaded global filename rejects top-level plugin/provider declarations.
for name in config.json opencode.json opencode.jsonc; do
  for key in plugin provider plugins providers; do
    conflict="$(new_home "global-${name//./-}-$key")"
    mkdir -p "$conflict/.config/opencode"
    printf '{"%s":null}\n' "$key" > "$conflict/.config/opencode/$name"
    expect_failure 'declares plugin or provider settings' "$conflict" "$ubuntu" "$DOTFILES" apply opencode
    [[ ! -e "$conflict/.config/dotfiles/opencode/personal.jsonc" ]] ||
      fail 'global OpenCode conflict mutated the home'
  done
done
jsonc_home="$(new_home global-jsonc)"
mkdir -p "$jsonc_home/.config/opencode"
printf '// accepted subset\n{\n  "autoupdate": false,\n}\n' > "$jsonc_home/.config/opencode/opencode.jsonc"
expect_success "$jsonc_home" "$ubuntu" "$DOTFILES" apply opencode
malformed="$(new_home global-malformed)"
mkdir -p "$malformed/.config/opencode"
printf '{broken\n' > "$malformed/.config/opencode/opencode.json"
expect_failure 'invalid JSON/JSONC' "$malformed" "$ubuntu" "$DOTFILES" apply opencode
directory="$(new_home global-directory)"
mkdir -p "$directory/.config/opencode/opencode.json"
expect_failure 'not a readable EUID-owned regular file' "$directory" "$ubuntu" "$DOTFILES" apply opencode
symlink="$(new_home global-symlink)"
mkdir -p "$symlink/.config/opencode"
printf '{}\n' > "$symlink/elsewhere"
ln -s "$symlink/elsewhere" "$symlink/.config/opencode/opencode.json"
expect_failure 'not a readable EUID-owned regular file' "$symlink" "$ubuntu" "$DOTFILES" apply opencode
pass

# Removal ignores malformed host config, removes only managed links, and converges.
printf '{broken\n' > "$home/.config/opencode/opencode.json"
cp -a "$home/.local/bin/opencode" "$TEST_ROOT/removal-opencode"
mkdir "$TEST_ROOT/removal-config"
cp -a "$home/.config/opencode/." "$TEST_ROOT/removal-config"
expect_success "$home" "$ubuntu" "$DOTFILES" remove opencode
for path in \
  .config/dotfiles/opencode/personal.jsonc \
  .config/dotfiles/opencode/cli.json \
  .config/dotfiles/opencode/runtime/index.js \
  .config/dotfiles/opencode/work.jsonc \
  .config/systemd/user/opencode-remote.service \
  .local/bin/opencode-personal \
  .local/bin/opencode-remote \
  .local/bin/opencode-work \
  .local/share/dotfiles/bin/opencode-launch; do
  [[ ! -e "$home/$path" && ! -L "$home/$path" ]] || fail "OpenCode removal retained managed link: $path"
done
[[ -f "$home/.local/bin/opencode" ]] ||
  fail 'OpenCode removal retained managed links or removed native executable'
assert_same "$home/.local/bin/opencode" "$TEST_ROOT/removal-opencode"
for path in opencode.json cli.json tui.json tui.jsonc herdr-tui-session.js AGENTS.md; do
  assert_same "$home/.config/opencode/$path" "$TEST_ROOT/removal-config/$path"
done
expect_success "$home" "$ubuntu" "$DOTFILES" remove opencode
pass

# Managed namespace conflicts refuse before mutation.
overlay_conflict="$(new_home overlay-conflict)"
mkdir -p "$overlay_conflict/.config/dotfiles/opencode"
printf '{"host_owned":true}\n' > "$overlay_conflict/.config/dotfiles/opencode/cli.json"
expect_failure 'conflict' "$overlay_conflict" "$ubuntu" "$DOTFILES" apply opencode
[[ ! -e "$overlay_conflict/.config/dotfiles/opencode/personal.jsonc" &&
  "$(< "$overlay_conflict/.config/dotfiles/opencode/cli.json")" == '{"host_owned":true}' ]] ||
  fail 'OpenCode overlay conflict mutated the home'
pass

# Argumentless removal includes deployed optional package-only ownership.
default_home="$(new_home default-remove)"
seed_native_home "$default_home"
rm "$default_home/.config/opencode/AGENTS.md"
expect_success "$default_home" "$ubuntu" "$DOTFILES" apply opencode
expect_success "$default_home" "$ubuntu" "$DOTFILES" remove
[[ ! -e "$default_home/.config/dotfiles/opencode/personal.jsonc" &&
  -f "$default_home/.local/bin/opencode" && ! -L "$default_home/.local/bin/opencode" ]] ||
  fail 'default removal retained optional links or removed native executable'
pass

# Retire only exact trial and retired pstack links, retaining runtime/history and unrelated files.
trial="$(new_home trial-retirement)"
seed_native_home "$trial"
mkdir -p "$trial/.config/dotfiles/opencode/v2-shell" "$trial/.config/dotfiles/opencode/pstack" "$trial/.local/share/opencode-v2/personal" "$trial/.local/share/opencode-v2-runtime"
for path in .config/dotfiles/opencode/tui.jsonc .config/dotfiles/opencode/v2-cli.json \
  .config/dotfiles/opencode/v2-personal.jsonc .config/dotfiles/opencode/v2-shell/index.js .local/bin/opencode-v2 \
  .config/dotfiles/opencode/pstack/adapter.md .config/dotfiles/opencode/pstack/models-personal.md \
  .config/dotfiles/opencode/pstack/models-work.md; do
  ln -s "$REPO_DIR/packages/common/opencode/$path" "$trial/$path"
done
printf 'history\n' > "$trial/.local/share/opencode-v2/personal/history"
printf 'runtime\n' > "$trial/.local/share/opencode-v2-runtime/preserve"
printf 'unrelated\n' > "$trial/.config/dotfiles/opencode/v2-shell/unrelated"
expect_failure 'legacy managed OpenCode links remain' "$trial" "$ubuntu" "$DOTFILES" check opencode
expect_success "$trial" "$ubuntu" "$DOTFILES" apply opencode
for path in .config/dotfiles/opencode/tui.jsonc .config/dotfiles/opencode/v2-cli.json \
  .config/dotfiles/opencode/v2-personal.jsonc .config/dotfiles/opencode/v2-shell/index.js .local/bin/opencode-v2 \
  .config/dotfiles/opencode/pstack/adapter.md .config/dotfiles/opencode/pstack/models-personal.md \
  .config/dotfiles/opencode/pstack/models-work.md .config/dotfiles/opencode/pstack; do
  [[ ! -e "$trial/$path" && ! -L "$trial/$path" ]] || fail "retained trial or pstack link: $path"
done
expect_success "$trial" "$ubuntu" "$DOTFILES" check opencode
expect_success "$trial" "$ubuntu" "$DOTFILES" remove opencode
[[ "$(< "$trial/.local/share/opencode-v2/personal/history")" == history &&
  "$(< "$trial/.local/share/opencode-v2-runtime/preserve")" == runtime &&
  "$(< "$trial/.config/dotfiles/opencode/v2-shell/unrelated")" == unrelated ]] || fail 'trial retirement deleted application data'
printf 'foreign\n' > "$trial/.local/bin/opencode-v2"
expect_success "$trial" "$ubuntu" "$DOTFILES" apply opencode
[[ "$(< "$trial/.local/bin/opencode-v2")" == foreign ]] || fail 'retirement overwrote unrelated launcher'
ln -s "$trial/.local/bin/opencode-v2" "$trial/.config/dotfiles/opencode/v2-personal.jsonc"
expect_success "$trial" "$ubuntu" "$DOTFILES" apply opencode
[[ -L "$trial/.config/dotfiles/opencode/v2-personal.jsonc" &&
  "$(readlink "$trial/.config/dotfiles/opencode/v2-personal.jsonc")" == "$trial/.local/bin/opencode-v2" ]] ||
  fail 'retirement removed an unrelated symlink'
pass

# Profile server commands are private; inherited server/overlay overrides cleared.
for profile in personal work; do
  for command in run mini api models; do
    output="$(HOME="$themed" PATH="$themed/.local/bin:/usr/bin:/bin" OPENCODE_TUI_CONFIG=/old \
      XDG_CONFIG_HOME=/original/config EXPECTED_XDG_CONFIG_HOME=/original/config \
      TFY_API_KEY=fixture-work-key EXPECTED_TFY_API_KEY=fixture-work-key \
      OPENCODE_CONFIG_CONTENT='{}' OPENCODE_SERVER=http://wrong OPENCODE_SERVER_URL=http://wrong \
      "$themed/.local/bin/opencode-$profile" "$command" 'two words' '')"
    assert_contains "$output" $'<'"$command"$'>\n<--standalone>\n<two words>\n<>'
  done
  output="$(HOME="$themed" PATH="$themed/.local/bin:/usr/bin:/bin" TFY_API_KEY=fixture-work-key \
    "$themed/.local/bin/opencode-$profile" auth login openai)"
  assert_contains "$output" $'<auth>\n<login>\n<--standalone>\n<openai>'
  for command in mcp service reload pair; do
    if HOME="$themed" "$themed/.local/bin/opencode-$profile" "$command" >/dev/null 2>&1; then
      fail "profile command could accidentally reuse shared service: $command"
    fi
  done
  if HOME="$themed" "$themed/.local/bin/opencode-$profile" --server=http://wrong >/dev/null 2>&1; then
    fail 'profile accepted an external server'
  fi
done
pass

# Work loads a missing key from the truefoundry bundle once, fails closed when
# it cannot, and personal never consults the bundle.
output="$(env -u TFY_API_KEY HOME="$themed" PATH="$themed/.local/bin:/usr/bin:/bin" \
  DOTFILES_CLAUDE_PROFILE=work DOTFILES_LAUNCH_PROFILE=work \
  ANTHROPIC_BASE_URL=https://tfy.promptlens.trilogy.com ANTHROPIC_AUTH_TOKEN=nested-key \
  EXPECTED_TFY_API_KEY=nested-key "$themed/.local/bin/opencode-work" run nested)"
assert_contains "$output" '<nested>'
secret_bin="$TEST_ROOT/secret-bin"
mkdir -p "$secret_bin/bundle" "$secret_bin/empty" "$secret_bin/missing"
printf '#!/usr/bin/env bash\n[[ "$1 $2 $3" == "exec-env truefoundry --" ]] || exit 9\nshift 3\nTFY_API_KEY=bundle-key exec "$@"\n' > "$secret_bin/bundle/dotfiles-secret"
printf '#!/usr/bin/env bash\nshift 3\nexec "$@"\n' > "$secret_bin/empty/dotfiles-secret"
chmod 0755 "$secret_bin/bundle/dotfiles-secret" "$secret_bin/empty/dotfiles-secret"
output="$(HOME="$themed" PATH="$themed/.local/bin:$secret_bin/bundle:/usr/bin:/bin" EXPECTED_TFY_API_KEY=bundle-key \
  "$themed/.local/bin/opencode-work" run 'two words')"
assert_contains "$output" $'<run>\n<--standalone>\n<two words>'
output="$(HOME="$themed" PATH="$themed/.local/bin:$secret_bin/empty:/usr/bin:/bin" "$themed/.local/bin/opencode-personal" literal)"
assert_contains "$output" $'<--standalone>\n<literal>'
for case_dir in empty missing; do
  expected='does not set TFY_API_KEY'
  [[ "$case_dir" == empty ]] || expected='dotfiles-secret is unavailable'
  set +e
  output="$(HOME="$themed" PATH="$themed/.local/bin:$secret_bin/$case_dir:/usr/bin:/bin" "$themed/.local/bin/opencode-work" 2>&1)"
  status=$?
  set -e
  ((status == 1)) || fail "OpenCode work launcher did not fail closed: $expected"
  assert_contains "$output" "$expected"
done
pass

if HOME="$themed" PATH="$themed/.local/bin:/usr/bin:/bin" FAKE_OPENCODE_VERSION=1.19.0 \
  "$themed/.local/bin/opencode-personal" >/dev/null 2>&1; then
  fail 'native V2 profile launched against V1'
fi

# Exercise the supervisor with real loopback sockets but no host Serve changes.
env -i HOME="$themed" DOTFILES_AGENT_PROFILE=personal DBUS_SESSION_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS" \
  XDG_RUNTIME_DIR="$XDG_RUNTIME_DIR" PATH="$themed/.local/bin:$REPO_DIR/packages/common/bash/.local/bin:/usr/bin:/bin" \
  FAKE_BIN="$fake_bin" \
  python3 -I - <<'PY'
import os, signal, socket, subprocess as sp, time, tomllib
from pathlib import Path

home = Path.home()
bin = home / '.local/bin'
remote = bin / 'opencode-remote'
with socket.socket() as probe:
    probe.bind(('127.0.0.1', 0))
    port = probe.getsockname()[1]
(bin / 'opencode').write_text('''#!/usr/bin/python3
import os, socket, sys
from pathlib import Path
if sys.argv[1] == '--version':
    print('opencode v2.5.1')
    sys.exit()
assert sys.argv[1:] == ['serve', '--hostname', '127.0.0.1', '--port', os.environ['PORT']]
assert len(os.environ['OPENCODE_PASSWORD']) == 64
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(('127.0.0.1', int(sys.argv[-1])))
s.listen()
Path.home().joinpath('started').write_text(os.environ['DOTFILES_LAUNCH_PROFILE'])
while True: s.accept()[0].close()
''')
ts = bin / 'tailscale'
ts.write_text('''#!/bin/bash
set -eu
[[ ! -v OPENCODE_PASSWORD ]]
if [[ $* == 'serve status --json' ]]; then echo "$MAP"; exit; fi
[[ $* == "serve --https=$PORT http://127.0.0.1:$PORT" ]]
echo $$ > "$HOME/proxy"
exec sleep 30
''')
ts.chmod(0o755)
os.environ.update(PORT=str(port), MAP='{}')
manager = bin / 'systemctl'
manager.symlink_to(Path(os.environ['FAKE_BIN']) / 'systemctl')
trace = home / 'systemctl.log'
trace.unlink(missing_ok=True)
journal = bin / 'journalctl'
journal.write_text('#!/bin/sh\necho "$*"\n')
journal.chmod(0o755)
def run(*args, ok=True, combined=False):
    result = sp.run([remote, *args], capture_output=True, timeout=5)
    assert (result.returncode == 0) == ok, result.stderr
    return (result.stdout + result.stderr if combined else result.stdout).strip()

bundle = home / '.config/dotfiles/local/secrets/opencode-remote.env'
settings = bundle.parent.parent / 'opencode-remote.toml'
before = set(home.rglob('*'))
for args in ((), ('help',), ('--help',)):
    usage = run(*args)
    assert b'usage' in usage.lower() and b'serve' in usage
assert set(home.rglob('*')) == before
run('config')
assert not settings.exists()
assert b'unavailable' in run('status', '-p', str(port), combined=True).lower()
for args in (('--local',), ('-p', '4097'), ('--port', '4097')):
    assert b'serve' in run(*args, ok=False, combined=True)
run('serve', '--profile', 'auto', ok=False)
run('serve', '--copy', ok=False)
run('status', '--local', ok=False)
for invalid in ('0', '1023', '65536', 'abc'):
    run('status', '-p', invalid, ok=False)
    run('serve', '--port', invalid, ok=False)
for action in ('pw', 'password', 'rotate'):
    run(action, '--port', '4096', ok=False)
assert not bundle.exists()
run('start', '--local', '-p', str(port), ok=False)
with socket.socket() as busy:
    busy.bind(('127.0.0.1', port))
    assert b'bind' in run('serve', '--local', '-p', str(port), ok=False, combined=True)
os.environ['MAP'] = '{"Foreground":{"id":{"TCP":{"443":{"TCPForward":"127.0.0.1:%d"}}}}}' % port
assert f'TCP forward to :{port}'.encode() in run('status', '-p', str(port))
assert b'mapping' in run('serve', '--local', '-p', str(port), ok=False, combined=True)
os.environ['MAP'] = '{"TCP":{"443":{"TCPForward":"127.0.0.1:8443"}}}'
proxy = home / 'proxy'
settings.parent.mkdir(mode=0o700, exist_ok=True)
settings.write_text('profile="personal"\nport=1024\nlocal=true\n')
settings.chmod(0o600)
started = home / 'started'
os.environ.update(DOTFILES_AGENT_PROFILE='work', TFY_API_KEY='fixture-work-key')
for args, marker, profile in [(['--local', '--profile', 'personal'], started, 'personal'), ([], proxy, 'work')]:
    started.unlink(missing_ok=True)
    proc = sp.Popen([remote, 'serve', '--port', str(port), *args], stdout=sp.PIPE, stderr=sp.STDOUT)
    try:
        for _ in range(100):
            if marker.exists() or proc.poll() is not None: break
            time.sleep(.05)
        assert marker.exists() and proxy.exists() == (not args)
        assert started.read_text() == profile
        if args:
            first = run('password')
            assert len(first) == 64 and bundle.stat().st_mode & 0o777 == 0o600
        assert b'stop' in run('rotate', ok=False, combined=True).lower()
        if args:
            (home / 'no-manager').unlink()
            assert b'stop' in run('enable', ok=False, combined=True).lower()
            assert not (home / 'enabled').exists()
            (home / 'no-manager').touch()
        run('serve', '--local', '-p', '8080', ok=False)
        assert run('pw') == run('password') == first
        assert first not in run('status', '-p', str(port), combined=True)
        assert first not in run('help', combined=True)
    finally:
        proc.send_signal(signal.SIGINT if args else signal.SIGTERM)
        output, _ = proc.communicate(timeout=8)
    assert proc.returncode == 0 and first not in output and b'\x1b[' not in output
    with socket.socket() as released:
        released.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        released.bind(('127.0.0.1', port))
assert not Path('/proc', proxy.read_text().strip()).exists()
(home / 'no-manager').unlink()
bundle.chmod(0o644)
run('rotate', ok=False)
bundle.chmod(0o600)
for tool in ('clip.exe', 'wl-copy'):
    stub = bin / tool
    stub.write_text('#!/bin/sh\n[ "$#" = 0 ] || exit 1\ncat > "$HOME/clipboard"\n')
    stub.chmod(0o755)
clip = home / 'clipboard'
for action in ('password', 'pw'):
    assert first not in run(action, '--copy') and clip.read_bytes() == first
    clip.unlink()
result = run('rotate', '--copy')
second = run('password')
assert second != first and second not in result and clip.read_bytes() == second
for tool in ('clip.exe', 'wl-copy'):
    (bin / tool).write_text('#!/bin/sh\nexit 1\n')
run('rotate', '--copy', ok=False)
assert run('password') != second
run('status', '--copy', ok=False)

active, enabled = home / 'active', home / 'enabled'
failure = home / 'fail-start'
def saved(profile, port, local):
    assert settings.stat().st_mode & 0o777 == 0o600
    assert tomllib.loads(settings.read_text()) == dict(profile=profile, port=port, local=local)

valid = settings.read_text()
for invalid in ('[', valid.replace('personal', 'auto'), valid.replace('1024', 'true'),
                valid.replace('1024', '65536'), valid.replace('true', '1'), valid + 'extra=1\n'):
    settings.write_text(invalid)
    run('start', '--profile', 'work', ok=False)
    assert settings.read_text() == invalid and not active.exists()
settings.write_text(valid)
settings.chmod(0o666)
run('start', ok=False)
settings.chmod(0o600)
target = home / 'foreign'
settings.rename(target)
settings.symlink_to(target)
run('start', '--tailscale', ok=False)
assert target.read_text() == valid and settings.is_symlink()
settings.unlink()
run('start', '--local', '--tailscale', ok=False)
failure.touch()
run('start', '-p', str(port), '--local', ok=False)
assert not active.exists()
saved('work', port, True)
failure.unlink()
os.environ['DOTFILES_AGENT_PROFILE'] = 'personal'
run('start')
assert active.exists() and not enabled.exists()
saved('work', port, True)
trace.write_text('')
run('start')
run('enable')
run('enable')
assert active.exists() and enabled.exists() and 'restart' not in trace.read_text()
active.write_text('StatusText=personal :4096 tailscale\n')
run('start')
assert 'restart' in trace.read_text()
trace.write_text('')
run('start', '--tailscale', '--profile', 'personal')
assert 'restart' in trace.read_text()
saved('personal', port, False)
config = run('config')
assert str(settings).encode() in config and b'personal' in config and str(port).encode() in config
state = run('status').lower()
assert b'active' in state and b'enabled' in state and f':{port}'.encode() in state
with socket.socket() as other:
    other.bind(('127.0.0.1', 0))
    probe_port = str(other.getsockname()[1])
    assert f':{probe_port}'.encode() in run('status', '-p', probe_port)
logs = run('logs')
assert b'--user' in logs and b'opencode-remote.service' in logs and b'-f' in logs
run('restart')
previous = run('pw')
trace.write_text('')
message = run('rotate', '--copy', ok=False, combined=True)
current = run('pw')
assert current != previous and current not in message and previous not in state + config
assert active.exists() and enabled.exists()
calls = trace.read_text()
assert calls.index('--user stop') < calls.index('--user start')
failure.touch()
message = run('rotate', '--copy', ok=False, combined=True)
assert b'password' in message and run('pw') != current and not active.exists() and enabled.exists()
failure.unlink()
run('start')
run('stop')
assert not active.exists() and enabled.exists()
password = run('rotate')
assert not active.exists() and enabled.exists()
run('enable')
run('disable')
assert (home / '.config/systemd/user/opencode-remote.service').is_symlink()
assert not active.exists() and not enabled.exists() and run('pw') == password
saved('personal', port, False)

os.environ['DOTFILES_AGENT_PROFILE'] = 'work'
proxy.unlink()
started.unlink()
proc = sp.Popen([remote, '_service'], stdout=sp.PIPE, stderr=sp.STDOUT, cwd=home)
try:
    for _ in range(100):
        if proxy.exists() or proc.poll() is not None: break
        time.sleep(.05)
    assert proxy.exists() and started.read_text() == 'personal'
finally:
    proc.terminate()
    journal_output, _ = proc.communicate(timeout=8)
assert proc.returncode == 0 and not Path('/proc', proxy.read_text().strip()).exists()
assert b'Ctrl+C' not in journal_output and password not in journal_output + trace.read_bytes() + settings.read_bytes()
PY
pass

printf 'PASS: %s OpenCode test groups\n' "$TEST_COUNT"
