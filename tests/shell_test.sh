#!/usr/bin/env bash
# Focused lean Bash package, startup, attachment, and lifecycle tests.

set -Eeuo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib/harness.sh"

fake_bin="$TEST_ROOT/bin"
install_fake_stow "$fake_bin"
export PATH="$fake_bin:/usr/bin:/bin"

run_bash_area() {
  local home="$1" profile="$2" operation="$3"
  HOME="$home" TARGET_ROOT="$home" DOTFILES_DIR="$REPO_DIR" SCRIPT_NAME=shell-test \
    SELECTED_PROFILE="$profile" MODE="$operation" PATH="$PATH" FAKE_STOW_TRACE="$FAKE_STOW_TRACE" \
    FAKE_LOGIN_SHELL="${FAKE_LOGIN_SHELL:-/usr/bin/bash}" \
    DOTFILES_TESTING=1 DOTFILES_TEST_HIDE_COMMANDS="${DOTFILES_TEST_HIDE_COMMANDS:-}" bash -c '
      set -Eeuo pipefail
      source "$DOTFILES_DIR/lib/common.sh"
      source "$DOTFILES_DIR/lib/lean_engine.sh"
      source "$DOTFILES_DIR/lib/areas/bash.sh"
      validate_area_manifest
      case "$MODE" in
        apply) preflight_bash; apply_bash ;;
        check) preflight_bash ;;
        remove) remove_bash ;;
      esac
    '
}

make_initializer() {
  local name="$1" expected="$2" marker="$3"
  printf '#!/usr/bin/env bash\n[[ "${MISE_OFFLINE:-}" == 1 && "$*" == %q ]] || exit 2\nprintf "%%s\\n" %q\n' "$expected" \
    "printf '%s\\n' '$marker' >> \"\$INIT_TRACE\"" > "$fake_bin/$name"
  chmod 0755 "$fake_bin/$name"
}

make_initializer mise 'activate bash' mise-init
make_initializer starship 'init bash' starship-init
make_initializer zoxide 'init bash' zoxide-init
make_initializer wt 'config shell init bash' worktrunk-init
printf '#!/usr/bin/env bash\nexit 0\n' > "$fake_bin/fzf"
printf '#!/usr/bin/env bash\nexit 0\n' > "$fake_bin/eza"
printf '#!/usr/bin/env bash\nprintf "test:x:1000:1000::/home/test:%%s\\n" "$FAKE_LOGIN_SHELL"\n' > "$fake_bin/getent"
chmod 0755 "$fake_bin/fzf" "$fake_bin/eza" "$fake_bin/getent"

# Ubuntu Bash login startup must remain a manually owned host prerequisite.
home="$TEST_ROOT/home-login-missing"
mkdir "$home"
printf ':\n' > "$home/.bashrc"
set +e
output="$(run_bash_area "$home" ubuntu apply 2>&1)"
status=$?
set -e
[[ "$status" != 0 && ! -e "$home/.local/state/dotfiles/v2/bash.json" ]] ||
  fail 'missing Ubuntu login startup did not stop before mutation'
assert_contains "$output" 'manually restore a host-owned ~/.profile that sources ~/.bashrc'
for file in .profile .bash_profile .bash_login; do
  [[ ! -e "$home/$file" && ! -L "$home/$file" ]] || fail "Bash preflight created $file"
done
for file in .profile .bash_profile .bash_login; do
  candidate="$TEST_ROOT/home-login-${file#.}"
  mkdir "$candidate"
  printf ':\n' > "$candidate/.bashrc"
  printf '. "$HOME/.bashrc"\n' > "$candidate/$file"
  run_bash_area "$candidate" ubuntu apply
done
home="$TEST_ROOT/home-login-non-bash"
mkdir "$home"
printf ':\n' > "$home/.bashrc"
FAKE_LOGIN_SHELL=/bin/sh run_bash_area "$home" ubuntu apply
pass

