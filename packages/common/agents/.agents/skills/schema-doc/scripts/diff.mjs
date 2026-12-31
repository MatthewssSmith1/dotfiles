import { readFileSync, writeFileSync } from "node:fs"
import { assertValid, isMain } from "./validate.mjs"

function fkSig(fk) {
	return `(${fk.columns.join(", ")}) → ${fk.target}(${fk.targetColumns.join(", ")})`
}

function sameArr(a = [], b = []) {
	return a.length === b.length && a.every((v, i) => v === b[i])
}

function diffColumns(baseTable, nextTable, colRenames = {}) {
	// colRenames: { [nextColName]: baseColName }
	const baseMap = new Map(baseTable.columns.map((c) => [c.name, c]))
	const nextMap = new Map(nextTable.columns.map((c) => [c.name, c]))
	const reverseRename = new Map(Object.entries(colRenames).map(([nextName, baseName]) => [baseName, nextName]))
	const diffs = []

	for (const nextCol of nextTable.columns) {
		const prevName = colRenames[nextCol.name]
		// A name freed by a rename belongs to a new column
		const baseCol = prevName ? baseMap.get(prevName) : reverseRename.has(nextCol.name) ? undefined : baseMap.get(nextCol.name)
		if (!baseCol) {
			diffs.push({ name: nextCol.name, status: "added" })
			continue
		}
		const changes = {}
		if (baseCol.type !== nextCol.type) changes.type = { from: baseCol.type, to: nextCol.type }
		if (Boolean(baseCol.notNull) !== Boolean(nextCol.notNull)) changes.notNull = { from: Boolean(baseCol.notNull), to: Boolean(nextCol.notNull) }
		if ((baseCol.default ?? null) !== (nextCol.default ?? null)) changes.default = { from: baseCol.default, to: nextCol.default }
		if ((baseCol.generated ?? null) !== (nextCol.generated ?? null)) changes.generated = { from: baseCol.generated, to: nextCol.generated }
		if (Boolean(baseCol.pk) !== Boolean(nextCol.pk)) changes.pk = { from: Boolean(baseCol.pk), to: Boolean(nextCol.pk) }
		if (Boolean(baseCol.unique) !== Boolean(nextCol.unique)) changes.unique = { from: Boolean(baseCol.unique), to: Boolean(nextCol.unique) }
		if ((baseCol.enum ?? null) !== (nextCol.enum ?? null)) changes.enum = { from: baseCol.enum, to: nextCol.enum }
		if (!sameArr(baseCol.bounds ?? [], nextCol.bounds ?? [])) changes.bounds = { from: baseCol.bounds ?? [], to: nextCol.bounds ?? [] }

		const hasChanges = Object.keys(changes).length > 0
		if (prevName && prevName !== nextCol.name) {
			diffs.push({
				name: nextCol.name,
				status: "renamed",
				previousName: prevName,
				...(hasChanges ? { changes } : {})
			})
		} else if (hasChanges) {
			diffs.push({ name: nextCol.name, status: "modified", changes })
		}
	}

	for (const baseCol of baseTable.columns) {
		if (nextMap.has(baseCol.name) || reverseRename.has(baseCol.name)) continue
		diffs.push({ name: baseCol.name, status: "removed", snapshot: baseCol })
	}

	return diffs
}

function diffFks(baseTable, nextTable) {
	const baseByName = new Map(baseTable.foreignKeys.map((fk) => [fk.name, fk]))
	const nextByName = new Map(nextTable.foreignKeys.map((fk) => [fk.name, fk]))
	const diffs = []

	for (const fk of nextTable.foreignKeys) {
		const prev = baseByName.get(fk.name)
		const sig = fkSig(fk)
		if (!prev) {
			diffs.push({ status: "added", name: fk.name, summary: sig, columns: fk.columns })
		} else if (fkSig(prev) !== sig) {
			diffs.push({ status: "modified", name: fk.name, summary: sig, previousSummary: fkSig(prev), columns: fk.columns })
		}
	}
	for (const fk of baseTable.foreignKeys) {
		if (!nextByName.has(fk.name)) {
			diffs.push({ status: "removed", name: fk.name, summary: fkSig(fk), columns: fk.columns })
		}
	}
	return diffs
}

