# Personal Neovim area.
source "$(dirname -- "${BASH_SOURCE[0]}")/../nvim-provision.sh"

NVIM_VERSION="$(mise_pin ubuntu/nvim/.config/mise/conf.d/50-dotfiles-nvim-ubuntu.toml aqua:neovim/neovim)"
readonly NVIM_VERSION
readonly NVIM_SELECTOR="aqua:neovim/neovim@$NVIM_VERSION"
readonly NVIM_CONFIG_SOURCE='.config/nvim-matt'

register_nvim_area() {
  local package
  load_profile_closure nvim
  lean_begin_area nvim "$SELECTED_PROFILE" "$PROFILE_ENTRY_KIND"
  for package in "${PACKAGES[@]}"; do lean_add_package "$package"; done
}

# The generic scanner inventories files, whereas Stow ignores this entire
# directory. Keep its inventory in sync locally without changing the engine.
nvim_scan_packages() {
  local index relative
  local paths=() sources=() lexical=()
  lean_scan_packages
  for index in "${!LEAN_TARGET_PATHS[@]}"; do
    relative="${LEAN_TARGET_PATHS[index]}"
    [[ "$relative" != "$NVIM_CONFIG_SOURCE/"* ]] || continue
    paths+=("$relative")
    sources+=("${LEAN_TARGET_SOURCES[index]}")
    lexical+=("${LEAN_TARGET_LEXICAL[index]}")
  done
  LEAN_TARGET_PATHS=("${paths[@]}")
  LEAN_TARGET_SOURCES=("${sources[@]}")
  LEAN_TARGET_LEXICAL=("${lexical[@]}")
}

