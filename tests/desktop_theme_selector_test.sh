#!/usr/bin/env bash
# Filtered native theme selector: view, cache safety, and delegation.

set -Eeuo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib/harness.sh"

fake_bin="$TEST_ROOT/bin"
mkdir "$fake_bin"

# The selector builds an exact locked bundled-theme view and delegates without
# changing user themes or its parent environment.
selector="$REPO_DIR/packages/omarchy/desktop/.local/bin/dotfiles-omarchy-theme-switcher"
runtime_home="$(new_home theme-selector-runtime)"
runtime_root="$TEST_ROOT/fake-omarchy"
runtime_native="$TEST_ROOT/usr-bin-omarchy-theme-switcher"
runtime_native_menu="$TEST_ROOT/usr-bin-omarchy-menu-images"
runtime_cache_base="$TEST_ROOT/theme-cache"
runtime_trace="$TEST_ROOT/theme-selector.trace"
mapfile -t DENIED_THEMES < <(sed -n '/^readonly -a HIDDEN_THEMES=(/,/^)/s/^  //p' "$selector")
((${#DENIED_THEMES[@]} > 0)) || fail 'could not read the selector denylist'
readonly -a DENIED_THEMES
readonly -a ALLOWED_THEMES=(catppuccin catppuccin-latte everforest gruvbox kanagawa matte-black nord osaka-jade retro-82 ristretto solitude tokyo-night)
mkdir -p "$runtime_root/bin" "$runtime_root/themes" "$runtime_cache_base" \
  "$runtime_home/.config/omarchy/themes/user-only"
for theme in "${DENIED_THEMES[@]}" "${ALLOWED_THEMES[@]}"; do
  mkdir "$runtime_root/themes/$theme"
done
printf '%s\n' bundled-preview > "$runtime_root/themes/ethereal/preview.png"
cat > "$runtime_native" <<'SCRIPT'
#!/usr/bin/env bash
printf 'OMARCHY_PATH=%s\nXDG_CACHE_HOME=%s\n' "$OMARCHY_PATH" "$XDG_CACHE_HOME" >> "$FAKE_SELECTOR_TRACE"
printf '%s\0' "$@" > "$FAKE_SELECTOR_TRACE.args"
omarchy-menu-images --selector-probe >> "$FAKE_SELECTOR_TRACE"
theme="${FAKE_VISIBLE_THEME:-tokyo-night}"
bundled="$OMARCHY_PATH/themes/$theme"
user="$HOME/.config/omarchy/themes/$theme"
[[ -d "$bundled" ]] || exit 97
if [[ -d "$user" ]]; then
  printf 'VISIBLE_THEME_SOURCE=%s\n' "$user" >> "$FAKE_SELECTOR_TRACE"
  if [[ -f "$user/preview.png" ]]; then preview="$user/preview.png"; else preview="$bundled/preview.png"; fi
  [[ -f "$preview" ]] || exit 98
  printf 'VISIBLE_THEME_PREVIEW=%s\n' "$(< "$preview")" >> "$FAKE_SELECTOR_TRACE"
else
  printf 'VISIBLE_THEME_SOURCE=%s\n' "$bundled" >> "$FAKE_SELECTOR_TRACE"
fi
printf '%s\n' 'selected-theme'
printf '%s\n' 'native-selector-stderr' >&2
exit "${FAKE_SELECTOR_STATUS:-0}"
SCRIPT
chmod 0755 "$runtime_native"
ln -s "$runtime_native" "$runtime_root/bin/omarchy-theme-switcher"
cat > "$runtime_native_menu" <<'SCRIPT'
#!/usr/bin/env bash
printf 'MENU_IMAGES_OMARCHY_PATH=%s\nMENU_IMAGES_ARGS=%s\n' "$OMARCHY_PATH" "$*"
SCRIPT
chmod 0755 "$runtime_native_menu"
ln -s "$runtime_native_menu" "$runtime_root/bin/omarchy-menu-images"

run_theme_selector() {
  local status
  set +e
  HOME="$runtime_home" PATH="$fake_bin:$PATH" OMARCHY_PATH=ignored XDG_CACHE_HOME="$runtime_cache_base" DOTFILES_TESTING=1 \
    DOTFILES_TEST_OMARCHY_ROOT="$runtime_root" DOTFILES_TEST_NATIVE_SELECTOR="$runtime_native" DOTFILES_TEST_NATIVE_OWNER="$EUID" \
    DOTFILES_TEST_NATIVE_MENU_IMAGES="$runtime_native_menu" \
    FAKE_SELECTOR_TRACE="$runtime_trace" FAKE_SELECTOR_STATUS="${FAKE_SELECTOR_STATUS:-0}" \
    FAKE_VISIBLE_THEME="${FAKE_VISIBLE_THEME:-}" FAKE_LOCK_SWAP="${FAKE_LOCK_SWAP:-}" FAKE_LOCK_PATH="${FAKE_LOCK_PATH:-}" \
    "$selector" "$@" > "$TEST_ROOT/theme-selector.stdout" 2> "$TEST_ROOT/theme-selector.stderr"
  status=$?
  set -e
  TEST_OUTPUT="$(< "$TEST_ROOT/theme-selector.stdout")"
  return "$status"
}

run_theme_selector --preload 'future argument' || fail 'theme selector delegation failed'
[[ "$TEST_OUTPUT" == selected-theme && "$(< "$TEST_ROOT/theme-selector.stderr")" == native-selector-stderr ]] ||
  fail 'theme selector did not preserve native output'
mapfile -d '' -t forwarded < "$runtime_trace.args"
[[ "${forwarded[*]}" == '--preload future argument' && ${#forwarded[@]} -eq 2 ]] ||
  fail 'theme selector did not forward arguments unchanged'
view_root="$runtime_cache_base/dotfiles/omarchy-theme-switcher/v1/view"
runtime_child_cache="$runtime_cache_base/dotfiles/omarchy-theme-switcher/v1/runtime-cache"
assert_contains "$(< "$runtime_trace")" "OMARCHY_PATH=$view_root"
assert_contains "$(< "$runtime_trace")" "XDG_CACHE_HOME=$runtime_child_cache"
assert_contains "$(< "$runtime_trace")" "MENU_IMAGES_OMARCHY_PATH=$runtime_root"
assert_contains "$(< "$runtime_trace")" 'MENU_IMAGES_ARGS=--selector-probe'
for theme in "${DENIED_THEMES[@]}"; do
  [[ ! -e "$view_root/themes/$theme" && ! -L "$view_root/themes/$theme" ]] || fail "denied theme is visible: $theme"
done
for theme in "${ALLOWED_THEMES[@]}"; do
  [[ -L "$view_root/themes/$theme" && "$(readlink "$view_root/themes/$theme")" == "$runtime_root/themes/$theme" ]] ||
    fail "allowed theme link is not exact: $theme"
done
[[ -d "$runtime_home/.config/omarchy/themes/user-only" && ! -e "$view_root/themes/user-only" ]] ||
  fail 'selector changed or copied the user theme view'
mkdir "$runtime_home/.config/omarchy/themes/ethereal"
FAKE_VISIBLE_THEME=ethereal
run_theme_selector || fail 'denied-slug user override was not visible'
unset FAKE_VISIBLE_THEME
assert_contains "$(< "$runtime_trace")" "VISIBLE_THEME_SOURCE=$runtime_home/.config/omarchy/themes/ethereal"
assert_contains "$(< "$runtime_trace")" 'VISIBLE_THEME_PREVIEW=bundled-preview'
[[ -L "$view_root/themes/ethereal" && "$(readlink "$view_root/themes/ethereal")" == "$runtime_root/themes/ethereal" ]] ||
  fail 'denied bundled theme was not retained as a user-theme preview fallback'

rm "$runtime_root/bin/omarchy-theme-switcher"
ln -s "$runtime_root/themes" "$runtime_root/bin/omarchy-theme-switcher"
if run_theme_selector; then fail 'selector accepted a native symlink resolving outside /usr/bin'; fi
assert_contains "$(< "$TEST_ROOT/theme-selector.stderr")" 'native theme selector is missing or unsafe'
rm "$runtime_root/bin/omarchy-theme-switcher"
ln -s "$runtime_native" "$runtime_root/bin/omarchy-theme-switcher"

retained_inode="$(stat -c %i "$view_root/themes/tokyo-night")"
mkdir "$runtime_root/themes/new-upstream-theme"
ln -s "$runtime_root/themes/hackerman" "$view_root/themes/hackerman"
ln -s "$runtime_root/themes/catppuccin" "$view_root/themes/deleted-upstream-theme"
run_theme_selector || fail 'theme selector reconciliation failed'
[[ "$(stat -c %i "$view_root/themes/tokyo-night")" == "$retained_inode" ]] || fail 'correct theme link was replaced'
[[ -L "$view_root/themes/new-upstream-theme" && ! -L "$view_root/themes/hackerman" &&
  ! -L "$view_root/themes/deleted-upstream-theme" ]] || fail 'theme view did not add unknown or remove stale links'

[[ "$(stat -c %a "$runtime_cache_base")" == 755 ]] || fail 'selector changed ordinary XDG cache root mode'
chmod 0755 "$runtime_cache_base/dotfiles" "$runtime_cache_base/dotfiles/omarchy-theme-switcher"
run_theme_selector || fail 'theme selector did not normalize dedicated cache modes'
for private_dir in "$runtime_cache_base/dotfiles" "$runtime_cache_base/dotfiles/omarchy-theme-switcher" \
  "$runtime_cache_base/dotfiles/omarchy-theme-switcher/v1" "$view_root" "$view_root/themes" "$runtime_child_cache"; do
  [[ "$(stat -c %a "$private_dir")" == 700 ]] || fail "dedicated cache directory is not private: $private_dir"
done

lock_path="$runtime_cache_base/dotfiles/omarchy-theme-switcher/v1/lock"
printf '%s\n' lock-sentinel > "$lock_path"
run_theme_selector || fail 'selector failed with an existing safe lock'
[[ "$(< "$lock_path")" == lock-sentinel ]] || fail 'selector truncated the cache lock while opening it'
cat > "$fake_bin/flock" <<'SCRIPT'
#!/usr/bin/env bash
if [[ "${FAKE_LOCK_SWAP:-}" == 1 ]]; then
  mv "$FAKE_LOCK_PATH" "$FAKE_LOCK_PATH.opened"
  ln -s "$FAKE_LOCK_PATH.opened" "$FAKE_LOCK_PATH"
fi
exec /usr/bin/flock "$@"
SCRIPT
chmod 0755 "$fake_bin/flock"
FAKE_LOCK_SWAP=1 FAKE_LOCK_PATH="$lock_path"
if run_theme_selector; then fail 'selector accepted a lock path swapped after opening'; fi
unset FAKE_LOCK_SWAP FAKE_LOCK_PATH
assert_contains "$(< "$TEST_ROOT/theme-selector.stderr")" 'cache lock changed while locking'
rm "$lock_path"
mv "$lock_path.opened" "$lock_path"
rm "$fake_bin/flock"

for symlink_kind in root component; do
  unsafe_cache="$TEST_ROOT/unsafe-cache-$symlink_kind"
  unsafe_target="$TEST_ROOT/unsafe-cache-$symlink_kind-target"
  mkdir "$unsafe_target"
  if [[ "$symlink_kind" == root ]]; then
    ln -s "$unsafe_target" "$unsafe_cache"
  else
    mkdir "$unsafe_cache"
    ln -s "$unsafe_target" "$unsafe_cache/dotfiles"
  fi
  set +e
  HOME="$runtime_home" XDG_CACHE_HOME="$unsafe_cache" DOTFILES_TESTING=1 DOTFILES_TEST_OMARCHY_ROOT="$runtime_root" \
    DOTFILES_TEST_NATIVE_SELECTOR="$runtime_native" DOTFILES_TEST_NATIVE_MENU_IMAGES="$runtime_native_menu" \
    DOTFILES_TEST_NATIVE_OWNER="$EUID" "$selector" \
    > /dev/null 2> "$TEST_ROOT/unsafe-cache-$symlink_kind.stderr"
  unsafe_status=$?
  set -e
  [[ "$unsafe_status" != 0 ]] || fail "selector accepted symlinked cache $symlink_kind"
  assert_contains "$(< "$TEST_ROOT/unsafe-cache-$symlink_kind.stderr")" 'cache directory is unsafe'
done

printf '%s\n' unsafe > "$view_root/themes/unexpected"
expect_runtime_status=0
if run_theme_selector; then expect_runtime_status=1; fi
((expect_runtime_status == 0)) || fail 'theme selector accepted an unexpected cache object'
assert_contains "$(< "$TEST_ROOT/theme-selector.stderr")" 'refusing unexpected cache entry'
[[ "$(< "$view_root/themes/unexpected")" == unsafe ]] || fail 'theme selector deleted an unexpected cache object'
rm "$view_root/themes/unexpected"

FAKE_SELECTOR_STATUS=23
if run_theme_selector status-check; then fail 'theme selector lost native failure status'; else selector_status=$?; fi
[[ "$selector_status" == 23 && "$(< "$TEST_ROOT/theme-selector.stdout")" == selected-theme ]] ||
  fail 'theme selector did not preserve native status/stdout'
unset FAKE_SELECTOR_STATUS

export OMARCHY_PATH=parent-omarchy XDG_CACHE_HOME=parent-cache
run_theme_selector || fail 'scoped selector invocation failed'
[[ "$OMARCHY_PATH" == parent-omarchy && "$XDG_CACHE_HOME" == parent-cache ]] || fail 'selector changed parent environment'
unset OMARCHY_PATH XDG_CACHE_HOME

missing_root="$TEST_ROOT/missing-selector-root"
mkdir -p "$missing_root/themes" "$missing_root/bin"
set +e
HOME="$runtime_home" XDG_CACHE_HOME="$runtime_cache_base" DOTFILES_TESTING=1 DOTFILES_TEST_OMARCHY_ROOT="$missing_root" \
  DOTFILES_TEST_NATIVE_SELECTOR="$runtime_native" DOTFILES_TEST_NATIVE_MENU_IMAGES="$runtime_native_menu" \
  DOTFILES_TEST_NATIVE_OWNER="$EUID" "$selector" \
  > /dev/null 2> "$TEST_ROOT/missing-selector.stderr"
missing_status=$?
set -e
[[ "$missing_status" != 0 ]] || fail 'missing native selector was accepted'
assert_contains "$(< "$TEST_ROOT/missing-selector.stderr")" 'native theme selector is missing or unsafe'
rm -r "$missing_root/themes"
ln -s "$runtime_native" "$missing_root/bin/omarchy-theme-switcher"
set +e
HOME="$runtime_home" XDG_CACHE_HOME="$runtime_cache_base" DOTFILES_TESTING=1 DOTFILES_TEST_OMARCHY_ROOT="$missing_root" \
  DOTFILES_TEST_NATIVE_SELECTOR="$runtime_native" DOTFILES_TEST_NATIVE_MENU_IMAGES="$runtime_native_menu" \
  DOTFILES_TEST_NATIVE_OWNER="$EUID" "$selector" \
  > /dev/null 2> "$TEST_ROOT/missing-themes.stderr"
missing_status=$?
set -e
[[ "$missing_status" != 0 ]] || fail 'missing themes directory was accepted'
assert_contains "$(< "$TEST_ROOT/missing-themes.stderr")" 'bundled themes directory is missing or unsafe'

rm -f "$view_root/themes/"*
children=()
for invocation in 1 2 3 4 5 6; do
    HOME="$runtime_home" XDG_CACHE_HOME="$runtime_cache_base" DOTFILES_TESTING=1 DOTFILES_TEST_OMARCHY_ROOT="$runtime_root" \
      DOTFILES_TEST_NATIVE_SELECTOR="$runtime_native" DOTFILES_TEST_NATIVE_MENU_IMAGES="$runtime_native_menu" \
      DOTFILES_TEST_NATIVE_OWNER="$EUID" \
    FAKE_SELECTOR_TRACE="$runtime_trace.concurrent.$invocation" "$selector" --preload \
    > "$TEST_ROOT/concurrent-selector.$invocation.out" 2> "$TEST_ROOT/concurrent-selector.$invocation.err" &
  children+=("$!")
done
for child in "${children[@]}"; do wait "$child" || fail 'concurrent theme selector invocation failed'; done
for theme in ethereal "${ALLOWED_THEMES[@]}" new-upstream-theme; do
  [[ -L "$view_root/themes/$theme" && "$(readlink "$view_root/themes/$theme")" == "$runtime_root/themes/$theme" ]] ||
    fail "concurrent selector view did not converge: $theme"
done
[[ "$(find "$view_root/themes" -mindepth 1 -maxdepth 1 -type l | wc -l)" == 14 ]] ||
  fail 'concurrent selector view contains unexpected links'
pass

printf 'PASS: %s desktop theme selector test groups\n' "$TEST_COUNT"
