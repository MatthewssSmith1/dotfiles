# Layers and views

One site for a whole schema and every topic changing it, with one server and one comment store. Use it instead of a site per topic.

- A **layer** is a full schema snapshot. Layers form a chain, oldest first: `staging → renames → Topic 3 → Topic 4`.
- A **view** is a set of tables plus a diff. Views are derived from the layers, each in its own folder:

| View | Folder | Tables | Diff |
| --- | --- | --- | --- |
| All · current | `current/` | every table | none |
| All · pending | `pending/` | every table | `current` layer → last layer, each change tagged with its layer |
| One per topic | `<layer id>/` | those its chapters place, plus any others it changes | previous layer → its own |

The root page opens All · pending while any layer is pending, otherwise All · current. Clicking the sidebar title switches views and keeps the page and table.

## Manifest

`<ws>/views.json` ([`schemas/views.schema.json`](schemas/views.schema.json)), with paths relative to it:

```json
{
  "current": "staging",
  "layers": [
    { "id": "staging", "title": "Staging", "schema": "layers/staging.json", "editorial": "editorial.json" },
    { "id": "renames", "title": "Renames", "schema": "layers/renames.json", "renames": "layers/renames.map.json" },
    {
      "id": "topic-3", "title": "Topic 3", "status": "agreed",
      "schema": "layers/topic-3.json", "renames": "layers/topic-3.map.json", "summary": "Why it changes the schema.",
      "editorial": "topic-3/editorial.json", "decisions": "topic-3/decisions.json", "examples": "topic-3/examples.json"
    }
  ],
  "archive": [{ "title": "Topic 1", "subtitle": "Builds", "href": "https://host/topic-1/" }]
}
```

- `status` (`draft` or `agreed`) makes a layer a topic with its own view. A layer without one, such as mechanical renames, only tags changes in All · pending.
- `renames` uses the `diff.mjs --renames` format, from the previous layer. List every renamed table **and column**: prose, comments and links follow them through the chain.
- Snapshots are complete: build each layer by applying its change to the whole previous layer, including the foreign keys and `inboundRefs` of tables outside the topic. Diffs are computed at render time.
- Only topics take `decisions`, `examples` and `proposals`. `lifecycles` go on a topic, or on the first layer for All.

## Prose

The first layer's `editorial.json` is the shared one. It supplies `docId`, the site title, and All's overview and chapters.

- **Shared**: a table's note carries forward to every later layer, following renames.
- **Overridden**: a layer's `editorial.tables` lists only what differs from there on. `summary` and `links` replace; `columns` and `constraints` merge by key. An untouched table needs no entry.
- **Change notes** (`changeNote`, `columnChangeNotes`) stay with the layer that wrote them. All · pending shows each layer's, labelled.
- A topic's editorial also needs its own `title`, `overview` and `chapters`. Its `docId` is ignored.
- Shared `chapters` may place a table from any layer; each view drops what it lacks. New tables they don't place appear under "New in <layer>".

## Render, verify, serve

```sh
node <skill>/scripts/render.mjs --views <ws>/views.json --out <ws>/site
node <skill>/scripts/verify.mjs --views <ws>/views.json --site <ws>/site
node <skill>/scripts/serve.mjs --site <ws>/site --data <ws>/data
```

`verify.mjs` runs the 6 checks on every view, then checks links between views.

## Comments and cards

- Each thread's `anchor.view` is the view it was made in, except that a comment on a decision or example in All is filed under its topic. A topic shows its own threads; All shows every thread, labelled. Threads without a view appear only in All.
- `threads.json` anchors keep the IDs of their own view, such as `decision:old-addresses` with view `topic-3`. On All's pages those card IDs gain their topic's: `decision:topic-3--old-addresses`.
- To link a card to another view, use `../<view>/<page>.html#<id>`.

## When a topic merges

1. If the live schema now differs from the topic's layer, add a snapshot of it as a new layer straight after.
2. Point `current` at the topic's layer, or that new one. Topics up to `current` show as merged under Archive and stay frozen, because their layers don't change.
3. Rebuild each pending layer on top, then render and verify.

Keep merged layers in the chain. Use `archive` for reviews hosted elsewhere.
