# Pi coding agent profile overlays and named launchers.

register_pi_area() {
  local package
  load_profile_closure pi
  lean_begin_area pi "$SELECTED_PROFILE" "$PROFILE_ENTRY_KIND"
  for package in "${PACKAGES[@]}"; do lean_add_package "$package"; done
  lean_scan_packages
}

pi_source() {
  printf '%s' "$DOTFILES_DIR/packages/common/pi/.config/dotfiles/pi/$1"
}

validate_pi_payload() {
  local source
  [[ "$PROFILE_ENTRY_KIND" == packages && "${PACKAGES[*]}" == common/pi ]] ||
    die 'Pi closure must contain only common/pi'
  for source in "${LEAN_TARGET_SOURCES[@]}"; do
    if [[ "$source" == */.local/bin/* || "$source" == */.local/share/dotfiles/bin/* ]]; then
      payload_mode_ok "$source" executable || die "unexpected Pi executable mode: $source"
    else
      payload_mode_ok "$source" data || die "unexpected Pi config mode: $source"
    fi
  done
  jq empty \
    "$(pi_source common/keybindings.json)" \
    "$(pi_source common/mcp.json)" \
    "$(pi_source personal/settings.json)" \
    "$(pi_source work/settings.json)" \
    "$(pi_source work/models.json)" >/dev/null || die 'managed Pi config is invalid JSON'
}

preflight_pi() {
  register_pi_area
  validate_pi_payload
  lean_preflight_area "$MODE"
}

apply_pi() {
  preflight_pi
  lean_apply_area
  log_success "applied optional Pi area for profile '$SELECTED_PROFILE'"
}

remove_pi() {
  register_pi_area
  validate_pi_payload
  lean_preflight_area remove
  ((${#LEAN_ATTACHMENT_PATHS[@]} == 0 && ${#LEAN_JSON_PATHS[@]} == 0)) ||
    die 'Pi remove bypasses guarded teardown but guarded resources are registered'
  lean_remove_stow
  log_success 'removed exact managed Pi profile and launcher links'
}
