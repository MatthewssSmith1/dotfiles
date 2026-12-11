import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { assertValid } from "./validate.mjs"

const SAFE_INT = "9007199254740991"
const SPACE_CLASS = /\[\^?(?=[^\]]*\\u0020)(\\u[0-9a-f]{4}(-\\u[0-9a-f]{4})?)+\]/gi

function unquoteIdent(raw) {
	const s = raw.trim()
	if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/""/g, '"')
	return s.toLowerCase()
}

function parseQualified(raw, defaultSchema = "public") {
	const parts = []
	let i = 0
	const s = raw.trim()
	while (i < s.length) {
		if (s[i] === '"') {
			let j = i + 1
			let out = ""
			while (j < s.length) {
				if (s[j] === '"' && s[j + 1] === '"') {
					out += '"'
					j += 2
				} else if (s[j] === '"') {
					j++
					break
				} else {
					out += s[j++]
				}
			}
			parts.push(out)
			i = j
		} else {
			let j = i
			while (j < s.length && s[j] !== ".") j++
			const tok = s.slice(i, j).trim()
			if (tok) parts.push(tok.toLowerCase())
			i = j
		}
		if (s[i] === ".") i++
	}
	if (parts.length === 1) return { schema: defaultSchema, name: parts[0], id: `${defaultSchema}.${parts[0]}` }
	const schema = parts[parts.length - 2]
	const name = parts[parts.length - 1]
	return { schema, name, id: `${schema}.${name}` }
}

function stripSqlCommentsAndSplit(sql) {
	const statements = []
	let cur = ""
	let i = 0
	let line = 1
	let stmtStartLine = 1
	let inSingle = false
	let inDouble = false
	let dollarTag = null

	while (i < sql.length) {
		const ch = sql[i]
		const next = sql[i + 1]

		if (!cur.trim()) stmtStartLine = line

		if (dollarTag !== null) {
			if (sql.startsWith(dollarTag, i)) {
				cur += dollarTag
				i += dollarTag.length
				dollarTag = null
				continue
			}
			if (ch === "\n") line++
			cur += ch
			i++
			continue
		}

		if (inSingle) {
			if (ch === "'" && next === "'") {
				cur += "''"
				i += 2
				continue
			}
			if (ch === "'") inSingle = false
			if (ch === "\n") line++
			cur += ch
			i++
			continue
		}

		if (inDouble) {
			if (ch === '"' && next === '"') {
				cur += '""'
				i += 2
				continue
			}
			if (ch === '"') inDouble = false
			if (ch === "\n") line++
			cur += ch
			i++
			continue
		}

		// Line comment
		if (ch === "-" && next === "-") {
			while (i < sql.length && sql[i] !== "\n") i++
			continue
		}

		// Block comment
		if (ch === "/" && next === "*") {
			i += 2
			let depth = 1
			while (i < sql.length && depth > 0) {
				if (sql[i] === "/" && sql[i + 1] === "*") {
					depth++
					i += 2
				} else if (sql[i] === "*" && sql[i + 1] === "/") {
					depth--
					i += 2
				} else {
					if (sql[i] === "\n") line++
					i++
				}
			}
			cur += " "
			continue
		}

		if (ch === "'") {
			inSingle = true
			cur += ch
			i++
			continue
		}
		if (ch === '"') {
			inDouble = true
			cur += ch
			i++
			continue
		}
		if (ch === "$") {
			const m = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/)
			if (m) {
				dollarTag = m[0]
				cur += dollarTag
				i += dollarTag.length
				continue
			}
		}

		if (ch === ";") {
			const trimmed = cur.trim()
			if (trimmed) statements.push({ sql: trimmed, line: stmtStartLine })
			cur = ""
			i++
			continue
		}

		if (ch === "\n") line++
		cur += ch
		i++
	}
	const tail = cur.trim()
	if (tail) statements.push({ sql: tail, line: stmtStartLine })
	return statements
}

function splitTopLevel(str, sep = ",") {
	const items = []
	let cur = ""
	let depth = 0
	let inSingle = false
	let inDouble = false
	for (let i = 0; i < str.length; i++) {
		const ch = str[i]
		const next = str[i + 1]
		if (inSingle) {
			cur += ch
			if (ch === "'" && next === "'") {
				cur += next
				i++
			} else if (ch === "'") {
				inSingle = false
			}
			continue
		}
		if (inDouble) {
			cur += ch
			if (ch === '"' && next === '"') {
				cur += next
				i++
			} else if (ch === '"') {
				inDouble = false
			}
			continue
		}
		if (ch === "'") {
			inSingle = true
			cur += ch
			continue
		}
		if (ch === '"') {
			inDouble = true
			cur += ch
			continue
		}
		if (ch === "(") depth++
		else if (ch === ")") depth--
		if (ch === sep && depth === 0) {
			items.push(cur.trim())
			cur = ""
		} else {
			cur += ch
		}
	}
	if (cur.trim()) items.push(cur.trim())
	return items
}

function findMatchingParen(str, openIdx) {
	let depth = 0
	let inSingle = false
	let inDouble = false
	for (let i = openIdx; i < str.length; i++) {
		const ch = str[i]
		const next = str[i + 1]
		if (inSingle) {
			if (ch === "'" && next === "'") i++
			else if (ch === "'") inSingle = false
			continue
		}
		if (inDouble) {
			if (ch === '"' && next === '"') i++
			else if (ch === '"') inDouble = false
			continue
		}
		if (ch === "'") inSingle = true
		else if (ch === '"') inDouble = true
		else if (ch === "(") depth++
		else if (ch === ")") {
			depth--
			if (depth === 0) return i
		}
	}
	return -1
}

