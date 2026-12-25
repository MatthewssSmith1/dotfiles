#!/usr/bin/env bash
# Native desktop ownership and Ubuntu validation-only behavior.

set -Eeuo pipefail
TEST_LIB="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib"
source "$TEST_LIB/harness.sh"
source "$TEST_LIB/desktop.sh"

# Only the wrong-owner case uses this; wrapping every find costs a Bash start each.
owner_bin="$TEST_ROOT/owner-bin"
mkdir "$owner_bin"
cat > "$owner_bin/find" <<'SCRIPT'
#!/usr/bin/env bash
if [[ "$2" == "$DOTFILES_TEST_BAD_OWNER_PATH" && "${*: -1}" == %U ]]; then
  printf '%s' "$((EUID + 1))"
  exit 0
fi
exec /usr/bin/find "$@"
SCRIPT
chmod 0755 "$owner_bin/find"

read -r native home < <(prepare_native_desktop lifecycle)
stock="$native/usr/share/omarchy/config/hypr/input.lua"
stock_hash="$(sha256sum "$stock")"
cp -a "$home/$INPUT_REL" "$TEST_ROOT/input.original"
cp -a "$home/$XCOMPOSE_REL" "$TEST_ROOT/xcompose.original"
cp -a "$home/$BINDINGS_REL" "$TEST_ROOT/bindings.original"
cp -a "$home/$SHELL_REL" "$TEST_ROOT/shell.original"
cp -a "$home/$MENU_REL" "$TEST_ROOT/menu.original"
: > "$FAKE_STOW_TRACE"

# Every managed/native route replays only its Compose sequence.
aliases="$REPO_DIR/packages/omarchy/desktop/$ALIASES_REL"
compose_shortcut="$REPO_DIR/packages/omarchy/desktop/$COMPOSE_SHORTCUT_REL"
if command -v lua >/dev/null 2>&1; then
  lua "$REPO_DIR/tests/desktop_capture_test.lua" "$REPO_DIR/packages/omarchy/desktop" ||
    fail 'desktop capture binding actions, flags, or repeated loading differ'
else
  printf 'SKIP: lua unavailable; capture binding runtime checks skipped\n'
fi
[[ "$(find "$REPO_DIR/packages/omarchy/desktop" -type f | wc -l)" == 14 &&
  ! -e "$REPO_DIR/packages/omarchy/desktop/$MENU_REL" ]] || fail 'desktop package payload inventory is not exact'
[[ -x "$REPO_DIR/packages/omarchy/desktop/$WINDOWS_VM_REL" &&
  -f "$REPO_DIR/packages/omarchy/desktop/$WINDOWS_VM_DESKTOP_REL" ]] ||
  fail 'desktop Windows VM launcher payloads are missing'
"$REPO_DIR/scripts/generate-desktop-shortcuts" || fail 'desktop shortcut generated files are stale'
cat > "$fake_bin/wtype" <<'SCRIPT'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$WTYPE_TRACE"
SCRIPT
chmod 0755 "$fake_bin/wtype"
WTYPE_TRACE="$TEST_ROOT/wtype.trace"
export WTYPE_TRACE
for shortcut_id in space-a space-e space-n space-space p-b p-d p-p p-t; do PATH="$fake_bin:$PATH" "$compose_shortcut" "$shortcut_id"; done
[[ "$(< "$WTYPE_TRACE")" == $'-s 180 -k Multi_key -k space -k a\n-s 180 -k Multi_key -k space -k e\n-s 180 -k Multi_key -k space -k n\n-s 180 -k Multi_key -k space -k space\n-s 180 -k Multi_key -k p -k b\n-s 180 -k Multi_key -k p -k d\n-s 180 -k Multi_key -k p -k p\n-s 180 -k Multi_key -k p -k t' ]] ||
  fail 'desktop shortcut helper dispatch differs'
! grep -Eqi 'clipboard|wl-copy|xclip|-k[[:space:]]+(enter|return)' "$compose_shortcut" "$WTYPE_TRACE" ||
  fail 'desktop shortcut helper touches the clipboard or sends Enter'
if PATH="$fake_bin:$PATH" "$compose_shortcut" unknown >/dev/null 2>&1; then fail 'desktop shortcut helper accepted an unknown ID'; fi
rm "$fake_bin/wtype"
if command -v xkbcli >/dev/null 2>&1; then
  xkbcli compile-compose --locale en_US.UTF-8 --test "$aliases" || fail 'desktop Compose aliases have invalid syntax'
