import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { computeDiff } from "./diff.mjs"
import { assertValid } from "./validate.mjs"

const RESERVED = new Set(["current", "pending"])
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"))
/** Drop undefined keys, which validation would reject. */
const defined = (v) => JSON.parse(JSON.stringify(v))
const placedTables = (nodes) => nodes.flatMap((n) => [n.table, ...placedTables(n.children ?? [])])

/** Map each node's table through `keep`. Children of a dropped node move up to its level. */
function mapNodes(nodes, keep) {
	return nodes.flatMap((node) => {
		const table = keep(node.table)
		const children = mapNodes(node.children ?? [], keep)
		return table ? [{ ...node, table, children: children.length ? children : undefined }] : children
	})
}

function mapChapters(chapters, keep) {
	return chapters.flatMap((ch) => {
		const groups = ch.groups.map((g) => ({ ...g, nodes: mapNodes(g.nodes, keep) })).filter((g) => g.nodes.length)
		// A layout names groups by position, so it only holds while every group survives
		return groups.length ? [{ ...ch, groups, layout: groups.length === ch.groups.length ? ch.layout : undefined }] : []
	})
}

/** Follow every table and column through the chain, so one that was renamed keeps its prose, comments and links. */
function traceLines(layers) {
	const lines = []
	const at = []
	layers.forEach((layer, k) => {
		const here = new Map()
		const { tables = {}, columns = {} } = layer.renames
		const renamedAway = new Set(Object.values(tables))
		for (const t of layer.schema.tables) {
			let line = at[k - 1]?.get(tables[t.id] ?? (renamedAway.has(t.id) ? undefined : t.id))
			if (!line || line.ids[k]) lines.push((line = { ids: [], cols: [] }))
			line.ids[k] = t.id
			const was = columns[t.id] ?? {}
			const colRenamedAway = new Set(Object.values(was))
			const before = line.cols.filter((c) => c.names[k - 1])
			for (const { name } of t.columns) {
				const from = was[name] ?? (colRenamedAway.has(name) ? undefined : name)
				let col = before.find((c) => c.names[k - 1] === from && !c.names[k])
				if (!col) line.cols.push((col = { names: [] }))
				col.names[k] = name
			}
			here.set(t.id, line)
		}
		at.push(here)
	})
	return { lines, at }
}

