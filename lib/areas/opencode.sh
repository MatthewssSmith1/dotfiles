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

validate_opencode_payload() {
  local source
  [[ "$PROFILE_ENTRY_KIND" == packages && "${PACKAGES[*]}" == common/opencode ]] ||
    die 'OpenCode closure must contain only common/opencode'
  for source in "${LEAN_TARGET_SOURCES[@]}"; do
    if [[ "$source" == */.local/bin/* || "$source" == */.local/share/dotfiles/bin/* ]]; then
      payload_mode_ok "$source" executable || die "unexpected OpenCode executable mode: $source"
    else
      payload_mode_ok "$source" data || die "unexpected OpenCode config mode: $source"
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
  [[ "$MODE" == remove ]] || validate_opencode_global_configs
  lean_preflight_area "$MODE"
}

apply_opencode() {
  preflight_opencode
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
  ((${#LEAN_ATTACHMENT_PATHS[@]} == 0 && ${#LEAN_JSON_PATHS[@]} == 0)) ||
    die 'OpenCode remove bypasses guarded teardown but guarded resources are registered'
  lean_remove_stow
  log_success 'removed exact managed OpenCode profile, launcher and service links'
}