else
  printf 'SKIP: xkbcli unavailable; Compose syntax not checked\n'
fi
pass

# The hook owns one symlink and uses the current native state, never the event
# argument. An absent common command is harmless; other hooks survive removal.
read -r theme_host theme_home < <(prepare_native_desktop theme-hook)
mkdir -p "$theme_home/.config/omarchy/hooks/theme-set.d" "$theme_home/.local/state/omarchy/current" "$theme_home/.local/bin"
printf '#!/usr/bin/env bash\nexit 99\n' > "$theme_home/.config/omarchy/hooks/theme-set.d/10-unrelated"
printf '#!/usr/bin/env bash\nexit 99\n' > "$theme_home/.config/omarchy/hooks/theme-set"
printf 'everforest\n' > "$theme_home/.local/state/omarchy/current/theme.name"
expect_success "$theme_home" "$theme_host" "$DOTFILES" apply desktop
[[ -L "$theme_home/$THEME_HOOK_REL" ]] || fail 'desktop hook was not linked'
HOME="$theme_home" "$theme_home/$THEME_HOOK_REL" stale-event || fail 'hook should tolerate missing helper'
cat > "$theme_home/.local/bin/dotfiles-theme" <<'SCRIPT'
#!/usr/bin/env bash
printf '%s:%s\n' "$1" "$(< "$HOME/.local/state/omarchy/current/theme.name")" >> "$HOME/theme-sync.trace"
[[ "${THEME_FAIL:-0}" != 1 ]]
SCRIPT
chmod 0755 "$theme_home/.local/bin/dotfiles-theme"
expect_success "$theme_home" "$theme_host" "$DOTFILES" apply desktop
HOME="$theme_home" "$theme_home/$THEME_HOOK_REL" tokyo-night
[[ "$(< "$theme_home/theme-sync.trace")" == $'sync:everforest\nsync:everforest' ]] || fail 'hook used stale event or apply failed to reconcile'
expect_success "$theme_home" "$theme_host" "$DOTFILES" check desktop
THEME_FAIL=1 expect_failure 'theme synchronization is stale' "$theme_home" "$theme_host" "$DOTFILES" check desktop
THEME_FAIL=1 expect_failure 'theme synchronization failed' "$theme_home" "$theme_host" "$DOTFILES" apply desktop
expect_success "$theme_home" "$theme_host" "$DOTFILES" remove desktop
[[ ! -e "$theme_home/$THEME_HOOK_REL" && ! -L "$theme_home/$THEME_HOOK_REL" &&
  -f "$theme_home/.config/omarchy/hooks/theme-set.d/10-unrelated" &&
  -f "$theme_home/.config/omarchy/hooks/theme-set" ]] || fail 'hook removal touched other hooks'
pass

# Native-compatible top-level multiline, partial, submenu, provider, and target
# entries are adopted and retained byte-for-byte around the managed block.
read -r menu_host menu_home < <(prepare_native_desktop menu-unrelated)
cat > "$menu_home/$MENU_REL" <<'JSONC'
{
  // Existing default override with only one field.
  "about": {
    "label": "Partial override",
  },
  "personal": {
    "icon": "P",
    "label": "Personal submenu",
    "aliases": ["mine",],
  },
  "style.font": {
    "provider": "fonts"
  },
  "personal.link": {
    "target": "style"
  },
  "shortcuts2": {
    "label": "Unrelated prefix"
  },
}
JSONC
cp "$menu_home/$MENU_REL" "$TEST_ROOT/menu-unrelated.original"
expect_success "$menu_home" "$menu_host" "$DOTFILES" apply desktop
for preserved in 'Partial override' 'Personal submenu' '"provider": "fonts"' '"target": "style"' 'Unrelated prefix'; do
  grep -Fq "$preserved" "$menu_home/$MENU_REL" || fail "menu adoption lost unrelated content: $preserved"
done
expect_success "$menu_home" "$menu_host" "$DOTFILES" remove desktop
assert_same "$menu_home/$MENU_REL" "$TEST_ROOT/menu-unrelated.original"
pass

