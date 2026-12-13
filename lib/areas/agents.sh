# Agents area: canonical shared instructions, managed skills, and exact tool bridges.

readonly AGENTS_BRIDGE_PATHS=(
  '.config/opencode/AGENTS.md'
  '.claude/CLAUDE.md'
)
readonly AGENTS_BRIDGE_LEXICAL=(
  '../../.agents/AGENTS.md'
  '../.agents/AGENTS.md'
)

agents_package_source() {
  printf '%s' "$DOTFILES_DIR/packages/common/agents/.agents/AGENTS.md"
}

register_agents_area() {
  local package
  load_profile_closure agents
  lean_begin_area agents "$SELECTED_PROFILE" "$PROFILE_ENTRY_KIND"
  for package in "${PACKAGES[@]}"; do lean_add_package "$package"; done
  lean_scan_packages
}

agents_target_is_exact() {
  local relative="$1" index
  for index in "${!LEAN_TARGET_PATHS[@]}"; do
    [[ "${LEAN_TARGET_PATHS[index]}" != "$relative" ]] || { lean_link_is_exact "$index"; return; }
  done
  return 1
}

agents_managed_skill_destinations() {
  local target relative
  declare -A destinations=()
  for target in "${LEAN_TARGET_PATHS[@]}"; do
    if [[ "$target" == .agents/skills/*/* ]]; then
      relative="${target#.agents/skills/}"
      destinations[".agents/skills/${relative%%/*}"]=1
    elif [[ "$target" == .claude/skills/*/* ]]; then
      relative="${target#.claude/skills/}"
      destinations[".claude/skills/${relative%%/*}"]=1
    fi
  done
  printf '%s\n' "${!destinations[@]}"
}

