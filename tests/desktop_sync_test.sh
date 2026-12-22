#!/usr/bin/env bash
# Desktop shortcut CLI synchronization and default area selection.

set -Eeuo pipefail
TEST_LIB="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib"
source "$TEST_LIB/harness.sh"
source "$TEST_LIB/desktop.sh"

# The real shortcuts CLI evolves generated menu content against an isolated
# deployed desktop; every sync (apply plus check) converges and removal restores
# unrelated bytes. desktop_shortcuts_cli_test.py covers the CLI verbs themselves.
shortcuts_repo="$(copy_repo_fixture desktop-shortcuts-cli)"
read -r shortcuts_host shortcuts_home < <(prepare_native_desktop shortcuts-cli)
printf '%s\n' '{' '  "unrelated.cli": {"action":"preserve"}' '}' > "$shortcuts_home/$MENU_REL"
cp -a "$shortcuts_home/$MENU_REL" "$TEST_ROOT/shortcuts-cli-menu.original"
expect_success "$shortcuts_home" "$shortcuts_host" "$shortcuts_repo/dotfiles.sh" apply desktop
shortcuts_state="$shortcuts_home/.local/state/dotfiles/v2/desktop.json"
shortcuts_bin="$TEST_ROOT/shortcuts-cli-bin"
mkdir "$shortcuts_bin"
cp "$REPO_DIR/tests/fixtures/fake-stow" "$shortcuts_bin/stow"
cat > "$shortcuts_bin/omarchy" <<'SCRIPT'
#!/usr/bin/env bash
exit 0
SCRIPT
cat > "$shortcuts_bin/hyprctl" <<'SCRIPT'
#!/usr/bin/env bash
exit 0
SCRIPT
chmod 0755 "$shortcuts_bin/stow" "$shortcuts_bin/omarchy" "$shortcuts_bin/hyprctl"
shortcuts_runtime="$TEST_ROOT/shortcuts-runtime"
mkdir "$shortcuts_runtime"
chmod 0700 "$shortcuts_runtime"
run_shortcuts_cli() {
  local output
  if ! output="$(HOME="$shortcuts_home" PATH="$shortcuts_bin:$PATH" XDG_RUNTIME_DIR="$shortcuts_runtime" \
    DOTFILES_TESTING=1 DOTFILES_TEST_HOST_ROOT="$shortcuts_host" FAKE_STOW_TRACE="$FAKE_STOW_TRACE" \
    "$shortcuts_repo/scripts/dotfiles-shortcuts" "$@" 2>&1)"; then
    TEST_OUTPUT="$output"
    fail "desktop shortcuts CLI failed: $*"
  fi
}
jq '.groups += [{"id":"manual-sync","name":"Manual sync","prefix":"m"}]' \
  "$shortcuts_repo/manifests/desktop-shortcuts.json" > "$shortcuts_repo/manifests/manual-sync.json"
mv -fT "$shortcuts_repo/manifests/manual-sync.json" "$shortcuts_repo/manifests/desktop-shortcuts.json"
if "$shortcuts_repo/scripts/generate-desktop-shortcuts" >/dev/null 2>&1; then fail 'manual manifest edit did not make generated files stale'; fi
run_shortcuts_cli sync
grep -Fq '"shortcuts.manual-sync": {"label":"Manual sync (m)"}' "$shortcuts_home/$MENU_REL" ||
  fail 'standalone sync did not deploy the manifest change'
jq '.shortcuts += [{"id":"m-x","group":"manual-sync","key":"x","label":"x · Pending","source":"managed","output":"pending"}]' \
  "$shortcuts_repo/manifests/desktop-shortcuts.json" > "$shortcuts_repo/manifests/pending.json"
mv -fT "$shortcuts_repo/manifests/pending.json" "$shortcuts_repo/manifests/desktop-shortcuts.json"
"$shortcuts_repo/scripts/generate-desktop-shortcuts" --write
pending_hold="$TEST_ROOT/shortcuts-pending-hold"
mkdir "$pending_hold"
HOME="$shortcuts_home" PATH="$shortcuts_bin:$PATH" DOTFILES_TESTING=1 DOTFILES_TEST_HOST_ROOT="$shortcuts_host" \
  DOTFILES_TEST_HOLD_AT=lean-before-final-state-write DOTFILES_TEST_HOLD_DIR="$pending_hold" FAKE_STOW_TRACE="$FAKE_STOW_TRACE" \
  "$shortcuts_repo/dotfiles.sh" apply desktop > "$TEST_ROOT/shortcuts-pending.log" 2>&1 &
child=$!
wait_for_file "$pending_hold/lean-before-final-state-write.ready"
grep -Fq '"shortcuts.manual-sync.x": {"label":"x · Pending"' "$shortcuts_home/$MENU_REL" ||
  fail 'pending desktop apply did not publish generated target'
jq -e '.version == 3 and
  (.attachments[".config/omarchy/extensions/omarchy-menu.jsonc"].pending_sha256 | test("^[0-9a-f]{64}$"))' \
  "$shortcuts_state" >/dev/null || fail 'pending desktop transition was not durable'
kill -TERM "$child"
: > "$pending_hold/lean-before-final-state-write.release"
if wait "$child"; then fail 'pending desktop apply unexpectedly completed'; fi
jq '(.shortcuts[] | select(.id == "m-x")) |= (.label = "x · Recovered" | .output = "recovered")' \
  "$shortcuts_repo/manifests/desktop-shortcuts.json" > "$shortcuts_repo/manifests/recovered.json"