# Unmanaged Dotfiles roots and descendants conflict both outside and alongside
# an otherwise exact old managed block, without partial deployment.
for conflict in outside-old-block:dotfiles.foreign beside-old-block:dotfiles; do
  location="${conflict%%:*}" route="${conflict#*:}"
  read -r dotfiles_conflict_host dotfiles_conflict_home < <(prepare_native_desktop "dotfiles-conflict-$location-${route//./-}")
  if [[ "$location" == beside-old-block ]]; then
    expect_success "$dotfiles_conflict_home" "$dotfiles_conflict_host" "$DOTFILES" apply desktop
    sed -i '$i\  '"\"$route\": {\"action\":\"unmanaged\"}," "$dotfiles_conflict_home/$MENU_REL"
  else
    printf '%s\n' '{' "  \"$route\": {\"action\":\"unmanaged\"}" '}' > "$dotfiles_conflict_home/$MENU_REL"
  fi
  cp -a "$dotfiles_conflict_home/$MENU_REL" "$TEST_ROOT/dotfiles-conflict-$location-${route//./-}.original"
  expect_failure 'unmanaged Dotfiles route' "$dotfiles_conflict_home" "$dotfiles_conflict_host" "$DOTFILES" apply desktop
  assert_same "$dotfiles_conflict_home/$MENU_REL" "$TEST_ROOT/dotfiles-conflict-$location-${route//./-}.original"
done
pass

# Common Lua quoting and spacing variants cannot hide an unmanaged competing
# binding from first adoption.
binding_case=0
for competing_binding in \
  "o.bind('SUPER + SHIFT + K', 'Other', 'other')" \
  '  hl.bind ( "SUPER + SHIFT + K", "Other", "other" )'; do
  ((binding_case += 1))
  read -r binding_host binding_home < <(prepare_native_desktop "binding-conflict-$binding_case")
  printf '%s\n' "$competing_binding" >> "$binding_home/$BINDINGS_REL"
  expect_failure 'already contain an unmanaged SUPER + SHIFT + K' "$binding_home" "$binding_host" "$DOTFILES" apply desktop
  [[ ! -e "$binding_home/.local/state/dotfiles/v2/desktop.json" ]] || fail 'binding conflict wrote desktop ownership'
done
pass

# Native XCompose with Omarchy's include/name/email must remain a regular host
# baseline before adoption.
for kind in missing symlink; do
  read -r bad_host bad_home < <(prepare_native_desktop "xcompose-$kind")
  if [[ "$kind" == missing ]]; then
    rm "$bad_home/$XCOMPOSE_REL"
  else
    mv "$bad_home/$XCOMPOSE_REL" "$bad_home/xcompose-target"
    ln -s xcompose-target "$bad_home/$XCOMPOSE_REL"
  fi
  expect_failure 'XCompose baseline is missing or not a regular file' "$bad_home" "$bad_host" "$DOTFILES" apply desktop
  [[ ! -e "$bad_home/.local/state/dotfiles/v2/desktop.json" && ! -e "$bad_home/$ALIASES_REL" ]] ||
    fail "$kind XCompose refusal wrote desktop ownership"
done
pass

# Edited pre-adoption input is rejected by apply and check before any ownership,
# package link, JSON update, or stock-file mutation.
read -r conflict_host conflict_home < <(prepare_native_desktop adoption-conflict)
printf '%s\n' '-- user edit' >> "$conflict_home/$INPUT_REL"
cp -a "$conflict_home/$INPUT_REL" "$TEST_ROOT/conflict-input"
cp -a "$conflict_home/$SHELL_REL" "$TEST_ROOT/conflict-shell"
for verb in apply check; do
  expect_failure 'omarchy refresh config hypr/input.lua' "$conflict_home" "$conflict_host" "$DOTFILES" "$verb" desktop
  assert_same "$conflict_home/$INPUT_REL" "$TEST_ROOT/conflict-input"
  assert_same "$conflict_home/$SHELL_REL" "$TEST_ROOT/conflict-shell"
  [[ ! -e "$conflict_home/.local/state/dotfiles/v2/desktop.json" && ! -e "$conflict_home/$FRAGMENT_REL" ]] ||
    fail "$verb wrote desktop ownership during adoption refusal"
done
pass

