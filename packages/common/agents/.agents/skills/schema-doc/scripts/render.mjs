import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { assertValid, isMain } from "./validate.mjs"
import { loadViews } from "./views.mjs"

const ASSETS_DIR = fileURLToPath(new URL("../assets", import.meta.url))
const DEFAULT_FACET_HUES = [185, 258, 41, 145, 315, 210]

const esc = (text) =>
	String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const md = (text) =>
	String(text)
		.split("`")
		.map((part, i) => (i % 2 ? `<code>${esc(part)}</code>` : esc(part)))
		.join("")

const num = (i) => String(i + 1).padStart(2, "0")
const shortName = (id) => (id.includes(".") ? id.slice(id.indexOf(".") + 1) : id)

function icon(size, shapes, name) {
	return `<svg${name ? ` class="${name}"` : ""} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`
}

const ICON_SIDEBAR = icon(16, `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>`)
const ICON_COLLAPSE = icon(16, `<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>`)
const ICON_EXPAND = icon(16, `<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/>`)
const SCHEMA_SHAPES = `<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>`
const ICON_SCHEMA = icon(16, SCHEMA_SHAPES)
const FAVICON = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><style>path,ellipse{stroke:#18181b}@media(prefers-color-scheme:dark){path,ellipse{stroke:#f4f4f5}}</style>${SCHEMA_SHAPES}</svg>`)}`
const ICON_LIFECYCLES = icon(16, `<path d="M6 3v12M18 9a9 9 0 0 1-9 9"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/>`)
const ICON_DECISIONS = icon(16, `<path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>`)
const ICON_EXAMPLES = icon(16, `<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>`)
const ICON_PAGE_DEFAULT = icon(16, `<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M8 9h2M8 13h8M8 17h8"/>`)
const ICON_BRAND = icon(16, `<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>`)
const ICON_VIEWS = icon(16, `<path d="m12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5"/>`, "view-icon")
const ICON_CHEVRONS = icon(14, `<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>`, "view-chevrons")
const ICON_SEARCH = icon(14, `<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>`)
const MESSAGE_SQUARE = `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>`
const ICON_COMMENT = icon(15, MESSAGE_SQUARE)
const ICON_COMMENT_ADD = icon(14, `${MESSAGE_SQUARE}<path d="M9 10h6M12 7v6"/>`)
const ICON_SUN = icon(15, `<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>`, "icon-sun")
const ICON_MOON = icon(15, `<path d="M12 3a9 9 0 1 0 9 9 9 9 0 0 1-9-9"/>`, "icon-moon")

function readInlineSvg(baseDir, relPath) {
	const full = resolve(baseDir, relPath)
	return readFileSync(full, "utf8")
		.replace(/^\s*<\?xml[\s\S]*?\?>\s*/i, "")
		.trim()
}

/** Where a table is shown: on this view's schema page, in All when this view hides it, or null. */
function tableHref({ tableMap, view }, id, page = "") {
	const here = tableMap.has(id) ? id : view?.aliases[id]
	return here ? `${page}#${here}` : (view?.elsewhere.get(id) ?? null)
}

function flattenNodes(nodes, depth = 0, out = [], parent = undefined) {
	for (const node of nodes) {
		out.push({ table: node.table, depth, parent, relationLabel: node.relationLabel })
		flattenNodes(node.children ?? [], depth + 1, out, node.table)
	}
	return out
}

function nodeTables(nodes) {
	return flattenNodes(nodes).map((r) => r.table)
}

function autoLayout(groups) {
	const n = groups.length
	if (n <= 1) return [[0]]
	const colsCount = n <= 2 ? n : n <= 5 ? 2 : 3
	const cols = Array.from({ length: colsCount }, () => [])
	const weights = Array(colsCount).fill(0)
	groups.forEach((g, gi) => {
		const size = nodeTables(g.nodes).length + 2
		let best = 0
		for (let i = 1; i < colsCount; i++) if (weights[i] < weights[best]) best = i
		cols[best].push(gi)
		weights[best] += size
	})
	return cols.filter((c) => c.length > 0)
}

export function shownConstraints(allTables, table) {
	const targeted = (columns) =>
		allTables.some((t) =>
			t.foreignKeys.some((fk) => fk.target === table.id && fk.targetColumns.join() === columns.join())
		)
	const uniques = (table.uniques ?? [])
		.filter((u) => u.columns.length > 1 && !targeted(u.columns))
		.map((u) => ({ name: u.name, kind: "unique", sql: `UNIQUE (${u.columns.join(", ")})` }))
	return [...uniques, ...(table.constraints ?? []).map(({ name, kind, sql }) => ({ name, kind, sql }))]
}

function inferRelationLabel(child, parent, override) {
	if (override) return override
	const fk = (child.foreignKeys ?? []).find((f) => f.target === parent.id)
	if (!fk) return "sidecar"
	const pinned = fk.columns
		.map((name) => child.columns.find((c) => c.name === name))
		.find((c) => c && c.generated !== undefined)
	if (pinned) {
		const target = fk.targetColumns[fk.columns.indexOf(pinned.name)]
		return `arm · ${target} = ${pinned.generated.replace(/'/g, "")}`
	}
	const pk = child.primaryKey ?? []
	const oneToOne = pk.length > 0 && pk.every((k) => fk.columns.includes(k))
	return oneToOne ? "1 : 1" : "1 : N"
}

function facetHueMap(schema) {
	const map = new Map()
	;(schema.facets ?? []).forEach((f, i) => {
		map.set(f.id, f.hue ?? DEFAULT_FACET_HUES[i % DEFAULT_FACET_HUES.length])
	})
	return map
}

function commentBtn(targetId, label) {
	return `<button type="button" class="cmt-btn" data-comment-trigger="${esc(targetId)}" aria-label="Comment on ${esc(label)}" title="Add or edit comment">${ICON_COMMENT_ADD}</button>`
}

function renderChapterDiagram(chapter, tableMap, notes, diffTableMap, tableSourcesMap, hasChanges, hasFacets, facetHues) {
	const ROW = 22
	const HEAD = 30
	const PAD = 10
	const INDENT = 16
	const CHAR = 7.6
	const GUTTER = 72
	const VGAP = 22
	const MARGIN = 14

	const groupRows = chapter.groups.map((g) => flattenNodes(g.nodes))
	const inChapter = new Set(groupRows.flat().map((r) => r.table))
	const parentOf = new Map(groupRows.flat().filter((r) => r.parent).map((r) => [r.table, r.parent]))

	const dashedRows = (gi) =>
		groupRows[gi].flatMap((r) =>
			(notes[r.table]?.links ?? [])
				.filter((l) => !(l.kind === "logical" && l.target && inChapter.has(l.target)))
				.map((l) => ({ from: r.table, label: l.label }))
		)

	const layout = chapter.layout?.length ? chapter.layout : autoLayout(chapter.groups)
	const titleOf = (gi) => chapter.groups[gi].title
	const rowsOf = (gi) => groupRows[gi]
	const dashedOf = (gi) => dashedRows(gi)
	const dotLead = hasFacets ? 16 : 4

	const colWidths = layout.map((col) =>
		Math.ceil(
			Math.max(
				...col.flatMap((gi) => [
					titleOf(gi).length * 7.6 + 2 * PAD + 16,
					...rowsOf(gi).map((r) => 2 * PAD + dotLead + r.depth * INDENT + shortName(r.table).length * CHAR + 14),
					...dashedOf(gi).map((d) => 2 * PAD + 28 + d.label.length * 6.8)
				]),
				180
			)
		)
	)

	const edges = []
	const seen = new Set()
	for (const id of inChapter) {
		const table = tableMap.get(id)
		if (!table) continue
		for (const fk of table.foreignKeys ?? []) {
			const key = `${id}>${fk.target}`
			if (fk.target === id || seen.has(key) || parentOf.get(id) === fk.target || !inChapter.has(fk.target)) continue
			seen.add(key)
			edges.push({ from: id, to: fk.target, dashed: false })
		}
		for (const link of notes[id]?.links ?? []) {
			if (link.kind === "logical" && link.target && inChapter.has(link.target) && link.target !== id) {
				edges.push({ from: id, to: link.target, dashed: true })
			}
		}
	}

	const cards = []
	const rows = new Map()
	const colOf = new Map()
	layout.forEach((col, ci) => col.forEach((gi) => rowsOf(gi).forEach((r) => colOf.set(r.table, ci))))

	const routes = edges.map((edge) => {
		const a = colOf.get(edge.from)
		const b = colOf.get(edge.to)
		if (a === b) return { edge, out: a, into: a }
		if (a < b) return { edge, out: a, into: b - 1, ...(b - a > 1 ? { channel: "bottom" } : {}) }
		return { edge, out: a - 1, into: b, ...(a - b > 1 ? { channel: "bottom" } : {}) }
	})

	const LANE = 9
	const gutterLanes = layout.map(() => [])
	for (const r of routes) {
		gutterLanes[r.out].push(r)
		if (r.into !== r.out) gutterLanes[r.into].push(r)
	}
	const channelRoutes = routes.filter((r) => r.channel)
	const gutterWidth = (g) => Math.max(g < layout.length - 1 ? GUTTER : 0, (gutterLanes[g].length + 1) * LANE + 8)

	let x = MARGIN
	layout.forEach((col, ci) => {
		let y = MARGIN
		for (const gi of col) {
			const list = rowsOf(gi)
			const extra = dashedOf(gi)
			const h = HEAD + list.length * ROW + (extra.length ? 6 + extra.length * ROW : 0) + PAD
			const card = { group: gi, col: ci, x, y, w: colWidths[ci], h, title: titleOf(gi) }
			cards.push(card)
			list.forEach((r, i) =>
				rows.set(r.table, { table: r.table, depth: r.depth, y: y + HEAD + i * ROW + ROW / 2, card: cards.length - 1, col: ci })
			)
			y += h + VGAP
		}
		x += colWidths[ci] + gutterWidth(ci)
	})

	const gutterX = (g) => cards.find((c) => c.col === g).x + colWidths[g]
	const cardsBottom = Math.max(...cards.map((c) => c.y + c.h), MARGIN + 60)
	const lastGutter = gutterLanes.at(-1).length ? gutterWidth(layout.length - 1) : 0
	const width = x - gutterWidth(layout.length - 1) + lastGutter + MARGIN
	const height = cardsBottom + (channelRoutes.length ? 10 + channelRoutes.length * LANE : 0) + MARGIN

	const laneX = new Map()
	gutterLanes.forEach((list, g) => {
		const span = (r) => {
			const ya = rows.get(r.edge.from).y
			const yb = rows.get(r.edge.to).y
			return r.channel ? cardsBottom - Math.min(ya, yb) : Math.abs(ya - yb)
		}
		const sorted = [...list].sort((p, q) => span(p) - span(q))
		const w = gutterWidth(g)
		const step = Math.min(LANE, (w - 8) / (sorted.length + 1))
		sorted.forEach((r, i) => {
			const m = laneX.get(r) ?? new Map()
			m.set(g, gutterX(g) + w / 2 + (i - (sorted.length - 1) / 2) * step)
			laneX.set(r, m)
		})
	})
	const channelY = new Map(channelRoutes.map((r, i) => [r, cardsBottom + 10 + i * LANE]))

	const rounded = (pts) => {
		const R = 5
		let d = `M${pts[0][0]},${pts[0][1]}`
		for (let i = 1; i < pts.length - 1; i++) {
			const [px, py] = pts[i - 1]
			const [cx, cy] = pts[i]
			const [nx, ny] = pts[i + 1]
			const r = Math.min(R, Math.hypot(cx - px, cy - py) / 2, Math.hypot(nx - cx, ny - cy) / 2)
			const ax = cx - Math.sign(cx - px) * r
			const ay = cy - Math.sign(cy - py) * r
			const bx = cx + Math.sign(nx - cx) * r
			const by = cy + Math.sign(ny - cy) * r
			d += ` L${ax},${ay} Q${cx},${cy} ${bx},${by}`
		}
		const last = pts.at(-1)
		return `${d} L${last[0]},${last[1]}`
	}

	const paths = routes.map((route) => {
		const { edge } = route
		const a = rows.get(edge.from)
		const b = rows.get(edge.to)
		const ca = cards[a.card]
		const cb = cards[b.card]
		const lanes = laneX.get(route)
		const goesRight = route.out >= a.col && edge.from !== edge.to
		const sx = goesRight ? ca.x + ca.w : ca.x
		const enterLeft = b.col > a.col
		const ex = enterLeft ? cb.x - 1 : cb.x + cb.w + 1
		const l1 = lanes.get(route.out)
		const l2 = lanes.get(route.into)
		const pts = route.channel
			? [
					[sx, a.y],
					[l1, a.y],
					[l1, channelY.get(route)],
					[l2, channelY.get(route)],
					[l2, b.y],
					[ex, b.y]
				]
			: [
					[sx, a.y],
					[l1, a.y],
					[l1, b.y],
					[ex, b.y]
				]
		const clean = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1])
		return `<path class="edge${edge.dashed ? " logical" : ""}" data-from="${esc(edge.from)}" data-to="${esc(edge.to)}" d="${rounded(clean)}" marker-end="url(#arrow-${esc(chapter.id)})"/>`
	})

	const cardSvg = cards.map((card) => {
		const list = rowsOf(card.group)
		const parts = [
			`<g class="card">`,
			`<rect class="card-bg" x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="8"/>`,
			`<text class="card-title" x="${card.x + PAD + 2}" y="${card.y + 19}">${esc(card.title)}</text>`,
			`<line class="card-rule" x1="${card.x}" x2="${card.x + card.w}" y1="${card.y + HEAD - 4}" y2="${card.y + HEAD - 4}"/>`
		]
		list.forEach((r, i) => {
			if (r.depth === 0) return
			const parentIndex = list.findLastIndex((p, j) => j < i && p.depth === r.depth - 1)
			const px = card.x + PAD + 4 + (r.depth - 1) * INDENT
			const py = card.y + HEAD + parentIndex * ROW + ROW / 2 + 5
			const cy = card.y + HEAD + i * ROW + ROW / 2
			parts.push(`<path class="bracket" d="M${px},${py} V${cy} H${px + INDENT - 6}"/>`)
		})
		list.forEach((r, i) => {
			const table = tableMap.get(r.table)
			if (!table) return
			const cy = card.y + HEAD + i * ROW + ROW / 2
			const tx = card.x + PAD + 4 + r.depth * INDENT
			const tDiff = diffTableMap?.get(r.table)
			const tSrcs = tableSourcesMap?.get(r.table)
			const diffStatus = hasChanges ? (tDiff?.status ?? (tSrcs?.size ? "proposed" : "unchanged")) : ""
			const srcAttr = hasChanges ? ` data-change-sources="${esc([...(tSrcs ?? [])].join(" "))}"` : ""
			const facet = table.facet ?? ""
			const hue = facet ? facetHues.get(facet) : undefined
			const title = `${r.table}${facet ? ` (${facet})` : ""}${diffStatus && diffStatus !== "unchanged" ? ` · ${diffStatus}` : ""}`
			const dotSvg =
				hasFacets && facet
					? `<circle class="dot" style="--facet-hue:${hue ?? 220}" cx="${tx + 3}" cy="${cy}" r="3"/>`
					: ""
			parts.push(
				`<a href="#${esc(r.table)}" class="node" data-table="${esc(r.table)}"${facet ? ` data-facet="${esc(facet)}"` : ""}${diffStatus ? ` data-diff="${diffStatus}"` : ""}${srcAttr}><title>${esc(title)}</title>` +
					`<rect class="node-hit" x="${card.x + 3}" y="${cy - ROW / 2 + 1}" width="${card.w - 6}" height="${ROW - 2}" rx="4"/>` +
					`${dotSvg}<text class="node-label" x="${tx + (hasFacets ? 11 : 2)}" y="${cy + 4}">${esc(shortName(r.table))}</text></a>`
			)
		})
		const extra = dashedOf(card.group)
		extra.forEach((d, i) => {
			const cy = card.y + HEAD + list.length * ROW + 6 + i * ROW + ROW / 2
			const rx = card.x + PAD + 4
			const w = card.w - 2 * PAD - 8
			parts.push(
				`<g class="ext"><title>${esc(d.from)} names ${esc(d.label)} (no foreign key)</title><rect class="ext-pill" x="${rx}" y="${cy - 8}" width="${w}" height="16" rx="8"/>` +
					`<text class="ext-label" x="${rx + 9}" y="${cy + 3.5}">⇢ ${esc(d.label)}</text></g>`
			)
		})
		parts.push(`</g>`)
		return parts.join("")
	})

	return `<svg class="diagram" viewBox="0 0 ${Math.ceil(width)} ${Math.ceil(height)}" width="${Math.ceil(width)}" role="img" aria-label="${esc(chapter.title)}: tables and foreign keys">
<defs><marker id="arrow-${esc(chapter.id)}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" class="arrowhead"/></marker></defs>
<g class="edges">${paths.join("")}</g>
${cardSvg.join("\n")}
</svg>`
}