# Ubuntu deploys the reviewed portable closure, initializes each guarded tool
# offline in order, and sources the host-local layer last exactly once.
home="$TEST_ROOT/home-ubuntu"
mkdir -p "$home/.config/dotfiles/local"
printf ': # host baseline without newline' > "$home/.bashrc"
chmod 0640 "$home/.bashrc"
cp -a "$home/.bashrc" "$TEST_ROOT/ubuntu.original"
printf '. "$HOME/.bashrc"\n' > "$home/.profile"
cp -a "$home/.profile" "$TEST_ROOT/ubuntu.profile.original"
printf 'host_local_function() { :; }\nopencode-work() { printf "host-work"; printf "<%%s>" "$@"; }\n' > "$home/.config/dotfiles/local/bash.sh"
run_bash_area "$home" ubuntu apply
state="$home/.local/state/dotfiles/v2/bash.json"
jq -e '.profile == "ubuntu" and .area == "bash" and (.attachments | keys) == [".bashrc"]' "$state" >/dev/null ||
  fail 'Ubuntu Bash ownership state is not exact'
for path in \
  .config/dotfiles/bash/ubuntu.bash .config/dotfiles/upstream/bash/shell \
  .config/starship.toml .config/mise/conf.d/40-dotfiles-bash-ubuntu.toml \
  .local/share/dotfiles/bin/dotfiles-secret; do
  [[ -L "$home/$path" ]] || fail "Ubuntu Bash closure omitted $path"
done
[[ "$(grep -cF '# >>> dotfiles managed bash >>>' "$home/.bashrc")" == 1 ]] || fail 'managed Bash source block is not singular'
: > "$home/trace"; : > "$home/init-trace"
HOME="$home" PATH="$PATH" TERM=xterm INIT_TRACE="$home/init-trace" DOTFILES_BASH_TRACE="$home/trace" \
  MISE_OFFLINE=1 bash --noprofile --norc -i -c 'source "$HOME/.bashrc"; source "$HOME/.bashrc"; declare -F host_local_function >/dev/null && alias dot ts mr ocr' \
  > "$home/stdout" 2> "$home/stderr"
assert_contains "$(< "$home/stdout")" "alias dot='dotfiles'"
assert_contains "$(< "$home/stdout")" "alias ts='tailscale'"
assert_contains "$(< "$home/stdout")" "alias mr='mise run'"
assert_contains "$(< "$home/stdout")" 'alias ocr='\''DOTFILES_AGENT_PROFILE="$DOTFILES_AGENT_PROFILE" opencode-remote'\'''
expected_trace=$'ubuntu\nenvironment\nupstream-shell\nupstream-aliases\nmise\nstarship\nzoxide\nfzf\ninputrc\nworktrunk\npersonal\nhost-local'
[[ "$(< "$home/trace")" == "$expected_trace" ]] || {
  TEST_OUTPUT="$(< "$home/trace")"
  fail 'Ubuntu Bash load order or exactly-once guard changed'
}
[[ "$(< "$home/init-trace")" == $'mise-init\nstarship-init\nzoxide-init\nworktrunk-init' ]] ||
  fail 'guarded initializer order changed'
pass

# Interactive agent profile selection is shell-local, updates the current shell,
# preserves explicit dispatch, and otherwise falls back to native OpenCode.
mkdir -p "$home/native-bin"
printf '#!/usr/bin/env bash\nprintf "native"\nprintf "<%%s>" "$@"\n' > "$home/native-bin/opencode"
printf '#!/usr/bin/env bash\nprintf "personal"\nprintf "<%%s>" "$@"\n' > "$home/native-bin/opencode-personal"
printf '#!/usr/bin/env bash\nprintf "remote:%%s" "${DOTFILES_AGENT_PROFILE:-unset}"\nprintf "<%%s>" "$@"\n' > "$home/native-bin/opencode-remote"
chmod 0755 "$home/native-bin/opencode" "$home/native-bin/opencode-personal" "$home/native-bin/opencode-remote"
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; eval agent-profile; opencode "two words"' 2>/dev/null)"
[[ "$output" == $'personal (fallback)\nnative<two words>' ]] || fail 'missing profile did not default to native personal dispatch'
mkdir -p "$home/.local/share/dotfiles/bin"
printf '#!/usr/bin/env bash\nprintf "helper"\nprintf "<%%s>" "$@"\n' > "$home/.local/share/dotfiles/bin/opencode-launch"
chmod 0755 "$home/.local/share/dotfiles/bin/opencode-launch"
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; eval '\''ocr "two words"'\''; eval '\''agent-profile work'\''; eval '\''ocr arg'\''; opencode-remote plain; opencode literal; alias c="opencode --auto"; eval '\''c "two words"'\''; eval '\''c-personal explicit'\''; eval '\''c-work secret'\''; agent-profile personal; eval '\''c final'\''' 2>/dev/null)"
[[ "$output" == $'remote:auto<two words>work\nremote:work<arg>remote:unset<plain>host-work<literal>host-work<--auto><two words>personal<explicit>host-work<secret>personal\nhelper<personal><--auto><final>' ]] ||
  fail 'OpenCode selection or explicit alias routing changed'