mv -fT "$shortcuts_repo/manifests/recovered.json" "$shortcuts_repo/manifests/desktop-shortcuts.json"
if "$shortcuts_repo/scripts/generate-desktop-shortcuts" >/dev/null 2>&1; then fail 'pending recovery manifest did not leave generated files stale'; fi
run_shortcuts_cli sync
grep -Fq '"shortcuts.manual-sync.x": {"label":"x · Recovered"' "$shortcuts_home/$MENU_REL" ||
  fail 'standalone sync did not advance a pending v3 transition'
jq -e 'all(.attachments[]; .pending_sha256 == null)' "$shortcuts_state" >/dev/null ||
  fail 'standalone sync did not settle pending v3 state'
shortcuts_generated_menu="$shortcuts_repo/packages/omarchy/desktop/$MENU_FRAGMENT_REL"
cp -a "$shortcuts_generated_menu" "$TEST_ROOT/shortcuts-generated-menu.valid"
sed -i 's/Manual sync (m)/Tampered generated menu/' "$shortcuts_generated_menu"
shortcuts_live_hash="$(sha256sum "$shortcuts_home/$MENU_REL")"
capture "$shortcuts_home" "$shortcuts_host" "$shortcuts_repo/dotfiles.sh" apply desktop
((TEST_RC != 0)) || fail 'apply accepted stale generated files'
assert_contains "$TEST_OUTPUT" 'desktop shortcut generated files are stale'
[[ "$(sha256sum "$shortcuts_home/$MENU_REL")" == "$shortcuts_live_hash" ]] ||
  fail 'stale generated files changed the live menu'
cp -a "$TEST_ROOT/shortcuts-generated-menu.valid" "$shortcuts_generated_menu"
run_shortcuts_cli group add --name Snippets --prefix s --id snippets
run_shortcuts_cli add --group snippets --key x --label 'x · First' --text first
grep -Fq '"shortcuts.snippets.x": {"label":"x · First"' "$shortcuts_home/$MENU_REL" ||
  fail 'repeated CLI evolution did not deploy the final generated menu'
grep -Fq '"unrelated.cli"' "$shortcuts_home/$MENU_REL" || fail 'CLI evolution lost unrelated menu content'
jq -e '.version == 3 and all(.attachments[];
  (.managed_sha256 | test("^[0-9a-f]{64}$")) and .pending_sha256 == null)' "$shortcuts_state" >/dev/null ||
  fail 'CLI evolution did not settle attachment hashes'
expect_success "$shortcuts_home" "$shortcuts_host" "$shortcuts_repo/dotfiles.sh" remove desktop
assert_same "$shortcuts_home/$MENU_REL" "$TEST_ROOT/shortcuts-cli-menu.original"
pass

# Default selection includes Ubuntu validation and native desktop ownership;
# default removal discovers desktop from state rather than inventing ownership.
default_repo="$(copy_repo_fixture desktop-defaults)"
cat >> "$default_repo/lib/areas/desktop.sh" <<'SCRIPT'
for fixture_area in git tools bash nvim agents herdr; do
  eval "preflight_${fixture_area}() { :; }; apply_${fixture_area}() { :; }; remove_${fixture_area}() { :; }"
done
SCRIPT
cat > "$default_repo/manifests/dependencies.tsv" <<'MANIFEST'
schema|2
manager|apt|sudo|apt-get|install|-y
manager|native
require|desktop|apply,check,remove|all|jq|apt-package|jq|bootstrap-critical
require|desktop|apply,check,remove|all|flock|apt-package|util-linux|bootstrap-critical
require|desktop|apply,check,remove|all|realpath|apt-package|coreutils|bootstrap-critical
require|desktop|apply,check,remove|omarchy|stow|omarchy-native|-|area
MANIFEST
default_ubuntu="$(make_host desktop-default-ubuntu linux ubuntu 24.04)"
default_ubuntu_home="$(new_home desktop-default-ubuntu)"
expect_success "$default_ubuntu_home" "$default_ubuntu" "$default_repo/dotfiles.sh" apply
assert_contains "$TEST_OUTPUT" 'outside the Ubuntu profile'
expect_success "$default_ubuntu_home" "$default_ubuntu" "$default_repo/dotfiles.sh" check
assert_contains "$TEST_OUTPUT" "area 'desktop' preflight passed"
[[ ! -e "$default_ubuntu_home/.local/state/dotfiles/v2/desktop.json" ]] || fail 'Ubuntu defaults invented desktop state'

read -r default_native default_home < <(prepare_native_desktop default-native)
expect_success "$default_home" "$default_native" "$default_repo/dotfiles.sh" apply
assert_file "$default_home/.local/state/dotfiles/v2/desktop.json"
expect_success "$default_home" "$default_native" "$default_repo/dotfiles.sh" check
expect_success "$default_home" "$default_native" "$default_repo/dotfiles.sh" remove
[[ ! -e "$default_home/.local/state/dotfiles/v2/desktop.json" && ! -e "$default_home/$FRAGMENT_REL" ]] ||
  fail 'ownership-driven default remove did not remove desktop'
pass

printf 'PASS: %s desktop sync test groups\n' "$TEST_COUNT"