function outwardRefs(chapter, tableMap) {
	const inChapter = new Set(chapter.groups.flatMap((g) => nodeTables(g.nodes)))
	const out = new Map()
	for (const id of inChapter) {
		const t = tableMap.get(id)
		if (!t) continue
		for (const fk of t.foreignKeys ?? []) {
			if (!inChapter.has(fk.target) && tableMap.has(fk.target)) {
				if (!out.has(fk.target)) out.set(fk.target, new Set())
				out.get(fk.target).add(t.id)
			}
		}
	}
	return [...out].sort(([a], [b]) => a.localeCompare(b)).map(([target, from]) => ({ target, from: [...from].sort() }))
}

function badgesHtml(col, colDiff) {
	const out = [
		col.pk ? `<span class="b b-pk" title="Primary key">PK</span>` : "",
		col.unique ? `<span class="b b-uq" title="Unique">UQ</span>` : "",
		col.notNull ? "" : `<span class="b b-null" title="Nullable">NULL</span>`,
		col.generated !== undefined ? `<span class="b b-gen" title="GENERATED ALWAYS AS (${esc(col.generated)}) STORED">gen</span>` : "",
		col.member ? `<span class="b b-member" title="Membership column">member</span>` : ""
	]
	if (colDiff) {
		if (colDiff.status === "added") out.push(`<span class="b-diff b-diff-added">added</span>`)
		else if (colDiff.status === "removed") out.push(`<span class="b-diff b-diff-removed">removed</span>`)
		else if (colDiff.status === "renamed") out.push(`<span class="b-diff b-diff-renamed">was ${esc(colDiff.previousName ?? "")}</span>`)
		else if (colDiff.status === "modified") out.push(`<span class="b-diff b-diff-modified">modified</span>`)
	}
	return out.join("")
}

function typeCellHtml(col, enums, colDiff) {
	const enumValues = col.enum ? enums.get(col.enum) : undefined
	const type =
		col.enum && enumValues
			? `<button type="button" class="enum" data-enum="${esc(col.enum)}" aria-haspopup="dialog" title="${enumValues.length} values">${esc(shortName(col.enum))}</button>`
			: `<span class="t">${esc(col.type)}</span>`
	const details = [
		...(col.bounds ?? []).map((b) => esc(b)),
		col.generated !== undefined
			? `= <code>${esc(col.generated.length > 60 ? `${col.generated.slice(0, 57)}…` : col.generated)}</code>`
			: "",
		col.default !== undefined ? `default <code>${esc(col.default)}</code>` : ""
	].filter(Boolean)

	const was = []
	const ch = colDiff?.changes
	if (ch) {
		if (ch.type) was.push(`was: ${ch.type.from}`)
		if (ch.notNull) was.push(`was: ${ch.notNull.from ? "NOT NULL" : "NULL"}`)
		if (ch.default) was.push(`was default: ${ch.default.from ?? "none"}`)
		if (ch.generated) was.push(`was gen: ${ch.generated.from ?? "none"}`)
		if (ch.bounds) was.push(`was bounds: ${ch.bounds.from.join(", ") || "none"}`)
	}
	return `${type}${details.length ? `<span class="bounds">${details.join(" · ")}</span>` : ""}${was.length ? `<span class="was">${esc(was.join(" · "))}</span>` : ""}`
}

/** Marks a link that leaves this view for All. */
const outside = (href) => (href.startsWith("../") ? " data-outside" : "")

function fkLinksHtml(ctx, table, col, fkDiffByCol) {
	const out = (table.foreignKeys ?? [])
		.filter((fk) => fk.columns.includes(col.name))
		.map((fk) => {
			const target = fk.targetColumns[fk.columns.indexOf(col.name)]
			const composite =
				fk.columns.length > 1
					? ` title="Composite key (${fk.columns.join(", ")}) → ${fk.target} (${fk.targetColumns.join(", ")})"`
					: ` title="${esc(fk.name)}"`
			const fkDiff = fkDiffByCol.get(`${fk.name}:${col.name}`)
			const cls = fkDiff?.status === "added" ? " fk-diff-added" : ""
			const href = tableHref(ctx, fk.target)
			if (href) {
				return `<a class="fk${cls}"${outside(href)} href="${esc(href)}"${composite}>→ ${esc(fk.target)}<span class="fk-col">.${esc(target ?? "")}</span></a>`
			}
			return `<span class="fk${cls}"${composite}>→ ${esc(fk.target)}.${esc(target ?? "")}</span>`
		})
	for (const removedFk of fkDiffByCol.get(`__removed__:${col.name}`) ?? []) {
		out.push(`<span class="fk fk-diff-removed" title="Removed FK ${esc(removedFk.name)}">→ ${esc(removedFk.summary)}</span>`)
	}
	return out
}

