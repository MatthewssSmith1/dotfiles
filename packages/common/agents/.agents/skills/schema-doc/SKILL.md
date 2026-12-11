---
name: schema-doc
description: Build an interactive static HTML schema reference, migration diff view, or reviewable diagram site from JSON. Use when documenting a database schema, visualizing Postgres migrations or proposed schema changes, or iterating on a data model with browser review comments.
---

# Schema Doc

Build a zero-dependency static schema site (`index.html`, optional `lifecycles.html`) from JSON inputs validated against [`schemas/`](schemas/). Bundled scripts under `scripts/` handle extraction, diffing, HTML/SVG rendering, and verification; bundled `assets/` handle styling, search, diff toggles, and browser review comments. Run scripts with `node <skill-dir>/scripts/<script>.mjs`.

Workspace lives in `<scratch>/schema-doc/<slug>/`, where `<scratch>` is the repo's gitignored `out/`, or `/tmp/opencode/` when it has none. Keep raw JSON/SVGs in that workspace and emit the built site into `<workspace>/site/`.

## 1. Plan

Discuss in chat and get the owner's go before writing files:

- **Mode**: live reference (`schema.json`) or change review (`base.json` → `next.json` → `diff.json`, opening on `Changed` by default).
- **Source tier**: Postgres migrations (`extract-pg.mjs --migrations`), live/local Postgres (`--pg <url>` only when already running or trivial to spin up), or semantic derivation / a tiny repo-local adapter (for non-Postgres DBs, ORM-only repos, or pre-SQL proposals).
- **Structure**: chapters, sidecar nesting, optional domain facets (e.g. fact / projection), and whether to include `lifecycles.json`.
- **Custom SVGs**: whether to author an interactive overview System Map (`overview.svg`) or bespoke chapter diagram (`diagramSvg`) in addition to the auto-generated chapter diagrams.

## 2. Extract & Diff

Emit `schema.json` conforming to [`schemas/schema.schema.json`](schemas/schema.schema.json):

- Migrations: `node <skill>/scripts/extract-pg.mjs --migrations <dir|files...> --out <ws>/schema.json`. Resolve any stderr warnings before moving on.
- Live Postgres: `node <skill>/scripts/extract-pg.mjs --pg "$DATABASE_URL" [--schemas s1,s2] --out <ws>/schema.json`.
- Semantic / repo adapter: emit `schema.json` directly and run `node <skill>/scripts/validate.mjs schema <ws>/schema.json`.
- Change mode: extract `base.json` and `next.json`, then run `node <skill>/scripts/diff.mjs --base <ws>/base.json --next <ws>/next.json [--renames <ws>/renames.json] --base-label <base> --next-label <next> [--summary "..."] --out <ws>/diff.json`.

**Done when**: `validate.mjs` passes on `schema.json` (and `diff.json` in change mode) and extracted table/column/enum counts match the source.

## 3. Author

Read [`editorial-guide.md`](editorial-guide.md) and [`schemas/editorial.schema.json`](schemas/editorial.schema.json) (plus [`schemas/lifecycles.schema.json`](schemas/lifecycles.schema.json) if building lifecycles).

- Small schemas (≤25 tables): author `editorial.json` directly.
- Large schemas (>25 tables): lock `chapters` first, then fan out parallel subagents per chapter (giving each subagent its table subset, domain glossary/source docs, and `editorial-guide.md`) and merge into `editorial.json`.
- Custom interactive SVGs (`overview.svg`, per-chapter `diagramSvg`, or `logoSvg`): read [`diagram-kit.md`](diagram-kit.md) before writing SVG markup.

**Done when**: every live table and column has a crisp explanation, every table-level constraint has a plain-English line, and `validate.mjs` passes on `editorial.json` (and `lifecycles.json` if present).

## 4. Render, Verify & Serve

1. Render: `node <skill>/scripts/render.mjs --schema <ws>/schema.json --editorial <ws>/editorial.json [--diff <ws>/diff.json] [--lifecycles <ws>/lifecycles.json] --out <ws>/site`
2. Gate: `node <skill>/scripts/verify.mjs --schema <ws>/schema.json --editorial <ws>/editorial.json [--diff <ws>/diff.json] [--lifecycles <ws>/lifecycles.json] --site <ws>/site` — must exit `0` with all 6 checks green.
3. Visual check: whenever you authored a custom SVG, render screenshots in headless Chrome / Playwright (light and dark, desktop and mobile) and inspect them for clipping, overlap, or contrast bugs before showing the owner.
4. Serve `<ws>/site` locally (e.g. `python3 -m http.server --bind 127.0.0.1 0 --directory <ws>/site` in background) and give the owner the URL. Remind them they can add inline comments and click `Copy` in the sidebar footer to paste Markdown back into chat.

**Done when**: `verify.mjs` is green, any custom SVGs are visually verified, and the local URL is live.

## 5. Revise

When the owner pastes copied review comments from the sidebar footer:

1. Apply requested changes to migrations, proposed schema, `editorial.json`, custom SVGs, or `lifecycles.json`.
2. Re-run extraction (and `diff.mjs` in change mode), `render.mjs`, and `verify.mjs`.
3. Confirm `verify.mjs` is green and tell the owner to reload — existing comments stay anchored on unchanged IDs via `docId`.
