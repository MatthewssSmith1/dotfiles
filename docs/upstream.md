# Upstream Sources

Ubuntu reuses a few Omarchy files. [`manifests/upstream.tsv`](../manifests/upstream.tsv) records the Omarchy release tag and the exact list of tracked paths with their destinations. Git history provides rollback; the ordinary diff is the review.

## Update

```sh
scripts/upstream sync v4.6.1
git diff
```

`sync` shallow-clones the tag into a temporary directory, renders every listed file, then overwrites the destinations and the recorded tag. A missing upstream path or failed clone stops before the checkout changes. It is the only networked baseline operation: deployment, checks, and shell startup never call it. To track another file, add a row to the manifest.

Files are byte-exact copies except for two transforms in the script:

- Bash `aliases` drops desktop-agent and retired-multiplexer aliases.
- The Herdr config gains a preamble that disables version checks, loses the pacman `[update]` section, and gains three UI preferences. Change those preferences in `scripts/upstream` as well as in the config; otherwise the next sync reverts them.

Copied baselines should stay unedited; put Ubuntu adaptations in `packages/ubuntu/` and personal preferences in `packages/common/`.

`dotfiles.sh` warns when a native Omarchy host runs a different core version than the recorded tag. That is a reminder to review, not an error.

## Portable Theme Catalog

`packages/common/tools/.local/share/dotfiles/themes/catalog.json` is maintained by hand. `supported` maps each reviewed theme slug to its palette path and Neovim plugin settings, which must agree with the reviewed mapping in `theme.py`. The adjacent `<slug>/colors.toml` palettes are synchronized copies.

To add a theme: add its `colors.toml` row to the manifest, sync, then add the catalog entry, the `theme.py` mapping, and the Neovim plugin.

## Personal Neovim

The personal editor configuration and its `lazy-lock.json` are ordinary preferences, not upstream snapshots. See [Neovim](tools/neovim.md).