function nodeSourceIds(node, tableSourcesMap, out = new Set()) {
	if (!tableSourcesMap) return out
	for (const s of tableSourcesMap.get(node.table) ?? []) out.add(s)
	for (const c of node.children ?? []) nodeSourceIds(c, tableSourcesMap, out)
	return out
}

function nodeHasChanges(node, tableSourcesMap) {
	return nodeSourceIds(node, tableSourcesMap).size > 0
}

const SEV_RANK = { critical: 0, major: 1, minor: 2, info: 3 }

function renderTableBlock(ctx, node, parent) {
	const { tableMap, allTables, notes, enums, diffTableMap, tableSourcesMap, tableProposalsMap, hasChanges, facetLabels, facetHues, view } = ctx
	const table = tableMap.get(node.table)
	if (!table) throw new Error(`Unknown table in chapter outline: ${node.table}`)
	const tDiff = diffTableMap?.get(table.id)
	const ownSources = tableSourcesMap?.get(table.id) ?? new Set()
	const allSources = nodeSourceIds(node, tableSourcesMap)
	const tProposals = tableProposalsMap?.get(table.id) ?? []
	const diffStatus = hasChanges ? (tDiff?.status ?? (tProposals.length ? "proposed" : "unchanged")) : ""
	const isRemoved = diffStatus === "removed"
	const note = notes[table.id]
	if (!note && !isRemoved) throw new Error(`${table.id} has no editorial note`)

	const colDiffMap = new Map((tDiff?.columns ?? []).map((c) => [c.name, c]))
	const fkDiffByCol = new Map()
	for (const fkd of tDiff?.foreignKeys ?? []) {
		for (const col of fkd.columns ?? []) {
			if (fkd.status === "removed") {
				fkDiffByCol.set(`__removed__:${col}`, [...(fkDiffByCol.get(`__removed__:${col}`) ?? []), fkd])
			} else {
				fkDiffByCol.set(`${fkd.name}:${col}`, fkd)
			}
		}
	}

	const inbound = [...new Set((table.inboundRefs ?? []).map((r) => r.from).filter((id) => tableHref(ctx, id)))].sort()
	const rules = shownConstraints(allTables, table)
	const conDiffMap = new Map((tDiff?.constraints ?? []).map((c) => [c.name, c]))
	const removedConstraints = (tDiff?.constraints ?? []).filter((c) => c.status === "removed")

	// With changes from several layers, each change names its own
	const tableSources = view?.sources?.tables.get(table.id)
	const partTags = (key) =>
		tableSources?.size > 1 ? [...(view.sources.parts.get(key)?.values() ?? [])].map((title) => `<span class="b-src">${esc(title)}</span>`).join("") : ""
	const sourceTags = [...(tableSources?.values() ?? [])]
		.map(({ title, href }) => (href ? `<a class="b-src" href="${esc(href)}" title="Open in ${esc(title)}">${esc(title)}</a>` : `<span class="b-src">${esc(title)}</span>`))
		.join("")

	const renderColRow = (col, isRemovedCol = false) => {
		const colDiff = colDiffMap.get(col.name)
		const colId = `${table.id}:${col.name}`
		const colMeaning = note?.columns?.[col.name] ?? (isRemoved || isRemovedCol ? "Removed column." : "")
		const links = (note?.links ?? [])
			.filter((l) => l.column === col.name)
			.map((l) =>
				l.target && tableHref(ctx, l.target)
					? `<a class="ext-pill"${outside(tableHref(ctx, l.target))} href="${esc(tableHref(ctx, l.target))}" title="Logical link: no foreign key">⇢ ${esc(l.label)}</a>`
					: `<span class="ext-pill" title="${l.kind === "external" ? "External identifier" : "Logical link, no foreign key"}">⇢ ${esc(l.label)}</span>`
			)
		const relItems = [...fkLinksHtml(ctx, table, col, fkDiffByCol), ...links]
		const colNote = note?.columnChangeNotes?.[col.name]
		const diffAttr = colDiff ? ` data-diff="${colDiff.status}"` : isRemoved ? ` data-diff="removed"` : ""
		const meta = [col.type, colDiff?.status].filter(Boolean).join(" · ")
		return `<tr id="${esc(colId)}" data-col="${esc(col.name)}"${diffAttr} data-comment-target="${esc(colId)}" data-comment-kind="column" data-comment-label="${esc(table.id)}.${esc(col.name)}" data-comment-meta="${esc(meta)}"><td class="f"><code>${esc(col.name)}</code>${badgesHtml(col, colDiff)}${partTags(colId)}</td><td class="ty">${typeCellHtml(col, enums, colDiff)}</td><td class="m"><div class="col-m-wrap"><div class="col-m-text">${md(colMeaning)}${colNote ? `<span class="col-change-note">${md(colNote)}</span>` : ""}${relItems.length ? `<span class="rel">${relItems.join("")}</span>` : ""}</div>${commentBtn(colId, `${table.id}.${col.name}`)}</div></td></tr>`
	}

	const rows = table.columns.map((col) => renderColRow(col, false))
	for (const cd of tDiff?.columns ?? []) {
		if (cd.status === "removed" && cd.snapshot) rows.push(renderColRow(cd.snapshot, true))
	}

	const ruleItems = rules.map((r) => {
		const cd = conDiffMap.get(r.name)
		const conId = `${table.id}:constraint:${r.name}`
		const explanation = note?.constraints?.[r.name] ?? ""
		const prevSql = cd?.previousSql ? `<span class="was">was: ${esc(cd.previousSql)}</span>` : ""
		return `<li${cd ? ` data-diff="${cd.status}"` : ""} data-comment-target="${esc(conId)}" data-comment-kind="constraint" data-comment-label="${esc(table.id)} · ${esc(r.name)}" data-comment-meta="${esc(r.kind)}"><div class="rule-head"><span class="rule-text">${explanation ? md(explanation) : `<code>${esc(r.name)}</code>`}${partTags(conId)}</span>${commentBtn(conId, `${table.id} constraint ${r.name}`)}</div><code class="rule-sql" title="${esc(r.name)}">${esc(r.sql.length > 160 ? `${r.sql.slice(0, 157)}…` : r.sql)}</code>${prevSql}</li>`
	})
	for (const rc of removedConstraints) {
		const conId = `${table.id}:constraint:${rc.name}`
		ruleItems.push(
			`<li data-diff="removed" data-comment-target="${esc(conId)}" data-comment-kind="constraint" data-comment-label="${esc(table.id)} · ${esc(rc.name)}" data-comment-meta="removed"><div class="rule-head"><span class="rule-text">Removed constraint <code>${esc(rc.name)}</code>${partTags(conId)}</span>${commentBtn(conId, `${table.id} constraint ${rc.name}`)}</div><code class="rule-sql">${esc(rc.sql)}</code></li>`
		)
	}

	const children = (node.children ?? []).map((child) => renderTableBlock(ctx, child, table))
	const hasChangedDescendant = (node.children ?? []).some((c) => nodeHasChanges(c, tableSourcesMap))
	const facet = table.facet ?? ""
	const facetHtml = facet
		? `<span class="cls" style="--facet-hue:${facetHues.get(facet) ?? 220}">${esc(facetLabels.get(facet) ?? facet)}</span>`
		: ""
	const diffBadge =
		tDiff && tDiff.status !== "unchanged"
			? `<span class="b-diff b-diff-${tDiff.status}">${tDiff.status === "renamed" ? `renamed from ${esc(tDiff.previousId ?? "")}` : tDiff.status}</span>`
			: ""
	const topProposalSev = tProposals.length
		? [...tProposals].sort((a, b) => (SEV_RANK[a.source.severity ?? "info"] ?? 9) - (SEV_RANK[b.source.severity ?? "info"] ?? 9))[0].source.severity ?? "info"
		: ""
	const propBadge = tProposals.length
		? `<span class="b-prop b-prop-${esc(topProposalSev)}">${tProposals.length} proposal${tProposals.length === 1 ? "" : "s"}</span>`
		: ""
	const propCalloutsHtml = tProposals.length
		? `<ul class="prop-callouts">${tProposals
				.map(
					({ source, item }) =>
						`<li data-severity="${esc(source.severity ?? "info")}" data-source-id="${esc(source.id)}"><a class="prop-ref" href="#prop-${esc(item.id)}">${esc(item.id)}</a><span class="prop-kind prop-kind-${esc(item.kind)}">${esc(item.kind)}</span><span class="prop-callout-text">${md(item.title)}</span>${item.migration ? `<span class="prop-mig prop-mig-${esc(item.migration)}">${esc(item.migration)}</span>` : ""}</li>`
				)
				.join("")}</ul>`
		: ""
	const tableMeta = [facet, diffStatus && diffStatus !== "unchanged" ? diffStatus : ""].filter(Boolean).join(" · ")
	const summaryText = note?.summary ?? (isRemoved ? "Removed in this change." : "")
	const changeAttrs = hasChanges
		? ` data-diff="${diffStatus}" data-has-changed-descendant="${hasChangedDescendant}" data-change-sources="${esc([...allSources].join(" "))}" data-own-sources="${esc([...ownSources].join(" "))}"${topProposalSev ? ` data-proposal-sev="${esc(topProposalSev)}"` : ""}`
		: ""

	return `<article class="tbl${parent ? " sidecar" : ""}" id="${esc(table.id)}"${facet ? ` data-facet="${esc(facet)}"` : ""}${changeAttrs} data-comment-target="${esc(table.id)}" data-comment-kind="table" data-comment-label="${esc(table.id)}" data-comment-meta="${esc(tableMeta)}">
<div class="tbl-body">
<header class="tbl-head">
<div class="tbl-title"><h4><code>${esc(table.schema)}.<b>${esc(table.name)}</b></code></h4>${facetHtml}${parent ? `<span class="rel-label">${esc(inferRelationLabel(table, parent, node.relationLabel))}</span>` : ""}${diffBadge}${sourceTags}${propBadge}<span class="tbl-actions">${commentBtn(table.id, table.id)}<a class="anchor" href="#${esc(table.id)}" aria-label="Link to ${esc(table.id)}">#</a></span></div>
<p class="summary">${md(summaryText)}</p>
${note?.changeNote ? `<p class="change-note">${md(note.changeNote)}</p>` : ""}
${propCalloutsHtml}
${inbound.length ? `<details class="backrefs"><summary>Referenced by (${inbound.length})</summary><div class="chips">${inbound.map((id) => `<a class="chip"${outside(tableHref(ctx, id))} href="${esc(tableHref(ctx, id))}">${esc(id)}</a>`).join("")}</div></details>` : ""}
</header>
<div class="fields-wrap"><table class="fields">
<thead><tr><th>Field</th><th>Type &amp; bounds</th><th>Meaning &amp; relation</th></tr></thead>
<tbody>
${rows.join("\n")}
</tbody></table></div>
${ruleItems.length ? `<ul class="rules">${ruleItems.join("\n")}</ul>` : ""}
</div>
${children.length ? `<div class="sidecars">${children.join("\n")}</div>` : ""}
</article>`
}

