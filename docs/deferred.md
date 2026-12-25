# Deferred Work

## Status

These improvements are intentionally outside the initial Omarchy alignment. This document is not a schedule or promise of implementation order.

## Theming Acceptance

Theme synchronization is implemented on both hosts ([theming](tools/theming.md)). Still unverified by eye, for all three supported themes:

- On Omarchy, use the native picker and the common command in a normal desktop session. Check desktop, terminal, both OpenCode profiles, Herdr, Bash/Starship, and editor appearance, and note which running sessions need a restart. In-session OpenCode retinting has not been demonstrated.
- Over SSH, check OpenCode and Herdr with different local and remote selections, including how an existing Herdr server picks up a change.
- Native Everforest renders with background `medium` because the stock spec puts `background = "soft"` in LazyVim options; personal Neovim passes `soft` to the plugin. Decide whether to match them.

Additional themes, Lazygit, and Claude Code remain later scope.

## Fuller Windows Terminal Integration

The managed-settings mechanism shipped for theming: `windows/terminal/managed-settings.json` plus `windows/terminal/apply.ps1` upsert shared defaults and the Omarchy color scheme (see [windows/README.md](../windows/README.md)). Still deferred:

- Extending the managed surface to the unbind actions currently documented as manual steps (see [Windows Terminal](environments/windows-terminal.md)).

Do not assume terminal or tmux upgrades restore extended keys before testing. Current protocol analysis predicts that the targeted versions will not negotiate them. Record tested versions and observed input, then revisit the affected bindings if either implementation changes.

Dotfiles never patches Windows Terminal `settings.json`; host-side settings remain an explicit user action.
