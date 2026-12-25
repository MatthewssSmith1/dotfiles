# Native Omarchy desktop overrides; Ubuntu intentionally validates only.

readonly DESKTOP_INPUT='.config/hypr/input.lua'
readonly DESKTOP_INPUT_FRAGMENT='.config/dotfiles/omarchy/hypr/input.lua'
readonly DESKTOP_XCOMPOSE='.XCompose'
readonly DESKTOP_XCOMPOSE_ALIASES='.config/dotfiles/omarchy/XCompose'
readonly DESKTOP_BINDINGS='.config/hypr/bindings.lua'
readonly DESKTOP_BINDINGS_FRAGMENT='.config/dotfiles/omarchy/hypr/bindings.lua'
readonly DESKTOP_CAPTURE_FRAGMENT='.config/dotfiles/omarchy/hypr/capture-bypass.lua'
readonly DESKTOP_SHELL='.config/omarchy/shell.json'
readonly DESKTOP_MENU_EXTENSION='.config/omarchy/extensions/omarchy-menu.jsonc'
readonly DESKTOP_MENU_SHORTCUTS='.config/dotfiles/omarchy/menu-shortcuts.jsonc'
readonly DESKTOP_MENU_DOTFILES='.config/dotfiles/omarchy/menu-dotfiles.jsonc'
readonly DESKTOP_MENU_HELPER='.local/libexec/dotfiles-menu'
readonly DESKTOP_THEME_SWITCHER='.local/bin/dotfiles-omarchy-theme-switcher'
readonly DESKTOP_THEME_HOOK='.config/omarchy/hooks/theme-set.d/90-dotfiles-theme'
readonly DESKTOP_THEME_HELPER='.local/bin/dotfiles-theme'
readonly DESKTOP_NATIVE_THEME='.local/state/omarchy/current/theme.name'
readonly DESKTOP_THEME_MENU_ADAPTER='.local/libexec/dotfiles-omarchy-theme-switcher/omarchy-menu-images'
readonly DESKTOP_COMPOSE_SHORTCUT='.local/bin/dotfiles-omarchy-compose-shortcut'
readonly DESKTOP_SHORTCUTS='.local/bin/dotfiles-shortcuts'
readonly DESKTOP_WINDOWS_VM='.local/bin/dotfiles-omarchy-windows-vm'
readonly DESKTOP_WINDOWS_ENTRY='.local/share/applications/windows-vm.desktop'
readonly DESKTOP_INPUT_BEGIN='-- >>> dotfiles desktop input >>>'
readonly DESKTOP_INPUT_END='-- <<< dotfiles desktop input <<<'
readonly DESKTOP_INPUT_TOKEN='dotfiles desktop input'
readonly DESKTOP_INPUT_BLOCK="$DESKTOP_INPUT_BEGIN
local home = os.getenv(\"HOME\")
if home and home ~= \"\" then
  local fragment = home .. \"/$DESKTOP_INPUT_FRAGMENT\"
  local handle = io.open(fragment, \"r\")
  if handle then
    handle:close()
    dofile(fragment)
  end
end
$DESKTOP_INPUT_END"
readonly DESKTOP_XCOMPOSE_BEGIN='# >>> dotfiles desktop xcompose >>>'
readonly DESKTOP_XCOMPOSE_END='# <<< dotfiles desktop xcompose <<<'
readonly DESKTOP_XCOMPOSE_TOKEN='dotfiles desktop xcompose'
readonly DESKTOP_XCOMPOSE_BLOCK="$DESKTOP_XCOMPOSE_BEGIN
include \"%H/.config/dotfiles/omarchy/XCompose\"
$DESKTOP_XCOMPOSE_END"
readonly DESKTOP_BINDINGS_BEGIN='-- >>> dotfiles desktop bindings >>>'
readonly DESKTOP_BINDINGS_END='-- <<< dotfiles desktop bindings <<<'
readonly DESKTOP_BINDINGS_TOKEN='dotfiles desktop bindings'
readonly DESKTOP_BINDINGS_BLOCK="$DESKTOP_BINDINGS_BEGIN
local home = os.getenv(\"HOME\")
if home and home ~= \"\" then
  local fragment = home .. \"/$DESKTOP_BINDINGS_FRAGMENT\"
  local handle = io.open(fragment, \"r\")
  if handle then
    handle:close()
    dofile(fragment)
  end
end
$DESKTOP_BINDINGS_END"
readonly DESKTOP_MENU_BEGIN='  // >>> dotfiles desktop menu theme >>>'
readonly DESKTOP_MENU_END='  // <<< dotfiles desktop menu theme <<<'
readonly DESKTOP_MENU_TOKEN='dotfiles desktop menu theme'

desktop_menu_block() {
  printf '%s\n' "$DESKTOP_MENU_BEGIN"
  printf '%s\n' '  "remove.windows": {"when":"false"},'
  printf '%s\n' '  "style.theme": {"icon":"󰸌","label":"Theme","aliases":["theme","themes"],"action":"theme=$(\"$HOME/.local/bin/dotfiles-omarchy-theme-switcher\"); [[ -n $theme ]] && omarchy-theme-set \"$theme\""},'
  cat "$DOTFILES_DIR/packages/omarchy/desktop/$DESKTOP_MENU_SHORTCUTS"
  cat "$DOTFILES_DIR/packages/omarchy/desktop/$DESKTOP_MENU_DOTFILES"
  printf '%s\n' "$DESKTOP_MENU_END"
}

register_desktop_area() {
  local package menu_block
  load_profile_closure desktop
  lean_begin_area desktop "$SELECTED_PROFILE" "$PROFILE_ENTRY_KIND"
  for package in "${PACKAGES[@]}"; do lean_add_package "$package"; done
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then
    menu_block="$(desktop_menu_block)"
    lean_add_guarded_attachment desktop-input-v1 "$DESKTOP_INPUT" \
      "$DESKTOP_INPUT_BEGIN" "$DESKTOP_INPUT_END" "$DESKTOP_INPUT_TOKEN" \
      "$DESKTOP_INPUT_BLOCK" append 0644 true
    lean_add_guarded_attachment desktop-xcompose-v1 "$DESKTOP_XCOMPOSE" \
      "$DESKTOP_XCOMPOSE_BEGIN" "$DESKTOP_XCOMPOSE_END" "$DESKTOP_XCOMPOSE_TOKEN" \
      "$DESKTOP_XCOMPOSE_BLOCK" append 0644 true
    lean_add_guarded_attachment desktop-menu-theme-v1 "$DESKTOP_MENU_EXTENSION" \
      "$DESKTOP_MENU_BEGIN" "$DESKTOP_MENU_END" "$DESKTOP_MENU_TOKEN" \
      "$menu_block" after-exact 0644 true '{'
    lean_add_guarded_attachment desktop-bindings-v1 "$DESKTOP_BINDINGS" \
      "$DESKTOP_BINDINGS_BEGIN" "$DESKTOP_BINDINGS_END" "$DESKTOP_BINDINGS_TOKEN" \
      "$DESKTOP_BINDINGS_BLOCK" append 0644 true
    lean_add_json_scalar_fields desktop-shell-idle-v1 "$DESKTOP_SHELL" validate_desktop_shell_json \
      /idle/screensaver integer 600 /idle/lock integer 900
  fi
}

validate_desktop_shortcuts() {
  local package="$DOTFILES_DIR/packages/omarchy/desktop" helper launcher
  helper="$package/$DESKTOP_COMPOSE_SHORTCUT"
  launcher="$package/$DESKTOP_SHORTCUTS"
  [[ -f "$helper" && ! -L "$helper" && -x "$helper" ]] ||
    die 'desktop Compose shortcut helper is not an accepted executable payload'
  bash -n "$helper" || die 'desktop Compose shortcut helper has invalid Bash syntax'
  [[ -f "$package/$DESKTOP_CAPTURE_FRAGMENT" && ! -L "$package/$DESKTOP_CAPTURE_FRAGMENT" ]] ||
    die 'desktop capture bypass fragment is missing or unsafe'
  [[ -f "$launcher" && ! -L "$launcher" && -x "$launcher" ]] ||
    die 'desktop shortcut manager launcher is not an accepted executable payload'
  bash -n "$launcher" || die 'desktop shortcut manager launcher has invalid Bash syntax'
  # Also proves the generated binding, menu, and Compose files are current.
  DESKTOP_NATIVE_REFERENCES="$("$DOTFILES_DIR/scripts/generate-desktop-shortcuts" --native-references)" ||
    die 'desktop shortcut generated files are stale'
}

validate_desktop_dotfiles_menu() {
  local package="$DOTFILES_DIR/packages/omarchy/desktop" fragment helper
  fragment="$package/$DESKTOP_MENU_DOTFILES"
  helper="$package/$DESKTOP_MENU_HELPER"
  [[ -f "$fragment" && ! -L "$fragment" ]] ||
    die 'desktop Dotfiles menu fragment is not an accepted payload'
  jq -eRsc '
    ("{" + . + "}") |
    gsub("(?m)^\\s*//[^\\n]*(\\n|$)"; "") |
    gsub(",(?<close>\\s*[}\\]])"; "\(.close)") |
    fromjson |
    type == "object" and length > 0 and
    all(keys[]; . == "dotfiles" or startswith("dotfiles.")) and
    all(to_entries[]; .value | type == "object")
  ' "$fragment" >/dev/null 2>&1 || die 'desktop Dotfiles menu fragment has invalid syntax or routes'
  [[ -f "$helper" && ! -L "$helper" && -x "$helper" ]] ||
    die 'desktop Dotfiles menu helper is not an accepted executable payload'
  bash -n "$helper" || die 'desktop Dotfiles menu helper has invalid Bash syntax'
}

validate_desktop_shell_json() {
  jq -e '
    type == "object" and .version == 1 and
    (.idle | type == "object") and
    (.idle.screensaver | type == "number" and floor == .) and
    (.idle.lock | type == "number" and floor == .)
  ' "$1" >/dev/null
}

validate_desktop_stock_input() {
  local stock="${HOST_ROOT:-}/usr/share/omarchy/config/hypr/input.lua"
  local installed_identity stock_identity installed_version stock_version
  [[ -f "$stock" && ! -L "$stock" ]] || die "Omarchy stock input baseline is missing or unsafe: $stock"
  installed_identity="$(omarchy_package_identity /usr/share/omarchy/version 2>/dev/null || true)"
  stock_identity="$(omarchy_package_identity /usr/share/omarchy/config/hypr/input.lua omarchy-settings 2>/dev/null || true)"
  [[ -n "$installed_identity" ]] || die 'Omarchy core does not have an authoritative package identity'
  [[ -n "$stock_identity" ]] || die 'Omarchy stock input baseline is not owned by omarchy-settings'
  installed_version="${installed_identity#omarchy }"
  stock_version="${stock_identity#omarchy-settings }"
  [[ "$stock_version" == "$installed_version" ]] ||
    die 'Omarchy settings package version does not exactly match authoritative Omarchy'
}

validate_desktop_theme_filter() {
  local package="$DOTFILES_DIR/packages/omarchy/desktop" selector adapter
  selector="$package/$DESKTOP_THEME_SWITCHER"
  adapter="$package/$DESKTOP_THEME_MENU_ADAPTER"
  [[ -f "$selector" && ! -L "$selector" && -x "$selector" ]] ||
    die 'desktop theme selector is not an accepted executable payload'
  bash -n "$selector" || die 'desktop theme selector has invalid Bash syntax'
  [[ -f "$adapter" && ! -L "$adapter" && -x "$adapter" ]] ||
    die 'desktop theme image adapter is not an accepted executable payload'
  bash -n "$adapter" || die 'desktop theme image adapter has invalid Bash syntax'
}

desktop_theme_ready() {
  [[ -x "$HOME/$DESKTOP_THEME_HELPER" && -f "$HOME/$DESKTOP_NATIVE_THEME" ]]
}

desktop_theme_check() {
  desktop_theme_ready || return 0
  "$HOME/$DESKTOP_THEME_HELPER" check || die 'desktop theme synchronization is stale or failed; inspect: dotfiles-theme status'
}

desktop_menu_json() {
  jq -eRsc '
    gsub("(?m)^\\s*//[^\\n]*(\\n|$)"; "") |
    gsub(",(?<close>\\s*[}\\]])"; "\(.close)") |
    fromjson
  ' "$1"
}

validate_desktop_menu() {
  local path="$HOME/$DESKTOP_MENU_EXTENSION"
  local first last status
  validate_home_parent_chain "$path"
  if [[ "$MODE" == remove && ! -e "$path" && ! -L "$path" ]]; then return 0; fi
  [[ -f "$path" && ! -L "$path" && "$(stat -c %u -- "$path")" == "$EUID" ]] ||
    die "Omarchy menu extension is not an EUID-owned regular file: $path"
  file_contains_nul "$path" && die "Omarchy menu extension contains NUL bytes: $path"
  [[ "$(grep -cFx -- '{' "$path")" == 1 ]] || die "Omarchy menu extension has an ambiguous opening anchor: $path"
  first="$(awk '!/^[[:space:]]*\/\// && NF {print; exit}' "$path")"
  last="$(awk '!/^[[:space:]]*\/\// && NF {line=$0} END {print line}' "$path")"
  [[ "$first" == '{' && "$last" == '}' ]] || die "Omarchy menu extension is not a top-level compatible JSONC object: $path"
  desktop_menu_json "$path" | jq -e '
    type == "object" and (has("items") | not) and
    all(to_entries[]; .value | type == "object")
  ' >/dev/null 2>&1 ||
    die "Omarchy menu extension is malformed or incompatible: $path"
  lean_inspect_attachment "$(lean_attachment_index desktop-menu-theme-v1)"
  status="$LEAN_ATTACHMENT_STATUS"
  [[ "$status" != malformed ]] || die "guarded attachment is partial, malformed, duplicate, or modified: $path"
  desktop_menu_json <(awk -v begin="$DESKTOP_MENU_BEGIN" -v end="$DESKTOP_MENU_END" '
    $0 == begin { managed=1; next }
    $0 == end { managed=0; next }
    !managed
  ' "$path") | jq -e '
    all(keys[]; . != "dotfiles" and (startswith("dotfiles.") | not))
  ' >/dev/null 2>&1 || die "Omarchy menu extension already has an unmanaged Dotfiles route: $path"
  if [[ "$status" == absent ]]; then
    desktop_menu_json "$path" | jq -e '
      (has("style.theme") | not) and (has("remove.windows") | not) and
      (all(keys[]; . != "shortcuts" and (startswith("shortcuts.") | not)))
    ' >/dev/null || die "Omarchy menu extension already has an unmanaged desktop route: $path"
  elif [[ "$status" != exact && "$MODE" == check ]]; then
    die "guarded attachment differs from the current managed version: $path"
  fi
}

desktop_require_bindings() {
  local path="$HOME/$DESKTOP_BINDINGS" status binding_keys keys_pattern
  [[ -f "$path" && ! -L "$path" ]] || die "Omarchy bindings baseline is missing or not a regular file: $path"
  lean_inspect_attachment "$(lean_attachment_index desktop-bindings-v1)"
  status="$LEAN_ATTACHMENT_STATUS"
  [[ "$status" != malformed ]] || die "guarded attachment is partial, malformed, duplicate, or modified: $path"
  binding_keys="$(jq -r '.binding.keys' "$DOTFILES_DIR/manifests/desktop-shortcuts.json")" ||
    die 'desktop shortcut manifest binding is unreadable'
  keys_pattern="${binding_keys//+/\\+}"
  keys_pattern="${keys_pattern// /[[:space:]]*}"
  if [[ "$status" == absent ]] && grep -Eq \
    "^[[:space:]]*(o|hl)\\.bind[[:space:]]*\\([[:space:]]*[\"']${keys_pattern}[\"']" "$path"; then
    die "Omarchy bindings already contain an unmanaged $binding_keys: $path"
  fi
}

validate_desktop_stock_menu() {
  local stock="${HOST_ROOT:-}/usr/share/omarchy/config/omarchy/extensions/omarchy-menu.jsonc" installed_identity stock_identity
  [[ -f "$stock" && ! -L "$stock" ]] || die "Omarchy stock menu baseline is missing or unsafe: $stock"
  installed_identity="$(omarchy_package_identity /usr/share/omarchy/version 2>/dev/null || true)"
  stock_identity="$(omarchy_package_identity /usr/share/omarchy/config/omarchy/extensions/omarchy-menu.jsonc omarchy-settings 2>/dev/null || true)"
  [[ -n "$stock_identity" && "${stock_identity#omarchy-settings }" == "${installed_identity#omarchy }" ]] ||
    die 'Omarchy stock menu baseline package identity does not match authoritative Omarchy'
}

desktop_require_adoptable_input() {
  local stock="${HOST_ROOT:-}/usr/share/omarchy/config/hypr/input.lua"
  validate_desktop_stock_input
  lean_inspect_attachment "$(lean_attachment_index desktop-input-v1)"
  if [[ "$LEAN_ATTACHMENT_STATUS" == absent ]]; then
    cmp -s -- "$HOME/$DESKTOP_INPUT" "$stock" ||
      die 'desktop input differs from the accepted Omarchy baseline; run: omarchy refresh config hypr/input.lua'
  fi
}

desktop_require_xcompose() {
  local path="$HOME/$DESKTOP_XCOMPOSE"
  [[ -f "$path" && ! -L "$path" ]] ||
    die "Omarchy XCompose baseline is missing or not a regular file: $path"
  grep -Eq '^[[:space:]]*include[[:space:]]+"/usr/share/omarchy/default/xcompose"[[:space:]]*$' "$path" ||
    die "Omarchy XCompose baseline lacks its packaged default include: $path"
}

desktop_require_native_shortcuts() {
  local source id multi prefix key path pattern
  [[ -n "$DESKTOP_NATIVE_REFERENCES" ]] || return 0
  while IFS=$'\t' read -r source id multi prefix key; do
    case "$source" in
      host) path="$HOME/$DESKTOP_XCOMPOSE" ;;
      omarchy) path="${HOST_ROOT:-}/usr/share/omarchy/default/xcompose" ;;
      *) die "desktop shortcut manifest returned an unsupported native source: $source" ;;
    esac
    [[ -f "$path" && ! -L "$path" ]] ||
      die "desktop shortcut native source is missing or unsafe for $id: $path"
    pattern="^[[:space:]]*<$multi>[[:space:]]+<$prefix>[[:space:]]+<$key>[[:space:]]*:"
    if [[ "$source" == host ]]; then
      awk -v begin="$DESKTOP_XCOMPOSE_BEGIN" -v end="$DESKTOP_XCOMPOSE_END" '
        $0 == begin { managed=1; next }
        $0 == end { managed=0; next }
        !managed
      ' "$path" | grep -Eq "$pattern" ||
        die "desktop shortcut native reference is missing outside the managed include: $id"
    else
      grep -Eq "$pattern" "$path" || die "desktop shortcut native reference is missing: $id"
    fi
  done <<< "$DESKTOP_NATIVE_REFERENCES"
}

validate_desktop_closure() {
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then
    [[ "$PROFILE_ENTRY_KIND" == packages && "${PACKAGES[*]}" == 'omarchy/desktop' ]] ||
      die 'native desktop closure must contain only omarchy/desktop'
    validate_desktop_shortcuts
    validate_desktop_dotfiles_menu
    validate_desktop_theme_filter
    local hook="$DOTFILES_DIR/packages/omarchy/desktop/$DESKTOP_THEME_HOOK"
    [[ -f "$hook" && ! -L "$hook" && -x "$hook" ]] ||
      die 'desktop theme hook is not an accepted executable payload'
    bash -n "$hook" || die 'desktop theme hook has invalid Bash syntax'
    local wrapper="$DOTFILES_DIR/packages/omarchy/desktop/$DESKTOP_WINDOWS_VM"
    local entry="$DOTFILES_DIR/packages/omarchy/desktop/$DESKTOP_WINDOWS_ENTRY"
    [[ -f "$wrapper" && ! -L "$wrapper" && -x "$wrapper" ]] ||
      die 'desktop Windows VM wrapper is not an accepted executable payload'
    bash -n "$wrapper" || die 'desktop Windows VM wrapper has invalid Bash syntax'
    [[ -f "$entry" && ! -L "$entry" ]] || die 'desktop Windows VM entry is missing or unsafe'
    if [[ "$MODE" != remove ]]; then validate_desktop_stock_menu; fi
  else
    [[ "$PROFILE_ENTRY_KIND" == validation-only && ${#PACKAGES[@]} -eq 0 ]] ||
      die 'Ubuntu desktop must be validation-only'
  fi
}

desktop_managed_links_and_markers_absent() {
  local index path
  lean_scan_packages
  for index in "${!LEAN_TARGET_PATHS[@]}"; do
    path="$HOME/${LEAN_TARGET_PATHS[index]}"
    [[ ! -e "$path" && ! -L "$path" ]] || return 1
  done
  for index in "${!LEAN_ATTACHMENT_PATHS[@]}"; do
    lean_inspect_attachment "$index"
    [[ "$LEAN_ATTACHMENT_STATUS" == absent ]] || return 1
  done
}

preflight_desktop() {
  register_desktop_area
  validate_desktop_closure
  if [[ "$SELECTED_PROFILE" == omarchy && "$MODE" == remove && ! -e "$LEAN_STATE" && ! -L "$LEAN_STATE" ]] &&
    desktop_managed_links_and_markers_absent; then
    return 0
  fi
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then
    if [[ "$MODE" != remove ]]; then
      desktop_require_adoptable_input
      desktop_require_xcompose
      desktop_require_native_shortcuts
      desktop_require_bindings
    fi
    validate_desktop_menu
  fi
  lean_preflight_area "$MODE"
  if [[ "$SELECTED_PROFILE" == omarchy && "$MODE" == check ]]; then desktop_theme_check; fi
  if [[ "$SELECTED_PROFILE" == ubuntu ]]; then
    log_neutral 'Omarchy desktop configuration is outside the Ubuntu profile; no changes made'
  fi
}

apply_desktop() {
  preflight_desktop
  lean_apply_area
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then
    if desktop_theme_ready; then
      "$HOME/$DESKTOP_THEME_HELPER" sync || die 'desktop theme synchronization failed; run: dotfiles-theme sync'
    fi
    log_success 'applied desktop preferences and theme filter without restarting the Omarchy shell'
  else
    log_neutral 'Omarchy desktop configuration is outside the Ubuntu profile; no changes made'
  fi
}

remove_desktop() {
  register_desktop_area
  validate_desktop_closure
  if [[ "$SELECTED_PROFILE" == omarchy && ! -e "$LEAN_STATE" && ! -L "$LEAN_STATE" ]] &&
    desktop_managed_links_and_markers_absent; then
    log_neutral 'desktop ownership is already absent; no changes made'
    return 0
  fi
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then validate_desktop_menu; fi
  lean_remove_area
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then
    log_success 'restored desktop shell idle values and removed exact desktop links and loaders'
  else
    log_neutral 'Omarchy desktop configuration is outside the Ubuntu profile; no changes made'
  fi
}
