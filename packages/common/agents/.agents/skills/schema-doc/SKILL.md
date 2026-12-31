---
name: schema-doc
description: Build an interactive static HTML schema reference, migration diff view, or reviewable diagram site from JSON. Use when documenting a database schema, visualizing Postgres migrations or proposed schema changes, or iterating on a data model with browser review comments.
---

# Schema Doc

Build a schema site from JSON validated against [`schemas/`](schemas/). `scripts/serve.mjs` serves `<ws>/site/` and saves live review threads outside it in `<ws>/data/threads.json`. The self-contained `<ws>/site/` works on any static host: without the server, reviews fall back to `localStorage` and Markdown `Copy`.

Keep JSON and SVG sources in `<ws>` (`<scratch>/schema-doc/<slug>/`). Use the repo's gitignored `out/` for `<scratch>`, or `/tmp/opencode/` when it has none. `<skill>` is this skill's directory.

## 1. Plan

Discuss in chat before writing files:

- **Mode**: default to change review (`base.json` → `next.json` → `diff.json`, opening on `Changed`) whenever the task names a PR, branch, migration range, or proposed change — including updates to an existing doc. Pin `base` to `git merge-base <target> <head>` (or pre-change state for a migration range) and `next` to `<head>`. Add `--proposals <file>` (repeatable, `proposals.schema.json`) to render pre-SQL review or audit proposals as separate cards alongside or instead of a structural diff. Use live reference (`schema.json` without `--diff` or `--proposals`) otherwise or when asked to publish a live reference (removing dropped IDs from `editorial.json`).
- **Several topics changing one schema**: when reviews stack, or the owner wants the whole schema and each topic in one site, read [`views.md`](views.md). It replaces the §4 commands with a `views.json` manifest.
- **Source tier**: Postgres migrations (`extract-pg.mjs --migrations`), live/local Postgres (`--pg <url>` only when already running or trivial to spin up), or semantic derivation / a tiny repo-local adapter (for non-Postgres DBs, ORM-only repos, or pre-SQL proposals).
- **Structure**: chapters, sidecar nesting, optional domain facets (e.g. fact / projection), and whether to include `lifecycles.json`.
- **Decisions and Examples**: add `decisions.json` when the owner has design choices to settle, and `examples.json` when worked scenarios with stored rows would help them judge. Both render as searchable, commentable pages.
- **Other custom pages**: read [`extending.md`](extending.md) for navigation, comments, and optional local endpoints.
- **Custom SVGs**: whether to author an interactive overview System Map (`overview.svg`) or bespoke chapter diagram (`diagramSvg`) in addition to the auto-generated chapter diagrams.

**Done when**: the owner approves the mode, source, structure, and diagrams.

## 2. Extract & Diff

Emit `schema.json` conforming to [`schemas/schema.schema.json`](schemas/schema.schema.json):

- Migrations: `node <skill>/scripts/extract-pg.mjs --migrations <dir|files...> --out <ws>/schema.json`. Resolve any stderr warnings before moving on.
- Live Postgres: `node <skill>/scripts/extract-pg.mjs --pg "$DATABASE_URL" [--schemas s1,s2] --out <ws>/schema.json`.
- Semantic / repo adapter: emit `schema.json` directly and run `node <skill>/scripts/validate.mjs schema <ws>/schema.json`.
- Change mode: run the identical extraction and enrichment pipeline independently on `base` (`base.json`) and `next` (`next.json`) — never reuse a stale `schema.json` as `base` — then run `node <skill>/scripts/diff.mjs --base <ws>/base.json --next <ws>/next.json [--renames <ws>/renames.json] --base-label <base> --next-label <next> [--summary "..."] --out <ws>/diff.json`. Render and verify against the exact enriched `next.json`.

**Done when**: `validate.mjs` passes on `schema.json` (or `base.json`, `next.json`, and `diff.json` in change mode), extracted counts match the source, and every changed table/enum ID and reason in `diff.json` matches the PR or migrations.

## 3. Author

Read [`editorial-guide.md`](editorial-guide.md) and [`schemas/editorial.schema.json`](schemas/editorial.schema.json) (plus [`schemas/proposals.schema.json`](schemas/proposals.schema.json) for proposal cards, [`schemas/lifecycles.schema.json`](schemas/lifecycles.schema.json) if building lifecycles, or [`schemas/decisions.schema.json`](schemas/decisions.schema.json) and [`schemas/examples.schema.json`](schemas/examples.schema.json) for those pages).

- Small schemas (≤25 tables): author `editorial.json` directly.
- Large schemas (>25 tables): lock `chapters` first, then fan out parallel subagents per chapter (giving each subagent its table subset, domain glossary/source docs, and `editorial-guide.md`) and merge into `editorial.json`.
- Custom interactive SVGs (`overview.svg`, per-chapter `diagramSvg`, or `logoSvg`): read [`diagram-kit.md`](diagram-kit.md) before writing SVG markup.

**Done when**: every live table and column has a crisp explanation, every table-level constraint has a plain-English line, `validate.mjs` passes on `editorial.json` (and `lifecycles.json`, `decisions.json`, and `examples.json` if present), and in change mode `diff.json` carries `--summary` stating why while non-obvious changed tables carry `changeNote`.

## 4. Render, Verify & Serve

In change mode, pass `<ws>/next.json` to `--schema` in both commands.

1. Render: `node <skill>/scripts/render.mjs --schema <ws>/schema.json --editorial <ws>/editorial.json [--diff <ws>/diff.json] [--proposals <ws>/proposals.json ...] [--lifecycles <ws>/lifecycles.json] [--decisions <ws>/decisions.json] [--examples <ws>/examples.json] --out <ws>/site`
2. Gate: `node <skill>/scripts/verify.mjs --schema <ws>/schema.json --editorial <ws>/editorial.json [--diff <ws>/diff.json] [--proposals <ws>/proposals.json ...] [--lifecycles <ws>/lifecycles.json] [--decisions <ws>/decisions.json] [--examples <ws>/examples.json] --site <ws>/site` — must exit `0` with all 6 checks green.
3. Visual check: whenever you authored a custom SVG, render screenshots in headless Chrome / Playwright (light and dark, desktop and mobile) and inspect them for clipping, overlap, or contrast bugs before showing the owner.
4. Reuse this workspace's running review server or start one in the background: `node <skill>/scripts/serve.mjs --site <ws>/site --data <ws>/data [--port 0]`.
5. Share the URL. Remind the owner they can add, reply to, and close threads in the browser drawer (synced to `<ws>/data/threads.json`) or click `Copy` for the current tab's threads as Markdown to paste into chat.

**Done when**: `verify.mjs` is green, custom SVGs pass visual inspection, and the shared URL serves this workspace with live review enabled.

## 5. Revise & Update

Keep `docId` and unchanged target IDs stable across updates. Re-rendering never touches `<ws>/data/threads.json`.

1. Read the open live threads in `<ws>/data/threads.json` whose last message isn't from `"Agent"` (the drawer's **For agent** tab), and any Markdown comments pasted into chat.
2. For a PR, branch, or migration update, refresh both snapshots and the diff per §2.
3. Apply feedback to the sources per §3 (once the owner settles a decision, set it to `decided` and write its `decision`), then re-render and verify per §4.
4. Reply to each live thread via `PUT /api/threads/:id` as author `"Agent"`, which moves it to the owner's **For you** tab. Answer pasted comments in chat. State what changed or what still needs a decision.

**Done when**: every review item has a response, the revised site passes §4, and the owner knows to reload.
