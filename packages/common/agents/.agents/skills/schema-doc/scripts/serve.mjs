import { randomUUID } from "node:crypto"
import {
	closeSync, createReadStream, fsyncSync, mkdirSync, openSync, readFileSync,
	realpathSync, renameSync, rmSync, statSync, writeFileSync
} from "node:fs"
import { createServer } from "node:http"
import { isAbsolute, extname, join, relative, sep } from "node:path"
import { pipeline } from "node:stream/promises"
import { parseArgs } from "node:util"
import { isMain } from "./validate.mjs"

function inside(root, path) {
	const rel = relative(root, path)
	return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

function threadStore(data) {
	const file = join(data, "threads.json")
	function load() {
		try {
			const threads = JSON.parse(readFileSync(file, "utf8"))
			if (!Array.isArray(threads)) throw Error("Expected an array in threads.json")
			return threads
		} catch (error) {
			if (error.code === "ENOENT") return []
			throw error
		}
	}

	/** Keep revision check through rename synchronous so concurrent PUTs cannot interleave. */
	function save(thread) {
		const threads = load()
		const index = threads.findIndex((t) => t.id === thread.id)
		if (thread.revision !== (threads[index]?.revision ?? 0)) return null
		thread.revision++
		threads[index < 0 ? threads.length : index] = thread
		const temp = join(data, `${randomUUID()}.tmp`)
		try {
			writeFileSync(temp, JSON.stringify(threads) + "\n", { flag: "wx", mode: 0o600, flush: true })
			renameSync(temp, file)
			const dir = openSync(data, "r")
			try {
				fsyncSync(dir)
			} finally {
				closeSync(dir)
			}
		} finally {
			rmSync(temp, { force: true })
		}
		return thread
	}
	return { load, save }
}

const nonempty = (value) => typeof value === "string" && value.trim() !== ""
function valid(t, id) {
	return (
		nonempty(id) && t?.id === id &&
		t.anchor != null && (nonempty(t.anchor) || (typeof t.anchor === "object" && !Array.isArray(t.anchor))) &&
		["open", "closed"].includes(t.status) &&
		Number.isSafeInteger(t.revision) && t.revision >= 0 &&
		Array.isArray(t.messages) && t.messages.length > 0 &&
		t.messages.every((m) => nonempty(m?.id) && ["Human", "Agent"].includes(m.author) && nonempty(m.text))
	)
}

function localWrite({ headers }) {
	if (headers["sec-fetch-site"] && headers["sec-fetch-site"] !== "same-origin") return false
	const host = headers.host
	if (!host) return false
	const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
	if (!headers.origin) return local
	return headers.origin === `https://${host}` || (local && headers.origin === `http://${host}`)
}

const types = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".json": "application/json",
	".svg": "image/svg+xml",
	".woff2": "font/woff2",
	".png": "image/png"
}

export function createSchemaDocServer({ siteDir, dataDir, extraHandler }) {
	const root = realpathSync(siteDir)
	mkdirSync(dataDir, { recursive: true, mode: 0o700 })
	const data = realpathSync(dataDir)
	if (inside(root, data)) throw Error("--data must be outside --site")
	const threads = threadStore(data)

	return createServer(async (req, res) => {
		res.setHeader("Cache-Control", "no-store")
		res.setHeader("X-Content-Type-Options", "nosniff")
		function json(status, value) {
			res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" })
			res.end(JSON.stringify(value))
		}
		const fail = (status, error) => json(status, { error })
		try {
			const url = new URL(req.url, "http://localhost")
			if (await extraHandler?.(req, res, url) === true) return
			if (req.method === "GET" && url.pathname === "/api/health") return json(200, { ok: true, threads: true })
			if (req.method === "GET" && url.pathname === "/api/threads") return json(200, threads.load())
			const match = /^\/api\/threads\/([^/]+)$/.exec(url.pathname)
			if (match && req.method === "PUT") {
				if (!localWrite(req)) return fail(403, "Forbidden origin")
				if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
					return fail(415, "Expected application/json")
				}
				const chunks = []
				let size = 0
				for await (const chunk of req) {
					size += chunk.length
					if (size > 256 * 1024) return fail(413, "Thread exceeds 256 KiB")
					chunks.push(chunk)
				}
				let body
				try {
					body = JSON.parse(Buffer.concat(chunks).toString())
				} catch {
					return fail(400, "Invalid JSON")
				}
				if (!valid(body, decodeURIComponent(match[1]))) return fail(400, "Invalid thread")
				const saved = threads.save(body)
				return saved ? json(200, saved) : fail(409, "Stale revision")
			}
			if (!["GET", "HEAD"].includes(req.method)) return fail(405, "Method not allowed")
			const path = decodeURIComponent(url.pathname)
			if (path.includes("\0") || path.includes("\\") || path.split("/").includes("..")) return fail(400, "Invalid path")
			const target = realpathSync(join(root, path.endsWith("/") ? `${path}index.html` : path))
			if (!inside(root, target)) return fail(404, "Not found")
			const stat = statSync(target)
			if (!stat.isFile()) return fail(404, "Not found")
			res.writeHead(200, {
				"Content-Type": types[extname(target).toLowerCase()] ?? "application/octet-stream",
				"Content-Length": stat.size
			})
			if (req.method === "HEAD") return res.end()
			await pipeline(createReadStream(target), res)
		} catch (error) {
			if (res.headersSent || res.destroyed) return res.destroy()
			if (error instanceof URIError || error.code === "ERR_INVALID_URL") return fail(400, "Invalid URL")
			if (["ENOENT", "ENOTDIR", "EACCES"].includes(error.code)) return fail(404, "Not found")
			console.error(error)
			fail(500, "Server error")
		}
	})
}

if (isMain(import.meta.url)) {
	const { values: { site, data, host, port } } = parseArgs({ options: {
		site: { type: "string" }, data: { type: "string" },
		host: { type: "string", default: "127.0.0.1" },
		port: { type: "string", default: process.env.PORT || "0" }
	} })
	if (!site || !data) throw Error("Usage: node serve.mjs --site <dir> --data <dir> [--host <addr>] [--port <num>]")
	createSchemaDocServer({ siteDir: site, dataDir: data }).listen(Number(port), host, function () {
		console.log(`http://${host.includes(":") ? `[${host}]` : host}:${this.address().port}/`)
	})
}
