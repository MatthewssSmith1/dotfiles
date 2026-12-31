// Behavior checks for the schema-doc skill's views: `node schema_doc.mjs <skill-dir> <empty-work-dir> [chrome]`.
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const [skill, work, chrome] = process.argv.slice(2)
const { loadViews } = await import(join(skill, "scripts/views.mjs"))
const { createSchemaDocServer } = await import(join(skill, "scripts/serve.mjs"))
const site = join(work, "site"), manifest = join(work, "views.json")
const write = (name, value) => writeFileSync(join(work, `${name}.json`), JSON.stringify(value))
const run = (script, ...args) => spawnSync(process.execPath, [join(skill, "scripts", script), "--views", manifest, ...args], { encoding: "utf8" })

const table = (name, columns, refs = []) => ({
	id: `s.${name}`, schema: "s", name, primaryKey: [columns[0]], uniques: [], constraints: [], inboundRefs: [],
	columns: columns.map((c, i) => ({ name: c, type: "text", notNull: true, pk: i === 0, unique: false })),
	foreignKeys: refs.map(([column, to]) => ({ name: `fk_${name}_${to}`, columns: [column], target: `s.${to}`, targetColumns: ["id"] }))
})
const layer = (...tables) => {
	for (const t of tables) t.inboundRefs = tables.flatMap((f) => f.foreignKeys.filter((k) => k.target === t.id).map((k) => ({ from: f.id, fk: k.name, columns: k.columns })))
	return { schemas: ["s"], enums: [], tables }
}
const chapters = (...ids) => [{ id: "main", title: "Main", hue: 9, intro: "Tables.", groups: [{ title: "All", nodes: ids.map((id) => ({ table: id })) }] }]
const overview = { lead: "Lead." }

// Base has `a`. Topic one renames it to `c`, reuses the name `a` and adds `tmp`. Topic two renames a column again, adds `d` and drops the rest.
write("base", layer(table("a", ["id", "x"]), table("b", ["id", "a_id"], [["a_id", "a"]])))
write("one", layer(table("c", ["id", "y"]), table("a", ["id", "fresh"]), table("tmp", ["id"]), table("b", ["id", "a_id"], [["a_id", "c"]])))
write("two", layer(table("c", ["id", "z"]), table("a", ["id", "fresh"]), table("d", ["id", "c_id"], [["c_id", "c"]])))
write("one-renames", { tables: { "s.c": "s.a" }, columns: { "s.c": { y: "x" } } })
write("two-renames", { columns: { "s.c": { z: "y" } } })
write("base-editorial", {
	docId: "views-test", title: "Test schema", overview, chapters: chapters("s.a", "s.b"),
	tables: { "s.a": { summary: "Old A.", columns: { id: "Its ID.", x: "The X." } }, "s.b": { summary: "A B.", columns: { id: "Its ID.", a_id: "The A." } } }
})
write("one-editorial", {
	title: "First", overview, chapters: chapters("s.c", "s.a"),
	tables: { "s.c": { summary: "A C.", columns: {}, changeNote: "one" }, "s.a": { summary: "New A.", columns: { id: "ID.", fresh: "F." } }, "s.tmp": { summary: "Tmp.", columns: { id: "ID." } } }
})
write("two-editorial", { title: "Second", overview, chapters: chapters("s.c", "s.d"), tables: { "s.c": { changeNote: "two" }, "s.d": { summary: "A D.", columns: { id: "ID.", c_id: "The C." } } } })
// Both topics use the same decision ID
const decisions = (title) => ({ items: [{ id: "same", status: "open", title, summary: "S.", recommendation: "R.", why: "W." }] })
write("one-decisions", decisions("First choice"))
write("two-decisions", decisions("Second choice"))
const topic = (id, status) => ({ id, title: id, status, schema: `${id}.json`, renames: `${id}-renames.json`, editorial: `${id}-editorial.json`, decisions: `${id}-decisions.json` })
const views = { layers: [{ id: "base", title: "Base", schema: "base.json", editorial: "base-editorial.json" }, topic("one", "agreed"), topic("two", "draft")] }
write("views", views)