/** Load views.json and resolve every view into the inputs `renderSite` and `verifySite` take. Throws on any bad reference. */
export function loadViews(manifestPath) {
	const dir = dirname(resolve(manifestPath))
	const manifest = readJson(manifestPath)
	assertValid("views", manifest, "views.json")
	const problems = []
	const file = (p) => (p ? resolve(dir, p) : null)
	const load = (p, name) => {
		if (!p) return null
		const data = readJson(file(p))
		if (name) assertValid(name, data, p)
		return data
	}
	const layers = manifest.layers.map((l) => ({
		...l,
		schema: load(l.schema, "schema"),
		renames: load(l.renames) ?? {},
		editorial: load(l.editorial),
		editorialDir: l.editorial ? dirname(file(l.editorial)) : dir,
		decisions: load(l.decisions, "decisions"),
		examples: load(l.examples, "examples"),
		lifecycles: load(l.lifecycles, "lifecycles"),
		proposals: l.proposals?.map((p) => load(p, "proposals")) ?? null,
		lifecyclesDir: l.lifecycles ? dirname(file(l.lifecycles)) : null
	}))
	const now = manifest.current ? layers.findIndex((l) => l.id === manifest.current) : 0
	const last = layers.length - 1
	if (now < 0) problems.push(`current names unknown layer ${manifest.current}`)
	const seenIds = new Set()
	layers.forEach((l, k) => {
		if (RESERVED.has(l.id)) problems.push(`layer ID ${l.id} is reserved for a view`)
		if (seenIds.has(l.id)) problems.push(`duplicate layer ID ${l.id}`)
		seenIds.add(l.id)
		if (k === 0 && l.status) problems.push(`${l.id} is the first layer, so it can't be a topic: a topic needs a layer before it`)
		if (l.status && !l.editorial?.chapters) problems.push(`topic ${l.id} needs an editorial with chapters`)
		if (!l.status && (l.decisions || l.examples || l.proposals)) problems.push(`${l.id} has decisions, examples or proposals but no status, so it has no view to show them in`)
		if (!l.status && k > 0 && l.lifecycles) problems.push(`${l.id} has lifecycles but no view; put them on the first layer or a topic`)
		const before = layers[k - 1]?.schema.tables ?? []
		const table = (list, id) => list.find((t) => t.id === id)
		for (const [to, from] of Object.entries(l.renames.tables ?? {})) {
			if (!table(l.schema.tables, to)) problems.push(`${l.id} renames to unknown table ${to}`)
			if (!table(before, from)) problems.push(`${l.id} renames from unknown table ${from}`)
		}
		for (const [id, cols] of Object.entries(l.renames.columns ?? {})) {
			const next = table(l.schema.tables, id)
			const prev = table(before, l.renames.tables?.[id] ?? id)
			for (const [to, from] of Object.entries(cols)) {
				if (!next?.columns.some((c) => c.name === to)) problems.push(`${l.id} renames to unknown column ${id}.${to}`)
				if (!prev?.columns.some((c) => c.name === from)) problems.push(`${l.id} renames from unknown column ${from} for ${id}`)
			}
		}
	})
	const shared = layers[0].editorial
	if (!shared?.chapters) problems.push(`the first layer, ${layers[0].id}, needs the shared editorial with chapters`)
	const stop = () => {
		if (problems.length) throw new Error(`${manifestPath} has ${problems.length} problem(s):\n  ${problems.join("\n  ")}`)
	}
	stop()

	const { lines, at } = traceLines(layers)
	/** A table at layer k, or one that layer k removed. */
	const lineAt = (k, id) => at[k].get(id) ?? (at[k - 1]?.get(id)?.ids[k] ? undefined : at[k - 1]?.get(id))
	const colAt = (line, k, name) => line.cols.find((c) => c.names[k] === name) ?? line.cols.find((c) => c.names[k - 1] === name && !c.names[k])
	const linesOf = Map.groupBy(lines.flatMap((line) => [...new Set(line.ids.filter(Boolean))].map((id) => ({ id, line }))), (e) => e.id)

	// Prose carries forward from layer to layer; change notes belong to the layer that wrote them
	const notes = []
	const changeNotes = layers.map(() => new Map())
	layers.forEach((layer, k) => {
		const map = new Map(notes[k - 1])
		notes.push(map)
		for (const [id, raw] of Object.entries(layer.editorial?.tables ?? {})) {
			const line = lineAt(k, id)
			if (!line) {
				problems.push(`${layer.id} editorial.tables has unknown table ${id}`)
				continue
			}
			const byCol = (values = {}) =>
				Object.entries(values).flatMap(([name, text]) => {
					const col = colAt(line, k, name)
					if (!col) problems.push(`${layer.id} editorial.tables[${id}] has unknown column ${name}`)
					return col ? [[col, text]] : []
				})
			const { columns, constraints, links, changeNote, columnChangeNotes, ...rest } = raw
			const prev = map.get(line)
			map.set(line, {
				...prev,
				...rest,
				columns: new Map([...(prev?.columns ?? []), ...byCol(columns)]),
				constraints: { ...prev?.constraints, ...constraints },
				links: links?.map((l) => ({ ...l, column: colAt(line, k, l.column), target: l.target && (lineAt(k, l.target) ?? l.target) })) ?? prev?.links
			})
			changeNotes[k].set(line, { table: changeNote, columns: new Map(byCol(columnChangeNotes)) })
		}
	})

	const steps = layers.map((layer, k) =>
		k ? computeDiff(layers[k - 1].schema, layer.schema, { renames: layer.renames, baseLabel: layers[k - 1].title, nextLabel: layer.title, summary: layer.summary }) : null
	)
	const topics = layers.flatMap((l, k) => (l.status ? [{ ...l, k, status: k <= now ? "merged" : l.status }] : []))
	const allView = now < last ? "pending" : "current"
	const inAll = (line) => line.ids[last] ?? line.ids[now]
	const openCount = (doc) => doc?.items.filter((d) => d.status === "open").length ?? 0
	const pagesOf = (editorial, has) => [
		"index.html",
		...["lifecycles", "decisions", "examples"].filter((p) => has[p]).map((p) => `${p}.html`),
		...(editorial.extraPages ?? []).map((p) => p.href.replace(/^\.\//, ""))
	]

	/** The view from layer i to layer j, limited to `placed` when it's a topic's. */
	function build({ id, kind, i, j, title, subtitle, status, open, editorial, chapters, placed, docs }) {
		const idHere = (line) => {
			const v = line.ids[j] ?? line.ids[i]
			return v && (!placed || placed.has(line)) ? v : undefined
		}
		const colHere = (line, col) => (line.ids[j] ? (col.names[j] ?? col.names[i]) : col.names[i])
		const mine = lines.filter(idHere)
		const mineIds = new Set(mine.map(idHere))
		const tables = {}
		for (const line of mine) {
			const note = notes[j].get(line)
			if (!note) {
				problems.push(`${id}: ${idHere(line)} has no prose in any layer`)
				continue
			}
			const joined = (pick) => {
				const found = layers.flatMap((l, k) => (k > i && k <= j && pick(changeNotes[k].get(line)) ? [[l.title, pick(changeNotes[k].get(line))]] : []))
				return found.length > 1 ? found.map(([from, text]) => `${from}: ${text}`).join("\n") : found[0]?.[1]
			}
			const cols = line.cols.filter((c) => colHere(line, c))
			const texts = (pick) => Object.fromEntries(cols.flatMap((c) => (pick(c) ? [[colHere(line, c), pick(c)]] : [])))
			const { columns, links, constraints, ...rest } = note
			const changeNote = joined((n) => n?.table)
			const columnChangeNotes = texts((c) => joined((n) => n?.columns.get(c)))
			const liveLinks = links?.filter((l) => l.column && colHere(line, l.column))
			tables[idHere(line)] = {
				...rest,
				columns: texts((c) => columns.get(c)),
				...(Object.keys(constraints).length ? { constraints } : {}),
				...(liveLinks?.length
					? { links: liveLinks.map(({ target, ...l }) => {
							const to = typeof target === "string" ? target : target && (target.ids[j] ?? target.ids[i] ?? inAll(target))
							return { ...l, column: colHere(line, l.column), ...(to ? { target: to } : {}) }
						}) }
					: {}),
				...(changeNote ? { changeNote } : {}),
				...(Object.keys(columnChangeNotes).length ? { columnChangeNotes } : {})
			}
		}

		// Old names of what this view shows, then tables only All shows
		const aliases = {}
		const elsewhere = new Map()
		for (const line of lines) {
			const here = idHere(line)
			for (const [k, old] of line.ids.entries()) {
				if (!old) continue
				if (here && old !== here && !mineIds.has(old)) aliases[old] = here
				if (!here && inAll(line) && !mineIds.has(old)) elsewhere.set(old, `../${allView}/index.html#${inAll(line)}`)
				if (here) for (const c of line.cols) {
					const name = c.names[k]
					if (name && colHere(line, c) && name !== colHere(line, c)) aliases[`${old}:${name}`] ??= `${here}:${colHere(line, c)}`
				}
			}
		}
		// Columns by table, for checking cards. All shows every topic's cards, so it knows every layer.
		const columnsOf = new Map()
		for (const k of kind === "all" ? layers.keys() : [i, j]) {
			for (const t of layers[k].schema.tables) columnsOf.set(t.id, new Set([...(columnsOf.get(t.id) ?? []), ...t.columns.map((c) => c.name)]))
		}

		let diff = null
		let sources = null
		if (i < j) {
			const renames = { tables: {}, columns: {} }
			for (const line of mine) {
				const [from, to] = [line.ids[i], line.ids[j]]
				if (!from || !to) continue
				if (from !== to) renames.tables[to] = from
				for (const c of line.cols) {
					if (c.names[i] && c.names[j] && c.names[i] !== c.names[j]) (renames.columns[to] ??= {})[c.names[j]] = c.names[i]
				}
			}
			diff = kind === "topic" ? steps[j] : computeDiff(layers[i].schema, layers[j].schema, { renames, baseLabel: layers[i].title, nextLabel: layers[j].title })
		}
		if (kind === "all" && diff) {
			const changed = new Set(diff.tables.map((t) => t.id))
			sources = { cards: [], tables: new Map(), parts: new Map() }
			const add = (map, key, layer, value) => map.set(key, (map.get(key) ?? new Map()).set(layer.id, value))
			for (let k = i + 1; k <= j; k++) {
				const layer = layers[k]
				const shown = []
				for (const td of steps[k].tables) {
					const line = lineAt(k, td.id)
					const here = idHere(line)
					shown.push({ ...td, id: here ?? td.id })
					if (!here || !changed.has(here)) continue
					add(sources.tables, here, layer, { title: layer.title, href: layer.status ? `../${layer.id}/index.html#${td.id}` : null })
					for (const cd of td.columns ?? []) {
						const col = colAt(line, k, cd.name)
						if (col && colHere(line, col)) add(sources.parts, `${here}:${colHere(line, col)}`, layer, layer.title)
					}
					for (const cd of td.constraints ?? []) add(sources.parts, `${here}:constraint:${cd.name}`, layer, layer.title)
				}
				sources.cards.push({ id: layer.id, title: layer.title, diff: { ...steps[k], tables: shown } })
			}
		}

		let schema = layers[j].schema
		if (placed) {
			const shown = schema.tables.filter((t) => mineIds.has(t.id))
			const enums = new Set([...shown.flatMap((t) => t.columns.map((c) => c.enum)), ...diff.enums.map((e) => e.id)])
			schema = { ...schema, tables: shown, enums: schema.enums.filter((e) => enums.has(e.id)) }
		}
		const { logoSvg, ...ed } = editorial
		const logo = logoSvg ? [logoSvg, layers[j].editorialDir] : shared.logoSvg ? [shared.logoSvg, layers[0].editorialDir] : null
		return {
			schema, diff, ...docs,
			editorial: { ...ed, docId: shared.docId, title: editorial.title ?? title, ...(logo ? { logoSvg: resolve(logo[1], logo[0]) } : {}), chapters: defined(chapters), tables },
			editorialDir: kind === "all" ? layers[0].editorialDir : layers[j].editorialDir,
			view: {
				id, kind, title, subtitle, status, open, siteTitle: shared.title,
				pages: pagesOf(ed, docs), aliases, elsewhere, columnsOf, sources,
				hidden: placed ? layers[j].schema.tables.length - schema.tables.length : 0,
				allHref: `../${allView}/index.html`,
				cardTopics: kind === "all" ? topics.map((t) => ({ id: t.id, title: t.title, examples: t.examples })) : null
			}
		}
	}

	/** Every topic's cards in one document. IDs gain the topic's, since two topics may both have a "refusals" example. */
	const allCards = (name, map) => {
		const items = topics.flatMap((t) => (t[name]?.items ?? []).map((item) => map(item, (id) => `${t.id}--${id}`, t)))
		return items.length ? defined({ items }) : null
	}
	const allDocs = {
		decisions: allCards("decisions", (d, own, t) => ({
			...d, id: own(d.id), aliases: d.aliases?.map(own), examples: d.examples?.map(own),
			links: d.links?.map((l) => ({ ...l, href: l.href.replace(/^\.\//, `../${t.id}/`) }))
		})),
		examples: allCards("examples", (e, own) => ({ ...e, id: own(e.id), decisions: e.decisions?.map(own) }))
	}

	for (const ch of shared.chapters) {
		for (const id of ch.groups.flatMap((g) => placedTables(g.nodes))) {
			if (!linesOf.has(id)) problems.push(`shared editorial chapter ${ch.id} places ${id}, which is in no layer`)
		}
	}
	const buildAll = (id, i, j, title, subtitle, status) => {
		const seen = new Set()
		const take = (tableId, only = () => true) => {
			for (const { line } of linesOf.get(tableId) ?? []) {
				const v = line.ids[j] ?? line.ids[i]
				if (!v || seen.has(v) || !only(line)) continue
				seen.add(v)
				return v
			}
		}
		const chapters = mapChapters(shared.chapters, (t) => take(t))
		// Tables the shared chapters don't place yet follow, grouped as the layer that added them groups them
		layers.forEach((layer, k) => {
			if (!k || k > j) return
			const added = (line) => line.ids.findIndex(Boolean) === k
			const own = layer.status ? mapChapters(layer.editorial.chapters, (t) => take(t, added)) : []
			const rest = [...at[k].keys()].flatMap((t) => take(t, added) ?? [])
			const groups = [...own.flatMap((c) => c.groups), ...(rest.length ? [{ title: "Tables", nodes: rest.map((table) => ({ table })) }] : [])]
			if (groups.length) chapters.push({ id: `new-in-${layer.id}`, title: `New in ${layer.title}`, hue: own[0]?.hue ?? 145, intro: `Tables ${layer.title} adds.`, groups })
		})
		const lifecycles = layers[0].lifecycles && structuredClone(layers[0].lifecycles)
		for (const step of lifecycles?.flows.flatMap((f) => f.steps) ?? []) {
			for (const verb of ["writes", "reads"]) {
				if (step[verb]) step[verb] = step[verb].map((t) => linesOf.get(t)?.map(({ line }) => line.ids[j] ?? line.ids[i]).find(Boolean) ?? t)
			}
		}
		return build({
			id, kind: "all", i, j, title, subtitle, status, editorial: shared, chapters,
			open: openCount(allDocs.decisions),
			docs: { ...allDocs, lifecycles, lifecyclesDir: layers[0].lifecyclesDir, proposals: null }
		})
	}

	const views = [buildAll("current", now, now, "All · current", layers[now].title, "live")]
	if (now < last) views.push(buildAll("pending", now, last, "All · pending", `${layers[now].title} → ${layers[last].title}`, "proposed"))
	for (const topic of topics) {
		const { k, editorial } = topic
		const placed = new Set()
		for (const ch of editorial.chapters) {
			for (const id of ch.groups.flatMap((g) => placedTables(g.nodes))) {
				const line = lineAt(k, id)
				if (line) placed.add(line)
				else problems.push(`topic ${topic.id} chapter ${ch.id} places unknown table ${id}`)
			}
		}
		// A change outside the topic's chapters still shows, so a review can't miss it
		const extra = steps[k].tables.filter((t) => !placed.has(lineAt(k, t.id)))
		for (const t of extra) placed.add(lineAt(k, t.id))
		const live = extra.filter((t) => t.status !== "removed")
		const chapters = [...editorial.chapters]
		if (live.length) {
			chapters.push({ id: "also-changed", title: "Also changed", hue: 60, intro: `Tables this topic changes that its chapters don't place.`, groups: [{ title: "Tables", nodes: live.map((t) => ({ table: t.id })) }] })
		}
		views.push(build({
			id: topic.id, kind: "topic", i: k - 1, j: k, title: topic.title, subtitle: editorial.title, status: topic.status, editorial, chapters, placed,
			open: openCount(topic.decisions),
			docs: { decisions: topic.decisions, examples: topic.examples, lifecycles: topic.lifecycles, lifecyclesDir: topic.lifecyclesDir, proposals: topic.proposals }
		}))
	}
	stop()
	const menu = [
		...views.map(({ view: { id, kind, title, subtitle, status, open, pages } }) => ({ id, kind, title, subtitle, status, open, pages, href: `../${id}/index.html` })),
		...(manifest.archive ?? []).map((a) => ({ ...a, status: "merged", href: a.href.replace(/^\.\//, "../") }))
	]
	for (const v of views) v.view.menu = menu
	return { title: shared.title, views, defaultView: allView, menu }
}
