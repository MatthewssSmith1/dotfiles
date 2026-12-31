# Custom pages

Decisions and Examples are built in (`--decisions`, `--examples`); use this for anything else.

## Sidebar navigation

Register pages in `editorial.json` as `extraPages: [{ title, href, iconSvg? }]`:

```json
{
  "extraPages": [{ "title": "Data flows", "href": "flows.html" }]
}
```

Build each page beside `<ws>/site/index.html` at its relative `href`. `render.mjs` adds the links to `.side-pages` directly; no post-processing of `index.html` is needed.

## Page shell and comments

- Copy `data-doc-id` and `data-doc-title` from the generated `<html>` onto each page's `<html>` so all pages share one review.
- Load `./styles.css` and `./app.js` (deferred). In a site with [views](views.md), put the page in its view's folder, load both from `../`, and copy `data-view` and `data-view-kind` too. Reuse the generated sidebar and footer markup, including `#comments-btn`, `#comments-count`, `#copy-comments`, and `#theme`. Mark the current page active.
- Give each commentable element a stable ID and human label. Match the trigger to the target:

```html
<section data-comment-target="flow-import" data-comment-label="Import flow">
  <h2>Import flow</h2>
  <button type="button" class="cmt-btn" data-comment-trigger="flow-import">Comment</button>
</section>
```

`app.js` wires the flat drawer, checks `/api/health` to select live `/api/threads` or `localStorage`, and builds cross-page jump links from `anchor: { id, page, label }`. Keep page filenames and target IDs stable so existing links resolve.

## Optional local endpoints

In a project-local server outside `site/`, import `createSchemaDocServer` from `<skill>/scripts/serve.mjs`. Pass `createSchemaDocServer({ siteDir, dataDir, extraHandler })` the workspace's `site/` and `data/` paths and a handler for workspace-specific routes. Leave `/api/health` and `/api/threads` to the built-in server.

Keep the page readable on any static host: render its content into `site/` and enable endpoint-dependent controls only when the local endpoint is available.
