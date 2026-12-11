# Diagram kit

Reference for authoring custom interactive SVGs referenced by `editorial.json` (`overview.svg`, `chapters[].diagramSvg`, `logoSvg`) or `lifecycles.json` (`flows[].diagramSvg`).

## Rules

1. **Numeric `viewBox` and `width`**: always set `viewBox="0 0 W H"` and `width="W"` with positive integers (no `NaN`, `undefined`, or `Infinity`). Add `role="img"` and an `aria-label`.
2. **Theme-aware classes only**: style shapes and text using the bundled kit classes below so light and dark themes work automatically. Avoid hardcoded hex/rgb fills or strokes.
3. **Clickable links**: wrap boxes in `<a href="#ch-<chapter-id>">` (from an overview map) or `<a href="#<schema>.<table>">` (from a chapter diagram). Every `#...` target is verified by `verify.mjs`.
4. **Generous text padding**: budget at least `7.6px` per monospace character and `7.2px` per sans character, plus `>= 14px` horizontal padding inside every rect so text never touches borders.
5. **Visual verification**: every custom SVG MUST be screenshot-checked in headless Chrome / Playwright (light and dark, desktop and mobile) before delivering the site.

## Shared CSS classes (`assets/styles.css`)

| Class | Element | Purpose |
| --- | --- | --- |
| `sd-svg` | `<svg>` | Base diagram typography (`--sans`, responsive scroll) |
| `sd-frame` | `<g>` containing `<rect>` | Subtle outer boundary (`var(--border)`) |
| `sd-frame-dashed` | `<g>` containing `<rect>` | Dashed secondary boundary (e.g. separate schema) |
| `sd-muted` | `<g>` containing `<rect>` | Neutral muted box (external store, queue, blob store) |
| `sd-box` | `<a class="sd-box" style="--hue:210">` | Interactive tinted chapter/entity card with hover ring |
| `sd-num` | `<text>` | Monospace chapter/step number in `--hue` |
| `sd-title` | `<text>` | 13px semibold foreground title |
| `sd-sub` | `<text>` | 11.5px muted subtitle |
| `sd-mono` | `<text>` | 11.5px monospace identifier / schema label |
| `sd-label` | `<text>` | 11px uppercase section/row label |
| `sd-edge` | `<path>` | Standard relationship arrow (`var(--ring)`) |
| `sd-edge-accent` | `<path style="--hue:44">` | Highlighted one-way or primary flow arrow |
| `sd-edge-dashed` | `<path>` | Logical/external non-FK arrow |
| `sd-edge-label` | `<text>` | Edge annotation |
| `sd-arrow` | `<path>` inside `<marker>` | Arrowhead fill matching `var(--ring)` |

## Starter template (`overview.svg`)

```xml
<svg class="sd-svg" viewBox="0 0 860 220" width="860" role="img" aria-label="System overview map">
  <defs>
    <marker id="sd-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
      <path d="M0,0 L8,4 L0,8 z" class="sd-arrow"/>
    </marker>
  </defs>
  <g class="sd-frame"><rect x="10" y="10" width="840" height="200" rx="12"/></g>
  <text class="sd-mono" x="26" y="34">public</text>
  <a class="sd-box" href="#ch-identity" style="--hue:210">
    <rect x="26" y="50" width="220" height="68" rx="8"/>
    <text class="sd-num" x="40" y="72">01</text>
    <text class="sd-title" x="62" y="72">Identity</text>
    <text class="sd-sub" x="40" y="96">Users, teams &amp; sessions</text>
  </a>
  <path class="sd-edge" d="M246,84 H322" marker-end="url(#sd-arr)"/>
  <a class="sd-box" href="#ch-billing" style="--hue:155">
    <rect x="326" y="50" width="220" height="68" rx="8"/>
    <text class="sd-num" x="340" y="72">02</text>
    <text class="sd-title" x="362" y="72">Billing</text>
    <text class="sd-sub" x="340" y="96">Subscriptions &amp; invoices</text>
  </a>
</svg>
```

Keep `<marker id="...">` IDs unique across all SVGs on the page (prefix with `ov-` or the chapter ID).
