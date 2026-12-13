# Windows Terminal

## Status

Client-terminal guidance for SSH sessions into a remote Linux host. The host's profile does not matter; what matters is that Windows Terminal is the terminal.

Dotfiles never patches Windows Terminal settings. Theming is repo-managed from the Windows side via [windows/terminal/apply.ps1](../../windows/README.md); the keybinding unbinds below are still a manual step.

Modified Enter also needs manual mappings. Without distinct escape sequences, Windows Terminal and SSH can deliver `Shift+Enter` or `Ctrl+Enter` as plain Enter. Add these actions to the `actions` array:

```json
"actions": [
  {
    "command": { "action": "sendInput", "input": "\u001b[13;2u" },
    "id": "User.opencodeShiftEnter"
  },
  {
    "command": { "action": "sendInput", "input": "\u001b[13;5u" },
    "id": "User.opencodeCtrlEnter"
  }
]
```

## Required Settings

Windows Terminal shortcuts can consume the Herdr map before the terminal sends it to the remote host. Manually unbind every combination below; `apply.ps1` intentionally does not manage actions or keybindings. Windows Terminal 1.24 stores assignments separately from actions, so add these entries to the `keybindings` array in `settings.json` (Settings > Open JSON file):

```json
"keybindings": [
  { "id": "User.opencodeShiftEnter", "keys": "shift+enter" },
  { "id": "User.opencodeCtrlEnter", "keys": "ctrl+enter" },
  { "id": "unbound", "keys": "alt+enter" },
  { "id": "unbound", "keys": "alt+left" },
  { "id": "unbound", "keys": "alt+right" },
  { "id": "unbound", "keys": "alt+up" },
  { "id": "unbound", "keys": "alt+down" },
  { "id": "unbound", "keys": "alt+shift+left" },
  { "id": "unbound", "keys": "alt+shift+right" },
  { "id": "unbound", "keys": "alt+shift+up" },
  { "id": "unbound", "keys": "alt+shift+down" },
  { "id": "unbound", "keys": "alt+shift+enter" },
  { "id": "unbound", "keys": "alt+escape" },
  { "id": "unbound", "keys": "ctrl+alt+left" },
  { "id": "unbound", "keys": "ctrl+alt+right" },
  { "id": "unbound", "keys": "ctrl+alt+up" },
  { "id": "unbound", "keys": "ctrl+alt+down" },
  { "id": "unbound", "keys": "ctrl+alt+shift+left" },
  { "id": "unbound", "keys": "ctrl+alt+shift+right" },
  { "id": "unbound", "keys": "ctrl+alt+shift+up" },
  { "id": "unbound", "keys": "ctrl+alt+shift+down" }
]
```

Manual checklist: Shift+Enter, Ctrl+Enter, Alt+Left/Right/Up/Down, Alt+Shift+Left/Right/Up/Down, Alt+Enter, Alt+Shift+Enter, Alt+Escape, Ctrl+Alt+Left/Right/Up/Down, and Ctrl+Alt+Shift+Left/Right/Up/Down.

## Verification

In Herdr over SSH, verify pane splits with `Ctrl+Space` then `h` or `v`, tab navigation and clipboard forwarding. Use prefix bindings where Windows Terminal cannot distinguish modified keys.