# First apply records both origins, updates JSON before package/attachment, keeps
# native files regular and modes stable, and converges without shell commands.
expect_success "$home" "$native" "$DOTFILES" apply desktop
state="$home/.local/state/dotfiles/v2/desktop.json"
assert_file "$state"
jq -e '
  .version == 3 and .area == "desktop" and .profile == "omarchy" and
  (.attachments | keys) == [".XCompose", ".config/hypr/bindings.lua", ".config/hypr/input.lua", ".config/omarchy/extensions/omarchy-menu.jsonc"] and
  .resources[".config/omarchy/shell.json"].fields["/idle/screensaver"].original == 150 and
  .resources[".config/omarchy/shell.json"].fields["/idle/lock"].original == 300 and
  (.resources[".config/omarchy/shell.json"].fields | keys) == ["/idle/lock", "/idle/screensaver"]
' "$state" >/dev/null || fail 'desktop state does not contain complete origins'
assert_file "$home/$INPUT_REL"
assert_file "$home/$SHELL_REL"
[[ -L "$home/$FRAGMENT_REL" && -L "$home/$ALIASES_REL" && -L "$home/$BINDINGS_FRAGMENT_REL" && -L "$home/$CAPTURE_FRAGMENT_REL" &&
  -L "$home/$MENU_FRAGMENT_REL" && -L "$home/$COMPOSE_SHORTCUT_REL" && -L "$home/$SHORTCUTS_REL" &&
  -f "$home/$MENU_REL" && ! -L "$home/$MENU_REL" && -L "$home/$SWITCHER_REL" && -L "$home/$MENU_ADAPTER_REL" &&
  "$(stat -c %a "$home/$INPUT_REL")" == 640 &&
  "$(stat -c %a "$home/$XCOMPOSE_REL")" == 640 && "$(stat -c %a "$home/$SHELL_REL")" == 640 ]] ||
  fail 'desktop apply changed regular-file or mode contracts'
[[ "$(readlink -f "$home/$SHORTCUTS_REL")" == "$REPO_DIR/packages/omarchy/desktop/$SHORTCUTS_REL" ]] ||
  fail 'desktop shortcut launcher does not resolve to the repository payload'
[[ -L "$home/$DOTFILES_MENU_FRAGMENT_REL" && -L "$home/$DOTFILES_MENU_HELPER_REL" ]] ||
  fail 'desktop apply did not deploy Dotfiles menu payloads'
[[ "$(grep -cFx '  "remove.windows": {"when":"false"},' "$home/$MENU_REL")" == 1 ]] ||
  fail 'desktop menu must hide Remove > Windows exactly once'
grep -Fq '"style.theme": {"icon":"󰸌"' "$home/$MENU_REL" || fail 'desktop menu action was not attached'
grep -Fq '"shortcuts.prompts.t": {"label":"t · Ask for recommendation"' "$home/$MENU_REL" ||
  fail 'desktop shortcut menu was not attached'
grep -Fq '"dotfiles": {"icon":"󰒓","label":"Dotfiles"' "$home/$MENU_REL" ||
  fail 'Dotfiles menu was not attached'
attached_menu_fragments="$(awk -v begin="$MENU_BEGIN" -v end="$MENU_END" '
  $0 == begin { inside=1; next }
  $0 == end { inside=0 }
  inside && $0 !~ /"style.theme"|"remove.windows"/
' "$home/$MENU_REL")"
expected_menu_fragments="$(cat "$REPO_DIR/packages/omarchy/desktop/$MENU_FRAGMENT_REL" \
  "$REPO_DIR/packages/omarchy/desktop/$DOTFILES_MENU_FRAGMENT_REL")"
[[ "$attached_menu_fragments" == "$expected_menu_fragments" ]] ||
  fail 'desktop shortcut and Dotfiles menu attachments are not exact'
[[ "$(grep -cFx -- "$BEGIN" "$home/$INPUT_REL")" == 1 && "$(grep -cFx -- "$END" "$home/$INPUT_REL")" == 1 ]] ||
  fail 'desktop loader was not attached exactly once'
[[ "$(grep -cFx -- "$XCOMPOSE_BEGIN" "$home/$XCOMPOSE_REL")" == 1 &&
  "$(grep -cFx -- "$XCOMPOSE_END" "$home/$XCOMPOSE_REL")" == 1 ]] ||
  fail 'desktop XCompose loader was not attached exactly once'
