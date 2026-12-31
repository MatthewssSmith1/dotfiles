#!/usr/bin/env bash
# schema-doc skill: one site with a view per topic, and comments filed under the topic they're about.

set -Eeuo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/lib/harness.sh"

if ! command -v node >/dev/null; then
  printf 'SKIP: node unavailable; schema-doc views not checked\n'
  exit 0
fi

chrome="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
[[ -n "$chrome" ]] || printf 'SKIP: Chrome unavailable; schema-doc comments not checked\n'

work="$TEST_ROOT/schema-doc"
mkdir "$work"
TEST_OUTPUT="$(node "$TEST_DIR/lib/schema_doc.mjs" "$REPO_DIR/packages/common/agents/.agents/skills/schema-doc" "$work" ${chrome:+"$chrome"} 2>&1)" ||
  fail 'schema-doc views misbehaved'
pass

printf 'PASS: %s schema-doc test groups\n' "$TEST_COUNT"
