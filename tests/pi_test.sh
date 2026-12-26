#!/usr/bin/env bash
# Optional Pi profile overlays, isolated state dirs, launchers, and lifecycle.

set -Eeuo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib/harness.sh"

fake_bin="$TEST_ROOT/bin"
install_fake_stow "$fake_bin"
CAPTURE_PATH_PREFIX="$fake_bin"
ubuntu="$(make_host pi-ubuntu linux ubuntu 24.04)"
native="$(make_host pi-native linux omarchy 4)"
mkdir -p "$native/usr/share/omarchy"
printf '4.0.0\n' > "$native/usr/share/omarchy/version"
printf '#!/usr/bin/env bash\nexit 0\n' > "$native/usr/bin/omarchy"
chmod 0755 "$native/usr/bin/omarchy"
record_pacman_ownership "$native" 'omarchy 4.0.0-1' /usr/share/omarchy/version /usr/bin/omarchy

seed_host_home() {
  local home="$1"
  mkdir -p "$home/.local/bin" "$home/.pi/agent" "$home/.agents/skills/discuss"
  cat > "$home/.local/bin/pi" <<'EOF'
#!/usr/bin/env bash
if [[ $DOTFILES_LAUNCH_PROFILE == personal ]]; then
  [[ ! -v TFY_API_KEY ]] || exit 97
else
  [[ $DOTFILES_LAUNCH_PROFILE == work && -n $TFY_API_KEY ]] || exit 97
  [[ ! -v EXPECTED_TFY_API_KEY || "$TFY_API_KEY" == "$EXPECTED_TFY_API_KEY" ]] || exit 97
fi
[[ ! -v DOTFILES_TFY_BUNDLE_LOADED ]] || exit 96
[[ ! -v ANTHROPIC_AUTH_TOKEN && ! -v ANTHROPIC_BASE_URL && ! -v DOTFILES_CLAUDE_PROFILE ]] || exit 95
[[ ! -v OPENAI_API_KEY && ! -v ANTHROPIC_API_KEY && ! -v GEMINI_API_KEY ]] || exit 94
printf '%s\n' "$PI_CODING_AGENT_DIR"
printf '<%s>\n' "$@"
exit "${FAKE_PI_STATUS:-0}"
EOF
  chmod 0755 "$home/.local/bin/pi"
  printf '{"host":true}\n' > "$home/.pi/agent/settings.json"
  printf '# shared instructions\n' > "$home/.agents/AGENTS.md"
  printf '# discuss skill\n' > "$home/.agents/skills/discuss/SKILL.md"
}

assert_managed_links() {
  local home="$1" path
  for path in \
    .config/dotfiles/pi/common/keybindings.json \
    .config/dotfiles/pi/common/mcp.json \
    .config/dotfiles/pi/common/prompts/pstack.md \
    .config/dotfiles/pi/personal/settings.json \
    .config/dotfiles/pi/work/models.json \
    .config/dotfiles/pi/work/settings.json \
    .local/bin/pi-personal \
    .local/bin/pi-work \
    .local/share/dotfiles/bin/pi-launch; do
    [[ -L "$home/$path" ]] || fail "Pi managed link is absent: $path"
  done
}

# Profile boundaries: personal reaches only openai-codex, work reaches only
# truefoundry-gateway with an env-interpolated key, and both disable builtin:mcp.
personal_settings="$REPO_DIR/packages/common/pi/.config/dotfiles/pi/personal/settings.json"
work_settings="$REPO_DIR/packages/common/pi/.config/dotfiles/pi/work/settings.json"
work_models="$REPO_DIR/packages/common/pi/.config/dotfiles/pi/work/models.json"
jq -e '
  .enabledModels == ["openai-codex/*"] and
  (.extensions | index("-builtin:mcp") != null)
' "$personal_settings" >/dev/null || fail 'personal Pi profile boundaries drifted'
jq -e '
  .enabledModels == ["truefoundry-gateway/**"] and
  (.extensions | index("-builtin:mcp") != null)
' "$work_settings" >/dev/null || fail 'work Pi profile boundaries drifted'
jq -e '
  (.providers | keys) == ["truefoundry-gateway"] and
  .providers["truefoundry-gateway"].apiKey == "$TFY_API_KEY"
' "$work_models" >/dev/null || fail 'work Pi models.json can reach beyond TrueFoundry or leaks key'
pass