agents_universal_skill_names() {
  local target relative
  declare -A names=()
  for target in "${LEAN_TARGET_PATHS[@]}"; do
    [[ "$target" == .agents/skills/*/* ]] || continue
    relative="${target#.agents/skills/}"
    names["${relative%%/*}"]=1
  done
  printf '%s\n' "${!names[@]}"
}

validate_agents_closure() {
  local relative source index overlay work_overlay launcher
  [[ "$PROFILE_ENTRY_KIND" == packages && "${PACKAGES[*]}" == common/agents ]] ||
    die 'Agents closure must contain only common/agents'
  if [[ "$MODE" != remove ]]; then
    "$DOTFILES_DIR/scripts/agent-skills" verify >/dev/null || die 'managed agent skills verification failed'
  fi
  array_contains '.agents/AGENTS.md' "${LEAN_TARGET_PATHS[@]}" || die 'Agents package is missing canonical instructions'
  for index in "${!LEAN_TARGET_PATHS[@]}"; do
    relative="${LEAN_TARGET_PATHS[index]}"; source="${LEAN_TARGET_SOURCES[index]}"
    [[ "$relative" == .agents/AGENTS.md || "$relative" == .agents/skills/* ||
      "$relative" == .claude/skills/* ||
      "$relative" == .codex/*.config.toml ||
      "$relative" == .config/dotfiles/agents/models.md || "$relative" == .config/dotfiles/agents/profiles.toml ||
      "$relative" == .config/dotfiles/claude/personal.json ||
      "$relative" == .config/dotfiles/claude/work.json ||
      "$relative" == .local/bin/claude-dotfiles || "$relative" == .local/bin/claude-personal ||
      "$relative" == .local/bin/claude-work ]] ||
      die "Agents package has an out-of-area target: $relative"
    if [[ "$relative" == .local/bin/claude-* ]]; then
      [[ "$(stat -c %a -- "$source")" == 755 ]] || die "unexpected Agents payload mode: $relative"
    else
      [[ "$(stat -c %a -- "$source")" == 644 ]] || die "unexpected Agents payload mode: $relative"
    fi
  done
  overlay="$DOTFILES_DIR/packages/common/agents/.config/dotfiles/claude/personal.json"
  work_overlay="$DOTFILES_DIR/packages/common/agents/.config/dotfiles/claude/work.json"
  jq -e 'type == "object" and keys == ["$schema", "attribution", "autoMemoryEnabled", "env", "permissions"] and
    .["$schema"] == "https://json.schemastore.org/claude-code-settings.json" and
    .attribution == {"commit": "", "pr": ""} and
    has("autoMemoryEnabled") and .autoMemoryEnabled == false and
    .env == {"DOTFILES_CLAUDE_PROFILE": "personal"} and
    .permissions == {"allow": [
      "Read(~/.agents/skills/**)",
      "Read(~/.config/dotfiles/agents/**)",
      "Read(~/dotfiles/packages/common/agents/**)"
    ]}' "$overlay" >/dev/null ||
    die 'managed Claude settings overlay is not exact'
  jq -e --slurpfile personal "$overlay" 'del(.env, .modelOverrides) == ($personal[0] | del(.env)) and
    (.env | type == "object") and .env.DOTFILES_CLAUDE_PROFILE == "work" and
    (.env.ANTHROPIC_AUTH_TOKEN == null) and
    (.env.ANTHROPIC_API_KEY == null) and (.modelOverrides | type == "object")' "$work_overlay" >/dev/null ||
    die 'managed Claude work overlay drifted from personal'
  for launcher in claude-dotfiles claude-personal claude-work; do
    bash -n "$DOTFILES_DIR/packages/common/agents/.local/bin/$launcher" ||
      die "managed Claude launcher has invalid syntax: $launcher"
  done
}

# Retired single-overlay link from before personal/work Claude profiles.
agents_legacy_overlay_is_exact() {
  local path="$HOME/.config/dotfiles/claude/settings.json"
  [[ -L "$path" &&
    "$(resolve_link "$path")" == "$DOTFILES_DIR/packages/common/agents/.config/dotfiles/claude/settings.json" ]]
}

# Retired Claude pstack model rule replaced by ~/.config/dotfiles/agents/models.md.
agents_legacy_pstack_rule_is_exact() {
  local path="$HOME/.claude/rules/pstack-models.md"
  [[ -L "$path" &&
    "$(resolve_link "$path")" == "$DOTFILES_DIR/packages/common/agents/.claude/rules/pstack-models.md" ]]
}

agents_retired_skills() {
  local action="$1" relative path found=false
  for relative in .agents/skills/writing-for-agents/SKILL-MECHANICS.md \
    .claude/skills/codex-subagent/{SKILL,parallel-worktrees}.md \
    .agents/skills/setup-domain-modeling/{SKILL.md,monorepos.md,agents/openai.yaml,template/{AGENTS.md,GLOSSARY.md,docs/{adr,bdr}/AGENTS.md,.agents/skills/domain-modeling/{DR-FORMAT.md,GLOSSARY-FORMAT.md,SKILL.template.md,agents/openai.yaml}}}; do
    path="$HOME/$relative"
    [[ -L "$path" ]] || continue
    validate_home_parent_chain "$path"
    [[ "$(stat -c %u -- "$path")" == "$EUID" ]] || continue
    known_link "$path" "$DOTFILES_DIR/packages/common/agents/$relative" || continue
    found=true
    if [[ "$action" == remove ]]; then
      rm -- "$path"
      while [[ "$path" == "$HOME/.agents/skills/setup-domain-modeling/"* ||
               "$path" == "$HOME/.claude/skills/codex-subagent/"* ]]; do
        path="${path%/*}"
        rmdir -- "$path" 2>/dev/null || break
      done
    fi
  done
  if agents_skill_alias_is_exact setup-domain-modeling; then
    found=true
    [[ "$action" != remove ]] || rm -- "$HOME/.claude/skills/setup-domain-modeling"
  fi
  "$found"
}

agents_legacy_links_present() {
  agents_legacy_overlay_is_exact || agents_legacy_pstack_rule_is_exact || agents_retired_skills check
}

remove_agents_legacy_links() {
  agents_retired_skills remove || :
  if agents_legacy_overlay_is_exact; then
    rm -- "$HOME/.config/dotfiles/claude/settings.json"
  fi
  if agents_legacy_pstack_rule_is_exact; then
    rm -- "$HOME/.claude/rules/pstack-models.md"
    rmdir -- "$HOME/.claude/rules" 2>/dev/null || true
  fi
  return 0
}

preflight_agents_skill_boundaries() {
  local mode="$1" destination path entry relative expected exact_count
  declare -A expected_paths=() expected_dirs=()
  while IFS= read -r destination; do
    path="$HOME/$destination"
    validate_home_parent_chain "$path"
    [[ -e "$path" || -L "$path" ]] || continue
    [[ -d "$path" && ! -L "$path" ]] || die "managed skill is not a directory: $path"
    expected_paths=(); expected_dirs=(); exact_count=0
    for expected in "${LEAN_TARGET_PATHS[@]}"; do
      [[ "$expected" == "$destination"/* ]] || continue
      relative="${expected#"$destination"/}"
      expected_paths["$relative"]=1
      while [[ "$relative" == */* ]]; do relative="${relative%/*}"; expected_dirs["$relative"]=1; done
      agents_target_is_exact "$expected" && ((exact_count += 1))
    done
    shopt -s dotglob nullglob globstar
    for entry in "$path"/**; do
      relative="${entry#"$path"/}"
      [[ -n "$relative" ]] || continue
      if [[ -L "$entry" || -f "$entry" ]]; then
        if [[ "$entry" == "$HOME/.agents/skills/writing-for-agents/SKILL-MECHANICS.md" && -L "$entry" &&
          "$(stat -c %u -- "$entry")" == "$EUID" ]] &&
          known_link "$entry" "$DOTFILES_DIR/packages/common/agents/${entry#"$HOME"/}"; then
          continue
        fi
        [[ -n "${expected_paths[$relative]+x}" ]] || die "extra file in managed skill directory: $entry"
      elif [[ -d "$entry" ]]; then
        [[ -n "${expected_dirs[$relative]+x}" ]] || die "extra directory in managed skill directory: $entry"
      else
        die "extra file in managed skill directory: $entry"
      fi
    done
    shopt -u dotglob nullglob globstar
    if [[ "$mode" == apply && "$exact_count" == 0 ]]; then
      die "personal directory conflicts with managed skill: $path"
    fi
  done < <(agents_managed_skill_destinations)
}

remove_empty_agents_skill_directories() {
  local destination path index
  local directories=()
  while IFS= read -r destination; do
    path="$HOME/$destination"
    [[ -d "$path" && ! -L "$path" ]] || continue
    directories=()
    shopt -s dotglob nullglob globstar
    directories=("$path"/**/)
    shopt -u dotglob nullglob globstar
    for ((index=${#directories[@]}-1; index>=0; index--)); do
      rmdir -- "${directories[index]}" 2>/dev/null || true
    done
    rmdir -- "$path" 2>/dev/null || true
  done < <(agents_managed_skill_destinations)
}

agents_bridge_is_exact() {
  local index="$1" path="$HOME/${AGENTS_BRIDGE_PATHS[index]}" source
  source="$(agents_package_source)"
  [[ -L "$path" && "$(stat -c %u -- "$path")" == "$EUID" &&
    "$(readlink -- "$path")" == "${AGENTS_BRIDGE_LEXICAL[index]}" &&
    "$(resolve_link "$path")" == "$source" ]]
}

preflight_agents_bridges() {
  local mode="$1" index path
  for index in "${!AGENTS_BRIDGE_PATHS[@]}"; do
    path="$HOME/${AGENTS_BRIDGE_PATHS[index]}"
    validate_home_parent_chain "$path"
    if [[ -e "$path" || -L "$path" ]]; then
      agents_bridge_is_exact "$index" || die "unrelated destination conflict: $path"
    elif [[ "$mode" == check ]]; then
      die "managed Agents bridge is absent: $path"
    fi
  done
}

agents_skill_alias_is_exact() {
  local name="$1" path="$HOME/.claude/skills/$1"
  [[ -L "$path" && "$(stat -c %u -- "$path")" == "$EUID" &&
    "$(readlink -- "$path")" == "../../.agents/skills/$name" &&
    "$(resolve_link "$path")" == "$HOME/.agents/skills/$name" ]]
}

preflight_agents_skill_aliases() {
  local mode="$1" name path
  while IFS= read -r name; do
    path="$HOME/.claude/skills/$name"
    validate_home_parent_chain "$path"
    if [[ -e "$path" || -L "$path" ]]; then
      agents_skill_alias_is_exact "$name" || die "unrelated destination conflict: $path"
    elif [[ "$mode" == check ]]; then
      die "managed Claude skill alias is absent: $path"
    fi
  done < <(agents_universal_skill_names)
}

preflight_agents() {
  register_agents_area
  validate_agents_closure
  preflight_agents_skill_boundaries "$MODE"
  [[ "$MODE" != check ]] || ! agents_legacy_links_present ||
    die 'legacy managed Claude overlay or rule link remains; run dotfiles.sh apply agents to retire it and obsolete skill links'
  lean_preflight_area "$MODE"
  preflight_agents_bridges "$MODE"
  preflight_agents_skill_aliases "$MODE"
}

apply_agents_bridges() {
  local index path
  [[ -L "$HOME/.agents/AGENTS.md" && "$(resolve_link "$HOME/.agents/AGENTS.md")" == "$(agents_package_source)" ]] ||
    die 'Agents canonical instructions are not package-owned'
  for index in "${!AGENTS_BRIDGE_PATHS[@]}"; do
    agents_bridge_is_exact "$index" && continue
    path="$HOME/${AGENTS_BRIDGE_PATHS[index]}"
    lean_ensure_directory "$(dirname -- "$path")"
    ln -sT -- "${AGENTS_BRIDGE_LEXICAL[index]}" "$path" 2>/dev/null ||
      die "Agents bridge destination appeared concurrently; refusing to overwrite: $path"
    agents_bridge_is_exact "$index" || die "Agents bridge did not converge: $path"
  done
}

apply_agents_skill_aliases() {
  local name path
  lean_ensure_directory "$HOME/.claude/skills"
  while IFS= read -r name; do
    agents_target_is_exact ".agents/skills/$name/SKILL.md" ||
      die "universal skill is not package-owned: $name"
    agents_skill_alias_is_exact "$name" && continue
    path="$HOME/.claude/skills/$name"
    ln -sT -- "../../.agents/skills/$name" "$path" 2>/dev/null ||
      die "Claude skill alias destination appeared concurrently; refusing to overwrite: $path"
    agents_skill_alias_is_exact "$name" || die "Claude skill alias did not converge: $path"
  done < <(agents_universal_skill_names)
}

apply_agents() {
  preflight_agents
  remove_agents_legacy_links
  lean_apply_area
  apply_agents_bridges
  apply_agents_skill_aliases
  "$DOTFILES_DIR/scripts/agent-skills" verify >/dev/null || die 'managed agent skills changed during apply'
  log_success "applied Agents area for profile '$SELECTED_PROFILE'"
}

remove_agents() {
  local index name path
  register_agents_area
  validate_agents_closure
  preflight_agents_skill_boundaries remove
  lean_preflight_area remove
  preflight_agents_bridges remove
  preflight_agents_skill_aliases remove
  while IFS= read -r name; do
    agents_skill_alias_is_exact "$name" && rm -- "$HOME/.claude/skills/$name"
  done < <(agents_universal_skill_names)
  for index in "${!AGENTS_BRIDGE_PATHS[@]}"; do
    path="$HOME/${AGENTS_BRIDGE_PATHS[index]}"
    agents_bridge_is_exact "$index" && rm -- "$path"
  done
  ((${#LEAN_ATTACHMENT_PATHS[@]} == 0 && ${#LEAN_JSON_PATHS[@]} == 0)) ||
    die 'Agents remove bypasses guarded teardown but guarded resources are registered'
  remove_agents_legacy_links
  lean_remove_stow
  remove_empty_agents_skill_directories
  log_success 'removed exact managed Agents links and bridges'
}
