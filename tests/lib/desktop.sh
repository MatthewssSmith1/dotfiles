# Native Omarchy desktop fixtures shared by the desktop suites; source after
# harness.sh.

fake_bin="$TEST_ROOT/bin"
install_fake_stow "$fake_bin"
CAPTURE_PATH_PREFIX="$fake_bin"

for command_name in omarchy-shell hyprctl omarchy-theme-switcher omarchy-theme-set \
  uwsm omarchy-windows-vm dotfiles-omarchy-windows-vm sudo pkexec docker docker-compose; do
  printf '#!/usr/bin/env bash\nprintf "%%s:%%s\\n" "${0##*/}" "$*" >> "$HOME/desktop-command.trace"\nexit 99\n' > "$fake_bin/$command_name"
  chmod 0755 "$fake_bin/$command_name"
done

readonly INPUT_REL='.config/hypr/input.lua'
readonly FRAGMENT_REL='.config/dotfiles/omarchy/hypr/input.lua'
readonly XCOMPOSE_REL='.XCompose'
readonly ALIASES_REL='.config/dotfiles/omarchy/XCompose'
readonly BINDINGS_REL='.config/hypr/bindings.lua'
readonly BINDINGS_FRAGMENT_REL='.config/dotfiles/omarchy/hypr/bindings.lua'
readonly CAPTURE_FRAGMENT_REL='.config/dotfiles/omarchy/hypr/capture-bypass.lua'
readonly MENU_FRAGMENT_REL='.config/dotfiles/omarchy/menu-shortcuts.jsonc'
readonly SHELL_REL='.config/omarchy/shell.json'
readonly MENU_REL='.config/omarchy/extensions/omarchy-menu.jsonc'
readonly SWITCHER_REL='.local/bin/dotfiles-omarchy-theme-switcher'
readonly THEME_HOOK_REL='.config/omarchy/hooks/theme-set.d/90-dotfiles-theme'
readonly COMPOSE_SHORTCUT_REL='.local/bin/dotfiles-omarchy-compose-shortcut'
readonly SHORTCUTS_REL='.local/bin/dotfiles-shortcuts'
readonly MENU_ADAPTER_REL='.local/libexec/dotfiles-omarchy-theme-switcher/omarchy-menu-images'
readonly DOTFILES_MENU_FRAGMENT_REL='.config/dotfiles/omarchy/menu-dotfiles.jsonc'
readonly DOTFILES_MENU_HELPER_REL='.local/libexec/dotfiles-menu'
readonly WINDOWS_VM_REL='.local/bin/dotfiles-omarchy-windows-vm'
readonly WINDOWS_VM_DESKTOP_REL='.local/share/applications/windows-vm.desktop'
readonly BEGIN='-- >>> dotfiles desktop input >>>'
readonly END='-- <<< dotfiles desktop input <<<'
readonly XCOMPOSE_BEGIN='# >>> dotfiles desktop xcompose >>>'
readonly XCOMPOSE_END='# <<< dotfiles desktop xcompose <<<'
readonly BINDINGS_BEGIN='-- >>> dotfiles desktop bindings >>>'
readonly BINDINGS_END='-- <<< dotfiles desktop bindings <<<'
readonly MENU_BEGIN='  // >>> dotfiles desktop menu theme >>>'
readonly MENU_END='  // <<< dotfiles desktop menu theme <<<'

prepare_native_desktop() {
  local name="$1" root home stock
  root="$(make_host "desktop-$name" linux omarchy 4)"
  home="$(new_home "desktop-$name")"
  mkdir -p "$root/usr/share/omarchy/config/hypr" "$root/usr/share/omarchy/config/omarchy/extensions" \
    "$root/usr/share/omarchy/default" \
    "$home/.config/hypr" "$home/.config/omarchy/extensions"
  printf '4.0.0.alpha\n' > "$root/usr/share/omarchy/version"
  printf '#!/usr/bin/env bash\nexit 0\n' > "$root/usr/bin/omarchy"
  chmod 0755 "$root/usr/bin/omarchy"
  stock="$root/usr/share/omarchy/config/hypr/input.lua"
  printf '%s\n' '-- stock input' 'hl.config({ input = {} })' > "$stock"
  cp "$stock" "$home/$INPUT_REL"
  chmod 0640 "$home/$INPUT_REL"
  printf '%s\n' '-- stock personal bindings' > "$home/$BINDINGS_REL"
  chmod 0640 "$home/$BINDINGS_REL"
  cat > "$home/$XCOMPOSE_REL" <<XCOMPOSE
# Include fast emoji access
include "/usr/share/omarchy/default/xcompose"

# Identification
<Multi_key> <space> <n> : "PRIVATE-NAME-$name"
<Multi_key> <space> <e> : "PRIVATE-EMAIL-$name"
XCOMPOSE
  printf '%s\n' '<Multi_key> <space> <space> : "—"' > "$root/usr/share/omarchy/default/xcompose"
  chmod 0640 "$home/$XCOMPOSE_REL"
  cat > "$home/$SHELL_REL" <<'JSON'
{
  "version": 1,
  "idle": { "screensaver": 150, "lock": 300 },
  "bar": { "layout": { "left": [{ "id": "omarchy.menu" }], "center": [], "right": [{ "id": "omarchy.tailscale" }] } },
  "plugins": [{ "id": "fixture", "options": { "nested": true } }],
  "unrelated": { "array": [3, 1, 2] }
}
JSON
  chmod 0640 "$home/$SHELL_REL"
  printf '%s\n' '{' '  // Stock personal menu extension.' '}' > "$root/usr/share/omarchy/config/omarchy/extensions/omarchy-menu.jsonc"
  cp "$root/usr/share/omarchy/config/omarchy/extensions/omarchy-menu.jsonc" "$home/$MENU_REL"
  record_pacman_ownership "$root" 'omarchy 4.0.1-1' /usr/share/omarchy/version /usr/bin/omarchy
  record_pacman_ownership "$root" 'omarchy-settings 4.0.1-1' /usr/share/omarchy/config/hypr/input.lua \
    /usr/share/omarchy/config/omarchy/extensions/omarchy-menu.jsonc
  printf '%s\t%s\n' "$root" "$home"
}
