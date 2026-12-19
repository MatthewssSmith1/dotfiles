# OpenCode profile overlays and named launchers.

register_opencode_area() {
  local package
  load_profile_closure opencode
  lean_begin_area opencode "$SELECTED_PROFILE" "$PROFILE_ENTRY_KIND"
  for package in "${PACKAGES[@]}"; do lean_add_package "$package"; done
  lean_scan_packages
}

opencode_source() {
  printf '%s' "$DOTFILES_DIR/packages/common/opencode/.config/dotfiles/opencode/$1"
}

opencode_json() {
  jq -eRsc '
    gsub("(?m)^\\s*//[^\\n]*(\\n|$)"; "") |
    gsub(",(?<close>\\s*[}\\]])"; "\(.close)") |
    fromjson
  ' "$1"
}

opencode_legacy_link_is_exact() {
  local target="$1" source="$2" path
  path="$HOME/$target"
  [[ -L "$path" && "$(resolve_link "$path")" == "$DOTFILES_DIR/packages/common/opencode/$source" ]]
}

opencode_legacy_canonical_is_exact() {
  local path="$HOME/.config/opencode/opencode.jsonc"
  [[ -L "$path" && "$(readlink -- "$path")" == base.jsonc ]] &&
    opencode_legacy_link_is_exact .config/opencode/base.jsonc .config/opencode/base.jsonc
}

opencode_legacy_links_present() {
  local target
  for target in .config/dotfiles/opencode/tui.jsonc \
    .config/dotfiles/opencode/v2-cli.json .config/dotfiles/opencode/v2-personal.jsonc \
    .config/dotfiles/opencode/v2-shell/index.js .local/bin/opencode-v2 \
    .config/dotfiles/opencode/pstack/adapter.md \
    .config/dotfiles/opencode/pstack/models-personal.md \
    .config/dotfiles/opencode/pstack/models-work.md; do
    opencode_legacy_link_is_exact "$target" "$target" && return 0
  done
  opencode_legacy_link_is_exact .config/opencode/base.jsonc .config/opencode/base.jsonc ||
    opencode_legacy_link_is_exact .config/opencode/dotfiles-tui.jsonc .config/opencode/dotfiles-tui.jsonc ||
    opencode_legacy_link_is_exact .config/opencode/profiles/personal.jsonc .config/opencode/profiles/personal.jsonc ||
    opencode_legacy_link_is_exact .config/opencode/profiles/work.jsonc .config/opencode/profiles/work.jsonc ||
    opencode_legacy_link_is_exact .local/bin/dotfiles-opencode-profile .local/bin/dotfiles-opencode-profile ||
    opencode_legacy_link_is_exact .local/bin/opencode .local/bin/opencode ||
    opencode_legacy_canonical_is_exact
}

remove_opencode_legacy_links() {
  local target source target_source
  local -a legacy=(
    '.config/dotfiles/opencode/tui.jsonc .config/dotfiles/opencode/tui.jsonc'
    '.config/dotfiles/opencode/v2-cli.json .config/dotfiles/opencode/v2-cli.json'
    '.config/dotfiles/opencode/v2-personal.jsonc .config/dotfiles/opencode/v2-personal.jsonc'
    '.config/dotfiles/opencode/v2-shell/index.js .config/dotfiles/opencode/v2-shell/index.js'
    '.local/bin/opencode-v2 .local/bin/opencode-v2'
    '.config/dotfiles/opencode/pstack/adapter.md .config/dotfiles/opencode/pstack/adapter.md'
    '.config/dotfiles/opencode/pstack/models-personal.md .config/dotfiles/opencode/pstack/models-personal.md'
    '.config/dotfiles/opencode/pstack/models-work.md .config/dotfiles/opencode/pstack/models-work.md'
    '.config/opencode/base.jsonc .config/opencode/base.jsonc'
    '.config/opencode/dotfiles-tui.jsonc .config/opencode/dotfiles-tui.jsonc'
    '.config/opencode/profiles/personal.jsonc .config/opencode/profiles/personal.jsonc'
    '.config/opencode/profiles/work.jsonc .config/opencode/profiles/work.jsonc'
    '.local/bin/dotfiles-opencode-profile .local/bin/dotfiles-opencode-profile'
    '.local/bin/opencode .local/bin/opencode'
  )
  opencode_legacy_canonical_is_exact && rm -- "$HOME/.config/opencode/opencode.jsonc"
  for target_source in "${legacy[@]}"; do
    read -r target source <<< "$target_source"
    opencode_legacy_link_is_exact "$target" "$source" && rm -- "$HOME/$target"
  done
  rmdir -- "$HOME/.config/dotfiles/opencode/pstack" 2>/dev/null || true
  return 0
}

