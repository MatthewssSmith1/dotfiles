(() => {
	const $ = (s, root = document) => root.querySelector(s)
	const $$ = (s, root = document) => [...root.querySelectorAll(s)]
	const root = document.documentElement
	const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])

	// Theme toggle
	$("#theme")?.addEventListener("click", () => {
		const dark = root.classList.toggle("dark")
		localStorage.setItem("schema-doc:theme", dark ? "dark" : "light")
	})

	// Mobile sheet toggle
	const sidebar = $("#sidebar")
	const toggle = $("#side-toggle")
	const backdrop = $("#side-backdrop")
	const isMobile = () => matchMedia("(max-width: 960px)").matches
	const setSide = (open) => {
		if (!sidebar) return
		sidebar.classList.toggle("open", open)
		backdrop?.classList.toggle("open", open)
		toggle?.setAttribute("aria-expanded", String(open))
	}
	toggle?.addEventListener("click", () => setSide(!sidebar?.classList.contains("open")))
	backdrop?.addEventListener("click", () => setSide(false))
	sidebar?.addEventListener("click", (e) => {
		if (e.target.closest("a") && isMobile()) setSide(false)
	})

	// Smooth scroll & flash target
	const flash = (el) => {
		el.classList.remove("flash")
		void el.offsetWidth
		el.classList.add("flash")
		setTimeout(() => el.classList.remove("flash"), 1600)
	}
	const jump = (id) => {
		const el = document.getElementById(id)
		if (!el) return
		// If hidden under source filter or Changed-only view, relax filters so the target is visible
		if (root.dataset.diffView === "changed" && el.offsetParent === null && activeSource !== "all") {
			setActiveSource("all")
		}
		if (root.dataset.diffView === "changed" && el.offsetParent === null) {
			setDiffView("all")
		}
		if (el.classList.contains("prop-item")) {
			const cardDet = el.closest(".prop-card-details")
			if (cardDet) cardDet.open = true
			const det = $(".prop-details", el)
			if (det) det.open = true
		}
		history.pushState(null, "", `#${id}`)
		el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })
		flash(el)
	}
	document.addEventListener("click", (e) => {
		const a = e.target.closest('a[href^="#"]')
		if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return
		const id = decodeURIComponent(a.getAttribute("href").slice(1))
		if (!document.getElementById(id)) return
		e.preventDefault()
		jump(id)
	})

	// Lifecycles TOC scrollspy
	const lcToc = $(".lc-toc")
	if (lcToc) {
		const links = new Map($$("a", lcToc).map((a) => [a.hash.slice(1), a]))
		const spy = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (e.isIntersecting) {
						links.forEach((a) => a.classList.remove("active"))
						links.get(e.target.id)?.classList.add("active")
					}
				}
			},
			{ rootMargin: "-15% 0px -70% 0px" }
		)
		$$(".lc").forEach((s) => spy.observe(s))
	}

	// Diff view toggle (Changed | All) + multi-source filter
	const diffSeg = $("#diff-seg")
	const sourceSeg = $("#source-seg")
	const cardFilterBtns = $$(".card-filter-btn")
	const sourceTagged = $$("[data-change-sources]")
	const hasSource = (el, src) => (el.dataset.changeSources || "").split(" ").includes(src)
	const hasOwnSource = (el, src) => (el.dataset.ownSources || "").split(" ").includes(src)
	let activeSource = "all"

	const openChangedChapters = () => {
		if (root.dataset.diffView !== "changed") return
		const changedChs = $$('#outline details.out-ch[data-has-changes="true"]').filter(
			(d) => activeSource === "all" || hasSource(d, activeSource)
		)
		if (changedChs.length > 0 && changedChs.length <= 3) {
			for (const d of changedChs) d.open = true
		}
	}
	const applySourceFilter = () => {
		root.dataset.activeSource = activeSource
		if (sourceSeg) {
			$$("button", sourceSeg).forEach((b) =>
				b.setAttribute("aria-checked", String(b.dataset.sourceFilter === activeSource))
			)
		}
		for (const btn of cardFilterBtns) {
			const on = btn.dataset.cardFilter === activeSource
			btn.setAttribute("aria-pressed", String(on))
			btn.textContent = on ? "Focused" : "Focus"
			btn.closest(".diff-summary")?.classList.toggle("is-focused", on)
		}
		for (const el of sourceTagged) {
			if (activeSource === "all") {
				el.removeAttribute("data-source-hidden")
				el.removeAttribute("data-source-ancestor-only")
			} else {
				const match = hasSource(el, activeSource)
				if (match) el.removeAttribute("data-source-hidden")
				else el.setAttribute("data-source-hidden", "true")
				if (el.tagName === "ARTICLE") {
					if (match && !hasOwnSource(el, activeSource)) el.setAttribute("data-source-ancestor-only", "true")
					else el.removeAttribute("data-source-ancestor-only")
				}
			}
		}
		openChangedChapters()
		applyFacetFilter()
	}
	const setActiveSource = (src) => {
		activeSource = src
		if (src !== "all" && root.dataset.diffView !== "changed") {
			root.dataset.diffView = "changed"
			if (diffSeg) {
				$$("button", diffSeg).forEach((b) => b.setAttribute("aria-checked", String(b.dataset.diffToggle === "changed")))
			}
		}
		applySourceFilter()
	}
	const setDiffView = (view) => {
		root.dataset.diffView = view
		if (diffSeg) {
			$$("button", diffSeg).forEach((b) => b.setAttribute("aria-checked", String(b.dataset.diffToggle === view)))
		}
		if (view === "all" && activeSource !== "all") {
			activeSource = "all"
			applySourceFilter()
			return
		}
		openChangedChapters()
		applyFacetFilter()
	}
	if (diffSeg) {
		$$("button", diffSeg).forEach((b) =>
			b.addEventListener("click", () => setDiffView(b.dataset.diffToggle))
		)
	}
	if (sourceSeg) {
		$$("button", sourceSeg).forEach((b) =>
			b.addEventListener("click", () => setActiveSource(b.dataset.sourceFilter))
		)
	}
	for (const btn of cardFilterBtns) {
		btn.addEventListener("click", () => {
			const src = btn.dataset.cardFilter
			setActiveSource(activeSource === src ? "all" : src)
		})
	}

	// Facet filter (optional)
	const tables = $$("article.tbl")
	const outlineLinks = $$("#outline ul a")
	const outlineChapters = $$("#outline details.out-ch")
	const outlineGroups = $$("#outline .out-group")
	const countEl = $("#live-count")
	const facetSeg = $("#facet-seg")
	let facetFilter = "all"

	const isTableActiveInChanged = (t) => {
		if (!t.dataset.diff || t.dataset.diff === "unchanged") return false
		return activeSource === "all" || hasOwnSource(t, activeSource)
	}

	const updateLiveCount = () => {
		if (!countEl) return
		const diffView = root.dataset.diffView
		const parts = []
		if (diffView === "changed") {
			const changed = tables.filter(isTableActiveInChanged).length
			parts.push(`${changed} changed of ${tables.length} tables`)
		}
		if (facetFilter !== "all") {
			const visible = tables.filter((t) => (diffView !== "changed" || isTableActiveInChanged(t)) && t.dataset.facet === facetFilter).length
			parts.push(`${visible} ${facetFilter}`)
		}
		countEl.textContent = parts.join(" · ")
	}

	const applyFacetFilter = () => {
		const onlyChanged = root.dataset.diffView === "changed"
		const linkMatches = (a) =>
			a.dataset.facet === facetFilter &&
			(!onlyChanged || (a.dataset.diff !== "unchanged" && (activeSource === "all" || hasSource(a, activeSource))))
		for (const t of tables) {
			const on = facetFilter === "all" || t.dataset.facet === facetFilter
			t.classList.toggle("dim", !on)
		}
		for (const a of outlineLinks) a.classList.toggle("dim", facetFilter !== "all" && a.dataset.facet !== facetFilter)
		for (const ch of outlineChapters) {
			const hasMatch = facetFilter === "all" || $$("ul a", ch).some(linkMatches)
			ch.classList.toggle("dim", !hasMatch)
		}
		for (const g of outlineGroups) {
			const list = g.nextElementSibling
			const hasMatch = facetFilter === "all" || (list ? $$("a", list).some(linkMatches) : false)
			g.classList.toggle("dim", !hasMatch)
		}
		for (const n of $$(".diagram .node")) n.classList.toggle("dim", facetFilter !== "all" && n.dataset.facet !== facetFilter)
		updateLiveCount()
	}
	if (facetSeg) {
		$$("button", facetSeg).forEach((b) =>
			b.addEventListener("click", () => {
				facetFilter = b.dataset.filter
				$$("button", facetSeg).forEach((x) => x.setAttribute("aria-checked", String(x === b)))
				applyFacetFilter()
			})
		)
	}
	openChangedChapters()
	applyFacetFilter()

	// Scrollspy over tables (schema page)
	const outline = $("#outline")
	if (outline && tables.length) {
		const byId = new Map(outlineLinks.map((a) => [a.getAttribute("href").slice(1), a]))
		let active
		const spy = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue
					const link = byId.get(e.target.id)
					if (!link || link === active) continue
					active?.classList.remove("active")
					active = link
					link.classList.add("active")
					const ch = link.closest("details")
					for (const d of $$("#outline details")) d.open = d === ch
					const r = link.getBoundingClientRect()
					const br = outline.getBoundingClientRect()
					if (r.top < br.top + 40 || r.bottom > br.bottom - 40) outline.scrollTop += r.top - br.top - br.height / 3
				}
			},
			{ rootMargin: "-20px 0px -75% 0px" }
		)
		tables.forEach((t) => spy.observe(t))
	}

	// Enum data & popover
	const enumScript = $("#enum-data")
	const enumData = enumScript ? JSON.parse(enumScript.textContent) : {}
	const enumDiffScript = $("#enum-diff-data")
	const enumDiffData = enumDiffScript ? JSON.parse(enumDiffScript.textContent) : {}
	const pop = $("#enum-pop")
	let enumOwner
	const closeEnum = () => {
		if (!pop) return
		pop.hidden = true
		enumOwner?.setAttribute("aria-expanded", "false")
		enumOwner = undefined
	}
	const openEnum = (btn) => {
		if (!pop) return
		if (enumOwner === btn) return closeEnum()
		closeEnum()
		const id = btn.dataset.enum
		const values = enumData[id] ?? []
		const diff = enumDiffData[id]
		const added = new Set(diff?.addedValues ?? [])
		const removed = diff?.removedValues ?? []
		const items = [
			...values.map((v) => `<li class="${added.has(v) ? "enum-added" : ""}">${escHtml(v)}</li>`),
			...removed.filter((v) => !values.includes(v)).map((v) => `<li class="enum-removed">${escHtml(v)}</li>`)
		]
		pop.innerHTML = `<h5>${escHtml(id)}<span>${values.length} values</span></h5><ul>${items.join("")}</ul>`
		pop.setAttribute("aria-label", `Values of ${id}`)
		pop.hidden = false
		const r = btn.getBoundingClientRect()
		const w = pop.offsetWidth
		pop.style.left = `${Math.max(8, Math.min(r.left + scrollX, scrollX + innerWidth - w - 12))}px`
		const below = r.bottom + 6 + pop.offsetHeight < innerHeight
		pop.style.top = `${(below ? r.bottom + 6 : r.top - 6 - pop.offsetHeight) + scrollY}px`
		btn.setAttribute("aria-expanded", "true")
		enumOwner = btn
	}
	document.addEventListener("click", (e) => {
		const btn = e.target.closest(".enum")
		if (btn) return openEnum(btn)
		if (pop && !e.target.closest("#enum-pop")) closeEnum()
	})

	// Search over tables, columns, enums (schema page)
	const input = $("#search")
	const results = $("#results")
	if (input && results && outline) {
		const index = []
		for (const t of tables) {
			const short = t.id.includes(".") ? t.id.slice(t.id.indexOf(".") + 1) : t.id
			const summary = $(".summary", t)?.textContent ?? ""
			index.push({ kind: "table", key: short, label: t.id, sub: summary, id: t.id, facet: t.dataset.facet ?? "", diff: t.dataset.diff ?? "unchanged" })
			for (const tr of $$(":scope > .tbl-body tr[data-col]", t)) {
				index.push({
					kind: "column",
					key: tr.dataset.col,
					label: `${short}.${tr.dataset.col}`,
					sub: $(".col-m-text", tr)?.textContent ?? $("td.m", tr)?.textContent ?? "",
					id: tr.id,
					facet: t.dataset.facet ?? "",
					diff: tr.dataset.diff ?? t.dataset.diff ?? "unchanged"
				})
			}
		}
		for (const [id, values] of Object.entries(enumData)) {
			const use = $(`.enum[data-enum="${CSS.escape(id)}"]`)
			index.push({
				kind: "enum",
				key: id.includes(".") ? id.slice(id.indexOf(".") + 1) : id,
				label: id,
				sub: values.join(", "),
				id: use?.closest("tr")?.id ?? "",
				enumId: id,
				values
			})
		}
		let sel = 0
		const mark = (text, q) => {
			const i = text.toLowerCase().indexOf(q)
			return i < 0 ? escHtml(text) : `${escHtml(text.slice(0, i))}<mark>${escHtml(text.slice(i, i + q.length))}</mark>${escHtml(text.slice(i + q.length))}`
		}
		const score = (item, q) => {
			const k = item.key.toLowerCase()
			if (k === q) return 0
			if (k.startsWith(q)) return 1
			if (k.includes(q)) return 2
			if (item.label.toLowerCase().includes(q)) return 3
			if (item.kind === "enum" && item.values.some((v) => v.toLowerCase().includes(q))) return 4
			return -1
		}
		const order = { table: 0, enum: 1, column: 2 }
		const renderResults = () => {
			const q = input.value.trim().toLowerCase()
			if (!q) {
				results.hidden = true
				outline.hidden = false
				return
			}
			const hits = index
				.map((item) => ({ item, s: score(item, q) }))
				.filter((h) => h.s >= 0 && (facetFilter === "all" || !h.item.facet || h.item.facet === facetFilter))
				.sort((a, b) => a.s - b.s || order[a.item.kind] - order[b.item.kind] || a.item.label.localeCompare(b.item.label))
				.slice(0, 60)
			sel = 0
			results.innerHTML = hits.length
				? hits
						.map(
							({ item }, i) =>
								`<a href="#${item.id}" data-i="${i}"${item.enumId ? ` data-enum-open="${escHtml(item.enumId)}"` : ""} class="${i === 0 ? "sel" : ""}"><span class="r-kind">${item.kind}</span><span class="r-main">${mark(item.label, q)}</span><span class="r-sub">${escHtml(item.sub)}</span></a>`
						)
						.join("")
				: `<p class="empty">No table, column or enum matches “${escHtml(q)}”.</p>`
			results.hidden = false
			outline.hidden = true
		}
		input.addEventListener("input", renderResults)
		input.addEventListener("keydown", (e) => {
			const items = $$("a", results)
			if (e.key === "ArrowDown" || e.key === "ArrowUp") {
				e.preventDefault()
				if (!items.length) return
				items[sel]?.classList.remove("sel")
				sel = (sel + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length
				items[sel].classList.add("sel")
				items[sel].scrollIntoView({ block: "nearest" })
			} else if (e.key === "Enter") {
				e.preventDefault()
				items[sel]?.click()
			} else if (e.key === "Escape") {
				input.value = ""
				renderResults()
				input.blur()
			}
		})
		results.addEventListener("click", (e) => {
			const a = e.target.closest("a[data-enum-open]")
			if (!a) return
			setTimeout(() => {
				const btn = $(`.enum[data-enum="${CSS.escape(a.dataset.enumOpen)}"]`)
				if (btn) openEnum(btn)
			}, 350)
		})
		document.addEventListener("keydown", (e) => {
			if (e.key === "/" && !e.target.closest("input, textarea")) {
				e.preventDefault()
				if (isMobile()) setSide(true)
				input.focus()
				input.select()
			}
		})
	}

	// Diagram hover highlighting
	for (const svg of $$("svg.diagram")) {
		const group = $(".edges", svg)
		const edges = $$(".edge", svg)
		for (const node of $$(".node", svg)) {
			const id = node.dataset.table
			node.addEventListener("mouseenter", () => {
				group?.classList.add("focus")
				for (const e of edges) if (e.dataset.from === id || e.dataset.to === id) e.classList.add("hl")
				const refs = (node.dataset.refs ?? "").split(" ")
				for (const n of $$(".node", svg)) if (refs.includes(n.dataset.table) || (n.dataset.refs ?? "").split(" ").includes(id)) n.classList.add("hl")
				node.classList.add("hl")
			})
			node.addEventListener("mouseleave", () => {
				group?.classList.remove("focus")
				edges.forEach((e) => e.classList.remove("hl"))
				$$(".node.hl", svg).forEach((n) => n.classList.remove("hl"))
			})
		}
	}

	// Review comments (localStorage keyed by docId)
	const docId = root.dataset.docId || "default"
	const docTitle = root.dataset.docTitle || document.title
	const storageKey = `schema-doc:comments:${docId}`
	const commentsBtn = $("#comments-btn")
	const commentsCountEl = $("#comments-count")
	const copyBtn = $("#copy-comments")
	const commentsPop = $("#comments-pop")

	const loadComments = () => {
		try {
			return JSON.parse(localStorage.getItem(storageKey) || "{}")
		} catch {
			return {}
		}
	}
	const saveComments = (map) => {
		localStorage.setItem(storageKey, JSON.stringify(map))
	}

	let comments = loadComments()

	const targetMetaOf = (el) => ({
		targetId: el.dataset.commentTarget,
		kind: el.dataset.commentKind || "note",
		label: el.dataset.commentLabel || el.dataset.commentTarget,
		meta: el.dataset.commentMeta || ""
	})

	const findTargetHost = (targetId) =>
		$(`[data-comment-target="${CSS.escape(targetId)}"]`)

	const removeEditorFor = (targetId) => {
		const existing = $(`.cmt-editor[data-for="${CSS.escape(targetId)}"]`)
		if (!existing) return
		const row = existing.closest("tr.cmt-row")
		if (row) row.remove()
		else existing.remove()
	}

	const renderTargetPreview = (targetId) => {
		const host = findTargetHost(targetId)
		if (!host) return
		const btn = $(`[data-comment-trigger="${CSS.escape(targetId)}"]`, host) || $(".cmt-btn", host)
		const entry = comments[targetId]
		btn?.classList.toggle("has-comment", Boolean(entry))

		// Remove previous preview
		const oldPreview = $(`.cmt-preview[data-for="${CSS.escape(targetId)}"]`)
		if (oldPreview) {
			const tr = oldPreview.closest("tr.cmt-row")
			if (tr) tr.remove()
			else oldPreview.remove()
		}

		if (!entry) return
		const preview = document.createElement("div")
		preview.className = "cmt-preview"
		preview.dataset.for = targetId
		preview.title = "Click to edit comment"
		preview.textContent = entry.text
		preview.addEventListener("click", () => openInlineEditor(host))

		if (host.tagName === "TR") {
			const tr = document.createElement("tr")
			tr.className = "cmt-row"
			const td = document.createElement("td")
			td.colSpan = 3
			td.appendChild(preview)
			tr.appendChild(td)
			host.after(tr)
		} else {
			const slot = $(":scope > .cmt-slot", host) || $(":scope > .tbl-body > .cmt-slot", host) || host
			slot.appendChild(preview)
		}
	}

	const openInlineEditor = (host) => {
		const info = targetMetaOf(host)
		const existing = $(`.cmt-editor[data-for="${CSS.escape(info.targetId)}"]`)
		if (existing) {
			existing.querySelector("textarea")?.focus()
			return
		}
		// Hide preview while editing
		const prev = $(`.cmt-preview[data-for="${CSS.escape(info.targetId)}"]`)
		if (prev) {
			const tr = prev.closest("tr.cmt-row")
			if (tr) tr.remove()
			else prev.remove()
		}
		const current = comments[info.targetId]
		const box = document.createElement("div")
		box.className = "cmt-editor"
		box.dataset.for = info.targetId
		box.innerHTML = `<textarea placeholder="Add review comment for ${escHtml(info.label)}…">${escHtml(current?.text ?? "")}</textarea><div class="cmt-editor-bar"><button type="button" class="primary" data-act="save">Save</button><button type="button" data-act="cancel">Cancel</button>${current ? `<button type="button" class="danger" data-act="delete">Delete</button>` : ""}</div>`

		const ta = $("textarea", box)
		const commit = () => {
			const text = ta.value.trim()
			if (text) {
				comments[info.targetId] = { ...info, text, updatedAt: new Date().toISOString() }
			} else {
				delete comments[info.targetId]
			}
			saveComments(comments)
			removeEditorFor(info.targetId)
			syncCommentsUi()
		}
		const cancel = () => {
			removeEditorFor(info.targetId)
			renderTargetPreview(info.targetId)
		}
		const del = () => {
			delete comments[info.targetId]
			saveComments(comments)
			removeEditorFor(info.targetId)
			syncCommentsUi()
		}

		box.addEventListener("click", (e) => {
			const act = e.target.closest("button")?.dataset.act
			if (act === "save") commit()
			else if (act === "cancel") cancel()
			else if (act === "delete") del()
		})
		ta.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault()
				commit()
			} else if (e.key === "Escape") {
				e.preventDefault()
				cancel()
			}
		})

		if (host.tagName === "TR") {
			const tr = document.createElement("tr")
			tr.className = "cmt-row"
			const td = document.createElement("td")
			td.colSpan = 3
			td.appendChild(box)
			tr.appendChild(td)
			host.after(tr)
		} else {
			const slot = $(":scope > .cmt-slot", host) || $(":scope > .tbl-body > .cmt-slot", host) || host
			slot.appendChild(box)
		}
		ta.focus()
		ta.setSelectionRange(ta.value.length, ta.value.length)
	}

	const formatCommentsMarkdown = () => {
		const entries = Object.values(comments)
		if (!entries.length) return ""
		const rank = { general: 0, proposal: 1, chapter: 2, table: 3, column: 4, constraint: 5, enum: 6, lifecycle: 7, step: 8 }
		entries.sort((a, b) => (rank[a.kind] ?? 9) - (rank[b.kind] ?? 9) || a.label.localeCompare(b.label))
		const lines = [`## Review comments — ${docTitle}`, ""]
		for (const c of entries) {
			if (c.kind === "general") {
				lines.push("### General")
			} else {
				const detail = [c.kind, c.meta].filter(Boolean).join(" · ")
				lines.push(`### \`${c.label}\` (${detail})`)
			}
			for (const row of c.text.split("\n")) lines.push(row.trim() ? `- ${row}` : "")
			lines.push("")
		}
		return lines.join("\n").trimEnd() + "\n"
	}

	const renderCommentsPop = () => {
		if (!commentsPop || commentsPop.hidden) return
		const entries = Object.values(comments)
		const list = $(".comments-pop-list", commentsPop)
		const clearBtn = $('[data-act="clear-all"]', commentsPop)
		if (clearBtn) clearBtn.hidden = entries.length === 0
		if (!entries.length) {
			list.innerHTML = `<p class="comments-empty">No review comments yet. Hover any chapter, table, column, or constraint and click + to add one.</p>`
			return
		}
		list.innerHTML = entries
			.map(
				(c) =>
					`<div class="cmt-item" data-id="${escHtml(c.targetId)}"><div class="cmt-item-head"><button type="button" class="cmt-item-link" data-jump="${escHtml(c.targetId)}">${escHtml(c.label)}</button><span class="cmt-item-kind">${escHtml(c.kind)}</span><button type="button" class="cmt-item-del" data-del="${escHtml(c.targetId)}" aria-label="Delete comment">×</button></div><p class="cmt-item-text">${escHtml(c.text)}</p></div>`
			)
			.join("")
	}

	const syncCommentsUi = () => {
		const count = Object.keys(comments).length
		if (commentsCountEl) commentsCountEl.textContent = String(count)
		commentsBtn?.classList.toggle("has-items", count > 0)
		copyBtn?.classList.toggle("has-items", count > 0)

		// Update sidebar outline comment dots
		const commentedTables = new Set()
		for (const c of Object.values(comments)) {
			if (c.kind === "table") commentedTables.add(c.targetId)
			else if (c.kind === "column" || c.kind === "constraint") commentedTables.add(c.targetId.split(":")[0])
		}
		for (const a of outlineLinks) {
			const id = a.getAttribute("href").slice(1)
			a.classList.toggle("has-comment", commentedTables.has(id))
		}

		// Sync inline previews on current page
		for (const host of $$("[data-comment-target]")) {
			const id = host.dataset.commentTarget
			if (!$(`.cmt-editor[data-for="${CSS.escape(id)}"]`)) renderTargetPreview(id)
		}
		renderCommentsPop()
	}

	document.addEventListener("click", (e) => {
		const btn = e.target.closest(".cmt-btn")
		if (btn) {
			const host = btn.closest("[data-comment-target]")
			if (host) openInlineEditor(host)
			return
		}
		if (commentsPop && !commentsPop.hidden && !e.target.closest("#comments-pop") && !e.target.closest("#comments-btn")) {
			commentsPop.hidden = true
			commentsBtn?.setAttribute("aria-expanded", "false")
		}
	})

	commentsBtn?.addEventListener("click", () => {
		if (!commentsPop) return
		const open = commentsPop.hidden
		commentsPop.hidden = !open
		commentsBtn.setAttribute("aria-expanded", String(open))
		if (open) renderCommentsPop()
	})

	commentsPop?.addEventListener("click", (e) => {
		const act = e.target.closest("button")?.dataset.act
		if (act === "add-general") {
			const list = $(".comments-pop-list", commentsPop)
			if ($(".cmt-editor", list)) return
			const current = comments["__general__"]
			const box = document.createElement("div")
			box.className = "cmt-editor"
			box.innerHTML = `<textarea placeholder="General review comment…">${escHtml(current?.text ?? "")}</textarea><div class="cmt-editor-bar"><button type="button" class="primary" data-g="save">Save</button><button type="button" data-g="cancel">Cancel</button></div>`
			list.prepend(box)
			const ta = $("textarea", box)
			ta.focus()
			box.addEventListener("click", (ev) => {
				const g = ev.target.closest("button")?.dataset.g
				if (g === "save") {
					const text = ta.value.trim()
					if (text) comments["__general__"] = { targetId: "__general__", kind: "general", label: "General", meta: "", text, updatedAt: new Date().toISOString() }
					else delete comments["__general__"]
					saveComments(comments)
					syncCommentsUi()
				} else if (g === "cancel") {
					renderCommentsPop()
				}
			})
			return
		}
		if (act === "clear-all") {
			comments = {}
			saveComments(comments)
			syncCommentsUi()
			return
		}
		const delId = e.target.closest("[data-del]")?.dataset.del
		if (delId) {
			delete comments[delId]
			saveComments(comments)
			syncCommentsUi()
			return
		}
		const jumpId = e.target.closest("[data-jump]")?.dataset.jump
		if (jumpId) {
			if (jumpId === "__general__") {
				$('[data-act="add-general"]', commentsPop)?.click()
				return
			}
			commentsPop.hidden = true
			commentsBtn?.setAttribute("aria-expanded", "false")
			if (isMobile()) setSide(false)
			const targetEl = document.getElementById(jumpId) || findTargetHost(jumpId)
			if (targetEl?.id) jump(targetEl.id)
			else targetEl?.scrollIntoView({ behavior: "smooth", block: "center" })
		}
	})

	copyBtn?.addEventListener("click", async () => {
		const md = formatCommentsMarkdown()
		if (!md) return
		try {
			await navigator.clipboard.writeText(md)
		} catch {
			const ta = document.createElement("textarea")
			ta.value = md
			ta.style.position = "fixed"
			ta.style.opacity = "0"
			document.body.appendChild(ta)
			ta.select()
			document.execCommand("copy")
			ta.remove()
		}
		const label = $(".copy-label", copyBtn)
		if (label) label.textContent = "Copied"
		copyBtn.classList.add("copied")
		setTimeout(() => {
			if (label) label.textContent = "Copy"
			copyBtn.classList.remove("copied")
		}, 1400)
	})

	// Escape closes popovers or mobile sheet
	document.addEventListener("keydown", (e) => {
		if (e.key !== "Escape") return
		if (enumOwner) {
			const btn = enumOwner
			closeEnum()
			btn.focus()
		} else if (commentsPop && !commentsPop.hidden) {
			commentsPop.hidden = true
			commentsBtn?.setAttribute("aria-expanded", "false")
			commentsBtn?.focus()
		} else if (sidebar?.classList.contains("open") && isMobile()) {
			setSide(false)
			toggle?.focus()
		}
	})

	syncCommentsUi()
})()
