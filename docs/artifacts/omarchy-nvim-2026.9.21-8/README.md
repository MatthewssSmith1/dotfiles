# omarchy-nvim 2026.9.21-8 Evidence

This directory preserves compact evidence captured from the authoritative Omarchy stable repository on 2026-12-13 UTC. The package stream was selected independently from Omarchy core.

## Verification

The stable database, `omarchy-nvim-2026.9.21-8-x86_64.pkg.tar.zst`, and its detached signature returned HTTP 200. `repository.desc` is the stable database record; `retrieval.txt` records normalized response metadata; `SHA256SUMS` records the downloaded bytes.

The package SHA-256 matched stable `%SHA256SUM%`. GnuPG verified the detached Ed25519 signature made at `2026-12-06T00:56:10Z` by fingerprint `40DFB630FF42BCFFB047046CF0134EE680CAC571`, identity `Omarchy <pkgs@omarchy.org>`. The signer was exported from the keyring at `pkgbuilds/omarchy-keyring/omarchy.gpg` in selected `omarchy-pkgs` commit `ce86c3a4d02c21b2e7d95ab9fff166ba660eac0b`; no external Web-of-Trust claim is made.

The preserved `.BUILDINFO` PKGBUILD SHA-256, `77ef252a283eb5ae8ad54310dd2d4e5b1e6f808bdcc8a20e63e2c04851250e28`, matches that commit. The package build date is `2026-12-06T00:54:05Z`, 53 seconds before the merge commit timestamp (00:54:58Z); the signature follows at 00:56:10Z. The exact PKGBUILD digest ties the build to the reviewed bytes. The PKGBUILD starter checksum recorded in `SHA256SUMS` as `lazyvim-starter-803bc181d7c0d6d5eeba9274d9be49b287294d99.tar.gz` matches the archive for that immutable LazyVim starter commit; `scripts/upstream verify` asserts the recorded line.

`config.sha256` records every regular member below `usr/share/omarchy-nvim/config`. The packaged and committed `lazy-lock.json` hash to `3f1dafcd15129e01273dae249cc370888b528e2e6743fb5ce041e14a5f3de767` and contain 51 plugin pins.

## Retention Boundary

The 34,483,194-byte package archive is not committed. The detached signature, signing key, stable record, package/build metadata, response metadata, and all configuration member hashes are retained. Offline verification proves snapshot and evidence drift and can authenticate a future copy of the exact archive; without the archive, package membership remains the documented trust-on-verification boundary.