[[ "$(grep -cFx -- "$BINDINGS_BEGIN" "$home/$BINDINGS_REL")" == 1 &&
  "$(grep -cFx -- "$BINDINGS_END" "$home/$BINDINGS_REL")" == 1 ]] ||
  fail 'desktop bindings loader was not attached exactly once'
xcompose_block_line="$(grep -nFx -- "$XCOMPOSE_BEGIN" "$home/$XCOMPOSE_REL" | cut -d: -f1)"
sed -n "1,$((xcompose_block_line - 1))p" "$home/$XCOMPOSE_REL" > "$TEST_ROOT/xcompose-prefix"
assert_same "$TEST_ROOT/xcompose-prefix" "$TEST_ROOT/xcompose.original"
jq -e '.idle.screensaver == 600 and .idle.lock == 900 and .bar.layout.left[0].id == "omarchy.menu" and .bar.layout.right[0].id == "omarchy.tailscale" and .plugins[0].options.nested == true and .unrelated.array == [3,1,2]' \
  "$home/$SHELL_REL" >/dev/null || fail 'desktop JSON update lost managed or unrelated semantics'
[[ ! -e "$home/desktop-command.trace" && "$(sha256sum "$stock")" == "$stock_hash" ]] ||
  fail 'desktop apply invoked a shell/reload command or changed stock input'
state_identity="$(stat -c '%d:%i' "$state")"
input_hash="$(sha256sum "$home/$INPUT_REL")"
xcompose_hash="$(sha256sum "$home/$XCOMPOSE_REL")"
expect_success "$home" "$native" "$DOTFILES" apply desktop
expect_success "$home" "$native" "$DOTFILES" check desktop
[[ "$(stat -c '%d:%i' "$state")" == "$state_identity" && "$(sha256sum "$home/$INPUT_REL")" == "$input_hash" &&
  "$(sha256sum "$home/$XCOMPOSE_REL")" == "$xcompose_hash" ]] ||
  fail 'desktop apply/check is not idempotent'
pass

# Check is semantic for shell JSON and ignores unrelated changes/key ordering.
jq '.unrelated.after_apply = {"preserve": true}' "$home/$SHELL_REL" > "$home/.config/omarchy/reordered.json"
mv -fT "$home/.config/omarchy/reordered.json" "$home/$SHELL_REL"
chmod 0640 "$home/$SHELL_REL"
expect_success "$home" "$native" "$DOTFILES" check desktop
pass

# A native refresh removes the loader. Check detects it and reapply accepts only
# the package-owned refreshed baseline, preserving those bytes and mode.
cp "$stock" "$home/$INPUT_REL"
chmod 0600 "$home/$INPUT_REL"
cat > "$home/$XCOMPOSE_REL" <<'XCOMPOSE'
include "/usr/share/omarchy/default/xcompose"
<Multi_key> <space> <n> : "PRIVATE-NAME-refreshed"
<Multi_key> <space> <e> : "PRIVATE-EMAIL-refreshed"
<Multi_key> <o> <r> : "Refreshed Omarchy"
XCOMPOSE
chmod 0600 "$home/$XCOMPOSE_REL"
cp -a "$home/$XCOMPOSE_REL" "$TEST_ROOT/xcompose.refreshed"
expect_failure 'recorded guarded attachment is absent' "$home" "$native" "$DOTFILES" check desktop
expect_success "$home" "$native" "$DOTFILES" apply desktop
[[ "$(stat -c %a "$home/$INPUT_REL")" == 600 && "$(stat -c %a "$home/$XCOMPOSE_REL")" == 600 ]] ||
  fail 'refresh reapply changed desktop attachment modes'
block_line="$(grep -nFx -- "$BEGIN" "$home/$INPUT_REL" | cut -d: -f1)"
((block_line > 1)) || fail 'refresh loader is not an end attachment'
sed -n "1,$((block_line - 1))p" "$home/$INPUT_REL" > "$TEST_ROOT/refreshed-prefix"
assert_same "$TEST_ROOT/refreshed-prefix" "$stock"
xcompose_block_line="$(grep -nFx -- "$XCOMPOSE_BEGIN" "$home/$XCOMPOSE_REL" | cut -d: -f1)"
sed -n "1,$((xcompose_block_line - 1))p" "$home/$XCOMPOSE_REL" > "$TEST_ROOT/refreshed-xcompose-prefix"
assert_same "$TEST_ROOT/refreshed-xcompose-prefix" "$TEST_ROOT/xcompose.refreshed"
pass