function parseIdentList(raw) {
	return splitTopLevel(raw, ",").map((item) => {
		const m = item.match(/^("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)/)
		return m ? unquoteIdent(m[1]) : unquoteIdent(item)
	})
}

function unqualify(text) {
	return text
		.replace(/"[A-Za-z_][A-Za-z0-9_]*"\."[A-Za-z_][A-Za-z0-9_]*"\."([A-Za-z_][A-Za-z0-9_]*)"/g, "$1")
		.replace(/"([A-Za-z_][A-Za-z0-9_]*)"/g, "$1")
		.replace(/::(?:"?[A-Za-z_][A-Za-z0-9_]*"?\.)?"?[A-Za-z_][A-Za-z0-9_]*"?/g, "")
		.replace(/\s+/g, " ")
		.trim()
}

function referencedColumns(rawSql, tableCols) {
	const cleaned = rawSql
		.replace(/'(?:''|[^'])*'/g, "''")
		.replace(/::(?:"?[A-Za-z_][A-Za-z0-9_]*"?\.)?"?[A-Za-z_][A-Za-z0-9_]*"?/g, "")
	const colSet = new Set(tableCols)
	const found = new Set()
	for (const m of cleaned.matchAll(/"([A-Za-z_][A-Za-z0-9_]*)"|\b([a-z_][a-z0-9_]*)\b/g)) {
		const name = m[1] ?? m[2]
		if (colSet.has(name)) found.add(name)
	}
	return [...found]
}

function stripOuterParens(expr) {
	let s = expr.trim()
	while (s.startsWith("(") && s.endsWith(")") && findMatchingParen(s, 0) === s.length - 1) {
		s = s.slice(1, -1).trim()
	}
	return s
}

function boundOf(raw) {
	const text = stripOuterParens(unqualify(raw)).replace(SPACE_CLASS, "‹sp›")
	const parts = text
		.replace(/ BETWEEN (-?[\d.]+) AND /gi, " BETWEEN $1 TO ")
		.split(/ AND (?![^(]*\))/i)
		.map((part) => stripOuterParens(part.trim().replace(" TO ", " AND ")))
	const said = parts.map((part) => {
		let m
		if (/^uuid_extract_version\(\w+\) = 7$/i.test(part)) return "UUIDv7"
		if ((m = part.match(/^\w+ (>=|>|<=|<) (-?\d+(?:\.\d+)?)$/))) {
			const op = m[1] === ">=" ? "≥" : m[1] === "<=" ? "≤" : m[1]
			return `${op} ${m[2]}`
		}
		if ((m = part.match(/^\w+ BETWEEN (-?[\d.]+) AND (-?[\d.]+)$/i))) {
			return m[2] === SAFE_INT ? `${m[1]} … 2⁵³−1` : `${m[1]} … ${m[2]}`
		}
		if ((m = part.match(/^char_length\(\w+\) <= (\d+)$/i))) return `≤ ${m[1]} chars`
		if ((m = part.match(/^octet_length\(\w+\) <= (\d+)$/i))) return `≤ ${m[1]} bytes`
		if (/^char_length\(\w+\) >= 1$/i.test(part)) return "non-empty"
		if (/^\w+ ~ '\^\[0-9a-f\]\{64\}\$'$/.test(part)) return "SHA-256 hex"
		if (/^\w+ <> '0{64}'$/.test(part)) return "not all zeros"
		if (/^\w+ ~ '\^\[a-z\]\[a-z0-9\]\*\(-\[a-z0-9\]\+\)\*\$'$/.test(part)) return "kebab slug, starts with a letter"
		if (/^\w+ ~ '\^\[a-z0-9\]\+\(-\[a-z0-9\]\+\)\*\$'$/.test(part)) return "kebab slug"
		if (/^\w+ ~ '\^‹sp›\(\.\*‹sp›\)\?\$'$/.test(part)) return "edge-trimmed"
		if (/^\w+ ~ '\^‹sp›\+\$'$/.test(part)) return "no spaces"
		if (/^\w+ ~ '‹sp›'$/.test(part)) return "not blank"
		if (/^\w+ !~ '\[\\u0001-.*\]'$/.test(part)) return "XML-safe"
		if ((m = part.match(/^\w+ NOT IN \((.*)\)$/i))) return `not reserved (${m[1].split(",").length})`
		if ((m = part.match(/^\w+ IN \((.*)\)$/i))) return `∈ {${m[1].replace(/'/g, "")}}`
		if ((m = part.match(/^\w+ = '(.*)'$/))) return `= ${m[1]}`
		if (/^\w+ ~ '\^wrun_.*'$/.test(part)) return "wrun_ + ULID"
		if (/^\w+ ~ '\^\[A-Za-z0-9\]\+\$'$/.test(part)) return "alphanumeric"
		if (/^\w+ ~ '\^\[\^@A-Z\]\+@\[\^@A-Z\]\+\$'$/.test(part)) return "lower-case, one @"
		if (/^\w+ ~ '\^\(local\|user_\[0-9A-Za-z\]\+\)\$'$/.test(part)) return "local or user_…"
		if (/^\w+ ~ '\^\[A-Z\]\[A-Z0-9\]\*\(-\[A-Z0-9\]\+\)\*\$'$/.test(part)) return "UPPER-KEBAB"
		if (/^\w+ ~ '\^\[A-Z\]\[A-Za-z0-9\]\*\$'$/.test(part)) return "PascalCase tag"
		if (/^\w+ ~ '\^\[\^\/\]\+\(\/\[\^\/\]\+\)\*\$'$/.test(part)) return "relative path"
		if (/^\w+ ~ '\^\(\[\^\/\]\+\(\/\[\^\/\]\+\)\*\)\?\$'$/.test(part)) return "relative path or ''"
		if (/^\w+ ~ '\^\[\^\/.*\$'$/.test(part)) return "no '/' or controls"
		if (/^\w+ !~ '\[<>\\n\]'$/.test(part)) return "no <, >, newline"
		return undefined
	})
	return said.every((s) => s !== undefined) ? said.join(", ") : undefined
}

const COLUMN_KW =
	/\b(?:NOT\s+NULL|NULL|DEFAULT|GENERATED\s+ALWAYS\s+AS|GENERATED\s+BY\s+DEFAULT|PRIMARY\s+KEY|UNIQUE|REFERENCES|CHECK|CONSTRAINT|COLLATE)\b/i

function parseColumnDef(def, tableSchema, enums) {
	const s = def.trim()
	const nameMatch = s.match(/^("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+([\s\S]+)$/)
	if (!nameMatch) return null
	const name = unquoteIdent(nameMatch[1])
	const rest = nameMatch[2].trim()

	// Find where column type ends (first top-level constraint keyword outside parens/quotes)
	let depth = 0
	let inSingle = false
	let inDouble = false
	let typeEnd = rest.length
	for (let i = 0; i < rest.length; i++) {
		const ch = rest[i]
		const next = rest[i + 1]
		if (inSingle) {
			if (ch === "'" && next === "'") i++
			else if (ch === "'") inSingle = false
			continue
		}
		if (inDouble) {
			if (ch === '"' && next === '"') i++
			else if (ch === '"') inDouble = false
			continue
		}
		if (ch === "'") inSingle = true
		else if (ch === '"') inDouble = true
		else if (ch === "(") depth++
		else if (ch === ")") depth--
		else if (depth === 0) {
			const tail = rest.slice(i)
			const prev = i === 0 ? " " : rest[i - 1]
			if (/[\s)]/.test(prev) && /^(?:NOT\s+NULL|NULL|DEFAULT|GENERATED\s+(?:ALWAYS|BY\s+DEFAULT)|PRIMARY\s+KEY|UNIQUE|REFERENCES|CHECK|CONSTRAINT|COLLATE)\b/i.test(tail)) {
				typeEnd = i
				break
			}
		}
	}

	const rawType = rest.slice(0, typeEnd).trim()
	const modifiers = rest.slice(typeEnd).trim()

	let type = rawType.replace(/\s+/g, " ")
	let enumRef
	const qType = resolveTypeName(rawType, tableSchema, enums)
	if (qType.enumId) {
		type = qType.enumId
		enumRef = qType.enumId
	} else {
		type = qType.type
	}

	const col = {
		name,
		type,
		...(enumRef ? { enum: enumRef } : {}),
		notNull: false,
		pk: false,
		unique: false,
		bounds: []
	}

	const inlineUniques = []
	const inlineFks = []
	const inlineChecks = []

	// Parse modifiers left to right
	let pos = 0
	while (pos < modifiers.length) {
		while (pos < modifiers.length && /\s/.test(modifiers[pos])) pos++
		if (pos >= modifiers.length) break
		const slice = modifiers.slice(pos)

		let m
		if ((m = slice.match(/^CONSTRAINT\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+/i))) {
			pos += m[0].length
			continue
		}
		if ((m = slice.match(/^NOT\s+NULL\b/i))) {
			col.notNull = true
			pos += m[0].length
			continue
		}
		if ((m = slice.match(/^NULL\b/i))) {
			col.notNull = false
			pos += m[0].length
			continue
		}
		if ((m = slice.match(/^PRIMARY\s+KEY\b/i))) {
			col.pk = true
			col.notNull = true
			pos += m[0].length
			continue
		}
		if ((m = slice.match(/^UNIQUE(?:\s+NULLS\s+(?:NOT\s+)?DISTINCT)?\b/i))) {
			col.unique = true
			inlineUniques.push({ name: `${name}_unique`, columns: [name] })
			pos += m[0].length
			continue
		}
		if ((m = slice.match(/^GENERATED\s+ALWAYS\s+AS\s*\(/i))) {
			const openIdx = pos + m[0].length - 1
			const closeIdx = findMatchingParen(modifiers, openIdx)
			if (closeIdx < 0) break
			col.generated = unqualify(modifiers.slice(openIdx + 1, closeIdx))
			pos = closeIdx + 1
			const after = modifiers.slice(pos).match(/^\s*(?:STORED|VIRTUAL)\b/i)
			if (after) pos += after[0].length
			continue
		}
		if ((m = slice.match(/^GENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY(?:\s*\([^)]*\))?/i))) {
			col.default = "identity"
			pos += m[0].length
			continue
		}
		if ((m = slice.match(/^DEFAULT\s+/i))) {
			pos += m[0].length
			const start = pos
			let d = 0
			let sq = false
			let dq = false
			while (pos < modifiers.length) {
				const ch = modifiers[pos]
				const nx = modifiers[pos + 1]
				if (sq) {
					if (ch === "'" && nx === "'") pos += 2
					else {
						if (ch === "'") sq = false
						pos++
					}
					continue
				}
				if (dq) {
					if (ch === '"' && nx === '"') pos += 2
					else {
						if (ch === '"') dq = false
						pos++
					}
					continue
				}
				if (ch === "'") sq = true
				else if (ch === '"') dq = true
				else if (ch === "(") d++
				else if (ch === ")") d--
				else if (d === 0 && /\s/.test(modifiers[pos - 1] ?? " ") && COLUMN_KW.test(modifiers.slice(pos).match(/^[A-Za-z]+(?:\s+[A-Za-z]+){0,2}/)?.[0] ?? "")) {
					break
				}
				pos++
			}
			col.default = unqualify(modifiers.slice(start, pos).trim())
			continue
		}
		if ((m = slice.match(/^CHECK\s*\(/i))) {
			const openIdx = pos + m[0].length - 1
			const closeIdx = findMatchingParen(modifiers, openIdx)
			if (closeIdx < 0) break
			const expr = modifiers.slice(openIdx + 1, closeIdx).trim()
			inlineChecks.push({ name: `${name}_check`, raw: expr })
			pos = closeIdx + 1
			continue
		}
		if ((m = slice.match(/^REFERENCES\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s*(?:\(([^)]+)\))?/i))) {
			const ref = parseQualified(m[1], tableSchema)
			const refCols = m[2] ? parseIdentList(m[2]) : ["id"]
			inlineFks.push({ name: `fk_${name}_${ref.name}`, columns: [name], target: ref.id, targetColumns: refCols })
			pos += m[0].length
			const fkTail = modifiers.slice(pos).match(/^(?:\s+(?:MATCH\s+(?:FULL|PARTIAL|SIMPLE)|ON\s+(?:DELETE|UPDATE)\s+(?:NO\s+ACTION|RESTRICT|CASCADE|SET\s+NULL|SET\s+DEFAULT)|(?:NOT\s+)?DEFERRABLE|INITIALLY\s+(?:DEFERRED|IMMEDIATE)))+/i)
			if (fkTail) pos += fkTail[0].length
			continue
		}
		if ((m = slice.match(/^COLLATE\s+(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$.-]*)/i))) {
			pos += m[0].length
			continue
		}
		// Skip unknown token to avoid infinite loop
		const tok = slice.match(/^\S+/)
		pos += tok ? tok[0].length : 1
	}

	return { col, inlineUniques, inlineFks, inlineChecks }
}

function resolveTypeName(rawType, defaultSchema, enums) {
	const trimmed = rawType.trim().replace(/\s+/g, " ")
	const isArray = trimmed.endsWith("[]")
	const base = isArray ? trimmed.slice(0, -2).trim() : trimmed
	if (/^(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?$/.test(base)) {
		const q = parseQualified(base, defaultSchema)
		if (enums.has(q.id)) {
			return isArray ? { type: `${q.id}[]`, enumId: undefined } : { type: q.id, enumId: q.id }
		}
		if (!base.includes(".") && enums.has(`public.${q.name}`)) {
			const pid = `public.${q.name}`
			return isArray ? { type: `${pid}[]`, enumId: undefined } : { type: pid, enumId: pid }
		}
	}
	return { type: trimmed.replace(/"/g, ""), enumId: undefined }
}

function applyTableConstraint(table, body, explicitName, tableSchema) {
	const s = body.trim()
	let m
	if ((m = s.match(/^PRIMARY\s+KEY\s*\(([^)]+)\)/i))) {
		const cols = parseIdentList(m[1])
		table.primaryKey = cols
		for (const c of table.columns) {
			if (cols.includes(c.name)) {
				c.pk = true
				c.notNull = true
			}
		}
		return true
	}
	if ((m = s.match(/^UNIQUE(?:\s+NULLS\s+(?:NOT\s+)?DISTINCT)?\s*\(([^)]+)\)/i))) {
		const cols = parseIdentList(m[1])
		const name = explicitName ?? `${table.name}_${cols.join("_")}_unique`
		table.uniques.push({ name, columns: cols })
		if (cols.length === 1) {
			const col = table.columns.find((c) => c.name === cols[0])
			if (col) col.unique = true
		}
		return true
	}
	if ((m = s.match(/^FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s*\(([^)]+)\)/i))) {
		const cols = parseIdentList(m[1])
		const ref = parseQualified(m[2], tableSchema)
		const refCols = parseIdentList(m[3])
		const name = explicitName ?? `fk_${table.name}_${ref.name}`
		table.foreignKeys.push({ name, columns: cols, target: ref.id, targetColumns: refCols })
		return true
	}
	if ((m = s.match(/^CHECK\s*\(/i))) {
		const openIdx = m[0].length - 1
		const closeIdx = findMatchingParen(s, openIdx)
		if (closeIdx < 0) return false
		const raw = s.slice(openIdx + 1, closeIdx).trim()
		const name = explicitName ?? `${table.name}_check_${table.checks.length + 1}`
		table.checks.push({ name, raw })
		return true
	}
	if (/^EXCLUDE\b/i.test(s)) {
		const name = explicitName ?? `${table.name}_excl`
		table.constraints.push({ kind: "exclude", name, sql: unqualify(s) })
		return true
	}
	return false
}

function collectSqlFiles(inputs) {
	const files = []
	for (const input of inputs) {
		const full = resolve(input)
		const st = statSync(full)
		if (st.isFile()) {
			files.push(full)
		} else if (st.isDirectory()) {
			const entries = readdirSync(full, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
			for (const entry of entries) {
				const p = join(full, entry.name)
				if (entry.isFile() && entry.name.endsWith(".sql")) {
					files.push(p)
				} else if (entry.isDirectory()) {
					const nested = join(p, "migration.sql")
					try {
						if (statSync(nested).isFile()) files.push(nested)
					} catch {
						// ignore non-migration subdirs (e.g. meta/)
					}
				}
			}
		}
	}
	return files
}

export function extractFromMigrations(inputs) {
	const files = collectSqlFiles(inputs)
	if (!files.length) throw new Error(`No .sql migration files found in: ${inputs.join(", ")}`)

	const schemas = new Set()
	const enums = new Map() // id -> { id, schema, name, values }
	const tables = new Map() // id -> internal table obj
	const warnings = []

	for (const file of files) {
		const content = readFileSync(file, "utf8")
		const stmts = stripSqlCommentsAndSplit(content)
		for (const { sql, line } of stmts) {
			const s = sql.trim()
			if (!s) continue
			let m

			// CREATE SCHEMA
			if ((m = s.match(/^CREATE\s+SCHEMA\s+(?:IF\s+NOT\s+EXISTS\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)/i))) {
				schemas.add(unquoteIdent(m[1]))
				continue
			}

			// CREATE TYPE ... AS ENUM (...)
			if ((m = s.match(/^CREATE\s+TYPE\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s+AS\s+ENUM\s*\(([\s\S]*)\)$/i))) {
				const q = parseQualified(m[1])
				schemas.add(q.schema)
				const values = [...m[2].matchAll(/'((?:''|[^'])*)'/g)].map((v) => v[1].replace(/''/g, "'"))
				enums.set(q.id, { id: q.id, schema: q.schema, name: q.name, values })
				continue
			}

			// ALTER TYPE ...
			if ((m = s.match(/^ALTER\s+TYPE\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s+([\s\S]+)$/i))) {
				const q = parseQualified(m[1])
				const en = enums.get(q.id)
				const rest = m[2].trim()
				let am
				if (en && (am = rest.match(/^ADD\s+VALUE\s+(?:IF\s+NOT\s+EXISTS\s+)?'((?:''|[^'])*)'(?:\s+(BEFORE|AFTER)\s+'((?:''|[^'])*)')?/i))) {
					const val = am[1].replace(/''/g, "'")
					if (!en.values.includes(val)) {
						if (am[2] && am[3]) {
							const anchor = am[3].replace(/''/g, "'")
							const idx = en.values.indexOf(anchor)
							if (idx >= 0) en.values.splice(am[2].toUpperCase() === "BEFORE" ? idx : idx + 1, 0, val)
							else en.values.push(val)
						} else {
							en.values.push(val)
						}
					}
					continue
				}
				if (en && (am = rest.match(/^RENAME\s+VALUE\s+'((?:''|[^'])*)'\s+TO\s+'((?:''|[^'])*)'/i))) {
					const from = am[1].replace(/''/g, "'")
					const to = am[2].replace(/''/g, "'")
					en.values = en.values.map((v) => (v === from ? to : v))
					continue
				}
				if (en && (am = rest.match(/^RENAME\s+TO\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)/i))) {
					const newName = unquoteIdent(am[1])
					const newId = `${en.schema}.${newName}`
					enums.delete(en.id)
					en.name = newName
					en.id = newId
					enums.set(newId, en)
					for (const t of tables.values()) {
						for (const c of t.columns) {
							if (c.enum === q.id) {
								c.enum = newId
								c.type = newId
							}
						}
					}
					continue
				}
				warnings.push(`${file}:${line}: unrecognized ALTER TYPE: ${s.slice(0, 120)}`)
				continue
			}

			// DROP TYPE
			if ((m = s.match(/^DROP\s+TYPE\s+(?:IF\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)/i))) {
				const q = parseQualified(m[1])
				enums.delete(q.id)
				continue
			}

			// CREATE TABLE
			if ((m = s.match(/^CREATE\s+(?:UNLOGGED\s+|TEMP\s+|TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s*\(/i))) {
				const q = parseQualified(m[1])
				schemas.add(q.schema)
				const openIdx = s.indexOf("(", m[0].length - 1)
				const closeIdx = findMatchingParen(s, openIdx)
				if (closeIdx < 0) {
					warnings.push(`${file}:${line}: malformed CREATE TABLE: ${s.slice(0, 120)}`)
					continue
				}
				const body = s.slice(openIdx + 1, closeIdx)
				const table = {
					id: q.id,
					schema: q.schema,
					name: q.name,
					columns: [],
					primaryKey: [],
					uniques: [],
					foreignKeys: [],
					checks: [],
					constraints: [],
					inboundRefs: []
				}
				const items = splitTopLevel(body, ",")
				const deferredConstraints = []
				for (const item of items) {
					if (/^(?:CONSTRAINT|PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK|EXCLUDE)\b/i.test(item)) {
						deferredConstraints.push(item)
					} else {
						const parsed = parseColumnDef(item, q.schema, enums)
						if (!parsed) {
							warnings.push(`${file}:${line}: unparsed column in ${q.id}: ${item.slice(0, 100)}`)
							continue
						}
						table.columns.push(parsed.col)
						if (parsed.col.pk) table.primaryKey.push(parsed.col.name)
						table.uniques.push(...parsed.inlineUniques)
						table.foreignKeys.push(...parsed.inlineFks)
						table.checks.push(...parsed.inlineChecks)
					}
				}
				for (const item of deferredConstraints) {
					let cname
					let cbody = item
					const cm = item.match(/^CONSTRAINT\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+([\s\S]+)$/i)
					if (cm) {
						cname = unquoteIdent(cm[1])
						cbody = cm[2]
					}
					if (!applyTableConstraint(table, cbody, cname, q.schema)) {
						warnings.push(`${file}:${line}: unparsed table constraint in ${q.id}: ${item.slice(0, 100)}`)
					}
				}
				tables.set(q.id, table)
				continue
			}

			// DROP TABLE
			if ((m = s.match(/^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)/i))) {
				const q = parseQualified(m[1])
				tables.delete(q.id)
				continue
			}

			// ALTER TABLE
			if ((m = s.match(/^ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s+([\s\S]+)$/i))) {
				const q = parseQualified(m[1])
				const table = tables.get(q.id)
				if (!table) {
					warnings.push(`${file}:${line}: ALTER TABLE on unknown table ${q.id}`)
					continue
				}
				const actions = splitTopLevel(m[2].trim(), ",")
				for (const action of actions) {
					let am
					if ((am = action.match(/^RENAME\s+TO\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)$/i))) {
						const oldId = table.id
						const newName = unquoteIdent(am[1])
						const newId = `${table.schema}.${newName}`
						tables.delete(oldId)
						table.name = newName
						table.id = newId
						tables.set(newId, table)
						for (const other of tables.values()) {
							for (const fk of other.foreignKeys) {
								if (fk.target === oldId) fk.target = newId
							}
						}
						continue
					}
					if ((am = action.match(/^RENAME\s+(?:COLUMN\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+TO\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)$/i))) {
						const from = unquoteIdent(am[1])
						const to = unquoteIdent(am[2])
						const col = table.columns.find((c) => c.name === from)
						if (col) col.name = to
						table.primaryKey = table.primaryKey.map((c) => (c === from ? to : c))
						for (const u of table.uniques) u.columns = u.columns.map((c) => (c === from ? to : c))
						for (const fk of table.foreignKeys) fk.columns = fk.columns.map((c) => (c === from ? to : c))
						for (const other of tables.values()) {
							for (const fk of other.foreignKeys) {
								if (fk.target === table.id) fk.targetColumns = fk.targetColumns.map((c) => (c === from ? to : c))
							}
						}
						for (const ck of table.checks) {
							ck.raw = ck.raw.replace(new RegExp(`"${from}"|\\b${from}\\b`, "g"), (tok) => (tok.startsWith('"') ? `"${to}"` : to))
						}
						for (const con of table.constraints) {
							con.sql = con.sql.replace(new RegExp(`\\b${from}\\b`, "g"), to)
						}
						continue
					}
					if ((am = action.match(/^RENAME\s+CONSTRAINT\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+TO\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)$/i))) {
						const from = unquoteIdent(am[1])
						const to = unquoteIdent(am[2])
						for (const u of table.uniques) if (u.name === from) u.name = to
						for (const fk of table.foreignKeys) if (fk.name === from) fk.name = to
						for (const ck of table.checks) if (ck.name === from) ck.name = to
						for (const con of table.constraints) if (con.name === from) con.name = to
						continue
					}
					if ((am = action.match(/^ADD\s+CONSTRAINT\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+([\s\S]+)$/i))) {
						const cname = unquoteIdent(am[1])
						if (!applyTableConstraint(table, am[2], cname, table.schema)) {
							warnings.push(`${file}:${line}: unrecognized ADD CONSTRAINT on ${table.id}: ${action.slice(0, 110)}`)
						}
						continue
					}
					if ((am = action.match(/^DROP\s+CONSTRAINT\s+(?:IF\s+EXISTS\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\s+(?:CASCADE|RESTRICT))?$/i))) {
						const cname = unquoteIdent(am[1])
						table.uniques = table.uniques.filter((u) => u.name !== cname)
						table.foreignKeys = table.foreignKeys.filter((fk) => fk.name !== cname)
						table.checks = table.checks.filter((ck) => ck.name !== cname)
						table.constraints = table.constraints.filter((con) => con.name !== cname)
						for (const c of table.columns) {
							c.unique = table.uniques.some((u) => u.columns.length === 1 && u.columns[0] === c.name)
						}
						continue
					}
					if ((am = action.match(/^ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([\s\S]+)$/i))) {
						const parsed = parseColumnDef(am[1], table.schema, enums)
						if (!parsed) {
							warnings.push(`${file}:${line}: unparsed ADD COLUMN on ${table.id}: ${action.slice(0, 110)}`)
							continue
						}
						table.columns = table.columns.filter((c) => c.name !== parsed.col.name)
						table.columns.push(parsed.col)
						if (parsed.col.pk && !table.primaryKey.includes(parsed.col.name)) table.primaryKey.push(parsed.col.name)
						table.uniques.push(...parsed.inlineUniques)
						table.foreignKeys.push(...parsed.inlineFks)
						table.checks.push(...parsed.inlineChecks)
						continue
					}
					if ((am = action.match(/^DROP\s+(?:COLUMN\s+)?(?:IF\s+EXISTS\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\s+(?:CASCADE|RESTRICT))?$/i))) {
						const cname = unquoteIdent(am[1])
						table.columns = table.columns.filter((c) => c.name !== cname)
						table.primaryKey = table.primaryKey.filter((c) => c !== cname)
						table.uniques = table.uniques.filter((u) => !u.columns.includes(cname))
						table.foreignKeys = table.foreignKeys.filter((fk) => !fk.columns.includes(cname))
						continue
					}
					if ((am = action.match(/^ALTER\s+(?:COLUMN\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+([\s\S]+)$/i))) {
						const cname = unquoteIdent(am[1])
						const col = table.columns.find((c) => c.name === cname)
						if (!col) {
							warnings.push(`${file}:${line}: ALTER COLUMN on unknown ${table.id}.${cname}`)
							continue
						}
						const op = am[2].trim()
						let om
						if ((om = op.match(/^(?:SET\s+DATA\s+)?TYPE\s+([\s\S]+?)(?:\s+USING\s+[\s\S]+|\s+COLLATE\s+[\s\S]+)?$/i))) {
							const qType = resolveTypeName(om[1].trim(), table.schema, enums)
							col.type = qType.type
							if (qType.enumId) col.enum = qType.enumId
							else delete col.enum
							continue
						}
						if (/^SET\s+NOT\s+NULL$/i.test(op)) {
							col.notNull = true
							continue
						}
						if (/^DROP\s+NOT\s+NULL$/i.test(op)) {
							col.notNull = false
							continue
						}
						if ((om = op.match(/^SET\s+DEFAULT\s+([\s\S]+)$/i))) {
							col.default = unqualify(om[1])
							continue
						}
						if (/^DROP\s+DEFAULT$/i.test(op)) {
							delete col.default
							continue
						}
						if (/^DROP\s+EXPRESSION(?:\s+IF\s+EXISTS)?$/i.test(op)) {
							delete col.generated
							continue
						}
						warnings.push(`${file}:${line}: unrecognized ALTER COLUMN on ${table.id}.${cname}: ${op.slice(0, 100)}`)
						continue
					}
					if (/^(?:ENABLE|DISABLE)\s+ROW\s+LEVEL\s+SECURITY$/i.test(action) || /^OWNER\s+TO\b/i.test(action)) {
						continue
					}
					warnings.push(`${file}:${line}: unrecognized ALTER TABLE action on ${table.id}: ${action.slice(0, 110)}`)
				}
				continue
			}

			// CREATE [UNIQUE] INDEX
			if ((m = s.match(/^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+ON\s+(?:ONLY\s+)?((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s*(?:USING\s+\w+\s*)?\(([\s\S]+)$/i))) {
				const isUnique = Boolean(m[1])
				if (!isUnique) continue
				const idxName = unquoteIdent(m[2])
				const q = parseQualified(m[3])
				const table = tables.get(q.id)
				if (!table) continue
				const restFromParen = "(" + m[4]
				const closeIdx = findMatchingParen(restFromParen, 0)
				if (closeIdx < 0) continue
				const colsExpr = unqualify(restFromParen.slice(1, closeIdx))
				const after = restFromParen.slice(closeIdx + 1).trim()
				const whereMatch = after.match(/\bWHERE\s+([\s\S]+)$/i)
				const sqlDesc = `UNIQUE (${colsExpr})${whereMatch ? ` WHERE ${unqualify(whereMatch[1])}` : ""}`
				table.constraints.push({ kind: "unique-index", name: idxName, sql: sqlDesc })
				continue
			}

			// ALTER INDEX ... RENAME TO ...
			if ((m = s.match(/^ALTER\s+INDEX\s+(?:IF\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s+RENAME\s+TO\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)$/i))) {
				const oldIdx = parseQualified(m[1])
				const newName = unquoteIdent(m[2])
				for (const t of tables.values()) {
					if (t.schema !== oldIdx.schema) continue
					for (const con of t.constraints) {
						if (con.kind === "unique-index" && con.name === oldIdx.name) con.name = newName
					}
				}
				continue
			}

			// DROP INDEX
			if ((m = s.match(/^DROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)/i))) {
				const idx = parseQualified(m[1])
				for (const t of tables.values()) {
					if (t.schema === idx.schema) {
						t.constraints = t.constraints.filter((c) => !(c.kind === "unique-index" && c.name === idx.name))
					}
				}
				continue
			}

			// CREATE CONSTRAINT TRIGGER
			if ((m = s.match(/^CREATE\s+CONSTRAINT\s+TRIGGER\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s+((?:AFTER|BEFORE)\s+[\s\S]+?)\s+ON\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s+([\s\S]+?)\s+EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+([\s\S]+)$/i))) {
				const trigName = unquoteIdent(m[1])
				const timing = m[2].replace(/\s+/g, " ").trim()
				const q = parseQualified(m[3])
				const middle = m[4].replace(/\bFOR\s+EACH\s+(?:ROW|STATEMENT)\b/i, "").replace(/\s+/g, " ").trim()
				const fn = unqualify(m[5])
				const table = tables.get(q.id)
				if (table) {
					table.constraints.push({
						kind: "trigger",
						name: trigName,
						sql: `${timing}${middle ? ` ${middle}` : ""} → ${fn}`
					})
				}
				continue
			}

			// COMMENT ON TABLE / COLUMN
			if ((m = s.match(/^COMMENT\s+ON\s+TABLE\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))?)\s+IS\s+'((?:''|[^'])*)'$/i))) {
				const q = parseQualified(m[1])
				const table = tables.get(q.id)
				if (table) table.sourceDoc = m[2].replace(/''/g, "'")
				continue
			}
			if ((m = s.match(/^COMMENT\s+ON\s+COLUMN\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)){1,2})\s+IS\s+'((?:''|[^'])*)'$/i))) {
				const parts = m[1].split(".").map(unquoteIdent)
				const colName = parts.pop()
				const tName = parts.pop()
				const sName = parts.pop() ?? "public"
				const table = tables.get(`${sName}.${tName}`)
				const col = table?.columns.find((c) => c.name === colName)
				if (col) col.sourceDoc = m[2].replace(/''/g, "'")
				continue
			}

			// Known non-schema statements (seed data, functions, extensions, permissions, transactions)
			if (/^(?:INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION|DROP\s+FUNCTION|CREATE\s+EXTENSION|DROP\s+EXTENSION|CREATE\s+SEQUENCE|ALTER\s+SEQUENCE|DROP\s+SEQUENCE|SET\s+|BEGIN|COMMIT|GRANT\s+|REVOKE\s+|CREATE\s+POLICY|DROP\s+POLICY|COMMENT\s+ON\s+(?:SCHEMA|TYPE|CONSTRAINT|INDEX|FUNCTION))\b/i.test(s)) {
				continue
			}

			warnings.push(`${file}:${line}: unrecognized DDL statement: ${s.slice(0, 120)}`)
		}
	}

	// Finalize checks -> bounds or table constraints, compute inboundRefs
	const outTables = []
	for (const t of tables.values()) {
		const colNames = t.columns.map((c) => c.name)
		const boundsMap = new Map()
		for (const ck of t.checks) {
			const cols = referencedColumns(ck.raw, colNames)
			const said = cols.length === 1 ? boundOf(ck.raw) : undefined
			if (said !== undefined) {
				boundsMap.set(cols[0], [...(boundsMap.get(cols[0]) ?? []), said])
			} else {
				t.constraints.push({
					kind: "check",
					name: ck.name,
					sql: unqualify(ck.raw).replace(SPACE_CLASS, "‹space›")
				})
			}
		}
		for (const c of t.columns) {
			const b = boundsMap.get(c.name) ?? []
			if (b.length) c.bounds = b
			else delete c.bounds
		}
		outTables.push({
			id: t.id,
			schema: t.schema,
			name: t.name,
			columns: t.columns,
			primaryKey: t.primaryKey,
			uniques: t.uniques,
			foreignKeys: t.foreignKeys,
			constraints: t.constraints,
			inboundRefs: [],
			...(t.sourceDoc ? { sourceDoc: t.sourceDoc } : {})
		})
	}

	const tableMap = new Map(outTables.map((t) => [t.id, t]))
	for (const t of outTables) {
		for (const fk of t.foreignKeys) {
			const target = tableMap.get(fk.target)
			if (target) target.inboundRefs.push({ from: t.id, fk: fk.name, columns: fk.columns })
		}
	}

	outTables.sort((a, b) => a.id.localeCompare(b.id))
	const outEnums = [...enums.values()].sort((a, b) => a.id.localeCompare(b.id))
	const outSchemas = [...new Set([...schemas, ...outTables.map((t) => t.schema), ...outEnums.map((e) => e.schema)])].sort()
	if (!outSchemas.length) outSchemas.push("public")

	for (const w of warnings) console.error(`[extract-pg] WARN ${w}`)

	const model = { schemas: outSchemas, enums: outEnums, tables: outTables }
	assertValid("schema", model, "extracted schema.json")
	return { model, warnings }
}