function renderOutlineNodes(ctx, nodes, depth = 0) {
	const { tableMap, diffTableMap, tableSourcesMap, hasChanges, hasFacets, facetHues } = ctx
	const diffChar = { added: "+", modified: "~", renamed: "↻", removed: "−", proposed: "•" }
	return nodes
		.map((node) => {
			const t = tableMap.get(node.table)
			if (!t) return ""
			const tDiff = diffTableMap?.get(t.id)
			const ownSrcs = tableSourcesMap?.get(t.id) ?? new Set()
			const allSrcs = nodeSourceIds(node, tableSourcesMap)
			const diffStatus = hasChanges ? (tDiff?.status ?? (ownSrcs.size ? "proposed" : "unchanged")) : ""
			const hasChg = hasChanges ? allSrcs.size > 0 : true
			const facet = t.facet ?? ""
			const dot =
				hasFacets && facet
					? `<span class="dot" style="--facet-hue:${facetHues.get(facet) ?? 220}"></span>`
					: ""
			const mark =
				diffStatus && diffStatus !== "unchanged"
					? `<span class="out-diff out-diff-${diffStatus}">${diffChar[diffStatus]}</span>`
					: ""
			return `<li${hasChanges ? ` data-has-changes="${hasChg}" data-change-sources="${esc([...allSrcs].join(" "))}"` : ""}><a href="#${esc(t.id)}"${facet ? ` data-facet="${esc(facet)}"` : ""}${diffStatus ? ` data-diff="${diffStatus}"` : ""}${hasChanges ? ` data-change-sources="${esc([...ownSrcs].join(" "))}"` : ""} style="--depth:${depth}" title="${esc(t.id)}">${dot}<span class="out-name">${esc(t.name)}</span>${mark}<span class="out-cmt-dot" aria-hidden="true"></span></a>${node.children ? `<ul>${renderOutlineNodes(ctx, node.children, depth + 1)}</ul>` : ""}</li>`
		})
		.join("")
}

/** The site's title, opening the list of views. app.js points each link at the page and table being read. */
function renderViewSwitch({ id, title, siteTitle, menu }) {
	const link = (v) => {
		const attrs = v.id
			? ` data-view-id="${esc(v.id)}" data-view-kind="${v.kind}" data-view-title="${esc(v.title)}" data-view-pages="${esc(v.pages.join(" "))}"${v.id === id ? ' aria-current="true"' : ""}`
			: ""
		return `<a href="${esc(v.href)}"${attrs}><span class="view-name">${esc(v.title)}${v.subtitle ? `<small>${esc(v.subtitle)}</small>` : ""}</span>${v.open ? `<span class="nav-count" title="${v.open} open decision${v.open === 1 ? "" : "s"}">${v.open} open</span>` : ""}<span class="view-status" data-status="${esc(v.status)}">${esc(v.status)}</span></a>`
	}
	const isArchive = (v) => v.kind !== "all" && v.status === "merged"
	const group = (label, items) => (items.length ? `${label ? `<p class="out-group">${label}</p>` : ""}${items.map(link).join("\n")}` : "")
	return `<button type="button" class="view-switch" id="view-switch" popovertarget="view-menu" aria-label="Switch view: ${esc(title)}" title="Switch view">${ICON_VIEWS}<span class="view-switch-text"><small>${esc(siteTitle)}</small><span class="brand-title">${esc(title)}</span></span>${ICON_CHEVRONS}</button>
<nav class="view-menu" id="view-menu" popover aria-label="Views">
${group("", menu.filter((v) => v.kind === "all"))}
${group("Topics", menu.filter((v) => v.kind === "topic" && !isArchive(v)))}
${group("Archive", menu.filter(isArchive))}
</nav>`
}

function renderSidebar(ctx, activePage, middleHtml, pageControls = "") {
	const { editorial, schema, changeSources, hasChanges, hasLifecycles, decisions, examples, facetHues, view } = ctx
	const openDecisions = decisions?.items.filter((d) => d.status === "open").length
	const brandLogo = editorial._logoSvgInline
		? `<span class="brand-logo" aria-hidden="true">${editorial._logoSvgInline}</span>`
		: `<span class="brand-mark" aria-hidden="true">${ICON_BRAND}</span>`
	const pageNav = hasLifecycles || decisions || examples || editorial.extraPages.length
		? `<nav class="side-pages" aria-label="Pages">
<a href="./index.html" title="Schema"${activePage === "schema" ? ' aria-current="page"' : ""}>${ICON_SCHEMA}<span>Schema</span></a>
${hasLifecycles ? `<a href="./lifecycles.html" title="Lifecycles"${activePage === "lifecycles" ? ' aria-current="page"' : ""}>${ICON_LIFECYCLES}<span>Lifecycles</span></a>` : ""}
${decisions ? `<a href="./decisions.html" title="Decisions"${activePage === "decisions" ? ' aria-current="page"' : ""}>${ICON_DECISIONS}<span>Decisions</span>${openDecisions ? `<span class="nav-count" title="${openDecisions} open">${openDecisions}</span>` : ""}</a>` : ""}
${examples ? `<a href="./examples.html" title="Examples"${activePage === "examples" ? ' aria-current="page"' : ""}>${ICON_EXAMPLES}<span>Examples</span></a>` : ""}
${editorial.extraPages.map((p) => `<a href="${esc(p.href)}" title="${esc(p.title)}">${p.iconSvg}<span>${esc(p.title)}</span></a>`).join("\n")}
</nav>`
		: ""

	const diffToggle = hasChanges
		? `<div class="seg" id="diff-seg" role="radiogroup" aria-label="Change view">
<button type="button" role="radio" aria-checked="true" data-diff-toggle="changed">Changed</button>
<button type="button" role="radio" aria-checked="false" data-diff-toggle="all">All</button>
</div>`
		: ""

	const sourceFilter =
		changeSources.length > 1
			? `<div class="source-chips" id="source-seg" role="radiogroup" aria-label="Filter by change source">
<button type="button" role="radio" aria-checked="true" data-source-filter="all">All sources</button>${changeSources
					.map(
						(s) =>
							`<button type="button" role="radio" aria-checked="false" data-source-filter="${esc(s.id)}" data-source-tone="${esc(s.tone)}">${esc(s.shortLabel)}</button>`
					)
					.join("")}
</div>`
			: ""

	const facetFilter =
		schema.facets && schema.facets.length > 0
			? `<div class="seg" id="facet-seg" role="radiogroup" aria-label="Filter by category">
<button type="button" role="radio" aria-checked="true" data-filter="all">All</button>${schema.facets
					.map(
						(f) =>
							`<button type="button" role="radio" aria-checked="false" data-filter="${esc(f.id)}"><span class="dot" style="--facet-hue:${facetHues.get(f.id) ?? 220}"></span>${esc(f.label)}</button>`
					)
					.join("")}
</div>`
			: ""

	const controls =
		activePage === "schema"
			? `<div class="side-controls">
<label class="search">${ICON_SEARCH}<input id="search" type="search" placeholder="Search tables, columns, enums" autocomplete="off" spellcheck="false" aria-controls="results"><kbd>/</kbd></label>
${diffToggle}
${sourceFilter}
${facetFilter}
<p class="live-count" id="live-count" aria-live="polite"></p>${view?.hidden ? `\n<p class="hidden-tables">${view.hidden} other table${view.hidden === 1 ? "" : "s"} hidden · <a id="show-in-all" href="${view.allHref}">Show in All</a></p>` : ""}
</div>`
			: pageControls

	return `<button class="side-toggle" id="side-toggle" type="button" aria-controls="sidebar" aria-expanded="false" aria-label="Toggle navigation">${ICON_SIDEBAR}</button>
<div class="side-backdrop" id="side-backdrop"></div>
<aside class="sidebar" id="sidebar" aria-label="Navigation">
<div class="side-brand">
<div class="side-brand-full">${brandLogo}${view ? renderViewSwitch(view) : `<span class="brand-title" title="${esc(editorial.title)}">${esc(editorial.title)}</span>`}${hasChanges && !view ? `<span class="diff-pill">${changeSources.length > 1 ? `${changeSources.length} sources` : "Diff"}</span>` : ""}<button type="button" class="side-collapse-btn" id="side-collapse" aria-label="Collapse sidebar" title="Collapse sidebar (⌘B)">${ICON_COLLAPSE}</button></div>
<button type="button" class="side-expand-btn" id="side-expand" aria-label="Expand sidebar" title="Expand sidebar (⌘B)"><span class="brand-rest">${brandLogo}</span><span class="brand-hover">${ICON_EXPAND}</span></button>
</div>
${pageNav}
${controls}
${middleHtml}
<div class="side-foot">
<button type="button" class="foot-btn" id="comments-btn" aria-expanded="false" aria-controls="comments-drawer">${ICON_COMMENT}<span>Comments</span><span class="cmt-count" id="comments-count">0</span></button>
<button type="button" class="foot-btn icon-only" id="theme" aria-label="Toggle light or dark theme" title="Toggle theme">${ICON_SUN}${ICON_MOON}</button>
</div>
<div class="side-resize" id="side-resize" role="separator" aria-orientation="vertical" aria-label="Resize sidebar" title="Drag to resize · Double-click to reset"></div>
</aside>`
}

function renderDiffSummary(ctx, diff, multiSource = false, source = { id: "diff", title: "Schema changes" }) {
	if (!diff) return ""
	const counts = { added: 0, modified: 0, renamed: 0, removed: 0 }
	for (const t of diff.tables) counts[t.status]++
	const statParts = [
		counts.added ? `<span class="dc-add">+${counts.added} added</span>` : "",
		counts.modified ? `<span class="dc-mod">~${counts.modified} modified</span>` : "",
		counts.renamed ? `<span class="dc-ren">↻${counts.renamed} renamed</span>` : "",
		counts.removed ? `<span class="dc-rem">−${counts.removed} removed</span>` : "",
		diff.enums.length ? `<span>${diff.enums.length} enum${diff.enums.length === 1 ? "" : "s"} changed</span>` : ""
	].filter(Boolean)

	const diffChar = { added: "+", modified: "~", renamed: "↻", removed: "−" }
	const jumps = diff.tables
		.map((t) => {
			const href = tableHref(ctx, t.id)
			const tag = href ? "a" : "span"
			return `<${tag} class="diff-jump diff-jump-${t.status}"${href ? ` href="${esc(href)}"` : ""}><span class="out-diff out-diff-${t.status}">${diffChar[t.status]}</span>${esc(t.id)}</${tag}>`
		})
		.join("")

	const filterBtn = multiSource
		? `<button type="button" class="card-filter-btn" data-card-filter="${esc(source.id)}" aria-pressed="false">Focus</button>`
		: ""

	return `<section class="diff-summary" id="source-${esc(source.id)}" data-source-id="${esc(source.id)}" aria-label="${esc(source.title)}">
<div class="diff-summary-head"><h2>${esc(source.title)}</h2><span class="diff-refs">${esc(diff.baseLabel)} → ${esc(diff.nextLabel)}</span>${filterBtn}</div>
${diff.summary ? `<p class="diff-prose">${md(diff.summary)}</p>` : ""}
<p class="diff-counts">${statParts.length ? statParts.join("") : "<span>No structural changes</span>"}</p>
${jumps ? `<div class="diff-jumps">${jumps}</div>` : ""}
</section>`
}