const build = () => {
	for (const [script, flag] of [["render.mjs", "--out"], ["verify.mjs", "--site"]]) {
		const r = run(script, flag, site)
		assert.equal(r.status, 0, `${script}: ${r.stdout}${r.stderr}`)
	}
	return Object.fromEntries(loadViews(manifest).views.map((v) => [v.view.id, v]))
}
const opensOn = () => /location\.replace\("\.\/(\w+)\//.exec(readFileSync(join(site, "index.html"), "utf8"))[1]

// Each view shows its own diff, and prose follows a renamed table
const built = build()
assert.deepEqual(Object.keys(built), ["current", "pending", "one", "two"])
assert.equal(opensOn(), "pending")
assert.equal(built.current.diff, null)
assert.deepEqual(built.pending.diff.tables.map((t) => `${t.id} ${t.status}`), ["s.a added", "s.b removed", "s.c renamed", "s.d added"])
assert.deepEqual(built.pending.editorial.tables["s.c"], { summary: "A C.", columns: { id: "Its ID.", z: "The X." }, changeNote: "one: one\ntwo: two" })
// A change the topic's chapters leave out still shows
assert.deepEqual(built.one.editorial.chapters.at(-1).groups[0].nodes.map((n) => n.table), ["s.b", "s.tmp"])

// A bad reference stops the build
write("views", { ...views, current: "nope" })
const bad = run("render.mjs", "--out", site)
assert.notEqual(bad.status, 0)
assert.match(bad.stderr, /unknown layer nope/)

if (chrome) await commentsFollowTheirTopic()

// Once every topic has merged, the site opens on the current schema
write("views", { ...views, current: "two" })
spawnSync("rm", ["-r", "--", join(site, "pending")])
assert.equal(build().one.view.status, "merged")
assert.equal(opensOn(), "current")

/** Comment on topic two's card from All, then look for it in each topic. */
async function commentsFollowTheirTopic() {
	const script = `<!doctype html><iframe style="width:1200px;height:800px"></iframe><script type="module">
const frame = document.querySelector("iframe"), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const open = (path) => new Promise((r) => { frame.onload = () => r(frame.contentDocument); frame.src = path })
const until = async (what, get) => { for (let i = 0; i < 100; i++) { const v = await get(); if (v) return v; await sleep(50) } throw Error("timed out: " + what) }
const count = async (path) => { const d = await open(path); await until("load", () => d.querySelector("#drawer-sync, .cmt-drawer [role=status]")?.title === "Saved"); return d.querySelector("#comments-count").textContent }
let result
try {
	const d = await open("/pending/decisions.html")
	d.querySelector('[data-comment-trigger="decision:two--same"]').click()
	const area = await until("editor", () => d.querySelector(".thread-list textarea"))
	area.value = "From All"
	area.dispatchEvent(new Event("input"))
	d.querySelector("[data-done]").click()
	const threads = await until("save", async () => { const t = await (await fetch("/api/threads")).json(); return t.length && t })
	result = { anchor: threads[0].anchor, one: await count("/one/decisions.html"), two: await count("/two/decisions.html"), all: await count("/pending/decisions.html") }
} catch (e) { result = { error: String(e) } }
fetch("/result", { method: "POST", body: JSON.stringify(result) })
</script>`
	let report
	const reported = new Promise((resolve, reject) => { report = resolve; setTimeout(() => reject(Error("Chrome reported nothing in 30s")), 30000).unref() })
	const server = createSchemaDocServer({
		siteDir: site, dataDir: join(work, "data"),
		extraHandler: async (req, res, url) => {
			if (url.pathname === "/test.html") { res.writeHead(200, { "Content-Type": "text/html" }).end(script); return true }
			if (url.pathname !== "/result") return
			let body = ""
			for await (const chunk of req) body += chunk
			res.end()
			report(JSON.parse(body))
			return true
		}
	})
	await new Promise((r) => server.listen(0, "127.0.0.1", r))
	const browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${join(work, "chrome")}`, `http://127.0.0.1:${server.address().port}/test.html`], { stdio: "ignore" })
	const closed = new Promise((r) => browser.on("exit", r).on("error", r))
	try {
		assert.deepEqual(await reported, {
			anchor: { id: "decision:same", page: "decisions.html", label: "Second choice", view: "two" }, one: "0", two: "1", all: "1"
		})
	} finally {
		browser.kill()
		await closed
		server.closeAllConnections()
		server.close()
	}
}