const PG_CATALOG_SQL = `
WITH target_schemas AS (
  SELECT oid, nspname
  FROM pg_namespace
  WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
    AND nspname NOT LIKE 'pg_temp_%'
    AND nspname NOT LIKE 'pg_toast_temp_%'
    AND (__SCHEMA_FILTER__)
),
enums_q AS (
  SELECT
    n.nspname || '.' || t.typname AS id,
    n.nspname AS schema,
    t.typname AS name,
    COALESCE((
      SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder)
      FROM pg_enum e WHERE e.enumtypid = t.oid
    ), '[]'::json) AS values
  FROM pg_type t
  JOIN target_schemas n ON n.oid = t.typnamespace
  WHERE t.typtype = 'e'
  ORDER BY 1
),
tables_q AS (
  SELECT
    c.oid,
    n.nspname || '.' || c.relname AS id,
    n.nspname AS schema,
    c.relname AS name,
    obj_description(c.oid, 'pg_class') AS source_doc
  FROM pg_class c
  JOIN target_schemas n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p')
  ORDER BY 2
)
SELECT json_build_object(
  'schemas', COALESCE((SELECT json_agg(nspname ORDER BY nspname) FROM target_schemas), '["public"]'::json),
  'enums', COALESCE((SELECT json_agg(json_build_object('id', id, 'schema', schema, 'name', name, 'values', values)) FROM enums_q), '[]'::json),
  'tables', COALESCE((
    SELECT json_agg(json_build_object(
      'id', t.id,
      'schema', t.schema,
      'name', t.name,
      'sourceDoc', t.source_doc,
      'primaryKey', COALESCE((
        SELECT json_agg(a.attname ORDER BY u.ord)
        FROM pg_constraint con
        JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS u(attnum, ord) ON true
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
        WHERE con.conrelid = t.oid AND con.contype = 'p'
      ), '[]'::json),
      'columns', COALESCE((
        SELECT json_agg(json_build_object(
          'name', a.attname,
          'type', CASE WHEN ty.typtype = 'e' THEN tn.nspname || '.' || ty.typname ELSE format_type(a.atttypid, a.atttypmod) END,
          'enum', CASE WHEN ty.typtype = 'e' THEN tn.nspname || '.' || ty.typname ELSE NULL END,
          'notNull', a.attnotnull,
          'generated', CASE WHEN a.attgenerated <> '' THEN pg_get_expr(ad.adbin, ad.adrelid) ELSE NULL END,
          'default', CASE WHEN a.attgenerated = '' AND ad.adbin IS NOT NULL THEN pg_get_expr(ad.adbin, ad.adrelid) ELSE NULL END,
          'sourceDoc', col_description(t.oid, a.attnum)
        ) ORDER BY a.attnum)
        FROM pg_attribute a
        JOIN pg_type ty ON ty.oid = a.atttypid
        JOIN pg_namespace tn ON tn.oid = ty.typnamespace
        LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
        WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
      ), '[]'::json),
      'uniques', COALESCE((
        SELECT json_agg(json_build_object(
          'name', con.conname,
          'columns', (
            SELECT json_agg(a.attname ORDER BY u.ord)
            FROM unnest(con.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
          )
        ) ORDER BY con.conname)
        FROM pg_constraint con
        WHERE con.conrelid = t.oid AND con.contype = 'u'
      ), '[]'::json),
      'foreignKeys', COALESCE((
        SELECT json_agg(json_build_object(
          'name', con.conname,
          'columns', (
            SELECT json_agg(a.attname ORDER BY u.ord)
            FROM unnest(con.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
          ),
          'target', fn.nspname || '.' || fc.relname,
          'targetColumns', (
            SELECT json_agg(fa.attname ORDER BY u.ord)
            FROM unnest(con.confkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute fa ON fa.attrelid = fc.oid AND fa.attnum = u.attnum
          )
        ) ORDER BY con.conname)
        FROM pg_constraint con
        JOIN pg_class fc ON fc.oid = con.confrelid
        JOIN pg_namespace fn ON fn.oid = fc.relnamespace
        WHERE con.conrelid = t.oid AND con.contype = 'f'
      ), '[]'::json),
      'checks', COALESCE((
        SELECT json_agg(json_build_object(
          'name', con.conname,
          'raw', pg_get_constraintdef(con.oid)
        ) ORDER BY con.conname)
        FROM pg_constraint con
        WHERE con.conrelid = t.oid AND con.contype = 'c'
      ), '[]'::json),
      'excludes', COALESCE((
        SELECT json_agg(json_build_object(
          'kind', 'exclude',
          'name', con.conname,
          'sql', pg_get_constraintdef(con.oid)
        ) ORDER BY con.conname)
        FROM pg_constraint con
        WHERE con.conrelid = t.oid AND con.contype = 'x'
      ), '[]'::json),
      'uniqueIndexes', COALESCE((
        SELECT json_agg(json_build_object(
          'kind', 'unique-index',
          'name', ic.relname,
          'sql', pg_get_indexdef(i.indexrelid)
        ) ORDER BY ic.relname)
        FROM pg_index i
        JOIN pg_class ic ON ic.oid = i.indexrelid
        LEFT JOIN pg_constraint con ON con.conindid = i.indexrelid
        WHERE i.indrelid = t.oid AND i.indisunique AND NOT i.indisprimary AND con.oid IS NULL
      ), '[]'::json),
      'triggers', COALESCE((
        SELECT json_agg(json_build_object(
          'kind', 'trigger',
          'name', tg.tgname,
          'sql', pg_get_triggerdef(tg.oid)
        ) ORDER BY tg.tgname)
        FROM pg_trigger tg
        WHERE tg.tgrelid = t.oid AND NOT tg.tgisinternal AND tg.tgconstraint <> 0
      ), '[]'::json)
    ) ORDER BY t.id)
    FROM tables_q t
  ), '[]'::json)
);
`

