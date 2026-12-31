# Editorial guide

Reference for authoring `editorial.json` (and optional `lifecycles.json`) conforming to [`schemas/editorial.schema.json`](schemas/editorial.schema.json) and [`schemas/lifecycles.schema.json`](schemas/lifecycles.schema.json).

With several layers, [`views.md`](views.md) says how prose is shared and overridden.

## Chapters and sidecar nesting

- Group tables by domain cohesion (typically 3–10 chapters, 1–4 entity groups per chapter).
- Nest child/arm/extension tables under their owning parent via `children` when a table has a strict parent FK (`1:1` sidecars, sum-type arms with a generated discriminator, or tightly owned `1:N` child rows). The renderer infers `1 : 1`, `1 : N`, or `arm · col = val` automatically; set `relationLabel` only when an explicit label communicates better.
- Omit `layout` to let `render.mjs` auto-balance groups into columns, or provide explicit group-index columns (`[[0, 1], [2]]`) when you want a specific visual order.
- Choose distinct chapter `hue` values (0–360) for visual separation without loud saturation.

## Table and column notes

- **`summary`**: one sentence (~20 words max) stating what **one row** represents. Start with the noun ("A published lesson revision.", "One media file stored in object storage."). Avoid "This table stores…".
- **`columns`**: every live column keyed by SQL name. Write one short phrase (3–15 words) explaining what the value means to the row. Omit type, PK, nullability, bounds, and "FK to …" — the renderer already displays those. For FK columns, explain the role ("The author who triggered the run.").
- **Generated discriminators**: name the constant and what arm it pins ("Always `image`, pinning the row to the image arm.").
- **Membership columns**: state what parent supplies the value and what composite FK invariant it proves.
- **Glossary discipline**: use the repo's canonical domain terms and capitalization consistently; read `GLOSSARY.md` or source JSDoc before writing prose.
- **Accuracy**: read schema/code sources when unsure; state exact behavior rather than guessing.
- **Voice**: direct, concrete, free of filler ("simply", "robust", "seamless", "ensures"). Wrap SQL identifiers and literal values in backticks.

## Logical and external links

Add entries to `links` when a column references something without a database FK:
- `kind: "external"`: IDs in external systems (Stripe customer ID, workflow run ID, S3 key, provider voice ID). Omit `target`.
- `kind: "logical"`: matches enforced in application code rather than SQL FK. Set `target: "schema.table"` when it lands on another documented table so the renderer draws a dashed link.
- Keep `label` to 2–4 words.

## Constraints

Provide one plain-English line in `constraints` (keyed by constraint name) for every table-level rule shown below the column table: multi-column or irregular `CHECK`s, partial unique indexes, `EXCLUDE` constraints, constraint triggers, and composite `UNIQUE`s not already targeted by a foreign key.

## Diff rationale

In change mode (`diff.json` present):
- Pass `diff.mjs --summary "..."` for a concise 1–2 sentence overview of *why* the change exists (stored as `diff.summary` in `diff.json`).
- Add `changeNote` on changed tables and `columnChangeNotes` on modified/added columns in `editorial.json` when the motivation or migration subtlety is non-obvious. Keep unchanged tables untouched.

## Proposals (optional)

Use `proposals.json` (`schemas/proposals.schema.json`, passable multiple times via `--proposals`) to render pre-SQL audits, council reviews, or design proposals as separate cards above the overview diagram alongside any structural diff.

- **`sources`**: one entry per review stream or severity tier (`id`, `title`, optional `shortLabel` for sidebar filter chips, `source`, `severity`: `critical | major | minor | info`, `summary`, `items`). Source IDs must be unique and cannot be `diff`.
- **`items`**: concrete, reviewable recommendations (`id`, `title`, `kind`: `rename | remove | add | modify | merge | split`, optional `migration`: `light | moderate | heavy`, `consensus`, `tables`, `newTables`, `enums`, `evidence`, `proposal`, `whyNow`, `alternatives`).
- Every entry in `tables` and `enums` must exist in `schema.json` (or `diff.json` if removed); `verify.mjs` fails on stale or unknown IDs. Put proposed not-yet-existing table names in `newTables`.
- Reference live tables in prose as backticked `schema.table` so the renderer auto-links them. Keep `title` to one actionable line (~12 words) and `proposal` concrete enough to approve or reject via inline comments.

## Decisions (optional)

`decisions.json` holds the design choices the owner must settle:
- Give a card only to a choice where reasonable options differ in consequence. Order by consequence; open cards always render above decided ones.
- **Open**: `options` (2–4, each stating its cost), `recommendation`, `why`.
- **Decided**: write `decision` as a full statement of the outcome ("Owners and named Reviewers can approve."), since `options` collapse beneath it. Keep the ID, options, and card.
- When an ID must change, list the old one in `aliases` so links to it still land.

## Examples (optional)

`examples.json` walks one consistent cast through real scenarios, including refusals:
- `note` introduces the cast and any shorthand once, above the cards.
- `result` states the outcome in a few words; `tone` colours it (`good` works, `bad` refused, `wait` pending).
- Put stored data in `rows` with real column names; `verify.mjs` fails on unknown ones.
- Link both ways: `decisions` on the example, `examples` on the decision.

## Lifecycles (optional)

Only create `lifecycles.json` when tracing multi-table read/write flows adds real clarity:
- Each flow covers one end-to-end user or system journey (3–10 steps).
- Every `writes` and `reads` entry must be a real `schema.table` ID; `verify.mjs` checks every link.
- Omit `nodes` to auto-generate one diagram box per step, or supply `nodes` to group steps into higher-level phases.