profile_path="$home/.config/dotfiles/local/agent-profile"
[[ ! -e $profile_path ]] || fail 'manual override persisted'
mkdir -p "$home/Projects/alpha/two words" "$home/Projects/alpha-other"
HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c '
  source "$HOME/.config/dotfiles/bash/rc.bash"
  set -e
  cd "$HOME/Projects/alpha"
  agent-profile add work
  cd "two words"
  [[ $(eval "oc test") == "host-work<--auto><test>" ]]
  agent-profile personal
  [[ $(opencode x) == "helper<personal><x>" ]]
  agent-profile auto
  [[ $(opencode x) == "host-work<x>" ]]
  agent-profile remove ..
  agent-profile default personal
  [[ $(agent-profile) == "personal (local default)" ]]
  [[ $(stat -c %a "$HOME/.config/dotfiles/local/agent-profiles.toml") == 600 ]]
' >/dev/null 2>&1 || fail 'directory or shell profile routing failed'
for invalid in invalid $'work\nextra'; do
  printf '%s\n' "$invalid" > "$home/.config/dotfiles/local/agent-profiles.toml"
  if HOME="$home" python3 -I "$home/.config/dotfiles/bash/profiles.py" resolve 2>/dev/null; then
    fail 'invalid profile accepted'
  fi
done
rm "$home/.config/dotfiles/local/agent-profiles.toml"
ln -s "$home/profile-target" "$home/.config/dotfiles/local/agent-profiles.toml"
if HOME="$home" python3 -I "$home/.config/dotfiles/bash/profiles.py" default work 2>/dev/null; then
  fail 'symlinked profile accepted'
fi
rm "$home/.config/dotfiles/local/agent-profiles.toml"
set +e
HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; bash --noprofile --norc -c "declare -F opencode >/dev/null"' \
  >/dev/null 2>&1
status=$?
set -e
((status != 0)) || fail 'OpenCode Bash function was exported to child shells'
set +e
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; DOTFILES_AGENT_PROFILE=broken; opencode' 2>&1)"
status=$?
set -e
((status == 2)) || fail 'invalid in-memory agent profile did not return 2'
assert_contains "$output" 'invalid agent profile: broken'

# A disposable checkout exercises edits through the deployed symlink.
profile_home="$TEST_ROOT/profile-home"
common="$profile_home/checkout/packages/common"
resolver="$common/bash/.config/dotfiles/bash/profiles.py"
rules="$common/agents/.config/dotfiles/agents/profiles.toml"
mkdir -p "${resolver%/*}" "${rules%/*}" "$profile_home/.config/dotfiles/agents" \
  "$profile_home/Projects/alpha/two words" "$profile_home/Projects/alpha-other"
