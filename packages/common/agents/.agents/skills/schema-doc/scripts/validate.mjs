import { readFileSync, realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"

export function isMain(metaUrl) {
	if (!process.argv[1]) return false
	try {
		return realpathSync(fileURLToPath(metaUrl)) === realpathSync(process.argv[1])
	} catch {
		return false
	}
}

const SCHEMAS_DIR = new URL("../schemas/", import.meta.url)

const schemaCache = new Map()

export function loadSchema(name) {
	if (!schemaCache.has(name)) {
		const path = new URL(`${name}.schema.json`, SCHEMAS_DIR)
		schemaCache.set(name, JSON.parse(readFileSync(path, "utf8")))
	}
	return schemaCache.get(name)
}

function resolveRef(root, ref) {
	if (!ref.startsWith("#/")) throw new Error(`Unsupported $ref: ${ref}`)
	const parts = ref.slice(2).split("/")
	let cur = root
	for (const part of parts) {
		cur = cur?.[part]
		if (cur === undefined) throw new Error(`Unresolved $ref: ${ref}`)
	}
	return cur
}

function typeOf(value) {
	if (value === null) return "null"
	if (Array.isArray(value)) return "array"
	return typeof value
}

function checkType(expected, value) {
	const actual = typeOf(value)
	if (expected === "integer") return typeof value === "number" && Number.isInteger(value)
	if (expected === "number") return typeof value === "number" && Number.isFinite(value)
	return actual === expected
}

function validateNode(root, schema, value, path, errors) {
	if (errors.length >= 40) return
	if (schema.$ref) {
		return validateNode(root, resolveRef(root, schema.$ref), value, path, errors)
	}
	if (schema.type) {
		const types = Array.isArray(schema.type) ? schema.type : [schema.type]
		if (!types.some((t) => checkType(t, value))) {
			errors.push(`${path}: expected ${types.join("|")}, got ${typeOf(value)}`)
			return
		}
	}
	if (schema.enum && !schema.enum.includes(value)) {
		errors.push(`${path}: expected one of ${JSON.stringify(schema.enum)}, got ${JSON.stringify(value)}`)
	}
	if (typeof value === "string") {
		if (schema.minLength !== undefined && value.length < schema.minLength) {
			errors.push(`${path}: string length ${value.length} < minLength ${schema.minLength}`)
		}
		if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) {
			errors.push(`${path}: string ${JSON.stringify(value)} does not match /${schema.pattern}/`)
		}
	}
	if (typeof value === "number") {
		if (schema.minimum !== undefined && value < schema.minimum) {
			errors.push(`${path}: number ${value} < minimum ${schema.minimum}`)
		}
		if (schema.maximum !== undefined && value > schema.maximum) {
			errors.push(`${path}: number ${value} > maximum ${schema.maximum}`)
		}
	}
	if (Array.isArray(value)) {
		if (schema.minItems !== undefined && value.length < schema.minItems) {
			errors.push(`${path}: array length ${value.length} < minItems ${schema.minItems}`)
		}
		if (schema.items) {
			for (let i = 0; i < value.length; i++) {
				validateNode(root, schema.items, value[i], `${path}[${i}]`, errors)
			}
		}
	}
	if (value !== null && typeof value === "object" && !Array.isArray(value)) {
		if (schema.required) {
			for (const req of schema.required) {
				if (!Object.prototype.hasOwnProperty.call(value, req)) {
					errors.push(`${path}: missing required property "${req}"`)
				}
			}
		}
		const props = schema.properties ?? {}
		for (const [k, v] of Object.entries(value)) {
			const childPath = path === "$" ? `$.${k}` : `${path}.${k}`
			if (Object.prototype.hasOwnProperty.call(props, k)) {
				validateNode(root, props[k], v, childPath, errors)
			} else if (schema.additionalProperties === false) {
				errors.push(`${childPath}: unexpected property`)
			} else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
				validateNode(root, schema.additionalProperties, v, childPath, errors)
			}
		}
	}
}

export function validateData(schemaName, data) {
	const schema = loadSchema(schemaName)
	const errors = []
	validateNode(schema, schema, data, "$", errors)
	return errors
}

export function assertValid(schemaName, data, label = schemaName) {
	const errors = validateData(schemaName, data)
	if (errors.length) {
		throw new Error(`${label} failed ${schemaName}.schema.json validation:\n  ${errors.join("\n  ")}`)
	}
}

if (isMain(import.meta.url)) {
	const [, , schemaName, jsonPath] = process.argv
	if (!schemaName || !jsonPath) {
		console.error("Usage: node validate.mjs <schema|editorial|diff|proposals|lifecycles|decisions|examples|views> <file.json>")
		process.exit(2)
	}
	const data = JSON.parse(readFileSync(jsonPath, "utf8"))
	const errors = validateData(schemaName, data)
	if (errors.length) {
		console.error(`FAIL ${jsonPath} (${schemaName}.schema.json):\n  ${errors.join("\n  ")}`)
		process.exit(1)
	}
	console.log(`ok  ${jsonPath} (${schemaName}.schema.json)`)
}