# A refresh to an unaccepted baseline and malformed/duplicate/modified blocks
# are refused without replacing bytes.
cp "$stock" "$home/$INPUT_REL"
printf '%s\n' '-- drift after refresh' >> "$home/$INPUT_REL"
cp "$home/$INPUT_REL" "$TEST_ROOT/refresh-drift"
expect_failure 'omarchy refresh config hypr/input.lua' "$home" "$native" "$DOTFILES" apply desktop
assert_same "$home/$INPUT_REL" "$TEST_ROOT/refresh-drift"
cp "$stock" "$home/$INPUT_REL"
expect_success "$home" "$native" "$DOTFILES" apply desktop
cp "$home/$XCOMPOSE_REL" "$TEST_ROOT/exact-xcompose-loader"
printf '%s\n' "$XCOMPOSE_BEGIN" 'include "%H/duplicate"' "$XCOMPOSE_END" >> "$home/$XCOMPOSE_REL"
expect_failure 'partial, malformed, duplicate, or modified' "$home" "$native" "$DOTFILES" check desktop
cp "$TEST_ROOT/exact-xcompose-loader" "$home/$XCOMPOSE_REL"
sed -i 's#%H/.config/dotfiles/omarchy/XCompose#%H/unsafe#' "$home/$XCOMPOSE_REL"
expect_failure 'partial, malformed, duplicate, or modified' "$home" "$native" "$DOTFILES" remove desktop
cp "$TEST_ROOT/exact-xcompose-loader" "$home/$XCOMPOSE_REL"
pass

# Shell schema, scalar types, symlinks, and field conflicts fail before mutation.
for kind in malformed schema type symlink owner; do
  read -r bad_host bad_home < <(prepare_native_desktop "bad-$kind")
  case "$kind" in
    malformed) printf '{broken\n' > "$bad_home/$SHELL_REL" ;;
    schema) jq '.version = 2' "$bad_home/$SHELL_REL" > "$bad_home/replacement"; mv "$bad_home/replacement" "$bad_home/$SHELL_REL" ;;
    type) jq '.idle.lock = "300"' "$bad_home/$SHELL_REL" > "$bad_home/replacement"; mv "$bad_home/replacement" "$bad_home/$SHELL_REL" ;;
    symlink) mv "$bad_home/$SHELL_REL" "$bad_home/shell-target.json"; ln -s ../../shell-target.json "$bad_home/$SHELL_REL" ;;
    owner)
      export DOTFILES_TEST_BAD_OWNER_PATH="$bad_home/$SHELL_REL"
      CAPTURE_PATH_PREFIX="$owner_bin:$fake_bin" ;;
  esac
  expect_failure 'JSON resource' "$bad_home" "$bad_host" "$DOTFILES" apply desktop
  unset DOTFILES_TEST_BAD_OWNER_PATH
  CAPTURE_PATH_PREFIX="$fake_bin"
  [[ ! -e "$bad_home/.local/state/dotfiles/v2/desktop.json" && ! -e "$bad_home/$FRAGMENT_REL" ]] ||
    fail "$kind shell refusal wrote desktop ownership"
done
jq '.idle.lock = 901' "$home/$SHELL_REL" > "$home/.config/omarchy/conflict.json"
mv -fT "$home/.config/omarchy/conflict.json" "$home/$SHELL_REL"
chmod 0640 "$home/$SHELL_REL"
expect_failure 'managed JSON fields conflict' "$home" "$native" "$DOTFILES" apply desktop
expect_failure 'managed JSON fields conflict' "$home" "$native" "$DOTFILES" remove desktop
pass