cp "$REPO_DIR/packages/common/bash/.config/dotfiles/bash/profiles.py" "$resolver"
cp "$REPO_DIR/packages/common/agents/.config/dotfiles/agents/profiles.toml" "$rules"
printf '# keep this comment\n' >> "$rules"
ln -s "$rules" "$profile_home/.config/dotfiles/agents/profiles.toml"
ln -s 'Projects/alpha/two words' "$profile_home/shortcut"
(
  export HOME="$profile_home"
  route() { /usr/bin/python3 -I "$resolver" "$@"; }
  cd "$HOME/Projects/alpha-other"
  [[ $(route resolve) == personal ]] || fail 'alpha matched a sibling'
  cd "$HOME/shortcut"
  [[ $(route resolve) == work ]] || fail 'physical directory did not select work'
  route add personal ..
  [[ $(route resolve) == personal ]] || fail 'local tie lost'
  route add work --shared
  [[ $(route resolve) == work ]] || fail 'deeper shared rule lost'
  route remove --shared
  [[ $(route resolve) == personal && -L $HOME/.config/dotfiles/agents/profiles.toml &&
     $(stat -c %a "$rules") == 644 ]] || fail 'shared edit broke deployment'
  grep -qx '# keep this comment' "$rules" || fail 'shared edit dropped comment'
) >/dev/null
rm "$home/.local/share/dotfiles/bin/opencode-launch"
mkdir -p "$home/.config/dotfiles/opencode" "$home/production-bin"
ln -s "$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/personal.jsonc" \
  "$home/.config/dotfiles/opencode/personal.jsonc"
ln -s "$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/cli.json" \
  "$home/.config/dotfiles/opencode/cli.json"
mkdir -p "$home/.config/dotfiles/opencode/runtime"
ln -s "$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/runtime/index.js" \
  "$home/.config/dotfiles/opencode/runtime/index.js"
ln -s "$REPO_DIR/packages/common/opencode/.local/share/dotfiles/bin/opencode-launch" \
  "$home/.local/share/dotfiles/bin/opencode-launch"
printf '#!/usr/bin/env bash\n[[ "${1:-}" != --version ]] || { printf "opencode v2.1.2\\n"; exit; }\nprintf "%%s\\n" "$OPENCODE_CONFIG" "$OPENCODE_CLI_CONFIG_CONTENT"\nprintf "<%%s>" "$@"\n' > "$home/production-bin/opencode"
chmod 0755 "$home/production-bin/opencode"
output="$(HOME="$home" PATH="$home/production-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; opencode literal' 2>/dev/null)"
[[ "$output" == "$home/.config/dotfiles/opencode/personal.jsonc"$'\n'"$(< "$REPO_DIR/packages/common/opencode/.config/dotfiles/opencode/cli.json")"$'\n<--standalone><literal>' ]] ||
  fail 'interactive OpenCode did not compose with the production launcher'
rm "$home/.local/share/dotfiles/bin/opencode-launch"
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; opencode literal' 2>/dev/null)"
[[ "$output" == 'native<literal>' ]] || fail 'OpenCode removal fallback did not restore native behavior'
pass

# Interactive Claude uses the managed overlay when available, preserves native
# arguments and status, supports command bypass, and falls back after removal.
printf '#!/usr/bin/env bash\nprintf "native"\nprintf "<%%s>" "$@"\nexit "${CLAUDE_STATUS:-0}"\n' > "$home/native-bin/claude"
chmod 0755 "$home/native-bin/claude"
mkdir -p "$home/.local/bin"
printf '#!/usr/bin/env bash\nexec claude --settings "$HOME/.config/dotfiles/claude/$1.json" "${@:2}"\n' > "$home/.local/bin/claude-dotfiles"
chmod 0755 "$home/.local/bin/claude-dotfiles"
set +e
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb CLAUDE_STATUS=37 bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; claude "two words" literal' 2>/dev/null)"
status=$?
set -e
[[ "$status" == 37 && "$output" == "native<--settings><$home/.config/dotfiles/claude/personal.json><two words><literal>" ]] ||
  fail 'interactive Claude did not dispatch through the managed overlay or preserve status'
for profile in personal work; do
  printf '#!/usr/bin/env bash\nprintf "%s"\nprintf "<%%s>" "$@"\n' "$profile" > "$home/native-bin/claude-$profile"
  chmod 0755 "$home/native-bin/claude-$profile"