export function extractFromPg(url, schemaFilter = []) {
	const filterSql = schemaFilter.length
		? `nspname IN (${schemaFilter.map((s) => `'${s.replace(/'/g, "''")}'`).join(", ")})`
		: "true"
	const query = PG_CATALOG_SQL.replace("__SCHEMA_FILTER__", filterSql)
	let raw
	try {
		raw = execFileSync("psql", [url, "-X", "-q", "-t", "-A", "-c", query], {
			encoding: "utf8",
			maxBuffer: 64 * 1024 * 1024
		})
	} catch (err) {
		throw new Error(`psql failed (${err.message}). Ensure psql is installed and reachable, or use --migrations instead.`)
	}
	const parsed = JSON.parse(raw.trim())
	const tables = parsed.tables.map((t) => {
		const pk = t.primaryKey ?? []
		const uniques = t.uniques ?? []
		const colNames = t.columns.map((c) => c.name)
		const boundsMap = new Map()
		const constraints = []
		for (const ck of t.checks ?? []) {
			const expr = ck.raw.replace(/^CHECK\s*\(([\s\S]*)\)$/i, "$1")
			const cols = referencedColumns(expr, colNames)
			const said = cols.length === 1 ? boundOf(expr) : undefined
			if (said !== undefined) boundsMap.set(cols[0], [...(boundsMap.get(cols[0]) ?? []), said])
			else constraints.push({ kind: "check", name: ck.name, sql: unqualify(expr).replace(SPACE_CLASS, "‹space›") })
		}
		for (const u of t.uniqueIndexes ?? []) constraints.push({ kind: "unique-index", name: u.name, sql: unqualify(u.sql) })
		for (const x of t.excludes ?? []) constraints.push({ kind: "exclude", name: x.name, sql: unqualify(x.sql) })
		for (const tg of t.triggers ?? []) constraints.push({ kind: "trigger", name: tg.name, sql: unqualify(tg.sql) })
		const columns = t.columns.map((c) => {
			const col = {
				name: c.name,
				type: c.type,
				...(c.enum ? { enum: c.enum } : {}),
				notNull: Boolean(c.notNull),
				pk: pk.includes(c.name),
				unique: uniques.some((u) => u.columns.length === 1 && u.columns[0] === c.name),
				...(c.generated != null ? { generated: unqualify(c.generated) } : {}),
				...(c.default != null ? { default: unqualify(c.default) } : {}),
				...(c.sourceDoc ? { sourceDoc: c.sourceDoc } : {})
			}
			const b = boundsMap.get(c.name) ?? []
			if (b.length) col.bounds = b
			return col
		})
		return {
			id: t.id,
			schema: t.schema,
			name: t.name,
			columns,
			primaryKey: pk,
			uniques,
			foreignKeys: t.foreignKeys ?? [],
			constraints,
			inboundRefs: [],
			...(t.sourceDoc ? { sourceDoc: t.sourceDoc } : {})
		}
	})
	const tableMap = new Map(tables.map((t) => [t.id, t]))
	for (const t of tables) {
		for (const fk of t.foreignKeys) {
			const target = tableMap.get(fk.target)
			if (target) target.inboundRefs.push({ from: t.id, fk: fk.name, columns: fk.columns })
		}
	}
	const model = {
		schemas: parsed.schemas?.length ? parsed.schemas : ["public"],
		enums: parsed.enums ?? [],
		tables
	}
	assertValid("schema", model, "pg_catalog schema.json")
	return { model, warnings: [] }
}