# Removal restores only recorded fields, preserves unrelated semantic changes,
# removes the exact loader/link, and deletes state last.
jq '.idle.lock = 900 | .unrelated.during_ownership = "keep"' "$home/$SHELL_REL" > "$home/.config/omarchy/repaired.json"
mv -fT "$home/.config/omarchy/repaired.json" "$home/$SHELL_REL"
chmod 0640 "$home/$SHELL_REL"
# Removal owns the exact live block and does not depend on a still-installed
# adoption template or its package metadata.
rm "$native/usr/share/omarchy/config/omarchy/extensions/omarchy-menu.jsonc"
rm "$native/usr/share/omarchy/default/xcompose"
sed -i '\#^/usr/share/omarchy/config/omarchy/extensions/omarchy-menu.jsonc#d' "$native/var/lib/dotfiles-test/pacman-owners.tsv"
expect_success "$home" "$native" "$DOTFILES" remove desktop
[[ ! -e "$state" && ! -e "$home/$FRAGMENT_REL" && ! -e "$home/$ALIASES_REL" &&
  ! -e "$home/$BINDINGS_FRAGMENT_REL" && ! -e "$home/$MENU_FRAGMENT_REL" &&
  ! -e "$home/$COMPOSE_SHORTCUT_REL" && ! -e "$home/$SHORTCUTS_REL" && ! -e "$home/$MENU_ADAPTER_REL" &&
  ! -e "$home/$DOTFILES_MENU_FRAGMENT_REL" && ! -e "$home/$DOTFILES_MENU_HELPER_REL" &&
  ! -e "$home/$WINDOWS_VM_REL" && ! -e "$home/$WINDOWS_VM_DESKTOP_REL" &&
  -f "$home/$MENU_REL" && ! -L "$home/$MENU_REL" && ! -e "$home/$SWITCHER_REL" ]] ||
  fail 'desktop removal retained state or package link'
assert_file "$home/$INPUT_REL"
assert_file "$home/$XCOMPOSE_REL"
assert_file "$home/$BINDINGS_REL"
[[ "$(grep -cF -- "$BEGIN" "$home/$INPUT_REL" || true)" == 0 ]] || fail 'desktop removal retained loader'
assert_same "$home/$XCOMPOSE_REL" "$TEST_ROOT/xcompose.refreshed"
assert_same "$home/$BINDINGS_REL" "$TEST_ROOT/bindings.original"
assert_same "$home/$MENU_REL" "$TEST_ROOT/menu.original"
jq -e '.idle.screensaver == 150 and .idle.lock == 300 and .unrelated.during_ownership == "keep" and .bar.layout.left[0].id == "omarchy.menu" and .bar.layout.right[0].id == "omarchy.tailscale"' \
  "$home/$SHELL_REL" >/dev/null || fail 'desktop removal changed unrelated shell semantics'
[[ ! -e "$home/desktop-command.trace" ]] || fail 'desktop lifecycle invoked restart/reload commands'
expect_success "$home" "$native" "$DOTFILES" remove desktop
assert_contains "$TEST_OUTPUT" 'already absent'
pass

# Missing state is not treated as absent while exact package links or guarded
# markers remain, and removal preflight does not mutate either case.
for retained in links markers; do
  read -r lost_host lost_home < <(prepare_native_desktop "lost-state-$retained")
  cp -a "$lost_home/$INPUT_REL" "$TEST_ROOT/lost-$retained-input.original"
  cp -a "$lost_home/$XCOMPOSE_REL" "$TEST_ROOT/lost-$retained-xcompose.original"
  expect_success "$lost_home" "$lost_host" "$DOTFILES" apply desktop
  lost_state="$lost_home/.local/state/dotfiles/v2/desktop.json"
  rm "$lost_state"
  if [[ "$retained" == links ]]; then
    cp -a "$TEST_ROOT/lost-$retained-input.original" "$lost_home/$INPUT_REL"
    cp -a "$TEST_ROOT/lost-$retained-xcompose.original" "$lost_home/$XCOMPOSE_REL"
  else
    rm "$lost_home/$FRAGMENT_REL" "$lost_home/$ALIASES_REL" "$lost_home/$BINDINGS_FRAGMENT_REL" \
      "$lost_home/$MENU_FRAGMENT_REL" "$lost_home/$COMPOSE_SHORTCUT_REL" "$lost_home/$SWITCHER_REL" \
      "$lost_home/$SHORTCUTS_REL" "$lost_home/$MENU_ADAPTER_REL" "$lost_home/$WINDOWS_VM_REL" \
      "$lost_home/$WINDOWS_VM_DESKTOP_REL"
  fi
  input_before="$(sha256sum "$lost_home/$INPUT_REL")"
  xcompose_before="$(sha256sum "$lost_home/$XCOMPOSE_REL")"
  expect_failure 'partial, malformed, duplicate, or modified' "$lost_home" "$lost_host" "$DOTFILES" remove desktop
  [[ "$(sha256sum "$lost_home/$INPUT_REL")" == "$input_before" &&
    "$(sha256sum "$lost_home/$XCOMPOSE_REL")" == "$xcompose_before" ]] ||
    fail "missing-state $retained removal changed guarded files"
  if [[ "$retained" == links ]]; then
    [[ -L "$lost_home/$FRAGMENT_REL" && -L "$lost_home/$SWITCHER_REL" ]] ||
      fail 'missing-state removal deleted retained package links'
  else
    [[ "$(grep -cFx -- "$BEGIN" "$lost_home/$INPUT_REL")" == 1 &&
      "$(grep -cFx -- "$XCOMPOSE_BEGIN" "$lost_home/$XCOMPOSE_REL")" == 1 ]] ||
      fail 'missing-state removal deleted retained guarded markers'
  fi