validate_nvim_closure() {
  local expected=(.local/bin/nvim .local/share/applications/nvim-matt.desktop) config="$DOTFILES_DIR/packages/common/nvim/$NVIM_CONFIG_SOURCE"
  [[ -d "$config" && ! -L "$config" ]] || die 'personal Neovim config must be a repository directory'
  [[ -f "$config/init.lua" && ! -L "$config/init.lua" &&
    -f "$config/lazyvim.json" && ! -L "$config/lazyvim.json" &&
    -f "$config/lazy-lock.json" && ! -L "$config/lazy-lock.json" ]] || die 'personal Neovim config is incomplete'
  jq -e 'type == "object" and (.extras | type == "array")' "$config/lazyvim.json" >/dev/null ||
    die 'invalid personal Neovim extras configuration'
  jq -e 'type == "object" and length > 0 and all(.[];
    type == "object" and (.commit | type == "string" and test("^[0-9a-f]{40}$")))' \
    "$config/lazy-lock.json" >/dev/null || die 'invalid personal Neovim plugin lock'
  if [[ "$SELECTED_PROFILE" == ubuntu ]]; then
    [[ "${PACKAGES[*]}" == 'ubuntu/nvim common/nvim' ]] || die 'invalid Ubuntu Neovim closure'
    expected+=(.config/mise/conf.d/50-dotfiles-nvim-ubuntu.toml)
  else
    [[ "$SELECTED_PROFILE" == omarchy && "${PACKAGES[*]}" == 'common/nvim' ]] || die 'invalid Omarchy Neovim closure'
  fi
  nvim_scan_packages
  ((${#LEAN_TARGET_PATHS[@]} == ${#expected[@]})) ||
    die "personal Neovim package target inventory is not exact: ${LEAN_TARGET_PATHS[*]}"
  local target
  for target in "${expected[@]}"; do
    array_contains "$target" "${LEAN_TARGET_PATHS[@]}" || die "personal Neovim package missing target: $target"
  done
  [[ -x "$DOTFILES_DIR/packages/common/nvim/.local/bin/nvim" ]] || die 'Neovim launcher is not executable'
}

nvim_config_link_exact() {
  local path="$HOME/$NVIM_CONFIG_SOURCE" source="$DOTFILES_DIR/packages/common/nvim/$NVIM_CONFIG_SOURCE"
  local lexical
  lexical="$(realpath -m -s --relative-to="$(dirname -- "$path")" -- "$source")"
  [[ -L "$path" && "$(stat -c %u -- "$path")" == "$EUID" &&
    "$(readlink -- "$path")" == "$lexical" && "$(resolve_link "$path")" == "$source" ]]
}

nvim_preflight_config_link() {
  local mode="$1" path="$HOME/$NVIM_CONFIG_SOURCE"
  validate_home_parent_chain "$path"
  if [[ -e "$path" || -L "$path" ]]; then
    nvim_config_link_exact || die "unrelated personal Neovim config at $path; move it aside before applying"
  elif [[ "$mode" == check ]]; then
    die "personal Neovim config link is absent: $path; run apply nvim"
  fi
}

nvim_apply_config_link() {
  local path="$HOME/$NVIM_CONFIG_SOURCE" source="$DOTFILES_DIR/packages/common/nvim/$NVIM_CONFIG_SOURCE"
  nvim_preflight_config_link apply
  nvim_config_link_exact && return 0
  lean_ensure_directory "$HOME/.config"
  ln -s -- "$(realpath -m -s --relative-to="$HOME/.config" -- "$source")" "$path" ||
    die "could not create personal Neovim config link: $path"
  nvim_config_link_exact || die "personal Neovim config link did not converge: $path"
}

nvim_remove_config_link() {
  local path="$HOME/$NVIM_CONFIG_SOURCE"
  nvim_preflight_config_link remove
  [[ -L "$path" ]] || return 0
  nvim_config_link_exact || die "personal Neovim config link changed: $path"
  rm -- "$path"
}

validate_nvim_runtime() {
  local binary identity output version package_version
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then
    binary="${HOST_ROOT:-}/usr/bin/nvim"
    identity="$(omarchy_package_identity /usr/bin/nvim neovim 2>/dev/null || true)"
    [[ "$identity" =~ ^neovim\ ([0-9]+:)?([0-9][0-9A-Za-z._+~]*)-[0-9]+(\.[0-9]+)*$ ]] || {
      log_error "native /usr/bin/nvim must be owned by neovim: ${identity:-no package owner}"; return 1;
    }
    package_version="${BASH_REMATCH[2]}"
  else
    command -v mise >/dev/null 2>&1 && binary="$(nvim_provision_binary)" || {
      log_error "Ubuntu Neovim missing; run apply nvim to install $NVIM_SELECTOR"; return 1;
    }
  fi
  [[ -f "$binary" && ! -L "$binary" && -x "$binary" ]] || { log_error "Neovim runtime missing: $binary"; return 1; }
  output="$("$binary" --version 2>/dev/null)" || return 1
  version="${output%%$'\n'*}"
  [[ "$version" =~ ^NVIM\ v([0-9][0-9A-Za-z._+~-]*)$ ]] || { log_error "invalid Neovim version: $version"; return 1; }
  version="${BASH_REMATCH[1]}"
  if [[ "$SELECTED_PROFILE" == omarchy ]]; then
    [[ "$version" == "$package_version" ]] || { log_error 'native Neovim package/runtime mismatch'; return 1; }
  else
    [[ "$version" == "$NVIM_VERSION" ]] || { log_error "Ubuntu Neovim must be $NVIM_VERSION"; return 1; }
  fi
}

nvim_check_plugins() {
  local lock="$HOME/.config/nvim-matt/lazy-lock.json" name dir="$HOME/.local/share/nvim-matt/lazy"
  [[ -f "$lock" ]] || { log_error 'Neovim lockfile missing'; return 1; }
  while IFS= read -r name; do
    [[ -d "$dir/$name" && ! -L "$dir/$name" ]] || {
      log_error "Neovim plugin missing: $name; run apply nvim"; return 1;
    }
  done < <(jq -er 'keys[]' "$lock")
}

nvim_check_readiness() {
  local receipt="$HOME/.local/state/nvim-matt/dotfiles-ready.json"
  local data="$HOME/.local/share/nvim-matt" config="$HOME/.config/nvim-matt" file
  validate_home_parent_chain "$receipt"
  [[ -f "$receipt" && ! -L "$receipt" ]] && path_owned_by_euid "$receipt" || {
    log_error 'Neovim readiness receipt missing; run apply nvim'; return 1;
  }
  jq -e --arg data "$data" '
    type == "object" and (keys | sort) == ["extras_sha256","files","lock_sha256","version"] and
    .version == 1 and (.lock_sha256 | test("^[0-9a-f]{64}$")) and
    (.extras_sha256 | test("^[0-9a-f]{64}$")) and
    (.files | type == "array" and length > 0 and all(.[];
      type == "string" and startswith($data + "/") and
      (.[($data | length) + 1:] | split("/") | all(.[]; . != "" and . != "." and . != ".."))))
  ' "$receipt" >/dev/null 2>&1 || { log_error 'invalid Neovim readiness receipt; run apply nvim'; return 1; }
  [[ "$(jq -r .lock_sha256 "$receipt")" == "$(sha256_file "$config/lazy-lock.json")" &&
    "$(jq -r .extras_sha256 "$receipt")" == "$(sha256_file "$config/lazyvim.json")" ]] || {
    log_error 'Neovim configuration changed since provisioning; run apply nvim'; return 1;
  }
  while IFS= read -r file; do
    validate_home_parent_chain "$file"
    [[ -f "$file" && ! -L "$file" ]] || {
      log_error "Neovim readiness artifact missing: $file; run apply nvim"; return 1;
    }
  done < <(jq -r '.files[]' "$receipt")
}

preflight_nvim() {
  register_nvim_area
  validate_nvim_closure
  nvim_preflight_config_link "$MODE"
  lean_validate_all_state
  lean_preflight_links "$MODE"
  lean_run_stow_preflight "$MODE"
  if [[ "$MODE" == check ]]; then
    validate_nvim_runtime && validate_nvim_prerequisites || return 1
    nvim_check_plugins || return 1
    nvim_check_readiness || return 1
  fi
}

apply_nvim() {
  preflight_nvim
  nvim_provision_prerequisites
  lean_preflight_links apply
  lean_run_stow_preflight apply
  lean_apply_stow
  nvim_apply_config_link
  nvim_provision_editor
  log_success 'personal Neovim deployed and provisioned'
}

remove_nvim() {
  MODE=remove preflight_nvim
  lean_remove_stow
  nvim_remove_config_link
  log_success 'removed personal Neovim links; retained editor data and installed tools'
}