# Both hosts deploy managed links while preserving host runtime and ~/.pi/agent,
# write no deployment state or network traffic, and preserve state dir on remove.
for profile_host in "$ubuntu" "$native"; do
  home="$(new_home "apply-${profile_host##*/}")"
  seed_host_home "$home"
  install_network_sentinels "$home"
  CAPTURE_PATH_PREFIX="$home/fake-bin:$fake_bin"
  expect_success "$home" "$profile_host" "$DOTFILES" apply pi
  assert_managed_links "$home"
  [[ -f "$home/.local/bin/pi" && ! -L "$home/.local/bin/pi" ]] || fail 'Pi replaced host executable'
  [[ "$(< "$home/.pi/agent/settings.json")" == '{"host":true}' ]] || fail 'Pi touched host ~/.pi/agent'
  [[ ! -e "$home/.local/state/dotfiles/v2" && ! -e "$home/network-attempted" ]] ||
    fail 'package-only Pi wrote state or used the network'
  expect_success "$home" "$profile_host" "$DOTFILES" check pi
  mkdir -p "$home/.local/state/dotfiles/pi/personal/sessions"
  printf '{"token":"keep"}\n' > "$home/.local/state/dotfiles/pi/personal/auth.json"
  printf 'session\n' > "$home/.local/state/dotfiles/pi/personal/sessions/s1.jsonl"
  expect_success "$home" "$profile_host" "$DOTFILES" remove pi
  [[ ! -L "$home/.local/bin/pi-personal" && ! -L "$home/.local/bin/pi-work" &&
     ! -L "$home/.local/share/dotfiles/bin/pi-launch" ]] || fail 'Pi removal retained managed links'
  [[ "$(< "$home/.local/state/dotfiles/pi/personal/auth.json")" == '{"token":"keep"}' &&
     "$(< "$home/.local/state/dotfiles/pi/personal/sessions/s1.jsonl")" == session ]] ||
    fail 'Pi removal touched profile auth or sessions'
  expect_success "$home" "$profile_host" "$DOTFILES" remove pi
done
CAPTURE_PATH_PREFIX="$fake_bin"
pass

# Managed namespace conflicts refuse before mutation, and argumentless remove
# cleans up optional Pi ownership.
conflict_home="$(new_home conflict)"
mkdir -p "$conflict_home/.config/dotfiles/pi/common"
printf '{"host":true}\n' > "$conflict_home/.config/dotfiles/pi/common/mcp.json"
expect_failure 'conflict' "$conflict_home" "$ubuntu" "$DOTFILES" apply pi
[[ ! -e "$conflict_home/.local/bin/pi-personal" &&
   "$(< "$conflict_home/.config/dotfiles/pi/common/mcp.json")" == '{"host":true}' ]] ||
  fail 'Pi namespace conflict mutated home'

default_home="$(new_home default-remove)"
seed_host_home "$default_home"
rm -rf "$default_home/.agents"
expect_success "$default_home" "$ubuntu" "$DOTFILES" apply pi
expect_success "$default_home" "$ubuntu" "$DOTFILES" remove
[[ ! -e "$default_home/.local/bin/pi-personal" && -f "$default_home/.local/bin/pi" && ! -L "$default_home/.local/bin/pi" ]] ||
  fail 'default removal retained optional Pi links or removed host binary'
pass

# Launchers hydrate isolated 0700 state dirs, preserve args/status, handle
# missing runtime and invalid profiles, and refuse conflicting state files.
home="$(new_home launcher)"
seed_host_home "$home"
expect_success "$home" "$ubuntu" "$DOTFILES" apply pi
launcher_path="$home/.local/bin:/usr/bin:/bin"

set +e
output="$(HOME="$home" TFY_API_KEY=leaked OPENAI_API_KEY=leaked ANTHROPIC_API_KEY=leaked GEMINI_API_KEY=leaked \
  PATH="$launcher_path" FAKE_PI_STATUS=37 \
  "$home/.local/bin/pi-personal" 'two words' '' -- '*' 2>&1)"
status=$?
set -e
((status == 37)) || fail "pi-personal changed exit status: $status"
personal_state="$home/.local/state/dotfiles/pi/personal"
[[ "$output" == "$personal_state"$'\n<two words>\n<>\n<-->\n<*>' ]] ||
  fail "pi-personal changed state dir or arguments: $output"
[[ "$(stat -c %a "$personal_state")" == 700 ]] || fail 'personal state dir is not 0700'
[[ -f "$personal_state/settings.json" && ! -L "$personal_state/settings.json" ]] ||
  fail 'personal settings.json should be a regular merged file'
for name in keybindings.json mcp.json prompts agents AGENTS.md skills; do
  [[ -L "$personal_state/$name" ]] || fail "personal state dir missing link: $name"
done
[[ ! -e "$personal_state/models.json" ]] || fail 'personal state dir linked models.json'

# Runtime writes to settings.json survive relaunch while managed keys re-apply.
jq '.lastChangelogVersion = "9.9.9" | .theme = "custom"' "$personal_state/settings.json" > "$personal_state/settings.json.tmp"
mv -f "$personal_state/settings.json.tmp" "$personal_state/settings.json"
HOME="$home" PATH="$launcher_path" "$home/.local/bin/pi-personal" >/dev/null
jq -e '.lastChangelogVersion == "9.9.9" and .theme == "system"' "$personal_state/settings.json" >/dev/null ||
  fail 'settings.json merge lost runtime state or failed to re-apply managed keys'

output="$(HOME="$home" TFY_API_KEY=fixture-work-key EXPECTED_TFY_API_KEY=fixture-work-key \
  OPENAI_API_KEY=leaked ANTHROPIC_API_KEY=leaked GEMINI_API_KEY=leaked \
  PATH="$launcher_path" "$home/.local/bin/pi-work" literal)"
work_state="$home/.local/state/dotfiles/pi/work"
[[ "$output" == "$work_state"$'\n<literal>' ]] || fail "pi-work changed state dir or arguments: $output"
[[ "$(stat -c %a "$work_state")" == 700 && -L "$work_state/models.json" ]] ||
  fail 'work state dir is not 0700 or missing models.json'

rm "$personal_state/mcp.json"
printf '{"unmanaged":true}\n' > "$personal_state/mcp.json"
set +e
output="$(HOME="$home" PATH="$launcher_path" "$home/.local/bin/pi-personal" 2>&1)"
status=$?
set -e
((status == 1)) || fail 'conflicting regular file in state dir did not fail'
assert_contains "$output" 'refusing to overwrite unmanaged path'
rm "$personal_state/mcp.json"

ln -s /tmp/foreign-mcp.json "$personal_state/mcp.json"
set +e
output="$(HOME="$home" PATH="$launcher_path" "$home/.local/bin/pi-personal" 2>&1)"
status=$?
set -e
((status == 1)) || fail 'unmanaged symlink in state dir did not fail'
assert_contains "$output" 'refusing to overwrite unmanaged path'
rm "$personal_state/mcp.json"

set +e
output="$(HOME="$home" PATH=/usr/bin:/bin /bin/bash "$home/.local/share/dotfiles/bin/pi-launch" personal 2>&1)"
status=$?
set -e
((status == 127)) || fail 'missing pi executable did not return 127'
assert_contains "$output" 'no pi executable found on PATH'

set +e
HOME="$home" PATH="$launcher_path" "$home/.local/share/dotfiles/bin/pi-launch" invalid >/dev/null 2>&1
status=$?
set -e
((status == 2)) || fail 'invalid profile did not return 2'
pass

# Work loads a missing key from Claude delegation or the truefoundry bundle once,
# fails closed when unavailable, and personal never consults the bundle.
output="$(env -u TFY_API_KEY HOME="$home" PATH="$launcher_path" \
  DOTFILES_CLAUDE_PROFILE=work DOTFILES_LAUNCH_PROFILE=work \
  ANTHROPIC_BASE_URL=https://tfy.promptlens.trilogy.com ANTHROPIC_AUTH_TOKEN=nested-key \
  EXPECTED_TFY_API_KEY=nested-key "$home/.local/bin/pi-work" nested)"
assert_contains "$output" '<nested>'

secret_bin="$TEST_ROOT/secret-bin"
mkdir -p "$secret_bin/bundle" "$secret_bin/empty" "$secret_bin/missing" "$secret_bin/forbid"
printf '#!/usr/bin/env bash\n[[ "$1 $2 $3" == "exec-env truefoundry --" ]] || exit 9\nshift 3\nTFY_API_KEY=bundle-key exec "$@"\n' > "$secret_bin/bundle/dotfiles-secret"
printf '#!/usr/bin/env bash\nshift 3\nexec "$@"\n' > "$secret_bin/empty/dotfiles-secret"
printf '#!/usr/bin/env bash\nexit 99\n' > "$secret_bin/forbid/dotfiles-secret"
chmod 0755 "$secret_bin/bundle/dotfiles-secret" "$secret_bin/empty/dotfiles-secret" "$secret_bin/forbid/dotfiles-secret"

output="$(env -u TFY_API_KEY HOME="$home" PATH="$home/.local/bin:$secret_bin/bundle:/usr/bin:/bin" \
  EXPECTED_TFY_API_KEY=bundle-key "$home/.local/bin/pi-work" 'two words')"
assert_contains "$output" '<two words>'

output="$(env -u TFY_API_KEY HOME="$home" PATH="$home/.local/bin:$secret_bin/forbid:/usr/bin:/bin" \
  "$home/.local/bin/pi-personal" literal)"
assert_contains "$output" '<literal>'

for case_dir in empty missing; do
  expected='does not set TFY_API_KEY'
  [[ "$case_dir" == empty ]] || expected='dotfiles-secret is unavailable'
  set +e
  output="$(env -u TFY_API_KEY HOME="$home" PATH="$home/.local/bin:$secret_bin/$case_dir:/usr/bin:/bin" \
    "$home/.local/bin/pi-work" 2>&1)"
  status=$?
  set -e
  ((status == 1)) || fail "pi-work did not fail closed: $expected"
  assert_contains "$output" "$expected"
done
pass

printf 'PASS: %s Pi test groups\n' "$TEST_COUNT"