done
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; agent-profile work >/dev/null; claude literal; eval '\''cx-personal explicit'\''; eval '\''cx-work secret'\''; agent-profile personal >/dev/null' 2>/dev/null)"
[[ "$output" == $'work<literal>\033[2J\033[3J\033[Hpersonal<--permission-mode><auto><explicit>\033[2J\033[3J\033[Hwork<--permission-mode><auto><secret>' ]] ||
  fail 'Claude selection or explicit alias routing changed'
set +e
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; DOTFILES_AGENT_PROFILE=broken; claude' 2>&1)"
status=$?
set -e
((status == 2)) || fail 'invalid in-memory agent profile did not stop Claude dispatch'
assert_contains "$output" 'invalid agent profile: broken'
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; command claude bypass' 2>/dev/null)"
[[ "$output" == 'native<bypass>' ]] || fail 'command claude did not bypass the managed launcher'
rm "$home/.local/bin/claude-dotfiles"
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; claude fallback' 2>/dev/null)"
[[ "$output" == 'native<fallback>' ]] || fail 'Claude launcher removal did not restore native behavior'
set +e
HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; bash --noprofile --norc -c "declare -F claude >/dev/null"' \
  >/dev/null 2>&1
status=$?
set -e
((status != 0)) || fail 'Claude Bash function was exported to child shells'
pass

# Interactive Pi uses the managed launcher when available, routes work,
# supports command bypass, and falls back after removal.
printf '#!/usr/bin/env bash\nprintf "native"\nprintf "<%%s>" "$@"\nexit "${PI_STATUS:-0}"\n' > "$home/native-bin/pi"
printf '#!/usr/bin/env bash\nprintf "work"\nprintf "<%%s>" "$@"\n' > "$home/native-bin/pi-work"
printf '#!/usr/bin/env bash\nprintf "helper"\nprintf "<%%s>" "$@"\nexit "${PI_STATUS:-0}"\n' > "$home/.local/share/dotfiles/bin/pi-launch"
chmod 0755 "$home/native-bin/pi" "$home/native-bin/pi-work" "$home/.local/share/dotfiles/bin/pi-launch"
set +e
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb PI_STATUS=37 bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; pi "two words" literal' 2>/dev/null)"
status=$?
set -e
[[ "$status" == 37 && "$output" == 'helper<personal><two words><literal>' ]] ||
  fail 'interactive Pi did not dispatch through the managed launcher or preserve status'
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; agent-profile work >/dev/null; pi literal; command pi bypass' 2>/dev/null)"
[[ "$output" == 'work<literal>native<bypass>' ]] || fail 'Pi work routing or command bypass changed'
set +e
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; DOTFILES_AGENT_PROFILE=broken; pi' 2>&1)"
status=$?
set -e
((status == 2)) || fail 'invalid in-memory agent profile did not stop Pi dispatch'
assert_contains "$output" 'invalid agent profile: broken'
rm "$home/.local/share/dotfiles/bin/pi-launch"
output="$(HOME="$home" PATH="$home/native-bin:$PATH" TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"; pi fallback' 2>/dev/null)"
[[ "$output" == 'native<fallback>' ]] || fail 'Pi launcher removal did not restore native behavior'
pass

# Noninteractive and missing-tool startup remain silent and side-effect free.
: > "$home/trace"
HOME="$home" PATH=/usr/bin:/bin DOTFILES_BASH_TRACE="$home/trace" bash --noprofile --norc -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"' > "$home/noninteractive.out" 2> "$home/noninteractive.err"
[[ ! -s "$home/trace" && ! -s "$home/noninteractive.out" && ! -s "$home/noninteractive.err" ]] ||
  fail 'noninteractive dispatcher changed shell state or emitted output'
HOME="$home" PATH=/usr/bin:/bin TERM=dumb bash --noprofile --norc -i -c \
  'source "$HOME/.config/dotfiles/bash/rc.bash"' > "$home/missing.out" 2> "$home/missing.err"
[[ ! -s "$home/missing.out" ]] || fail 'missing guarded tools emitted stdout'
case "$(< "$home/missing.err")" in ''|bash:\ cannot\ set\ terminal\ process\ group*) ;; *) fail 'missing guarded tools emitted diagnostics' ;; esac
pass