validate_opencode_payload() {
  local expected actual source
  [[ "$PROFILE_ENTRY_KIND" == packages && "${PACKAGES[*]}" == common/opencode ]] ||
    die 'OpenCode closure must contain only common/opencode'
  expected=$'.config/dotfiles/opencode/cli.json\n.config/dotfiles/opencode/personal.jsonc\n.config/dotfiles/opencode/runtime/index.js\n.config/dotfiles/opencode/work.jsonc\n.config/systemd/user/opencode-remote.service\n.local/bin/opencode-personal\n.local/bin/opencode-remote\n.local/bin/opencode-work\n.local/share/dotfiles/bin/opencode-launch'
  actual="$(printf '%s\n' "${LEAN_TARGET_PATHS[@]}" | LC_ALL=C sort)"
  [[ "$actual" == "$expected" ]] || die 'OpenCode package payload inventory is not exact'
  for source in "${LEAN_TARGET_SOURCES[@]}"; do
    if [[ "$source" == */.local/bin/* || "$source" == */.local/share/dotfiles/bin/* ]]; then
      [[ "$(stat -c %a -- "$source")" == 755 ]] || die "unexpected OpenCode executable mode: $source"
    else
      [[ "$(stat -c %a -- "$source")" == 644 ]] || die "unexpected OpenCode config mode: $source"
    fi
  done
  jq empty "$(opencode_source personal.jsonc)" "$(opencode_source cli.json)" \
    "$(opencode_source work.jsonc)" >/dev/null || die 'managed OpenCode config is invalid JSON'
}

validate_opencode_global_configs() {
  local name path parsed
  for name in config.json opencode.json opencode.jsonc; do
    path="$HOME/.config/opencode/$name"
    validate_home_parent_chain "$path"
    [[ -e "$path" || -L "$path" ]] || continue
    [[ "$name" != opencode.jsonc ]] || ! opencode_legacy_canonical_is_exact || continue
    [[ -f "$path" && ! -L "$path" && -r "$path" && "$(stat -c %u -- "$path")" == "$EUID" ]] ||
      die "global OpenCode config is not a readable EUID-owned regular file: $path"
    file_contains_nul "$path" && die "global OpenCode config contains NUL bytes: $path"
    parsed="$(opencode_json "$path")" || die "global OpenCode config is invalid JSON/JSONC: $path"
    [[ "$(jq -r type <<< "$parsed")" == object ]] || die "global OpenCode config is not an object: $path"
    if jq -e 'has("plugin") or has("provider") or has("plugins") or has("providers")' <<< "$parsed" >/dev/null; then
      die "global OpenCode config declares plugin or provider settings: $path"
    fi
  done
}

preflight_opencode() {
  register_opencode_area
  validate_opencode_payload
  [[ "$MODE" != check ]] || ! opencode_legacy_links_present ||
    die 'legacy managed OpenCode links remain; run dotfiles.sh apply opencode to migrate them'
  [[ "$MODE" == remove ]] || validate_opencode_global_configs
  lean_preflight_area "$MODE"
}

apply_opencode() {
  preflight_opencode
  remove_opencode_legacy_links
  validate_opencode_global_configs
  lean_apply_area
  if [[ "$SELECTED_PROFILE" == ubuntu && -x "$HOME/.local/bin/dotfiles-theme" ]]; then
    "$HOME/.local/bin/dotfiles-theme" sync
  fi
  log_success "applied optional OpenCode area for profile '$SELECTED_PROFILE'"
}

guard_opencode_remote_removal() {
  local unit=opencode-remote.service state
  local hint='run ocr disable before removing OpenCode'
  [[ ! -L "$HOME/.config/systemd/user/default.target.wants/$unit" ]] || die "$hint"
  local private="$HOME/.config/dotfiles/local/secrets"
  if [[ -d "$private" && ! -L "$private" ]]; then
    flock -n "$private" true || die "stop ocr serve or $hint"
  fi
  command -v systemctl >/dev/null || return 0
  state="$(systemctl --user is-enabled "$unit" 2>/dev/null || true)"
  case "$state" in enabled|enabled-runtime) die "$hint" ;; esac
  state="$(systemctl --user is-active "$unit" 2>/dev/null || true)"
  case "$state" in active|activating|reloading|deactivating) die "$hint" ;; esac
}

remove_opencode() {
  register_opencode_area
  validate_opencode_payload
  lean_preflight_area remove
  guard_opencode_remote_removal
  remove_opencode_legacy_links
  ((${#LEAN_ATTACHMENT_PATHS[@]} == 0 && ${#LEAN_JSON_PATHS[@]} == 0)) ||
    die 'OpenCode remove bypasses guarded teardown but guarded resources are registered'
  lean_remove_stow
  log_success 'removed exact managed OpenCode profile, launcher and service links'
}
