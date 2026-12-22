#!/usr/bin/env bash
# Static repository checks: sources parse, manifests resolve, areas are complete.

set -Eeuo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib/harness.sh"

# Every tracked Bash and JSON payload parses; every other language is covered by
# the suite that runs it.
cd "$REPO_DIR"
mapfile -d '' -t tracked < <(git ls-files -z --cached --others --exclude-standard)
((${#tracked[@]} > 0)) || fail 'could not list repository files'
bash_files=() json_files=()
for file in "${tracked[@]}"; do
  [[ -f "$file" && ! -L "$file" ]] || continue
  case "$file" in
    *.sh|*.bash) bash_files+=("$file") ;;
    *.json) json_files+=("$file") ;;
    *)
      IFS= read -r first < "$file" 2>/dev/null || true
      [[ "$first" != '#!'*bash* ]] || bash_files+=("$file")
      ;;
  esac
done
for file in "${bash_files[@]}"; do
  bash -n "$file" || fail "invalid Bash syntax: $file"
done
for file in "${json_files[@]}"; do
  python3 -c 'import json, sys; json.load(open(sys.argv[1]))' "$file" 2>/dev/null || fail "invalid JSON: $file"
done
pass

# Every area in manifests/areas.tsv implements preflight/apply/remove, and every
# profile names only known areas and existing packages.
SCRIPT_NAME=contract-test DOTFILES_DIR="$REPO_DIR" bash -c '
  set -Eeuo pipefail
  source "$DOTFILES_DIR/lib/common.sh"
  source "$DOTFILES_DIR/lib/host.sh"
  source "$DOTFILES_DIR/lib/lean_engine.sh"
  for area_lib in "$DOTFILES_DIR"/lib/areas/*.sh; do source "$area_lib"; done
  validate_area_manifest
  for area in "${AREA_ORDER[@]}"; do
    for verb in preflight apply remove; do
      declare -F "${verb}_${area}" >/dev/null || die "missing entrypoint: ${verb}_${area}"
    done
  done
' || fail 'the area manifest and its implementations disagree'
for profile in profiles/*.conf; do
  while read -r area packages; do
    [[ -n "$area" && "$area" != '#'* ]] || continue
    grep -q "^area|$area|" manifests/areas.tsv || fail "$profile names an unknown area: $area"
    for package in ${packages//,/ }; do
      [[ "$package" == validation-only || -d "packages/$package" ]] || fail "$profile names a missing package: $package"
    done
  done < "$profile"
done
pass

# Every file the upstream manifest refreshes is present.
while IFS=$'\t' read -r kind _ destination; do
  [[ "$kind" != file || -f "$destination" ]] || fail "manifests/upstream.tsv names a missing file: $destination"
done < manifests/upstream.tsv
pass

printf 'PASS: %s repository contract groups\n' "$TEST_COUNT"