function diffConstraints(baseTable, nextTable) {
	const normalize = (t) => [
		...t.uniques.filter((u) => u.columns.length > 1).map((u) => ({ name: u.name, kind: "unique", sql: `UNIQUE (${u.columns.join(", ")})` })),
		...t.constraints.map((c) => ({ name: c.name, kind: c.kind, sql: c.sql }))
	]
	const baseList = normalize(baseTable)
	const nextList = normalize(nextTable)
	const baseMap = new Map(baseList.map((c) => [c.name, c]))
	const nextMap = new Map(nextList.map((c) => [c.name, c]))
	const diffs = []

	for (const c of nextList) {
		const prev = baseMap.get(c.name)
		if (!prev) {
			diffs.push({ status: "added", name: c.name, kind: c.kind, sql: c.sql })
		} else if (prev.sql !== c.sql) {
			diffs.push({ status: "modified", name: c.name, kind: c.kind, sql: c.sql, previousSql: prev.sql })
		}
	}
	for (const c of baseList) {
		if (!nextMap.has(c.name)) {
			diffs.push({ status: "removed", name: c.name, kind: c.kind, sql: c.sql })
		}
	}
	return diffs
}

export function computeDiff(base, next, opts = {}) {
	assertValid("schema", base, "base schema.json")
	assertValid("schema", next, "next schema.json")

	const baseFaceted = base.tables.filter((t) => Boolean(t.facet)).length
	const nextFaceted = next.tables.filter((t) => Boolean(t.facet)).length
	if ((baseFaceted === 0) !== (nextFaceted === 0)) {
		console.error(
			`[diff] WARN facet asymmetry: base has ${baseFaceted}/${base.tables.length} faceted tables, next has ${nextFaceted}/${next.tables.length} — run the same enrichment pipeline on both base and next`
		)
	}

	const renames = opts.renames ?? {}
	// renames format: { tables?: { [nextId]: baseId }, columns?: { [nextTableId]: { [nextCol]: baseCol } } }
	const tableRenames = renames.tables ?? {}
	const columnRenames = renames.columns ?? {}
	const reverseTableRename = new Map(Object.entries(tableRenames).map(([nextId, baseId]) => [baseId, nextId]))

	const baseTables = new Map(base.tables.map((t) => [t.id, t]))
	const nextTables = new Map(next.tables.map((t) => [t.id, t]))
	const tableDiffs = []

	for (const nextT of next.tables) {
		const prevId = tableRenames[nextT.id]
		const baseT = prevId ? baseTables.get(prevId) : reverseTableRename.has(nextT.id) ? undefined : baseTables.get(nextT.id)
		if (!baseT) {
			tableDiffs.push({ id: nextT.id, status: "added" })
			continue
		}
		const colDiffs = diffColumns(baseT, nextT, columnRenames[nextT.id] ?? {})
		const fkDiffs = diffFks(baseT, nextT)
		const conDiffs = diffConstraints(baseT, nextT)
		const facetChanged = (baseT.facet ?? null) !== (nextT.facet ?? null)
		const hasInnerChanges = colDiffs.length > 0 || fkDiffs.length > 0 || conDiffs.length > 0 || facetChanged

		if (prevId && prevId !== nextT.id) {
			tableDiffs.push({
				id: nextT.id,
				status: "renamed",
				previousId: prevId,
				...(facetChanged ? { facetChange: { ...(baseT.facet ? { from: baseT.facet } : {}), ...(nextT.facet ? { to: nextT.facet } : {}) } } : {}),
				...(colDiffs.length ? { columns: colDiffs } : {}),
				...(fkDiffs.length ? { foreignKeys: fkDiffs } : {}),
				...(conDiffs.length ? { constraints: conDiffs } : {})
			})
		} else if (hasInnerChanges) {
			tableDiffs.push({
				id: nextT.id,
				status: "modified",
				...(facetChanged ? { facetChange: { ...(baseT.facet ? { from: baseT.facet } : {}), ...(nextT.facet ? { to: nextT.facet } : {}) } } : {}),
				...(colDiffs.length ? { columns: colDiffs } : {}),
				...(fkDiffs.length ? { foreignKeys: fkDiffs } : {}),
				...(conDiffs.length ? { constraints: conDiffs } : {})
			})
		}
	}

	for (const baseT of base.tables) {
		if (nextTables.has(baseT.id) || reverseTableRename.has(baseT.id)) continue
		tableDiffs.push({ id: baseT.id, status: "removed", snapshot: baseT })
	}

	tableDiffs.sort((a, b) => a.id.localeCompare(b.id))

	const baseEnums = new Map(base.enums.map((e) => [e.id, e]))
	const nextEnums = new Map(next.enums.map((e) => [e.id, e]))
	const enumDiffs = []

	for (const nextE of next.enums) {
		const baseE = baseEnums.get(nextE.id)
		if (!baseE) {
			enumDiffs.push({ id: nextE.id, status: "added", addedValues: nextE.values })
			continue
		}
		const addedValues = nextE.values.filter((v) => !baseE.values.includes(v))
		const removedValues = baseE.values.filter((v) => !nextE.values.includes(v))
		if (addedValues.length || removedValues.length) {
			enumDiffs.push({
				id: nextE.id,
				status: "modified",
				...(addedValues.length ? { addedValues } : {}),
				...(removedValues.length ? { removedValues } : {})
			})
		}
	}
	for (const baseE of base.enums) {
		if (!nextEnums.has(baseE.id)) {
			enumDiffs.push({ id: baseE.id, status: "removed", values: baseE.values, removedValues: baseE.values })
		}
	}
	enumDiffs.sort((a, b) => a.id.localeCompare(b.id))

	const diff = {
		baseLabel: opts.baseLabel ?? "base",
		nextLabel: opts.nextLabel ?? "proposed",
		...(opts.summary ? { summary: opts.summary } : {}),
		tables: tableDiffs,
		enums: enumDiffs
	}
	assertValid("diff", diff, "diff.json")
	return diff
}

