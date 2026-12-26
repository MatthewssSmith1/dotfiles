_dotfiles_bash_trace personal

alias dot='dotfiles'
alias ts='tailscale'
alias m='mimir'
alias mr='mise run'

# Interactive mise shims can precede ~/.local/bin; always enter the personal editor.
nvim() {
  if [[ -x "$HOME/.local/bin/nvim" ]]; then
    "$HOME/.local/bin/nvim" "$@"
  else
    command nvim "$@"
  fi
}

if [[ -x "$HOME/.local/bin/nvim" ]]; then
  case "${EDITOR:-}" in ''|nvim|/usr/bin/nvim) export EDITOR="$HOME/.local/bin/nvim" ;; esac
  case "${VISUAL:-}" in ''|nvim|/usr/bin/nvim) export VISUAL="$HOME/.local/bin/nvim" ;; esac
fi

# pnpm (Backup package manager); v11 installs global binaries under $PNPM_HOME/bin.
export PNPM_HOME="$HOME/.local/share/pnpm"
for _dotfiles_bash_pnpm_dir in "$PNPM_HOME" "$PNPM_HOME/bin"; do
  case ":$PATH:" in
    *":$_dotfiles_bash_pnpm_dir:"*) ;;
    *) PATH="$_dotfiles_bash_pnpm_dir:$PATH" ;;
  esac
done
unset _dotfiles_bash_pnpm_dir
export PATH

DOTFILES_AGENT_PROFILE=${DOTFILES_LAUNCH_PROFILE:-auto}
export -n DOTFILES_AGENT_PROFILE
_dotfiles_profiles="$_dotfiles_bash_root/profiles.py"

_dotfiles_profile() {
  case "$DOTFILES_AGENT_PROFILE" in
    personal|work) printf '%s\n' "$DOTFILES_AGENT_PROFILE" ;;
    auto) /usr/bin/python3 -I "$_dotfiles_profiles" resolve ;;
    *) printf 'invalid agent profile: %s\n' "$DOTFILES_AGENT_PROFILE" >&2; return 2 ;;
  esac
}

agent-profile() {
  if (($# == 1)) && [[ $1 == personal || $1 == work || $1 == auto ]]; then
    DOTFILES_AGENT_PROFILE=$1
    _dotfiles_profile
  elif (($# == 0)) && [[ $DOTFILES_AGENT_PROFILE != auto ]]; then
    printf '%s (shell)\n' "$DOTFILES_AGENT_PROFILE"
  else
    /usr/bin/python3 -I "$_dotfiles_profiles" "$@"
  fi
}

_dotfiles_agent_prompt() {
  local profile
  unset DOTFILES_WORK
  profile="$(_dotfiles_profile)" || return
  if [[ $profile == work ]]; then export DOTFILES_WORK=''; fi
  if [[ -n $_dotfiles_previous_precmd ]]; then "$_dotfiles_previous_precmd"; fi
}

if [[ -z ${DOTFILES_BASH_CONTROLLED_VALIDATION:-} && -f $HOME/.config/starship.toml ]]; then
  if [[ -z ${STARSHIP_CONFIG:-} || $STARSHIP_CONFIG == "$HOME/.cache/dotfiles/agent-starship.toml" ]]; then
    _dotfiles_starship=$(/usr/bin/python3 -I "$_dotfiles_profiles" starship)
    if [[ -n $_dotfiles_starship ]]; then export STARSHIP_CONFIG=$_dotfiles_starship; fi
  fi
  _dotfiles_previous_precmd=${starship_precmd_user_func:-}
  starship_precmd_user_func=_dotfiles_agent_prompt
fi

opencode() {
  local profile
  profile="$(_dotfiles_profile)" || return
  case "$profile" in
    personal)
      local launcher="$HOME/.local/share/dotfiles/bin/opencode-launch"
      if [[ -x "$launcher" ]]; then
        "$launcher" personal "$@"
      else
        command opencode "$@"
      fi
      ;;
    work) opencode-work "$@" ;;
    *)
      printf 'invalid agent profile: %s\n' "$DOTFILES_AGENT_PROFILE" >&2
      return 2
      ;;
  esac
}

claude() {
  local profile
  profile="$(_dotfiles_profile)" || return
  case "$profile" in
    personal)
      local launcher="$HOME/.local/bin/claude-dotfiles"
      if [[ -x "$launcher" ]]; then
        "$launcher" personal "$@"
      else
        command claude "$@"
      fi
      ;;
    work) claude-work "$@" ;;
    *)
      printf 'invalid agent profile: %s\n' "$DOTFILES_AGENT_PROFILE" >&2
      return 2
      ;;
  esac
}

pi() {
  local profile
  profile="$(_dotfiles_profile)" || return
  case "$profile" in
    personal)
      local launcher="$HOME/.local/share/dotfiles/bin/pi-launch"
      if [[ -x "$launcher" ]]; then
        "$launcher" personal "$@"
      else
        command pi "$@"
      fi
      ;;
    work) pi-work "$@" ;;
    *)
      printf 'invalid agent profile: %s\n' "$DOTFILES_AGENT_PROFILE" >&2
      return 2
      ;;
  esac
}

alias c-personal='opencode-personal'
alias c-work='opencode-work'
alias ap='agent-profile'
alias oc='opencode --auto'
alias oc-personal='opencode-personal --auto'
alias oc-work='opencode-work --auto'
alias ocr='DOTFILES_AGENT_PROFILE="$DOTFILES_AGENT_PROFILE" opencode-remote'
alias cx='printf "\033[2J\033[3J\033[H" && claude --permission-mode auto'
alias cx-work='printf "\033[2J\033[3J\033[H" && claude-work --permission-mode auto'
alias cx-personal='printf "\033[2J\033[3J\033[H" && claude-personal --permission-mode auto'