function renderProposalCard(ctx, src, multiSource = false, totalProposalCards = 1) {
	const { tableMap } = ctx
	const sev = src.severity ?? "info"
	const affectedTables = new Set()
	const heavyCount = src.items.filter((it) => it.migration === "heavy").length
	for (const it of src.items) {
		for (const t of it.tables ?? []) affectedTables.add(t)
	}
	const stats = [
		`<span class="pc-count pc-sev-${esc(sev)}">${src.items.length} proposal${src.items.length === 1 ? "" : "s"}</span>`,
		affectedTables.size ? `<span>${affectedTables.size} table${affectedTables.size === 1 ? "" : "s"}</span>` : "",
		heavyCount ? `<span class="pc-heavy">${heavyCount} heavy migration${heavyCount === 1 ? "" : "s"}</span>` : ""
	].filter(Boolean)

	const filterBtn = multiSource
		? `<button type="button" class="card-filter-btn" data-card-filter="${esc(src.id)}" aria-pressed="false">Focus</button>`
		: ""

	const itemsHtml = src.items
		.map((it) => {
			const propTarget = `proposal:${it.id}`
			const meta = [sev, it.kind, it.migration ? `${it.migration} migration` : "", it.consensus].filter(Boolean).join(" · ")
			const tableJumps = [
				...(it.tables ?? []).map((tid) =>
					tableMap.has(tid)
						? `<a class="diff-jump prop-jump" href="#${esc(tid)}">${esc(tid)}</a>`
						: `<span class="diff-jump prop-jump">${esc(tid)}</span>`
				),
				...(it.newTables ?? []).map((tid) => `<span class="diff-jump prop-jump-new">+ ${esc(tid)} (new)</span>`),
				...(it.enums ?? []).map((eid) => `<span class="diff-jump prop-jump-enum">enum ${esc(eid)}</span>`)
			].join("")

			const bodyParts = [
				it.evidence ? `<p><strong>Evidence:</strong> ${linkTablesInText(md(it.evidence), ctx, "")}</p>` : "",
				`<p><strong>Proposal:</strong> ${linkTablesInText(md(it.proposal), ctx, "")}</p>`,
				it.whyNow ? `<p><strong>Why now:</strong> ${linkTablesInText(md(it.whyNow), ctx, "")}</p>` : "",
				it.alternatives ? `<p><strong>Alternatives rejected:</strong> ${linkTablesInText(md(it.alternatives), ctx, "")}</p>` : ""
			].filter(Boolean)

			return `<div class="prop-item" id="prop-${esc(it.id)}" data-severity="${esc(sev)}" data-comment-target="${esc(propTarget)}" data-comment-kind="proposal" data-comment-label="${esc(it.id)}: ${esc(it.title)}" data-comment-meta="${esc(meta)}">
<div class="prop-row">
<details class="prop-details">
<summary class="prop-summary"><span class="prop-id">${esc(it.id)}</span><span class="prop-title">${md(it.title)}</span><span class="prop-badges"><span class="prop-kind prop-kind-${esc(it.kind)}">${esc(it.kind)}</span>${it.migration ? `<span class="prop-mig prop-mig-${esc(it.migration)}">${esc(it.migration)}</span>` : ""}${it.consensus ? `<span class="prop-cons">${esc(it.consensus)}</span>` : ""}</span></summary>
${tableJumps ? `<div class="diff-jumps prop-tables">${tableJumps}</div>` : ""}
<div class="prop-body">${bodyParts.join("\n")}</div>
</details>
<span class="prop-actions">${commentBtn(propTarget, `${it.id}: ${it.title}`)}</span>
</div>
</div>`
		})
		.join("\n")

	const openByDefault = totalProposalCards === 1 || sev === "critical" || src.items.length <= 5
	const listSection = itemsHtml
		? `<details class="prop-card-details"${openByDefault ? " open" : ""}>
<summary class="prop-card-toggle"><span class="prop-card-toggle-open">Hide ${src.items.length} proposal${src.items.length === 1 ? "" : "s"}</span><span class="prop-card-toggle-closed">Show ${src.items.length} proposal${src.items.length === 1 ? "" : "s"}</span></summary>
<div class="prop-list">${itemsHtml}</div>
</details>`
		: ""

	return `<section class="diff-summary prop-card" id="source-${esc(src.id)}" data-source-id="${esc(src.id)}" data-severity="${esc(sev)}" aria-label="${esc(src.title)}">
<div class="diff-summary-head"><h2>${esc(src.title)}</h2>${src.source ? `<span class="diff-refs">${esc(src.source)}</span>` : ""}${filterBtn}</div>
${src.summary ? `<p class="diff-prose">${linkTablesInText(md(src.summary), ctx, "")}</p>` : ""}
<p class="diff-counts">${stats.join("")}</p>
${listSection}
</section>`
}

const APPEARANCE_BOOT = `<script>(function(){
const t = localStorage.getItem("schema-doc:theme")
if (t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.classList.add("dark")
if (localStorage.getItem("schema-doc:sidebar-collapsed") === "1") document.documentElement.classList.add("side-collapsed")
const sw = Number(localStorage.getItem("schema-doc:sidebar-w"))
if (sw >= 200 && sw <= 420) document.documentElement.style.setProperty("--sidebar-w", sw + "px")
})()</script>`

function renderPageShell({ title, description, docId, docTitle, hasDiff, statusView, view, body }) {
	// Views share the assets one level up
	const assets = view ? ".." : "."
	const viewAttrs = view ? ` data-view="${esc(view.id)}" data-view-kind="${view.kind}"` : ""
	const diffAttrs = hasDiff ? ` data-has-diff="true" data-diff-view="changed"` : ""
	return `<!doctype html>
<html lang="en" data-doc-id="${esc(docId)}" data-doc-title="${esc(docTitle)}"${viewAttrs}${diffAttrs}${statusView ? ` data-status-view="${statusView}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(view ? `${title} · ${view.title}` : title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="preload" href="${assets}/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="icon" href="${FAVICON}">
${APPEARANCE_BOOT}
<link rel="stylesheet" href="${assets}/styles.css">
</head>
<body>
${body}
<script src="${assets}/app.js" defer></script>
</body>
</html>
`
}

function renderFlowSvg(flow) {
	const nodes =
		flow.nodes && flow.nodes.length
			? flow.nodes
			: flow.steps.map((s, i) => ({ label: s.title, steps: [i + 1] }))
	const BOX_H = nodes.some((n) => n.sub) ? 58 : 46
	const GAP = 34
	const CHAR = 7.6
	const widths = nodes.map((f) => Math.ceil(Math.max(116, f.label.length * CHAR + 30, (f.sub?.length ?? 0) * 6.5 + 30)))
	const max = 880
	const rows = [[]]
	let x = 0
	widths.forEach((w, i) => {
		if (x + w > max && rows.at(-1).length) {
			rows.push([])
			x = 0
		}
		rows.at(-1).push(i)
		x += w + GAP
	})
	const rowWidth = (r) => r.reduce((s, i) => s + widths[i], 0) + GAP * (r.length - 1)
	const width = Math.max(...rows.map(rowWidth)) + 4
	const height = rows.length * BOX_H + (rows.length - 1) * 30 + 4
	const pos = []
	rows.forEach((r, ri) => {
		let cx = 2
		for (const i of r) {
			pos[i] = { x: cx, y: 2 + ri * (BOX_H + 30), w: widths[i] }
			cx += widths[i] + GAP
		}
	})
	const edges = nodes.slice(1).map((_, i) => {
		const a = pos[i]
		const b = pos[i + 1]
		if (a.y === b.y) return `<path class="flow-edge" d="M${a.x + a.w},${a.y + BOX_H / 2} H${b.x - 3}" marker-end="url(#flow-arrow-${esc(flow.id)})"/>`
		const midY = a.y + BOX_H + 15
		return `<path class="flow-edge" d="M${a.x + a.w / 2},${a.y + BOX_H} V${midY} H${b.x + b.w / 2} V${b.y - 3}" marker-end="url(#flow-arrow-${esc(flow.id)})"/>`
	})
	const boxes = nodes.map((f, i) => {
		const p = pos[i]
		const first = f.steps[0]
		return `<a class="flow-box" href="#${esc(flow.id)}-step-${first}"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${BOX_H}" rx="8"/><text class="flow-num" x="${p.x + 12}" y="${p.y + 18}">${esc(f.steps.join(", "))}</text><text class="flow-label" x="${p.x + 12}" y="${p.y + 35}">${esc(f.label)}</text>${f.sub ? `<text class="flow-sub" x="${p.x + 12}" y="${p.y + 49}">${esc(f.sub)}</text>` : ""}</a>`
	})
	return `<svg class="flow" viewBox="0 0 ${Math.ceil(width)} ${height}" width="${Math.ceil(width)}" role="img" aria-label="${esc(flow.title)} flow">
<defs><marker id="flow-arrow-${esc(flow.id)}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="arrowhead"/></marker></defs>
${edges.join("")}
${boxes.join("\n")}
</svg>`
}

