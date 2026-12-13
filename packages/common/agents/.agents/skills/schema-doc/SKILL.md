---
name: schema-doc
description: Build an interactive static HTML schema reference, migration diff view, or reviewable diagram site from JSON. Use when documenting a database schema, visualizing Postgres migrations or proposed schema changes, or iterating on a data model with browser review comments.
---

# Schema Doc

Build a zero-dependency static schema site (`index.html`, optional `lifecycles.html`) from JSON inputs validated against [`schemas/`](schemas/). Bundled scripts under `scripts/` handle extraction, diffing, HTML/SVG rendering, and verification; bundled `assets/` handle styling, search, diff toggles, and browser review comments. Run scripts with `node <skill-dir>/scripts/<script>.mjs`.

Workspace lives in `<scratch>/schema-doc/<slug>/`, where `<scratch>` is the repo's gitignored `out/`, or `/tmp/opencode/` when it has none. Keep raw JSON/SVGs in that workspace and emit the built site into `<workspace>/site/`.

## 1. Plan

Discuss in chat and get the owner's go before writing files:

- **Mode**: default to change review (`base.json` → `next.json` → `diff.json`, opening on `Changed`) whenever the task names a PR, branch, migration range, or proposed change — including updates to an existing doc. Pin `base` to `git merge-base <target> <head>` (or pre-change state for a migration range) and `next` to `<head>`. Add `--proposals <file>` (repeatable, `proposals.schema.json`) to render pre-SQL review or audit proposals as separate cards alongside or instead of a structural diff. Use live reference (`schema.json` without `--diff` or `--proposals`) otherwise or when asked to publish a live reference (removing dropped IDs from `editorial.json`).
- **Source tier**: Postgres migrations (`extract-pg.mjs --migrations`), live/local Postgres (`--pg <url>` only when already running or trivial to spin up), or semantic derivation / a tiny repo-local adapter (for non-Postgres DBs, ORM-only repos, or pre-SQL proposals).
- **Structure**: chapters, sidecar nesting, optional domain facets (e.g. fact / projection), and whether to include `lifecycles.json`.
- **Custom SVGs**: whether to author an interactive overview System Map (`overview.svg`) or bespoke chapter diagram (`diagramSvg`) in addition to the auto-generated chapter diagrams.

## 2. Extract & Diff

Emit `schema.json` conforming to [`schemas/schema.schema.json`](schemas/schema.schema.json):

- Migrations: `node <skill>/scripts/extract-pg.mjs --migrations <dir|files...> --out <ws>/schema.json`. Resolve any stderr warnings before moving on.
- Live Postgres: `node <skill>/scripts/extract-pg.mjs --pg "$DATABASE_URL" [--schemas s1,s2] --out <ws>/schema.json`.
- Semantic / repo adapter: emit `schema.json` directly and run `node <skill>/scripts/validate.mjs schema <ws>/schema.json`.
- Change mode: run the identical extraction and enrichment pipeline independently on `base` (`base.json`) and `next` (`next.json`) — never reuse a stale `schema.json` as `base` — then run `node <skill>/scripts/diff.mjs --base <ws>/base.json --next <ws>/next.json [--renames <ws>/renames.json] --base-label <base> --next-label <next> [--summary "..."] --out <ws>/diff.json`. Render and verify against the exact enriched `next.json`.

**Done when**: `validate.mjs` passes on `schema.json` (and `diff.json` in change mode), extracted counts match the source, and in change mode the changed table/enum IDs and reasons in `diff.json` match the PR or migrations.

## 3. Author

Read [`editorial-guide.md`](editorial-guide.md) and [`schemas/editorial.schema.json`](schemas/editorial.schema.json) (plus [`schemas/proposals.schema.json`](schemas/proposals.schema.json) for proposal cards or [`schemas/lifecycles.schema.json`](schemas/lifecycles.schema.json) if building lifecycles).

- Small schemas (≤25 tables): author `editorial.json` directly.
- Large schemas (>25 tables): lock `chapters` first, then fan out parallel subagents per chapter (giving each subagent its table subset, domain glossary/source docs, and `editorial-guide.md`) and merge into `editorial.json`.
- Custom interactive SVGs (`overview.svg`, per-chapter `diagramSvg`, or `logoSvg`): read [`diagram-kit.md`](diagram-kit.md) before writing SVG markup.

**Done when**: every live table and column has a crisp explanation, every table-level constraint has a plain-English line, `validate.mjs` passes on `editorial.json` (and `lifecycles.json` if present), and in change mode `diff.json` carries `--summary` stating why while non-obvious changed tables carry `changeNote`.

## 4. Render, Verify & Serve

1. Render: `node <skill>/scripts/render.mjs --schema <ws>/schema.json --editorial <ws>/editorial.json [--diff <ws>/diff.json] [--proposals <ws>/proposals.json ...] [--lifecycles <ws>/lifecycles.json] --out <ws>/site`
2. Gate: `node <skill>/scripts/verify.mjs --schema <ws>/schema.json --editorial <ws>/editorial.json [--diff <ws>/diff.json] [--proposals <ws>/proposals.json ...] [--lifecycles <ws>/lifecycles.json] --site <ws>/site` — must exit `0` with all 6 checks green.
3. Visual check: whenever you authored a custom SVG, render screenshots in headless Chrome / Playwright (light and dark, desktop and mobile) and inspect them for clipping, overlap, or contrast bugs before showing the owner.
4. Serve `<ws>/site` locally (e.g. `python3 -m http.server --bind 127.0.0.1 0 --directory <ws>/site` in background; reuse an already-running server for this workspace instead of starting another) and give the owner the URL. Remind them they can add inline comments and click `Copy` in the sidebar footer to paste Markdown back into chat.

**Done when**: `verify.mjs` is green, any custom SVGs are visually verified, and the local URL is live.

## 5. Revise & Update

When the owner pastes copied review comments or asks to update an existing doc with a PR, branch, or migration:

1. Preserve `docId` so existing browser comments stay anchored on unchanged IDs.
2. Apply requested changes (or re-extract `base.json` at merge-base and `next.json` at the PR/migration in change mode), then update `editorial.json` (including `changeNote` for non-obvious changes), custom SVGs, or `lifecycles.json` per §3.
3. Re-run `diff.mjs` (in change mode), `render.mjs`, and `verify.mjs`.
4. Confirm `verify.mjs` is green and tell the owner to reload.