done
pass

# Unsafe, malformed, wrapped, ambiguous, unmanaged, and marker-drift menus refuse.
for kind in symlink nul malformed items ambiguous unmanaged unmanaged-shortcuts modified; do
  read -r bad_host bad_home < <(prepare_native_desktop "bad-menu-$kind")
  case "$kind" in
    symlink) mv "$bad_home/$MENU_REL" "$bad_home/menu-target"; ln -s "$bad_home/menu-target" "$bad_home/$MENU_REL" ;;
    nul) printf '\0' >> "$bad_home/$MENU_REL" ;;
    malformed) printf '{ broken\n' > "$bad_home/$MENU_REL" ;;
    items) printf '%s\n' '{' '  "items": {' '    "wrapped": {"action":"x"}' '  }' '}' > "$bad_home/$MENU_REL" ;;
    ambiguous) printf '%s\n' '{' '{' '}' > "$bad_home/$MENU_REL" ;;
    unmanaged) printf '%s\n' '{' '  "style.theme": {"action":"other"}' '}' > "$bad_home/$MENU_REL" ;;
    unmanaged-shortcuts) printf '%s\n' '{' '  "shortcuts": {"action":"other"}' '}' > "$bad_home/$MENU_REL" ;;
    modified)
      expect_success "$bad_home" "$bad_host" "$DOTFILES" apply desktop
      sed -i 's/"label":"Theme"/"label":"Changed"/' "$bad_home/$MENU_REL" ;;
  esac
  cp -a "$bad_home/$MENU_REL" "$TEST_ROOT/bad-menu-$kind.original"
  expect_failure '' "$bad_home" "$bad_host" "$DOTFILES" check desktop
  assert_same "$bad_home/$MENU_REL" "$TEST_ROOT/bad-menu-$kind.original"
  if [[ "$kind" == modified ]]; then
    expect_failure '' "$bad_home" "$bad_host" "$DOTFILES" remove desktop
    assert_same "$bad_home/$MENU_REL" "$TEST_ROOT/bad-menu-$kind.original"
  fi
done
pass

# Ubuntu apply/check/remove are validation-only, including an ownership-free
# default remove, and do not require Stow or invent desktop state.
ubuntu="$(make_host desktop-ubuntu linux ubuntu 24.04)"
ubuntu_home="$(new_home desktop-ubuntu)"
before="$(find "$ubuntu_home" -mindepth 1 -printf '%P\n')"
for verb in apply check remove; do
  expect_success "$ubuntu_home" "$ubuntu" "$DOTFILES" "$verb" desktop
  assert_contains "$TEST_OUTPUT" 'outside the Ubuntu profile'
done
after="$(find "$ubuntu_home" -mindepth 1 -printf '%P\n')"
[[ "$before" == "$after" && ! -e "$ubuntu_home/.local/state/dotfiles/v2/desktop.json" ]] ||
  fail 'Ubuntu desktop lifecycle wrote files or state'
[[ ! -e "$ubuntu_home/desktop-command.trace" ]] || fail 'Ubuntu desktop lifecycle invoked privileged or VM runtime commands'
expect_success "$ubuntu_home" "$ubuntu" "$DOTFILES" remove
[[ ! -e "$ubuntu_home/.local/state/dotfiles/v2/desktop.json" ]] || fail 'Ubuntu default remove invented desktop state'
assert_not_contains "$TEST_OUTPUT" 'desktop'
pass

printf 'PASS: %s desktop test groups\n' "$TEST_COUNT"