function linkTablesInText(html, ctx, page = "./index.html") {
	return html.replace(/<code>([A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*)<\/code>/g, (whole, id) => {
		const href = tableHref(ctx, id, page)
		return href ? `<a class="tlink"${outside(href)} href="${esc(href)}"><code>${esc(id)}</code></a>` : whole
	})
}

const TONE_STATUS = { good: "decided", bad: "blocked", wait: "open" }

/** Decisions or Examples: searchable cards, with a matching sidebar list. */
function renderCardPage(ctx, { page, title, intro, note, noun, groups, filter = "" }) {
	const toc = `<nav class="lc-toc card-toc" aria-label="${title}">
${groups
	.map(
		(g) => `<div data-card-group${g.status ? ` data-status="${g.status}"` : ""}>${g.title ? `<p class="out-group">${esc(g.title)}</p>` : ""}${g.cards
			.map((c) => `<a href="#${esc(c.anchor)}" data-card-link="${esc(c.anchor)}"><span class="status-dot ${c.status}"></span><span>${esc(c.title)}</span><span class="out-cmt-dot"></span></a>`)
			.join("\n")}</div>`
	)
	.join("\n")}
</nav>`
	const controls = `<div class="side-controls">
<label class="search">${ICON_SEARCH}<input id="search" type="search" placeholder="Search ${noun}" autocomplete="off" spellcheck="false"><kbd>/</kbd></label>
${filter}
<p class="live-count" id="live-count" aria-live="polite"></p>
</div>`
	const noteHtml = (n) =>
		n ? `<aside class="callout"><h3>${esc(n.title)}</h3><ul>${n.lines.map((l) => `<li>${linkTablesInText(md(l), ctx)}</li>`).join("")}</ul></aside>` : ""
	const body = groups
		.map(
			(g) => `<section class="card-group" data-card-group${g.status ? ` data-status="${g.status}"` : ""}>${g.title ? `<h2 class="card-group-title">${esc(g.title)}</h2>` : ""}${g.intro ? `<p class="lede">${linkTablesInText(md(g.intro), ctx)}</p>` : ""}${noteHtml(g.note)}
${g.cards
	.map(
		(c) => `<article class="rcard" id="${esc(c.anchor)}" data-comment-target="${esc(c.anchor)}" data-comment-kind="${esc(c.anchor.split(":")[0])}" data-comment-label="${esc(c.title)}">
${(c.aliases ?? []).map((id) => `<span class="rcard-alias" id="${esc(id)}"></span>`).join("")}<header class="rcard-head"><h3>${esc(c.title)}</h3><div class="rcard-actions">${commentBtn(c.anchor, c.title)}<span class="status-pill ${c.status}">${esc(c.pill)}</span></div></header>
${c.body}
</article>`
	)
	.join("\n")}
</section>`
		)
		.join("\n")
	return `<div class="layout">
${renderSidebar(ctx, page, toc, controls)}
<main class="lc-main" id="main" data-cards="${noun}">
<header class="lc-page-head"><h1>${title}</h1>${intro ? `<p class="lede">${linkTablesInText(md(intro), ctx)}</p>` : ""}</header>
${noteHtml(note)}
${body}
<p class="cards-empty" id="cards-empty" hidden>No ${noun} match.</p>
</main>
</div>`
}

const cardLinks = (label, links) =>
	links.length ? `<p class="rcard-links"><span class="trace-k">${label}</span>${links.map(([href, text]) => (href ? `<a href="${esc(href)}">${esc(text)}</a>` : `<span>${esc(text)}</span>`)).join("")}</p>` : ""
const tableLinks = (ctx, ids = []) => cardLinks("Tables", ids.map((id) => [tableHref(ctx, id, "./index.html"), id]))
/** In All, cards are grouped by the topic their ID starts with. */
const cardTopics = (ctx) => ctx.view?.cardTopics ?? [null]
const inTopic = (topic) => (item) => !topic || item.id.startsWith(`${topic.id}--`)

function renderDecisionsPage(ctx) {
	const { decisions, examples } = ctx
	const prose = (text) => linkTablesInText(md(text), ctx)
	const exampleTitles = new Map((examples?.items ?? []).map((e) => [e.id, e.title]))
	const card = (d) => {
		const open = d.status === "open"
		const options = d.options
			? `<div class="opt-grid">${d.options.map((o, i) => `<div class="opt-card"><strong>Option ${String.fromCharCode(65 + i)}</strong><h4>${esc(o.title)}</h4><p>${prose(o.detail)}</p></div>`).join("")}</div>`
			: ""
		const verdict = `<div class="rec-box"><strong>${open ? "Recommendation" : "Decision"}</strong><p>${prose((open ? d.recommendation : d.decision) ?? "")}</p></div>
<p><strong>Why</strong> · ${prose(d.why)}</p>`
		return {
			anchor: `decision:${d.id}`,
			aliases: d.aliases?.map((id) => `decision:${id}`),
			title: d.title,
			status: d.status,
			pill: open ? "Open" : "Decided",
			body: `${d.section ? `<p class="rcard-tag">${esc(d.section)}</p>` : ""}<p>${prose(d.summary)}</p>
${open ? options + verdict : verdict + (options ? `<details class="opt-past"><summary>Options considered</summary>${options}</details>` : "")}
${cardLinks("See", [...(d.examples ?? []).map((id) => [`./examples.html#example:${id}`, exampleTitles.get(id) ?? id]), ...(d.links ?? []).map((l) => [l.href, l.label])])}
${tableLinks(ctx, d.tables)}`
		}
	}
	const groups = [["open", "Open"], ["decided", "Decided"]]
		.flatMap(([status, title]) =>
			cardTopics(ctx).map((topic) => ({
				status,
				title: topic ? `${title} · ${topic.title}` : title,
				cards: decisions.items.filter((d) => d.status === status && inTopic(topic)(d)).map(card)
			}))
		)
		.filter((g) => g.cards.length)
	const count = (status) => decisions.items.filter((d) => d.status === status).length
	const view = count("open") ? "open" : "all"
	const filter = `<div class="seg" id="status-seg" role="radiogroup" aria-label="Filter by status">
${[["all", "All", decisions.items.length], ["open", "Open", count("open")], ["decided", "Decided", count("decided")]]
	.map(([id, label, n]) => `<button type="button" role="radio" aria-checked="${id === view}" data-status-filter="${id}">${label} <span class="seg-count">${n}</span></button>`)
	.join("\n")}
</div>`
	return { view, body: renderCardPage(ctx, { page: "decisions", title: "Decisions", intro: decisions.intro, noun: "decisions", groups, filter }) }
}

function renderExamplesPage(ctx) {
	const { decisions, examples } = ctx
	const prose = (text) => linkTablesInText(md(text), ctx)
	const decisionTitles = new Map((decisions?.items ?? []).map((d) => [d.id, d.title]))
	const grid = (head, rows, attrs = "", caption = "") =>
		`<div class="grid-wrap" tabindex="0"><table class="ex-grid"${attrs}>${caption}<thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
	const storedRows = ({ table, values }) => {
		const cols = [...new Set(values.flatMap(Object.keys))]
		const href = tableHref(ctx, table, "./index.html")
		const cell = (v) => (v === undefined ? "" : v === null ? "<em>null</em>" : esc(typeof v === "object" ? JSON.stringify(v) : v))
		return grid(cols, values.map((v) => cols.map((c) => cell(v[c]))), " data-rows", `<caption>${href ? `<a href="${esc(href)}">${esc(table)}</a>` : esc(table)}</caption>`)
	}
	const step = (s) =>
		`<li>${s.title ? `<h4>${esc(s.title)}</h4>` : ""}${s.code ? `<pre class="ex-code" tabindex="0"><code>${esc(s.code)}</code></pre>` : ""}${s.rows ? storedRows(s.rows) : ""}${
			s.list ? `<ul>${s.list.map((x) => `<li>${prose(x)}</li>`).join("")}</ul>` : ""
		}${s.grid ? grid(s.grid.head, s.grid.body.map((r) => r.map(prose))) : ""}${s.text ? `<p>${prose(s.text)}</p>` : ""}</li>`
	const card = (e) => {
		const list = e.steps.length > 1 ? "ol" : "ul"
		return {
			anchor: `example:${e.id}`,
			title: e.title,
			status: TONE_STATUS[e.tone],
			pill: e.result,
			body: `<p>${prose(e.summary)}</p>
<${list} class="ex-steps">${e.steps.map(step).join("\n")}</${list}>
${cardLinks("Decisions", (e.decisions ?? []).map((id) => [`./decisions.html#decision:${id}`, decisionTitles.get(id) ?? id]))}
${tableLinks(ctx, e.tables)}`
		}
	}
	const groups = cardTopics(ctx)
		.map((topic) => ({ title: topic?.title, intro: topic?.examples?.intro, note: topic?.examples?.note, cards: examples.items.filter(inTopic(topic)).map(card) }))
		.filter((g) => g.cards.length)
	return renderCardPage(ctx, { page: "examples", title: "Examples", intro: examples.intro, note: examples.note, noun: "examples", groups })
}

function normalizeProposalDocs(proposals) {
	if (!proposals) return []
	const docs = Array.isArray(proposals) ? proposals : [proposals]
	const out = []
	for (const doc of docs) {
		assertValid("proposals", doc, "proposals.json")
		out.push(...doc.sources)
	}
	return out
}

export function renderSite({ schema, editorial, diff = null, proposals = null, lifecycles = null, decisions = null, examples = null, editorialDir, lifecyclesDir, outDir, view = null }) {
	assertValid("schema", schema, "schema.json")
	assertValid("editorial", editorial, "editorial.json")
	if (diff) assertValid("diff", diff, "diff.json")
	const proposalSources = normalizeProposalDocs(proposals)
	if (lifecycles) assertValid("lifecycles", lifecycles, "lifecycles.json")
	if (decisions) assertValid("decisions", decisions, "decisions.json")
	if (examples) assertValid("examples", examples, "examples.json")
	for (const [data, file] of [[decisions, "decisions.html"], [examples, "examples.html"]]) {
		if (data && editorial.extraPages?.some((p) => p.href.replace(/^\.\//, "") === file)) {
			throw new Error(`${file} is generated; remove it from editorial.extraPages`)
		}
	}

	// Prepare combined table map (live tables + any removed tables from diff)
	const allTables = [...schema.tables]
	const tableMap = new Map(schema.tables.map((t) => [t.id, t]))
	const diffTableMap = diff ? new Map(diff.tables.map((t) => [t.id, t])) : null
	const tableSourcesMap = new Map()
	const tableProposalsMap = new Map()
	const addTableSource = (tid, srcId) => {
		if (!tableSourcesMap.has(tid)) tableSourcesMap.set(tid, new Set())
		tableSourcesMap.get(tid).add(srcId)
	}
	if (diff) {
		for (const td of diff.tables) for (const id of view?.sources?.tables.get(td.id)?.keys() ?? ["diff"]) addTableSource(td.id, id)
	}
	for (const src of proposalSources) {
		for (const item of src.items) {
			for (const tid of item.tables ?? []) {
				addTableSource(tid, src.id)
				if (!tableProposalsMap.has(tid)) tableProposalsMap.set(tid, [])
				tableProposalsMap.get(tid).push({ source: src, item })
			}
		}
	}
	const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "")
	const changeSources = [
		...(diff ? (view?.sources?.cards ?? [{ id: "diff", title: diff.nextLabel }]).map((s) => ({ id: s.id, label: s.title, shortLabel: s.title, tone: "diff" })) : []),
		...proposalSources.map((src) => ({
			id: src.id,
			label: src.title,
			shortLabel: src.shortLabel ?? (src.severity ? cap(src.severity) : src.title),
			tone: src.severity ?? "info"
		}))
	]
	const hasChanges = changeSources.length > 0
	const removedUnplaced = []

	// Clone chapters so we don't mutate caller data
	const chapters = editorial.chapters.map((ch) => ({
		...ch,
		groups: ch.groups.map((g) => ({ ...g, nodes: g.nodes }))
	}))
	const placedIds = new Set(chapters.flatMap((ch) => ch.groups.flatMap((g) => nodeTables(g.nodes))))

	if (diff) {
		for (const td of diff.tables) {
			if (td.status === "removed" && td.snapshot && !tableMap.has(td.id)) {
				tableMap.set(td.id, td.snapshot)
				allTables.push(td.snapshot)
				if (!placedIds.has(td.id)) removedUnplaced.push(td.id)
			}
		}
		if (removedUnplaced.length) {
			chapters.push({
				id: "removed-tables",
				title: "Removed tables",
				hue: 25,
				intro: `Tables present in \`${diff.baseLabel}\` and dropped in \`${diff.nextLabel}\`.`,
				autoDiagram: false,
				groups: [{ title: "Removed", nodes: removedUnplaced.map((table) => ({ table })) }]
			})
		}
	}

	const enums = new Map(schema.enums.map((e) => [e.id, e.values]))
	if (diff) {
		for (const ed of diff.enums) {
			if (ed.status === "removed" && ed.values && !enums.has(ed.id)) enums.set(ed.id, ed.values)
		}
	}

	const hasFacets = Boolean(schema.facets && schema.facets.length > 0)
	const facetHues = facetHueMap(schema)
	const facetLabels = new Map((schema.facets ?? []).map((f) => [f.id, f.label]))
	const edWithSvg = {
		...editorial,
		extraPages: (editorial.extraPages ?? []).map((page) => {
			const svg = page.iconSvg?.trim()
			if (svg?.startsWith("<svg")) return { ...page, iconSvg: svg }
			const relative = svg && !/^(?:[a-z][\w+.-]*:|[/\\<])/i.test(svg)
			return { ...page, iconSvg: relative ? readInlineSvg(editorialDir, svg) : ICON_PAGE_DEFAULT }
		}),
		_logoSvgInline: editorial.logoSvg ? readInlineSvg(editorialDir, editorial.logoSvg) : null
	}

	const ctx = {
		schema,
		view,
		editorial: edWithSvg,
		diff,
		changeSources,
		hasChanges,
		hasLifecycles: Boolean(lifecycles),
		decisions,
		examples,
		allTables,
		tableMap,
		notes: editorial.tables,
		enums,
		diffTableMap,
		tableSourcesMap,
		tableProposalsMap,
		hasFacets,
		facetHues,
		facetLabels
	}

	const chapterSources = new Map(
		chapters.map((ch) => {
			const s = new Set()
			for (const g of ch.groups) for (const n of g.nodes) nodeSourceIds(n, tableSourcesMap, s)
			return [ch.id, s]
		})
	)
	const chapterHasChanges = new Map(
		chapters.map((ch) => [ch.id, hasChanges ? chapterSources.get(ch.id).size > 0 : true])
	)

	// Render chapters
	const chaptersHtml = chapters.map((ch, i) => {
		const ids = ch.groups.flatMap((g) => nodeTables(g.nodes))
		const chHasChanges = chapterHasChanges.get(ch.id)
		const chSrcAttr = hasChanges
			? ` data-has-changes="${chHasChanges}" data-change-sources="${esc([...chapterSources.get(ch.id)].join(" "))}"`
			: ""
		const facetCounts = hasFacets
			? schema.facets
					.map((f) => ({ f, n: ids.filter((id) => tableMap.get(id)?.facet === f.id).length }))
					.filter(({ n }) => n > 0)
					.map(({ f, n }) => `<span class="count"><span class="dot" style="--facet-hue:${facetHues.get(f.id) ?? 220}"></span>${n} ${esc(f.label)}</span>`)
					.join("")
			: ""

		const customDiagram = ch.diagramSvg ? readInlineSvg(editorialDir, ch.diagramSvg) : null
		const wantAuto = ch.autoDiagram ?? !customDiagram
		const autoDiagram = wantAuto
			? renderChapterDiagram(ch, tableMap, editorial.tables, diffTableMap, tableSourcesMap, hasChanges, hasFacets, facetHues)
			: null
		const out = outwardRefs(ch, tableMap)
		const chAnchor = `ch-${ch.id}`

		return `<section class="chapter" id="${esc(chAnchor)}" style="--hue:${ch.hue}"${chSrcAttr} data-comment-target="${esc(chAnchor)}" data-comment-kind="chapter" data-comment-label="Chapter ${num(i)} · ${esc(ch.title)}">
<header class="ch-head">
<p class="ch-num">Chapter ${num(i)}</p>
<div class="ch-head-row"><h2>${esc(ch.title)}</h2>${commentBtn(chAnchor, ch.title)}</div>
<p class="ch-intro">${md(ch.intro)}</p>
<p class="counts">${facetCounts}<span class="count total">${ids.length} table${ids.length === 1 ? "" : "s"}</span></p>
</header>
${ch.callout ? `<aside class="callout"><h3>${esc(ch.callout.title)}</h3><ul>${ch.callout.lines.map((l) => `<li>${md(l)}</li>`).join("")}</ul></aside>` : ""}
${customDiagram ? `<figure class="diagram-wrap">${customDiagram}</figure>` : ""}
${autoDiagram ? `<figure class="diagram-wrap">${autoDiagram}<figcaption><span class="lg"><i class="lg-line"></i>foreign key</span><span class="lg"><i class="lg-line dashed"></i>logical link</span><span class="lg"><i class="lg-bracket"></i>nested sidecar</span></figcaption></figure>` : ""}
${out.length ? `<p class="outward"><span class="trace-k">References into other chapters</span>${out.map((o) => `<a class="chip" href="#${esc(o.target)}" title="from ${esc(o.from.map(shortName).join(", "))}">${esc(o.target)}</a>`).join("")}</p>` : ""}
${ch.groups
	.map((g, gi) => {
		const gSrcs = new Set()
		for (const n of g.nodes) nodeSourceIds(n, tableSourcesMap, gSrcs)
		const gHasChanges = hasChanges ? gSrcs.size > 0 : true
		const gAttr = hasChanges
			? ` data-has-changes="${gHasChanges}" data-change-sources="${esc([...gSrcs].join(" "))}"`
			: ""
		return `<div class="group" id="${esc(chAnchor)}-${gi + 1}"${gAttr}><h3 class="group-title">${esc(g.title)}</h3>
${g.nodes.map((node) => renderTableBlock(ctx, node, undefined)).join("\n")}
</div>`
	})
	.join("\n")}
</section>`
	})

	// Orientation
	const schemaCounts = schema.schemas
		.map((s) => ({ s, n: schema.tables.filter((t) => t.schema === s).length }))
		.filter(({ n }) => n > 0)
		.map(({ s, n }) => `<span class="count">${n} in <code>${esc(s)}</code></span>`)
		.join("")
	const colTotal = schema.tables.reduce((n, t) => n + t.columns.length, 0)
	const rawOverviewSvg = editorial.overview.svg ? readInlineSvg(editorialDir, editorial.overview.svg) : null
	const overviewSvg =
		rawOverviewSvg && hasChanges
			? rawOverviewSvg.replace(/<a\b([^>]*\b(?:xlink:)?href=["']#ch-([^"']+)["'][^>]*)>/g, (match, attrs, chId) => {
					if (!chapterHasChanges.has(chId) || /\bdata-has-changes=/.test(attrs)) return match
					const srcs = [...(chapterSources.get(chId) ?? [])].join(" ")
					return `<a${attrs} data-has-changes="${chapterHasChanges.get(chId)}" data-change-sources="${esc(srcs)}">`
				})
			: rawOverviewSvg
	const multiSource = changeSources.length > 1
	const cardsHtml = [
		...(view?.sources?.cards ?? [undefined]).map((s) => renderDiffSummary(ctx, s?.diff ?? diff, multiSource, s)),
		...proposalSources.map((src) => renderProposalCard(ctx, src, multiSource, proposalSources.length))
	]
		.filter(Boolean)
		.join("\n")
	const changeCardsBlock = cardsHtml ? `<div class="change-cards">\n${cardsHtml}\n</div>` : ""
	const rulesHtml = editorial.overview.rules?.length
		? `<div class="howto">
<h2>Conventions</h2>
<table class="howto-table"><tbody>
${editorial.overview.rules.map((r) => `<tr><th>${esc(r.term)}</th><td>${md(r.detail)}</td></tr>`).join("\n")}
</tbody></table>
<p class="legend"><span class="b b-pk">PK</span>primary key <span class="b b-uq">UQ</span>unique <span class="b b-null">NULL</span>nullable <span class="b b-gen">gen</span>generated <span class="b b-member">member</span>membership <span class="fk">→ table.col</span>foreign key <span class="ext-pill">⇢ name</span>logical or external</p>
</div>`
		: `<p class="legend"><span class="b b-pk">PK</span>primary key <span class="b b-uq">UQ</span>unique <span class="b b-null">NULL</span>nullable <span class="b b-gen">gen</span>generated <span class="fk">→ table.col</span>foreign key <span class="ext-pill">⇢ name</span>logical or external</p>`

	const orientationHtml = `<section class="orientation" id="orientation">
<div class="ori-head">
<p class="ch-num">${view ? esc(view.title) : "Overview"}</p>
<h1>${esc(editorial.title)}</h1>
${editorial.subtitle ? `<p class="ori-sub">${esc(editorial.subtitle)}</p>` : ""}
<p class="lede">${md(editorial.overview.lead)}</p>
<p class="counts"><span class="count total">${schema.tables.length} tables</span>${schemaCounts}<span class="count">${schema.enums.length} enums</span><span class="count">${colTotal} columns</span></p>
</div>
${changeCardsBlock}
${overviewSvg ? `<figure class="arch-wrap">${overviewSvg}</figure>` : ""}
${rulesHtml}
</section>`

	// Sidebar outline for index.html
	const outlineMiddle = `<div class="results" id="results" hidden></div>
<nav class="outline" id="outline" aria-label="Schema outline">
<a class="out-top" href="#orientation">Overview</a>
${chapters
	.map((ch, i) => {
		const chSrcs = chapterSources.get(ch.id) ?? new Set()
		const chHasChanges = chapterHasChanges.get(ch.id)
		const chAttr = hasChanges
			? ` data-has-changes="${chHasChanges}" data-change-sources="${esc([...chSrcs].join(" "))}"`
			: ""
		return `<details class="out-ch" style="--hue:${ch.hue}"${chAttr}><summary><a href="#ch-${esc(ch.id)}" title="${esc(ch.title)}"><span class="out-num">${num(i)}</span><span class="out-ch-title">${esc(ch.title)}</span></a></summary>
${ch.groups
	.map((g) => {
		const gSrcs = new Set()
		for (const n of g.nodes) nodeSourceIds(n, tableSourcesMap, gSrcs)
		const gHasChanges = hasChanges ? gSrcs.size > 0 : true
		const gAttr = hasChanges
			? ` data-has-changes="${gHasChanges}" data-change-sources="${esc([...gSrcs].join(" "))}"`
			: ""
		return `<p class="out-group"${gAttr}>${esc(g.title)}</p><ul>${renderOutlineNodes(ctx, g.nodes)}</ul>`
	})
	.join("")}
</details>`
	})
	.join("\n")}
</nav>`

	const enumPayload = Object.fromEntries(schema.enums.map((e) => [e.id, e.values]))
	const enumDiffPayload = diff ? Object.fromEntries(diff.enums.map((e) => [e.id, e])) : {}
	const footerText = editorial.footerNote ?? `Static schema documentation (${schema.tables.length} tables, ${colTotal} columns, ${schema.enums.length} enums).`

	const indexBody = `<div class="layout">
${renderSidebar(ctx, "schema", outlineMiddle)}
<main class="main" id="main">
${orientationHtml}
${chaptersHtml.join("\n")}
<footer class="foot">${md(footerText)}</footer>
</main>
</div>
<div class="popover" id="enum-pop" role="dialog" aria-modal="false" hidden></div>
<script type="application/json" id="enum-data">${JSON.stringify(enumPayload).replace(/</g, "\\u003c")}</script>
<script type="application/json" id="enum-diff-data">${JSON.stringify(enumDiffPayload).replace(/</g, "\\u003c")}</script>${view ? `\n<script type="application/json" id="view-aliases">${JSON.stringify(view.aliases).replace(/</g, "\\u003c")}</script>` : ""}`

	mkdirSync(outDir, { recursive: true })
	writeFileSync(
		join(outDir, "index.html"),
		renderPageShell({
			title: `${editorial.title} · Schema`,
			description: editorial.overview.lead,
			docId: editorial.docId,
			docTitle: editorial.title,
			hasDiff: hasChanges,
			view,
			body: indexBody
		})
	)

	// Optional lifecycles page
	if (lifecycles) {
		const pill = (id, verb) => {
			const t = tableMap.get(id)
			const facet = t?.facet
			const dot = hasFacets && facet ? `<span class="dot" style="--facet-hue:${facetHues.get(facet) ?? 220}"></span>` : ""
			return `<a class="tpill ${verb}" href="${esc(tableHref(ctx, id, "./index.html") ?? `./index.html#${id}`)}" title="${verb === "writes" ? "Writes" : "Reads"} ${esc(id)}">${dot}${esc(id)}</a>`
		}
		const flowsHtml = lifecycles.flows.map((flow, i) => {
			const svg = flow.diagramSvg ? readInlineSvg(lifecyclesDir, flow.diagramSvg) : renderFlowSvg(flow)
			return `<section class="lc" id="${esc(flow.id)}">
<header class="lc-head"><p class="ch-num">Lifecycle ${num(i)}</p><h2>${esc(flow.title)}</h2><p class="ch-intro">${linkTablesInText(md(flow.summary), ctx)}</p></header>
<figure class="flow-wrap">${svg}</figure>
<ol class="steps">
${flow.steps
	.map((s, si) => {
		const stepId = `${flow.id}-step-${si + 1}`
		return `<li class="step" id="${esc(stepId)}" data-comment-target="${esc(stepId)}" data-comment-kind="step" data-comment-label="${esc(flow.title)} · Step ${si + 1}: ${esc(s.title)}"><div class="step-num">${si + 1}</div><div class="step-body">
<div class="step-head"><h3>${esc(s.title)}${s.via ? ` <span class="via">${md(s.via)}</span>` : ""}</h3>${commentBtn(stepId, `${flow.title} step ${si + 1}`)}</div>
<p>${linkTablesInText(md(s.detail), ctx)}</p>
${(s.writes?.length || s.reads?.length) ? `<div class="trace">${s.writes?.length ? `<span class="trace-k">writes</span>${s.writes.map((id) => pill(id, "writes")).join("")}` : ""}${s.reads?.length ? `<span class="trace-k">reads</span>${s.reads.map((id) => pill(id, "reads")).join("")}` : ""}</div>` : ""}
</div></li>`
	})
	.join("\n")}
</ol>
</section>`
		})
		const calloutsHtml = (lifecycles.callouts ?? []).map(
			(c) => `<section class="lc derived" id="${esc(c.id)}"><aside class="callout"><h3>${esc(c.title)}</h3><ul>${c.items.map((it) => `<li>${it.label ? `<strong>${esc(it.label)}:</strong> ` : ""}${linkTablesInText(md(it.detail), ctx)}</li>`).join("")}</ul></aside></section>`
		)

		const lcToc = `<nav class="lc-toc" aria-label="Lifecycles">
${lifecycles.flows.map((f, i) => `<a href="#${esc(f.id)}"><span class="out-num">${num(i)}</span><span>${esc(f.title)}</span></a>`).join("\n")}
${(lifecycles.callouts ?? []).map((c) => `<a href="#${esc(c.id)}"><span class="out-num"></span><span>${esc(c.title)}</span></a>`).join("\n")}
</nav>`

		const lcBody = `<div class="layout">
${renderSidebar(ctx, "lifecycles", lcToc)}
<main class="lc-main">
<header class="lc-page-head"><h1>${esc(lifecycles.title ?? "Lifecycles")}</h1>${lifecycles.intro ? `<p class="lede">${md(lifecycles.intro)}</p>` : ""}</header>
${flowsHtml.join("\n")}
${calloutsHtml.join("\n")}
</main>
</div>`

		writeFileSync(
			join(outDir, "lifecycles.html"),
			renderPageShell({
				title: `${editorial.title} · Lifecycles`,
				description: lifecycles.intro ?? `End-to-end lifecycles for ${editorial.title}.`,
				docId: editorial.docId,
				docTitle: editorial.title,
				hasDiff: hasChanges,
				view,
				body: lcBody
			})
		)
	}

	const writeCardPage = (file, title, intro, body, statusView) =>
		writeFileSync(
			join(outDir, file),
			renderPageShell({
				title: `${editorial.title} · ${title}`,
				description: intro ?? `${title} for ${editorial.title}.`,
				docId: editorial.docId,
				docTitle: editorial.title,
				hasDiff: false,
				statusView,
				view,
				body
			})
		)
	if (decisions) {
		const { view, body } = renderDecisionsPage(ctx)
		writeCardPage("decisions.html", "Decisions", decisions.intro, body, view)
	}
	if (examples) writeCardPage("examples.html", "Examples", examples.intro, renderExamplesPage(ctx))

	if (!view) copyAssets(outDir)
}

function copyAssets(outDir) {
	for (const asset of ["styles.css", "app.js", "inter-latin-wght-normal.woff2"]) {
		copyFileSync(join(ASSETS_DIR, asset), join(outDir, asset))
	}
}

/** One folder per view, sharing the assets beside them. The root page opens the default view. */
export function renderViews({ title, views, defaultView }, outDir) {
	for (const { view, ...inputs } of views) renderSite({ ...inputs, view, outDir: join(outDir, view.id) })
	copyAssets(outDir)
	const home = `./${defaultView}/index.html`
	writeFileSync(
		join(outDir, "index.html"),
		`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<script>location.replace("${home}" + location.hash)</script>
<noscript><meta http-equiv="refresh" content="0; url=${home}"></noscript>
</head>
<body><a href="${home}">${esc(title)}</a></body>
</html>
`
	)
}

function parseArgs(argv) {
	const opts = { views: null, schema: null, editorial: null, diff: null, proposals: [], lifecycles: null, decisions: null, examples: null, out: null }
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (a === "--views") opts.views = argv[++i]
		else if (a === "--schema") opts.schema = argv[++i]
		else if (a === "--editorial") opts.editorial = argv[++i]
		else if (a === "--diff") opts.diff = argv[++i]
		else if (a === "--proposals") opts.proposals.push(argv[++i])
		else if (a === "--lifecycles") opts.lifecycles = argv[++i]
		else if (a === "--decisions") opts.decisions = argv[++i]
		else if (a === "--examples") opts.examples = argv[++i]
		else if (a === "--out") opts.out = argv[++i]
		else if (a === "-h" || a === "--help") {
			console.log(
				"Usage: node render.mjs --schema <schema.json> --editorial <editorial.json> [--diff <diff.json>] [--proposals <proposals.json> ...] [--lifecycles <lifecycles.json>] [--decisions <decisions.json>] [--examples <examples.json>] --out <site-dir>\n       node render.mjs --views <views.json> --out <site-dir>"
			)
			process.exit(0)
		} else {
			throw new Error(`Unknown argument: ${a}`)
		}
	}
	if (!opts.out || !(opts.views || (opts.schema && opts.editorial))) throw new Error("Required: --schema, --editorial, --out, or --views, --out")
	if (opts.views && (opts.schema || opts.editorial || opts.diff || opts.proposals.length || opts.lifecycles || opts.decisions || opts.examples)) throw new Error("--views reads every input from its manifest; pass only --views and --out")
	return opts
}