# Ubuntu check gives an exact manual selector when Starship is absent.
set +e
DOTFILES_TEST_HIDE_COMMANDS=starship
output="$(run_bash_area "$home" ubuntu check 2>&1)"
status=$?
unset DOTFILES_TEST_HIDE_COMMANDS
set -e
[[ "$status" != 0 ]] || fail 'Ubuntu check accepted missing Starship'
assert_contains "$output" "mise install aqua:starship/starship@$(repo_pin ubuntu/bash/.config/mise/conf.d/40-dotfiles-bash-ubuntu.toml aqua:starship/starship)"
run_bash_area "$home" ubuntu check
pass

# Removal restores the host file bytes/mode and removes only managed links and state.
run_bash_area "$home" ubuntu remove
assert_same "$home/.bashrc" "$TEST_ROOT/ubuntu.original"
assert_same "$home/.profile" "$TEST_ROOT/ubuntu.profile.original"
[[ "$(stat -c %a -- "$home/.bashrc")" == 640 && ! -e "$state" &&
  ! -e "$home/.config/dotfiles/bash/rc.bash" && -f "$home/.config/dotfiles/local/bash.sh" ]] ||
  fail 'Ubuntu Bash removal did not preserve host ownership'
[[ "$(HOME="$home" PATH="$home/native-bin:$PATH" bash --noprofile --norc -c 'type -t opencode')" == file ]] ||
  fail 'Bash removal did not leave native OpenCode resolution'
pass

# Native Omarchy receives only the common payload, preserves v4 aliases, and
# recovers when a package refresh replaces the complete host-owned .bashrc.
home="$TEST_ROOT/home-native"
mkdir "$home"
printf 'alias c=native-c\nprintf native >> "$HOME/native-trace"\n' > "$home/.bashrc"
run_bash_area "$home" omarchy apply
[[ -L "$home/.config/dotfiles/bash/rc.bash" && ! -e "$home/.config/starship.toml" &&
  ! -e "$home/.config/dotfiles/bash/ubuntu.bash" ]] || fail 'native Bash deployed a portable baseline'
HOME="$home" PATH=/usr/bin:/bin bash --noprofile --norc -i -c 'source "$HOME/.bashrc"; alias c dot ts mr ocr' > "$home/native.out" 2>/dev/null
assert_contains "$(< "$home/native.out")" "alias c='native-c'"
assert_contains "$(< "$home/native.out")" "alias dot='dotfiles'"
assert_contains "$(< "$home/native.out")" "alias ts='tailscale'"
assert_contains "$(< "$home/native.out")" "alias mr='mise run'"
assert_contains "$(< "$home/native.out")" 'alias ocr='\''DOTFILES_AGENT_PROFILE="$DOTFILES_AGENT_PROFILE" opencode-remote'\'''
printf 'printf refreshed >> "$HOME/native-trace"' > "$home/.bashrc"
chmod 0600 "$home/.bashrc"
run_bash_area "$home" omarchy apply
printf 'printf refreshed >> "$HOME/native-trace"' > "$TEST_ROOT/native.refreshed"
chmod 0600 "$TEST_ROOT/native.refreshed"
run_bash_area "$home" omarchy remove
assert_same "$home/.bashrc" "$TEST_ROOT/native.refreshed"
[[ "$(stat -c %a -- "$home/.bashrc")" == 600 ]] || fail 'native refresh removal changed host mode'
pass

# Partial or modified managed blocks refuse before package mutation.
home="$TEST_ROOT/home-malformed"
mkdir "$home"
printf '# >>> dotfiles managed bash >>>\npartial\n' > "$home/.bashrc"
printf '. "$HOME/.bashrc"\n' > "$home/.profile"
set +e
output="$(run_bash_area "$home" ubuntu apply 2>&1)"
status=$?
set -e
[[ "$status" != 0 && ! -e "$home/.local/state/dotfiles/v2/bash.json" ]] || fail 'malformed source block was adopted'
assert_contains "$output" 'partial, malformed'
pass

printf 'PASS: %s focused Bash groups (%ss)\n' "$TEST_COUNT" "$SECONDS"
