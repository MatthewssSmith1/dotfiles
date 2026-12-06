---
name: mockup
description: Mock up UI/UX as throwaway static HTML variants that subagents build and you serve on localhost. Use when asked to mock up a page, component or flow, or to compare design variants.
---

# Mockup

A mockup is throwaway static HTML the owner opens in a browser to choose a design before any real code changes. Two phases with the owner between them: plan in chat, then build with subagents and serve.

Mockups live in `<scratch>/mockups/<slug>/`, where `<scratch>` is the repo's gitignored `out/`, or `/tmp` when it has none.

## 1. Plan

Discuss in chat only. Recommend, then wait for the owner's go on:

- **Subject**: the page, component or flow, and the states worth seeing (grouped by topic: empty, loading, error, long content, phone width).
- **Unchanged**: the regions the mockup shows but leaves as they are (neighbouring panes, lists, timelines), if any. They become placeholders, so only the subject differs between variants.
- **Variants**: how many, each named by one lower-case word for its direction (`explorer`, `ledger`) with a one-line direction. Directions differ in structure (list vs grid, inline vs modal, pane vs page), beyond styling. One variant suits an owner who already knows what they want.
- **Layout**: _stack_ for a component (every variant on one page, labelled, top to bottom); _switcher_ for a full page (one variant at a time, switched from the top bar).

Done when the owner has agreed to subject, unchanged regions, variants with their words and directions, and layout.

## 2. Build

1. Write `<slug>/PLAN.md`, the shared context every subagent reads and only you write:
   - **Subject** and **States**: grouped with exact kebab-case preset IDs, so every variant shares the same IDs.
   - **Layout**: `stack` or `switcher`.
   - **Fidelity**: the look every variant matches, found once by you so no subagent hunts for it:
     - In a repo with a design system: its global stylesheet (theme tokens, fonts, dark variant), the components to copy class strings and structure from (shadcn's `ui/` directory, the repo's own components), and the chrome the subject sits in or touches, such as the header row a tab strip lines up with. For Tailwind v4, the repo's exact `tailwindcss` version.
     - Otherwise, unless the owner names another look: shadcn's default neutral theme, [`shadcn.css`](shadcn.css) at its absolute path, on Tailwind 4.3.5.
   - **Unchanged**: each region from the plan with its real size, position and label (`Script pane · unchanged`), at phone width too when States include it.
   - **Variants**: word, direction, label (`<Word>: <direction>`), and file (`variant-<word>.html`) for each.
   - **Rounds**: empty until the first revision.
2. Copy [`controls.js`](controls.js) to `<slug>/controls.js`, fill its `LAYOUT`, `VARIANTS`, and `PRESETS` from `PLAN.md`, and write `<slug>/index.html`:
   ```html
   <!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Title</title><script src="controls.js"></script>
   ```
3. Dispatch one subagent per variant, in parallel, each briefed with:
   - Goal: read `PLAN.md` and `controls.js` at their absolute paths, then mock up the `<word>` variant, distinct from the other variants' directions, so the owner can compare and pick one.
   - Output: one self-contained HTML file at its absolute path: vanilla HTML, inline CSS and JS (loading `<script src="controls.js"></script>` in `<head>`), no framework or in-browser JSX, no build step, every other file untouched.
   - Controls & states: wrap the subject in `<div id="mock-app">` (`controls.js` handles the top bar, scroll-safe desktop height, centered 375px phone frame with `container-type: inline-size`, and `.dark`/`.phone`/`color-scheme`; style narrow layouts with container queries or `html.phone`). Reach every state in `PLAN.md` through its shared preset ID in `window.onMockPreset(id)` and render initial state from `window.Mock.preset()`. Persist page-owned state (selection, open sections) in the query string via `window.Mock.get/set/has` so reload and shared links reopen the same view; react to theme or width toggles in `window.onMockChange()` when needed. Report every preset ID handled.
   - Fidelity: the plan's look, so the comparison is about design rather than polish. Markup copies class strings and structure from the plan's components rather than restyling by eye. Inline the plan's stylesheet with its package `@import`s dropped; on Tailwind, in a `<style type="text/tailwindcss">` after `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@<version>"></script>` at the plan's version, so copied classes render as in the app. When the stylesheet keys dark on another selector, the inlined copy keys it on `.dark`. Content is realistic, in the project's domain terms. Each Unchanged region is a placeholder at its real size and position: the theme's muted surface, a dashed border, its label centred, nothing else.
4. Serve `<scratch>/mockups/` on port 8765, unless a previous round already does: `nohup python3 -m http.server 8765 --bind 127.0.0.1 --directory <scratch>/mockups >/dev/null 2>&1 & echo $! > <scratch>/mockups/.server.pid`. Its directory listing is the index of every mockup. When 8765 is taken by another directory (the slug 404s), take the next free port.
5. Done when `<slug>/` opens the first variant (or stack), every variant file answers 200 over HTTP, handles every preset ID in `PLAN.md` in both themes and at Phone 375, preserves preset/theme/width across variant switches, and draws each Unchanged region as its placeholder (its label is in every file): check each report against `PLAN.md`, and the file where a report is unclear. Hand the owner `http://127.0.0.1:8765/<slug>/` with one line per variant (`<Word>: <direction>`).

## Revise

Each round of feedback is first a dated entry under **Rounds** in `PLAN.md`: what changes, in which variants. Then it goes to the subagent that wrote the variant; when that subagent is gone, a fresh one reads `PLAN.md` and edits the file. Edit in place; when the owner wants old and new side by side, write `variant-<word>-2.html` and add it to **Variants** in `PLAN.md` and `VARIANTS` in `controls.js`. Update `PRESETS` in `controls.js` when states change. When consolidating onto one chosen variant, trim `VARIANTS` in `controls.js` to that file (the variant switch hides automatically). Hand back the URL after each round.

Screenshots only on request: a subagent shoots each variant with Playwright via query params (`?p=…&theme=dark&w=phone`) into `<slug>/shots/`.

## Stop

When the owner picks a variant, record the pick and its final file as the last entry under **Rounds**, so an implementation plan can point at `PLAN.md`. When the owner is done: `kill $(cat <scratch>/mockups/.server.pid) && rm <scratch>/mockups/.server.pid`. The files stay for later reference.