if (isMain(import.meta.url)) {
	const opts = parseArgs(process.argv.slice(2))
	if (opts.views) {
		const site = loadViews(opts.views)
		renderViews(site, resolve(opts.out))
		console.log(`[render] built ${opts.out} (${site.views.map((v) => v.view.id).join(" + ")}; opens on ${site.defaultView})`)
		process.exit(0)
	}
	const schema = JSON.parse(readFileSync(opts.schema, "utf8"))
	const editorial = JSON.parse(readFileSync(opts.editorial, "utf8"))
	const diff = opts.diff ? JSON.parse(readFileSync(opts.diff, "utf8")) : null
	const proposals = opts.proposals.length ? opts.proposals.map((p) => JSON.parse(readFileSync(p, "utf8"))) : null
	const lifecycles = opts.lifecycles ? JSON.parse(readFileSync(opts.lifecycles, "utf8")) : null
	const decisions = opts.decisions ? JSON.parse(readFileSync(opts.decisions, "utf8")) : null
	const examples = opts.examples ? JSON.parse(readFileSync(opts.examples, "utf8")) : null
	renderSite({
		schema,
		editorial,
		diff,
		proposals,
		lifecycles,
		decisions,
		examples,
		editorialDir: dirname(resolve(opts.editorial)),
		lifecyclesDir: opts.lifecycles ? dirname(resolve(opts.lifecycles)) : null,
		outDir: resolve(opts.out)
	})
	console.log(`[render] built ${opts.out} (${["index", lifecycles && "lifecycles", decisions && "decisions", examples && "examples"].filter(Boolean).map((p) => `${p}.html`).join(" + ")})`)
}