function parseArgs(argv) {
	const opts = { base: null, next: null, renames: null, baseLabel: "base", nextLabel: "proposed", summary: null, out: null }
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (a === "--base") opts.base = argv[++i]
		else if (a === "--next") opts.next = argv[++i]
		else if (a === "--renames") opts.renames = argv[++i]
		else if (a === "--base-label") opts.baseLabel = argv[++i]
		else if (a === "--next-label") opts.nextLabel = argv[++i]
		else if (a === "--summary") opts.summary = argv[++i]
		else if (a === "--out") opts.out = argv[++i]
		else if (a === "-h" || a === "--help") {
			console.log(
				"Usage: node diff.mjs --base <base.json> --next <next.json> [--renames <renames.json>] [--base-label <label>] [--next-label <label>] [--summary <text>] --out <diff.json>"
			)
			process.exit(0)
		} else {
			throw new Error(`Unknown argument: ${a}`)
		}
	}
	if (!opts.base || !opts.next || !opts.out) throw new Error("Required: --base, --next, --out")
	return opts
}

if (isMain(import.meta.url)) {
	const opts = parseArgs(process.argv.slice(2))
	const base = JSON.parse(readFileSync(opts.base, "utf8"))
	const next = JSON.parse(readFileSync(opts.next, "utf8"))
	const renames = opts.renames ? JSON.parse(readFileSync(opts.renames, "utf8")) : {}
	const diff = computeDiff(base, next, {
		renames,
		baseLabel: opts.baseLabel,
		nextLabel: opts.nextLabel,
		summary: opts.summary
	})
	writeFileSync(opts.out, `${JSON.stringify(diff, null, 2)}\n`)
	const counts = { added: 0, modified: 0, renamed: 0, removed: 0 }
	for (const t of diff.tables) counts[t.status]++
	console.log(
		`[diff] wrote ${opts.out}: tables (+${counts.added} ~${counts.modified} ↻${counts.renamed} -${counts.removed}), enums (${diff.enums.length} changed)`
	)
}
