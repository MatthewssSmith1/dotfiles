---
name: updating-dependencies
description: Update pinned software versions, the Omarchy file snapshot, and Neovim plugins in this repository.
---

Every version is written in exactly one place. If a bump needs a second edit, fix the duplication instead.

| What | Where |
| --- | --- |
| pnpm, Worktrunk | `packages/common/tools/.config/mise/conf.d/20-dotfiles-tools.toml` |
| Starship | `packages/ubuntu/bash/.config/mise/conf.d/40-dotfiles-bash-ubuntu.toml` |
| Neovim | `packages/ubuntu/nvim/.config/mise/conf.d/50-dotfiles-nvim-ubuntu.toml` |
| Herdr | `packages/ubuntu/herdr/.config/mise/conf.d/50-dotfiles-herdr-ubuntu.toml` |
| Neovim plugins | `packages/common/nvim/.config/nvim-matt/lazy-lock.json` |
| Omarchy files | `scripts/upstream sync <tag>`; see [upstream.md](../../../docs/upstream.md) |

Node follows `lts`. mise and OpenCode are host-owned and have no pin here.

## Steps

1. Find the latest stable release from its tags or registry. Read the release notes between the two versions for breaking changes that touch our configuration.
2. Edit the pin. For Omarchy, sync and review `git diff`.
3. For Neovim or its plugins, run the new version with the updated lockfile under a throwaway `HOME` and `MISE_DATA_DIR`; never against the live editor data. Omarchy hosts use their own package, so the configuration must also work on its version.
4. Run the area suites from [tests/AGENTS.md](../../../tests/AGENTS.md), then `tests/run.sh`.

Updating the repository changes no host. Afterwards each host needs `git pull`, `mise install`, and `dotfiles.sh apply`.
