import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import { isMain, validateData } from "./validate.mjs"

const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
const textOf = (html) => decode(html.replace(/<[^>]+>/g, "")).trim()

function flattenNodes(nodes, out = []) {
	for (const n of nodes) {
		out.push(n.table)
		flattenNodes(n.children ?? [], out)
	}
	return out
}

export function verifySite({ schema, editorial, diff = null, proposals = null, lifecycles = null, decisions = null, examples = null, siteDir }) {
	const failures = []
	const results = []
	const check = (name, problems) => {
		results.push(`${problems.length ? "FAIL" : "ok  "} ${name}${problems.length ? `: ${problems.length} problem(s)` : ""}`)
		failures.push(...problems.slice(0, 25).map((p) => `  ${name}: ${p}`))
	}
	const proposalDocs = !proposals ? [] : Array.isArray(proposals) ? proposals : [proposals]

	// 1. JSON Schema validation
	{
		const problems = [
			...validateData("schema", schema).map((e) => `schema.json ${e}`),
			...validateData("editorial", editorial).map((e) => `editorial.json ${e}`),
			...(diff ? validateData("diff", diff).map((e) => `diff.json ${e}`) : []),
			...proposalDocs.flatMap((doc, i) =>
				validateData("proposals", doc).map((e) => `proposals[${i}] ${e}`)
			),
			...(lifecycles ? validateData("lifecycles", lifecycles).map((e) => `lifecycles.json ${e}`) : []),
			...(decisions ? validateData("decisions", decisions).map((e) => `decisions.json ${e}`) : []),
			...(examples ? validateData("examples", examples).map((e) => `examples.json ${e}`) : [])
		]
		check("JSON Schema validation", problems)
	}

	const index = readFileSync(join(siteDir, "index.html"), "utf8")
	const extraHrefs = new Set(Array.isArray(editorial.extraPages) ? editorial.extraPages.map((p) => p?.href) : [])
	const pageNav = /<nav class="side-pages"[^>]*>[\s\S]*?<\/nav>/
	const cardPages = [
		["decisions.html", "decision", decisions],
		["examples.html", "example", examples]
	]
		.filter(([, , data]) => data)
		.map(([file, kind, data]) => ({ file, kind, items: data.items, html: readFileSync(join(siteDir, file), "utf8") }))
	const lcHtml = lifecycles ? readFileSync(join(siteDir, "lifecycles.html"), "utf8") : null

	// Extract each table article's own body (excluding nested sidecars)
	const articles = new Map()
	for (const m of index.matchAll(
		/<article class="tbl[^"]*" id="([^"]+)"[^>]*>\s*<div class="tbl-body">([\s\S]*?)<\/div>\s*(?:<div class="sidecars">|<\/article>)/g
	)) {
		articles.set(m[1], m[2])
	}

	const removedTables = new Map()
	const diffTableMap = new Map()
	if (diff) {
		for (const td of diff.tables) {
			diffTableMap.set(td.id, td)
			if (td.status === "removed" && td.snapshot) removedTables.set(td.id, td.snapshot)
		}
	}
	const liveTableIds = new Set(schema.tables.map((t) => t.id))
	const expectedTableIds = new Set([...liveTableIds, ...removedTables.keys()])

	// 2. 100% live (+ removed diff) tables and columns present with non-empty explanations
	{
		const problems = []
		let checkedCols = 0
		for (const t of schema.tables) {
			const body = articles.get(t.id)
			if (!body) {
				problems.push(`${t.id} missing from index.html`)
				continue
			}
			if (!body.includes(`<code>${t.schema}.<b>${t.name}</b></code>`)) {
				problems.push(`${t.id} heading lacks SQL name`)
			}
			const summary = body.match(/<p class="summary">([\s\S]*?)<\/p>/)?.[1]
			if (!summary || !textOf(summary) || /\bTODO\b/.test(summary)) problems.push(`${t.id} has empty or TODO summary`)

			const tDiff = diffTableMap.get(t.id)
			const removedCols = (tDiff?.columns ?? []).filter((c) => c.status === "removed" && c.snapshot)
			for (const c of t.columns) {
				const escId = `${t.id}:${c.name}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
				const row = body.match(new RegExp(`<tr id="${escId}" data-col="${c.name}"[^>]*>([\\s\\S]*?)</tr>`))?.[1]
				const meaning = row?.match(/<div class="col-m-text">([\s\S]*?)(?:<span class="(?:rel|col-change-note)">|<\/div>)/)?.[1]
				if (!row) problems.push(`${t.id}.${c.name} missing`)
				else if (!meaning || !textOf(meaning) || /\bTODO\b/.test(meaning)) problems.push(`${t.id}.${c.name} has empty or TODO explanation`)
				else checkedCols++
			}
			for (const rc of removedCols) {
				const escId = `${t.id}:${rc.name}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
				if (!new RegExp(`<tr id="${escId}"`).test(body)) problems.push(`removed column ${t.id}.${rc.name} missing`)
			}
			const rowCount = (body.match(/<tr id="/g) ?? []).length
			if (rowCount !== t.columns.length + removedCols.length) {
				problems.push(`${t.id} shows ${rowCount} columns, expected ${t.columns.length + removedCols.length}`)
			}
		}
		for (const [remId] of removedTables) {
			if (!articles.has(remId)) problems.push(`removed table ${remId} missing from index.html`)
		}
		for (const id of articles.keys()) {
			if (!expectedTableIds.has(id)) problems.push(`${id} in index.html is not in schema or diff`)
		}
		const allIds = [...index.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
		const dups = allIds.filter((id, i) => allIds.indexOf(id) !== i)
		if (dups.length) problems.push(`duplicate ids in index.html: ${[...new Set(dups)].slice(0, 8).join(", ")}`)
		check(`100% table & column coverage (${schema.tables.length} tables, ${checkedCols} columns)`, problems)
	}

	// 3. Zero unknown/stale table or column IDs in editorial.json or lifecycles.json
	{
		const problems = []
		const placed = editorial.chapters.flatMap((ch) => ch.groups.flatMap((g) => flattenNodes(g.nodes)))
		const placedSet = new Set(placed)
		if (placed.length !== placedSet.size) problems.push("editorial.json places one or more tables in multiple chapters/groups")
		for (const id of placed) {
			if (!expectedTableIds.has(id)) problems.push(`editorial chapter places unknown table ${id}`)
		}
		for (const id of liveTableIds) {
			if (!placedSet.has(id)) problems.push(`live table ${id} not placed in any editorial chapter`)
		}
		for (const [id, note] of Object.entries(editorial.tables)) {
			if (!expectedTableIds.has(id)) {
				problems.push(`editorial.tables has unknown table ${id}`)
				continue
			}
			const t = schema.tables.find((x) => x.id === id) ?? removedTables.get(id)
			const validCols = new Set(t.columns.map((c) => c.name))
			for (const cd of diffTableMap.get(id)?.columns ?? []) validCols.add(cd.name)
			for (const colName of Object.keys(note.columns)) {
				if (!validCols.has(colName)) problems.push(`editorial.tables[${id}] has unknown column ${colName}`)
			}
		}
		if (lifecycles) {
			for (const flow of lifecycles.flows) {
				for (const [si, step] of flow.steps.entries()) {
					for (const id of [...(step.writes ?? []), ...(step.reads ?? [])]) {
						if (!expectedTableIds.has(id)) problems.push(`lifecycles ${flow.id} step ${si + 1} references unknown table ${id}`)
					}
				}
			}
		}
		if (proposalDocs.length) {
			const liveEnumIds = new Set(schema.enums.map((e) => e.id))
			if (diff) for (const ed of diff.enums) liveEnumIds.add(ed.id)
			const seenSources = new Set(diff ? ["diff"] : [])
			const seenItems = new Set()
			for (const doc of proposalDocs) {
				for (const src of doc.sources ?? []) {
					if (seenSources.has(src.id)) problems.push(`duplicate proposal source id ${src.id}`)
					seenSources.add(src.id)
					for (const item of src.items ?? []) {
						if (seenItems.has(item.id)) problems.push(`duplicate proposal item id ${item.id}`)
						seenItems.add(item.id)
						for (const tid of item.tables ?? []) {
							if (!expectedTableIds.has(tid)) problems.push(`proposal ${item.id} references unknown table ${tid}`)
						}
						for (const eid of item.enums ?? []) {
							if (!liveEnumIds.has(eid)) problems.push(`proposal ${item.id} references unknown enum ${eid}`)
						}
					}
				}
			}
		}
		const decisionIds = new Set((decisions?.items ?? []).map((d) => d.id))
		const exampleIds = new Set((examples?.items ?? []).map((e) => e.id))
		for (const { kind, items } of cardPages) {
			const seen = new Set()
			for (const item of items) {
				for (const id of [item.id, ...(item.aliases ?? [])]) {
					if (seen.has(id)) problems.push(`duplicate ${kind} id ${id}`)
					seen.add(id)
				}
				for (const id of item.tables ?? []) {
					if (!expectedTableIds.has(id)) problems.push(`${kind} ${item.id} references unknown table ${id}`)
				}
			}
		}
		for (const d of decisions?.items ?? []) {
			if (d.status === "open" && !d.recommendation) problems.push(`open decision ${d.id} lacks a recommendation`)
			if (d.status === "decided" && !d.decision) problems.push(`decided decision ${d.id} lacks its decision`)
			for (const id of d.examples ?? []) if (!exampleIds.has(id)) problems.push(`decision ${d.id} references unknown example ${id}`)
		}
		for (const e of examples?.items ?? []) {
			for (const id of e.decisions ?? []) if (!decisionIds.has(id)) problems.push(`example ${e.id} references unknown decision ${id}`)
			for (const [si, { rows }] of e.steps.entries()) {
				if (!rows) continue
				const t = schema.tables.find((x) => x.id === rows.table) ?? removedTables.get(rows.table)
				if (!t) {
					problems.push(`example ${e.id} step ${si + 1} references unknown table ${rows.table}`)
					continue
				}
				const cols = new Set([...t.columns, ...(diffTableMap.get(t.id)?.columns ?? [])].map((c) => c.name))
				for (const col of new Set(rows.values.flatMap(Object.keys))) {
					if (!cols.has(col)) problems.push(`example ${e.id} step ${si + 1} has unknown column ${rows.table}.${col}`)
				}
			}
		}
		check("zero stale/unknown IDs in editorial, proposals, lifecycles, decisions, and examples", problems)
	}

	// 4. Every in-page link, FK link, SVG link, and lifecycle link resolves
	{
		const problems = []
		const nav = index.match(pageNav)?.[0] ?? ""
		const links = new Set([...nav.matchAll(/<a href="([^"]+)"/g)].map((m) => decode(m[1])))
		for (const href of extraHrefs) {
			if (!links.has(href)) problems.push(`index.html missing sidebar link ${href}`)
		}
		const ids = new Set([...index.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
		const hrefs = [...index.matchAll(/href="#([^"]*)"/g)].map((m) => decode(m[1]))
		for (const h of hrefs) {
			if (!ids.has(h)) problems.push(`broken index.html link #${h}`)
		}
		let fkCount = 0
		for (const t of schema.tables) {
			const body = articles.get(t.id) ?? ""
			for (const fk of t.foreignKeys) {
				if (!expectedTableIds.has(fk.target)) continue
				for (const col of fk.columns) {
					fkCount++
					const escId = `${t.id}:${col}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
					const row = body.match(new RegExp(`<tr id="${escId}"[\\s\\S]*?</tr>`))?.[0] ?? ""
					if (!row.includes(`href="#${fk.target}"`)) problems.push(`${t.id}.${col} lacks FK link to #${fk.target}`)
				}
			}
		}
		let lcLinks = 0
		if (lcHtml) {
			const lcIds = new Set([...lcHtml.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
			for (const m of lcHtml.matchAll(/href="#([^"]+)"/g)) {
				if (!lcIds.has(decode(m[1]))) problems.push(`broken lifecycles.html link #${m[1]}`)
			}
			for (const m of lcHtml.matchAll(/href="\.\/index\.html#([^"]+)"/g)) {
				lcLinks++
				if (!ids.has(decode(m[1]))) problems.push(`broken lifecycles.html → index.html#${m[1]}`)
			}
		}
		let cardCount = 0
		const pageIds = new Map([["index.html", ids]])
		for (const { file, html } of cardPages) {
			const own = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1]))
			const dups = own.filter((id, i) => own.indexOf(id) !== i)
			if (dups.length) problems.push(`duplicate ids in ${file}: ${[...new Set(dups)].join(", ")}`)
			pageIds.set(file, new Set(own))
		}
		for (const { file, kind, items, html } of cardPages) {
			for (const { id } of items) {
				if (html.includes(`<article class="rcard" id="${kind}:${id}"`)) cardCount++
				else problems.push(`${kind} ${id} missing from ${file}`)
			}
			for (const m of html.matchAll(/href="(?:\.\/([^"#]+))?#([^"]+)"/g)) {
				const target = pageIds.get(m[1] ?? file)
				if (target && !target.has(decode(m[2]))) problems.push(`broken ${file} link ${m[1] ?? ""}#${m[2]}`)
			}
		}
		check(`${hrefs.length} in-page links, ${fkCount} FK links${lcHtml ? `, ${lcLinks} lifecycle links` : ""}${cardPages.length ? `, ${cardCount} cards` : ""} resolve`, problems)
	}

	// 5. Every live enum appears in embedded enum popover payload with exact values
	{
		const problems = []
		const raw = index.match(/<script type="application\/json" id="enum-data">([\s\S]*?)<\/script>/)?.[1]
		const data = raw ? JSON.parse(raw) : {}
		for (const e of schema.enums) {
			const shown = data[e.id]
			if (!shown) problems.push(`${e.id} missing from #enum-data`)
			else if (JSON.stringify(shown) !== JSON.stringify(e.values)) problems.push(`${e.id} values differ`)
		}
		for (const id of Object.keys(data)) {
			if (!schema.enums.some((e) => e.id === id)) problems.push(`${id} in #enum-data is not a live enum`)
		}
		for (const t of schema.tables) {
			const body = articles.get(t.id) ?? ""
			for (const c of t.columns) {
				if (c.enum && !body.includes(`data-enum="${c.enum}"`)) {
					problems.push(`${t.id}.${c.name} lacks enum trigger for ${c.enum}`)
				}
			}
		}
		check(`all ${schema.enums.length} live enums present with exact values`, problems)
	}

	// 6. Doctype, SVG sanity, relative assets, site size < 10 MiB
	{
		const problems = []
		const files = readdirSync(siteDir)
		const pages = [["index.html", index], ...(lcHtml ? [["lifecycles.html", lcHtml]] : []), ...cardPages.map((p) => [p.file, p.html])]
		for (const [name, html] of pages) {
			if (!html.startsWith("<!doctype html>")) problems.push(`${name} does not start with <!doctype html>`)
			const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? []
			for (const svg of svgs) {
				if (/\b(?:NaN|undefined|Infinity)\b/.test(svg)) problems.push(`${name}: SVG contains NaN/undefined/Infinity`)
				if ((svg.match(/<g\b/g) ?? []).length !== (svg.match(/<\/g>/g) ?? []).length) problems.push(`${name}: unbalanced <g> in SVG`)
				if ((svg.match(/<a\b/g) ?? []).length !== (svg.match(/<\/a>/g) ?? []).length) problems.push(`${name}: unbalanced <a> in SVG`)
				if (!/viewBox="\s*-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s*"/.test(svg)) {
					problems.push(`${name}: SVG missing numeric viewBox`)
				}
			}
			// Projects can write custom pages after rendering. Check their nav links above, not their files.
			const assets = html.replace(pageNav, (nav) => nav.replace(/<a href="([^"]+)">/g, (tag, href) =>
				extraHrefs.has(decode(href)) ? "<a>" : tag
			))
			for (const m of assets.matchAll(/(?:href|src)="([^"#][^"]*)"/g)) {
				const ref = m[1]
				if (/^(https?:|data:|mailto:)/.test(ref)) {
					if (!ref.startsWith("data:")) problems.push(`${name}: external reference ${ref}`)
					continue
				}
				if (!ref.startsWith("./")) problems.push(`${name}: non-relative reference ${ref}`)
				const file = ref.slice(2).split("#")[0]
				if (!files.includes(file)) problems.push(`${name}: broken local reference ${ref}`)
			}
		}
		const css = readFileSync(join(siteDir, "styles.css"), "utf8")
		for (const m of css.matchAll(/url\("?([^")]+)"?\)/g)) {
			const ref = m[1]
			if (!ref.startsWith("data:") && !files.includes(ref.replace(/^\.\//, ""))) {
				problems.push(`styles.css: broken url(${ref})`)
			}
		}
		const bytes = files.reduce((s, f) => s + statSync(join(siteDir, f)).size, 0)
		if (bytes >= 10 * 1024 * 1024) problems.push(`site/ size ${bytes} bytes >= 10 MiB`)
		check(`doctype first, valid SVGs, relative assets, site ${(bytes / 1024).toFixed(0)} KiB < 10 MiB`, problems)
	}

	return { ok: failures.length === 0, results, failures }
}

function parseArgs(argv) {
	const opts = { schema: null, editorial: null, diff: null, proposals: [], lifecycles: null, decisions: null, examples: null, site: null }
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (a === "--schema") opts.schema = argv[++i]
		else if (a === "--editorial") opts.editorial = argv[++i]
		else if (a === "--diff") opts.diff = argv[++i]
		else if (a === "--proposals") opts.proposals.push(argv[++i])
		else if (a === "--lifecycles") opts.lifecycles = argv[++i]
		else if (a === "--decisions") opts.decisions = argv[++i]
		else if (a === "--examples") opts.examples = argv[++i]
		else if (a === "--site") opts.site = argv[++i]
		else if (a === "-h" || a === "--help") {
			console.log(
				"Usage: node verify.mjs --schema <schema.json> --editorial <editorial.json> [--diff <diff.json>] [--proposals <proposals.json> ...] [--lifecycles <lifecycles.json>] [--decisions <decisions.json>] [--examples <examples.json>] --site <site-dir>"
			)
			process.exit(0)
		} else {
			throw new Error(`Unknown argument: ${a}`)
		}
	}
	if (!opts.schema || !opts.editorial || !opts.site) throw new Error("Required: --schema, --editorial, --site")
	return opts
}

if (isMain(import.meta.url)) {
	const opts = parseArgs(process.argv.slice(2))
	const schema = JSON.parse(readFileSync(opts.schema, "utf8"))
	const editorial = JSON.parse(readFileSync(opts.editorial, "utf8"))
	const diff = opts.diff ? JSON.parse(readFileSync(opts.diff, "utf8")) : null
	const proposals = opts.proposals.length ? opts.proposals.map((p) => JSON.parse(readFileSync(p, "utf8"))) : null
	const lifecycles = opts.lifecycles ? JSON.parse(readFileSync(opts.lifecycles, "utf8")) : null
	const decisions = opts.decisions ? JSON.parse(readFileSync(opts.decisions, "utf8")) : null
	const examples = opts.examples ? JSON.parse(readFileSync(opts.examples, "utf8")) : null
	const { ok, results, failures } = verifySite({ schema, editorial, diff, proposals, lifecycles, decisions, examples, siteDir: resolve(opts.site) })
	console.log(results.join("\n"))
	if (!ok) {
		console.error(failures.join("\n"))
		process.exit(1)
	}
}