function parseArgs(argv) {
	const opts = { migrations: [], pg: null, schemas: [], out: null }
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (a === "--migrations") {
			while (argv[i + 1] && !argv[i + 1].startsWith("--")) opts.migrations.push(argv[++i])
		} else if (a === "--pg") {
			opts.pg = argv[++i]
		} else if (a === "--schemas") {
			opts.schemas = (argv[++i] ?? "").split(",").filter(Boolean)
		} else if (a === "--out") {
			opts.out = argv[++i]
		} else if (a === "-h" || a === "--help") {
			console.log(
				"Usage:\n  node extract-pg.mjs --migrations <dir|file...> --out <schema.json>\n  node extract-pg.mjs --pg <url> [--schemas s1,s2] --out <schema.json>"
			)
			process.exit(0)
		} else {
			throw new Error(`Unknown argument: ${a}`)
		}
	}
	if (!opts.out) throw new Error("Missing required --out <schema.json>")
	if (!opts.migrations.length && !opts.pg) throw new Error("Provide either --migrations <paths...> or --pg <url>")
	if (opts.migrations.length && opts.pg) throw new Error("Pass only one of --migrations or --pg")
	return opts
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const opts = parseArgs(process.argv.slice(2))
	const { model, warnings } = opts.pg ? extractFromPg(opts.pg, opts.schemas) : extractFromMigrations(opts.migrations)
	writeFileSync(opts.out, `${JSON.stringify(model, null, 2)}\n`)
	const colCount = model.tables.reduce((n, t) => n + t.columns.length, 0)
	const bySchema = model.schemas.map((s) => `${s}:${model.tables.filter((t) => t.schema === s).length}`).join(", ")
	console.log(
		`[extract-pg] wrote ${opts.out}: ${model.tables.length} tables (${bySchema}), ${colCount} columns, ${model.enums.length} enums${warnings.length ? `, ${warnings.length} warnings` : ""}`
	)
}
