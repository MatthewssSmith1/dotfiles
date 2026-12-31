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

	// Desktop sidebar
	for (const a of $$(".side-pages a")) if (!a.title) a.title = a.textContent.trim()
	const toggleSidebar = () => {
		const collapsed = root.classList.toggle("side-collapsed")
		localStorage.setItem("schema-doc:sidebar-collapsed", collapsed ? "1" : "0")
	}
	$("#side-collapse")?.addEventListener("click", toggleSidebar)
	$("#side-expand")?.addEventListener("click", toggleSidebar)
	document.addEventListener("keydown", (e) => {
		if (isMobile() || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "b") return
		if (e.target.closest("input, textarea, select") || e.target.isContentEditable) return
		e.preventDefault()
		if (!e.repeat) toggleSidebar()
	})
	const resize = $("#side-resize")
	if (resize) {
		let pointer, w
		resize.addEventListener("pointerdown", (e) => {
			if (isMobile() || root.classList.contains("side-collapsed") || e.button !== 0 || pointer != null) return
			resize.setPointerCapture(e.pointerId)
			pointer = e.pointerId
			w = sidebar.offsetWidth
			root.classList.add("side-resizing")
		})
		resize.addEventListener("pointermove", (e) => {
			if (pointer !== e.pointerId) return
			w = Math.round(Math.min(420, Math.max(200, e.clientX)))
			root.style.setProperty("--sidebar-w", w + "px")
		})
		const finishResize = (e) => {
			if (pointer !== e.pointerId) return
			pointer = undefined
			root.classList.remove("side-resizing")
			localStorage.setItem("schema-doc:sidebar-w", String(w))
		}
		resize.addEventListener("pointerup", finishResize)
		resize.addEventListener("pointercancel", finishResize)
		resize.addEventListener("lostpointercapture", finishResize)
		resize.addEventListener("dblclick", () => {
			root.style.removeProperty("--sidebar-w")
			localStorage.removeItem("schema-doc:sidebar-w")
		})
	}

	// Views: several page sets of one schema, one folder each, listed under the title
	const viewId = root.dataset.view
	const inAllView = root.dataset.viewKind === "all"
	const viewLinks = new Map($$("[data-view-id]").map((a) => [a.dataset.viewId, a]))
	const aliases = JSON.parse($("#view-aliases")?.textContent ?? "{}")
	const CARD = /^(decision|example):(.+)$/
	/** Rewrite an anchor for another view. In All, card IDs start with their topic's. */
	const anchorFor = (id, from, to) => {
		const [, kind, rest] = CARD.exec(id) ?? []
		const all = (v) => viewLinks.get(v)?.dataset.viewKind === "all"
		if (!kind || from === to || !viewLinks.has(from) || !viewLinks.has(to) || (all(from) && all(to))) return id
		if (all(to)) return `${kind}:${from}--${rest}`
		return rest.startsWith(`${to}--`) ? `${kind}:${rest.slice(to.length + 2)}` : id
	}
	/** An anchor as this page knows it: tables and columns may have been renamed since. */
	const localAnchor = (id, from = viewId) => {
		const own = anchorFor(id, from, viewId)
		const [table, ...rest] = own.split(":")
		if (!viewId || document.getElementById(own)) return own
		const [, kind, card] = (inAllView && CARD.exec(own)) || []
		if (kind) return $(`[id^="${kind}:"][id$="--${CSS.escape(card)}"]`)?.id ?? own
		return aliases[own] ?? (aliases[table] ? [aliases[table], ...rest].join(":") : own)
	}
	const linkedElement = () => {
		const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)))
		return el && el.getClientRects().length ? el : null
	}
	const onScreen = (el) => { const { top } = el.getBoundingClientRect(); return top >= 0 && top < innerHeight }
	// The last followed link whose target has been on screen. Until then the page is still scrolling to it.
	let reached
	const settle = () => {
		if (reached === location.hash) return
		const el = linkedElement()
		if (!el || onScreen(el)) reached = location.hash
	}
	if (viewId) {
		document.addEventListener("scroll", settle, { passive: true })
		for (const type of ["wheel", "touchmove"]) document.addEventListener(type, () => { reached = location.hash }, { passive: true })
	}
	/** What's being read: the linked element while it's on screen or being scrolled to, else the last table or card to pass the top. */
	const readingAnchor = () => {
		const linked = linkedElement()
		if (linked && (reached !== location.hash || onScreen(linked))) return linked.id
		let id = ""
		for (const el of $$("article.tbl, .rcard, .step")) {
			if (!el.getClientRects().length) continue
			if (el.getBoundingClientRect().top > 120) break
			id = el.id
		}
		return id
	}
	const viewMenu = $("#view-menu")
	const viewSwitch = $("#view-switch")
	if (viewMenu && viewSwitch) {
		const items = $$("a", viewMenu)
		viewMenu.addEventListener("beforetoggle", (e) => {
			if (e.newState !== "open") return
			const page = location.pathname.split("/").pop() || "index.html"
			const reading = readingAnchor()
			for (const [id, a] of viewLinks) {
				const has = a.dataset.viewPages.split(" ").includes(page)
				a.href = `../${id}/${has ? page : "index.html"}${has && reading ? `#${encodeURIComponent(anchorFor(reading, viewId, id))}` : ""}`
			}
		})
		viewMenu.addEventListener("toggle", (e) => {
			if (e.newState !== "open") return
			const r = viewSwitch.getBoundingClientRect()
			const beside = root.classList.contains("side-collapsed") && !isMobile()
			const top = beside ? r.top : r.bottom + 6
			viewMenu.style.left = `${Math.max(8, Math.min(beside ? r.right + 10 : r.left, innerWidth - viewMenu.offsetWidth - 8))}px`
			viewMenu.style.top = `${top}px`
			viewMenu.style.maxHeight = `${innerHeight - top - 12}px`
			;($("[aria-current]", viewMenu) ?? items[0]).focus()
		})
		viewMenu.addEventListener("keydown", (e) => {
			const i = items.indexOf(document.activeElement)
			const to = { ArrowDown: (i + 1) % items.length, ArrowUp: (i + items.length - 1) % items.length, Home: 0, End: items.length - 1 }[e.key]
			if (to === undefined) return
			e.preventDefault()
			items[to].focus()
		})
		viewMenu.addEventListener("focusout", (e) => {
			if (e.relatedTarget && e.relatedTarget !== viewSwitch && !viewMenu.contains(e.relatedTarget)) viewMenu.hidePopover()
		})
	}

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
		revealCard(el)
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
		history.pushState(null, "", `#${encodeURIComponent(id)}`)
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

	// Page list scrollspy (Lifecycles, Decisions, Examples)
	const lcToc = $(".lc-toc")
	if (lcToc) {
		const links = new Map($$("a", lcToc).map((a) => [decodeURIComponent(a.hash.slice(1)), a]))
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
		for (const id of links.keys()) {
			const target = document.getElementById(id)
			if (target) spy.observe(target)
		}
	}

	// Decisions and Examples: search and status filter over cards and their sidebar links
	const cardMain = $("[data-cards]")
	const statusSeg = $("#status-seg")
	const cardSearch = cardMain && $("#search")
	const cards = cardMain ? $$(".rcard", cardMain).map((el) => ({ el, link: $(`[data-card-link="${CSS.escape(el.id)}"]`), text: el.textContent.toLowerCase() })) : []
	const filterCards = () => {
		if (!cardMain) return
		const words = cardSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
		const status = root.dataset.statusView ?? "all"
		let shown = 0
		for (const { el, link, text } of cards) {
			const hit = words.every((w) => text.includes(w))
			el.hidden = !hit
			if (link) link.hidden = !hit
			if (hit && (status === "all" || el.closest("[data-status]").dataset.status === status)) shown++
		}
		for (const g of $$("[data-card-group]")) g.hidden = !$$(".rcard, [data-card-link]", g).some((el) => !el.hidden)
		$("#live-count").textContent = shown === cards.length ? "" : `${shown} of ${cards.length} ${cardMain.dataset.cards}`
		$("#cards-empty").hidden = shown > 0
	}
	const setStatusView = (view) => {
		root.dataset.statusView = view
		for (const b of $$("button", statusSeg)) b.setAttribute("aria-checked", String(b.dataset.statusFilter === view))
		filterCards()
	}
	/** Drop whichever filters hide a linked card. */
	const revealCard = (el) => {
		const card = el.closest(".rcard")
		if (!card || card.getClientRects().length) return
		if (card.hidden) cardSearch.value = ""
		filterCards()
		if (statusSeg && !card.getClientRects().length) setStatusView("all")
	}
	if (statusSeg) for (const b of $$("button", statusSeg)) b.addEventListener("click", () => setStatusView(b.dataset.statusFilter))
	cardSearch?.addEventListener("input", filterCards)
	cardSearch?.addEventListener("keydown", (e) => {
		if (e.key !== "Escape") return
		cardSearch.value = ""
		filterCards()
		cardSearch.blur()
	})
	filterCards()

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
		if (!countEl || cardMain) return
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
				: `<p class="empty">No table, column or enum matches “${escHtml(q)}”.${$("#show-in-all") ? ` <a href="${escHtml($("#show-in-all").getAttribute("href"))}">Show in All</a>` : ""}</p>`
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
	}
	document.addEventListener("keydown", (e) => {
		if (!input || e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.target.closest("input, textarea, dialog")) return
		e.preventDefault()
		if (isMobile()) setSide(true)
		else if (root.classList.contains("side-collapsed")) toggleSidebar()
		input.focus()
		input.select()
	})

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

	const threads = new Map(), pending = new Map(), saved = new Map()
	const triggers = $$("[data-comment-trigger]")
	const emptyIcon = triggers[0]?.innerHTML, commentIcon = $("#comments-btn svg")?.outerHTML || emptyIcon
	const docId = root.dataset.docId || "default"
	const storageKey = `schema-doc:threads:${docId}`
	const legacyKey = `schema-doc:comments:${docId}`
	const uid = () => crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join("-")
	const paths = {
		user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
		bot: 'M12 8V4H8M2 14h2m16 0h2M9 13v2m6-2v2M6 8h12q2 0 2 2v8q0 2-2 2H6q-2 0-2-2v-8q0-2 2-2Z',
		pencil: 'm17 3 4 4M3 17l14-14a2.83 2.83 0 0 1 4 4L7 21l-5 1Z',
		open: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
		closed: 'M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14l-3-3',
		back: 'M19 12H5m7 7-7-7 7-7', jump: 'M7 17 17 7M7 7h10v10',
		check: 'm5 12 4 4L19 6',
		copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2',
		error: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 8v4m0 4h.01',
		plus: 'M5 12h14M12 5v14', x: 'M18 6 6 18M6 6l12 12', reply: 'm9 17-5-5 5-5M4 12h10a6 6 0 0 1 6 6v2'
	}
	const icon = (name, size = 15) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
	function labelOf(anchor) {
		return $(`[data-comment-target="${CSS.escape(anchor)}"]`)?.dataset.commentLabel ||
			anchor.replace(/^ch-/, "").replace(/:/g, " · ").replace(/[-_]+/g, " ").replace(/(^|· )\w/g, s => s.toUpperCase())
	}
	const anchorOf = (btn) => btn.dataset.commentTrigger || btn.closest("[data-comment-target]")?.dataset.commentTarget
	const currentPageFile = () => location.pathname.split("/").pop() || "index.html"
	/** A card shown in All belongs to its topic, so a comment on it is filed there. */
	const ownerView = id => (inAllView && CARD.test(id) && [...viewLinks.keys()].find(v => anchorFor(id, viewId, v) !== id)) || viewId
	const makeAnchor = id => {
		const view = ownerView(id)
		return { id: anchorFor(id, viewId, view), page: currentPageFile(), label: labelOf(id), ...(view ? { view } : {}) }
	}
	const anchorId = a => typeof a === "string" ? a : a.id
	const pageOf = a => a.page || "index.html"
	const anchorLabel = a => a.label || labelOf(anchorId(a))
	/** Links lead to the view a thread belongs to. One made before there were views opens here. */
	const href = a => `${viewId && a.view !== viewId && viewLinks.has(a.view) ? `../${a.view}` : "."}/${pageOf(a)}#${encodeURIComponent(anchorId(a))}`
	const here = a => localAnchor(anchorId(a), a.view)
	const onPage = t => pageOf(t.anchor) === currentPageFile()
	/** A topic shows its own threads. All shows every thread. */
	const inScope = t => !viewId || inAllView || t.anchor.view === viewId
	const viewLabel = a => !viewId ? "" : !a.view ? "No view" : viewLinks.get(a.view)?.dataset.viewTitle ?? a.view
	const scoped = () => [...threads.values()].filter(inScope)
	/** An open thread waits on whoever didn't write last. Any author but "Agent" is a person. */
	const isAgent = m => m?.author === "Agent"
	const turnOf = t => t.status !== "open" ? "closed" : isAgent(t.messages.at(-1)) ? "you" : "agent"
	const VIEWS = [["you", "For you"], ["agent", "For agent"], ["closed", "Closed"], ["all", "All"]]
	const inView = (t, v) => v === "all" || turnOf(t) === v
	const countIn = v => scoped().filter(t => inView(t, v)).length
	const drawer = $("dialog.cmt-drawer") || document.createElement("dialog")
	drawer.className = "cmt-drawer"
	drawer.id = "comments-drawer"
	$("#comments-btn")?.setAttribute("aria-controls", drawer.id)
	drawer.setAttribute("aria-labelledby", "drawer-title")
	drawer.innerHTML = `<header class="drawer-head"><button data-back hidden>${icon('back')}All</button><h2 id="drawer-title">Comments</h2>
		<span id="drawer-sync" role="status"><span class="sync-dot" aria-hidden="true"></span><span class="sync-label"></span></span><button data-retry hidden>Retry</button>
		<button data-new title="New thread" aria-label="New thread" hidden>${icon('plus',16)}</button>
		<button id="drawer-copy" data-copy title="Copy these threads" aria-label="Copy these threads">${icon('copy')}</button>
		<button aria-label="Close drawer" title="Close drawer" data-dismiss>${icon('x',16)}</button></header>
		<div class="drawer-sub"><div class="seg" role="group" aria-label="Filter threads">${VIEWS.map(([id, label]) => `<button data-view="${id}">${label} <span class="seg-count"></span></button>`).join("")}</div></div>
		<div class="thread-list"></div>`
	document.body.append(drawer)
	const list = $(".thread-list", drawer), sync = $("[role=status]", drawer), retry = $("[data-retry]", drawer)
	let scope, view, live, loading = true, loadError, generation = 0
	function persist() {
		try {
			localStorage.setItem(storageKey, JSON.stringify([...threads.values()]))
			return true
		} catch { return false }
	}
	function loadLocal() {
		try {
			for (const t of JSON.parse(localStorage.getItem(storageKey) || "[]")) threads.set(t.id, t)
			const legacy = JSON.parse(localStorage.getItem(legacyKey) || "null")
			if (legacy) {
				for (const [id, entry] of Object.entries(legacy)) {
					const page = ["lifecycle", "step"].includes(entry.kind) ? "lifecycles.html" : "index.html"
					const anchor = { id, page, label: entry.label || labelOf(id) }
					const t = { id: uid(), anchor, revision: 0, status: "open", messages: [{ id: uid(), author: "Human", text: entry.text }] }
					threads.set(t.id, t)
				}
				if (persist()) localStorage.removeItem(legacyKey)
			}
		} catch { /* Storage may be unavailable on file URLs. */ }
		loading = false
		indicators()
		if (drawer.open) render()
	}
	async function boot() {
		indicators()
		try {
			const res = await fetch("/api/health", { cache: "no-store" })
			live = res.ok && res.headers.get("content-type")?.includes("application/json") && (await res.json())?.threads === true
		} catch { live = false }
		if (live) load()
		else loadLocal()
	}
	function indicators() {
		const open = scoped().filter(t => t.status === "open")
		const anchors = new Set(open.filter(onPage).map(t => here(t.anchor)))
		if ($("#comments-count")) $("#comments-count").textContent = open.length
		if ($("#comments-btn")) $("#comments-btn").title = `${countIn("you")} for you, ${countIn("agent")} for the agent`
		$("#comments-btn")?.classList.toggle("has-items", !!open.length)
		const marked = new Set(anchors)
		for (const id of anchors) marked.add(id.split(":")[0])
		for (const a of $$('.outline a[href^="#"], .card-toc a')) a.classList.toggle("has-comment", marked.has(decodeURIComponent(a.hash.slice(1))))
		for (const btn of triggers) {
			const active = anchors.has(anchorOf(btn))
			if (active === btn.classList.contains("has-comment")) continue
			btn.classList.toggle("has-comment", active)
			btn.innerHTML = active ? commentIcon : emptyIcon
		}
		const local = !live && !loading
		const error = [...pending.values()].find(p => p.error)?.error || loadError
		const status = error || (local ? "Local (saved in this browser)" : pending.size ? "Saving…" : loading ? "Loading…" : "Saved")
		retry.hidden = !error
		sync.classList.toggle("sync-error", !!error)
		sync.classList.toggle("sync-local", local)
		sync.classList.toggle("sync-busy", !error && !!(pending.size || loading))
		sync.title = status
		sync.setAttribute("aria-label", status)
		$(".sync-label", sync).textContent = status.split(" · ")[0]
	}
	async function fetchThreads() {
		const response = await fetch("/api/threads", { cache: "no-store" })
		if (!response.ok) throw Error()
		return response.json()
	}
	async function load() {
		const current = ++generation
		loading = true
		loadError = null
		indicators()
		try {
			const rows = await fetchThreads()
			if (current !== generation) return
			for (const t of rows) {
				if (pending.has(t.id) || threads.get(t.id)?.revision > t.revision) continue
				threads.set(t.id, t)
				saved.set(t.id, t)
			}
		} catch {
			if (current === generation) loadError = "Load failed"
		} finally {
			if (current === generation) {
				loading = false
				indicators()
				if (drawer.open) render()
			}
		}
	}
	function change(t) {
		threads.set(t.id, t)
		if (!live) {
			persist()
			indicators()
			return
		}
		const p = pending.get(t.id) || {}
		pending.set(t.id, p)
		clearTimeout(p.timer)
		if (!p.error) p.timer = setTimeout(() => save(t.id), 350)
		indicators()
	}
	async function save(id) {
		const p = pending.get(id)
		if (!p || p.busy || p.error) return
		clearTimeout(p.timer)
		p.busy = true
		try {
			if (p.conflict) {
				const remote = (await fetchThreads()).find(t => t.id === id)
				const local = threads.get(id), base = saved.get(id)
				const messages = new Map(remote.messages.map(m => [m.id, m]))
				for (const m of local.messages) {
					if (base?.messages.find(b => b.id === m.id)?.text !== m.text) messages.set(m.id, m)
				}
				const status = local.status === base?.status ? remote.status : local.status
				threads.set(id, { ...remote, status, messages: [...messages.values()] })
				saved.set(id, remote)
				p.conflict = false
				if (drawer.open && !$("textarea", list)) render()
			}
			const sent = threads.get(id)
			const response = await fetch(`/api/threads/${encodeURIComponent(id)}`, {
				method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent)
			})
			p.conflict = response.status === 409
			if (!response.ok) throw Error()
			const result = await response.json()
			saved.set(id, result)
			const latest = threads.get(id)
			threads.set(id, { ...latest, revision: result.revision })
			if (latest === sent) pending.delete(id)
		} catch {
			p.error = p.conflict ? "Conflict · retry keeps your edits" : "Save failed"
		} finally {
			p.busy = false
			indicators()
			if (pending.has(id) && !p.error) save(id)
		}
	}
	const flush = () => pending.forEach((_, id) => save(id))
	document.addEventListener("visibilitychange", () => { if (document.hidden) flush() })
	window.addEventListener("beforeunload", e => {
		if (!pending.size) return
		flush()
		e.preventDefault()
		e.returnValue = true
	})
	retry.onclick = () => {
		for (const p of pending.values()) p.error = null
		flush()
		if (loadError) load()
		indicators()
	}
	const visible = () => scoped().filter(t => scope ? onPage(t) && here(t.anchor) === scope : inView(t, view))
	const autoSize = (ta) => {
		if (!ta) return
		ta.style.height = "auto"
		ta.style.height = `${Math.min(ta.scrollHeight, 260)}px`
	}
	function compose(card, id, message) {
		const area = document.createElement("textarea")
		const mid = message?.id || uid()
		area.placeholder = message ? "Edit message" : threads.has(id) ? "Reply…" : "New comment…"
		area.setAttribute("aria-label", area.placeholder)
		area.value = message?.text || ""
		area.oninput = () => {
			autoSize(area)
			if (!area.value.trim()) {
				area.setCustomValidity("Message cannot be empty")
				return
			}
			area.setCustomValidity("")
			const t = threads.get(id) || { id, anchor: makeAnchor(scope), revision: 0, messages: [], status: "open" }
			const messages = new Map(t.messages.map(m => [m.id, m]))
			messages.set(mid, { id: mid, author: "Human", text: area.value })
			change({ ...t, messages: [...messages.values()] })
		}
		const done = $("[data-done]", card)
		done.hidden = false
		done.onclick = () => {
			if (!area.value.trim() && threads.get(id)?.messages.some(m => m.id === mid)) return area.reportValidity()
			flush()
			render()
		}
		area.onkeydown = e => {
			if (e.isComposing) return
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault()
				done.click()
			}
			if (e.key !== "Escape") return
			e.preventDefault()
			e.stopPropagation()
			const t = threads.get(id)
			if (t) {
				const messages = message ? t.messages.map(m => m.id === mid ? message : m) : t.messages.filter(m => m.id !== mid)
				if (messages.length) change({ ...t, messages })
				else if (saved.has(id) || pending.get(id)?.busy) change({ ...t, status: "closed" })
				else {
					clearTimeout(pending.get(id)?.timer)
					pending.delete(id)
					threads.delete(id)
					if (!live) persist()
					indicators()
				}
			}
			if (scope && !visible().length) drawer.close()
			else render()
		}
		$$("[data-edit], [data-reply]", card).forEach(btn => btn.hidden = true)
		if (message) $(".thread-text", $$(".thread-msg", card)[threads.get(id).messages.findIndex(m => m.id === mid)]).replaceWith(area)
		else $(".thread-actions", card).before(area)
		autoSize(area)
		area.focus()
	}
	function addCard(t) {
		const id = t?.id || uid(), anchor = t?.anchor || makeAnchor(scope)
		const open = !t || t.status === "open"
		const card = document.createElement("article")
		card.className = "thread-item"
		card.innerHTML = `<div class="thread-head"><a href="${escHtml(href(anchor))}">${escHtml(anchorLabel(anchor))}${icon('jump',12)}</a>${inAllView ? `<span class="b-src" data-thread-view="${escHtml(anchor.view ?? "")}">${escHtml(viewLabel(anchor))}</span>` : ""}
			<button type="button" class="thread-status" data-state="${open ? 'open' : 'closed'}" title="${open ? 'Close' : 'Reopen'} thread">${icon(open ? 'open' : 'closed',14)}${open ? 'Open' : 'Closed'}</button></div>
			<div class="thread-actions"><button data-reply>${icon('reply',14)}Reply</button><button data-done hidden>${icon('check',14)}Done <kbd>⌘↵</kbd></button></div>`
		$("a", card).onclick = e => {
			if (e.metaKey || e.ctrlKey || e.shiftKey) return
			drawer.close()
			if (pageOf(anchor) !== currentPageFile()) return
			const target = here(anchor)
			if (document.getElementById(target)) {
				e.preventDefault()
				jump(target)
			}
		}
		for (const m of t?.messages || []) {
			const block = document.createElement("div")
			block.className = "thread-msg"
			block.dataset.author = isAgent(m) ? "Agent" : "Human"
			block.innerHTML = `<div class="thread-author">${icon(isAgent(m) ? 'bot' : 'user',13)}<strong>${escHtml(m.author)}</strong></div><p class="thread-text">${escHtml(m.text)}</p>`
			if (open && !isAgent(m)) {
				const edit = document.createElement("button")
				edit.dataset.edit = ""
				edit.setAttribute("aria-label", "Edit")
				edit.innerHTML = icon('pencil',13)
				edit.onclick = () => compose(card, id, m)
				$("strong", block).after(edit)
			}
			$(".thread-actions", card).before(block)
		}
		$("[data-reply]", card).hidden = !open
		$("[data-reply]", card).onclick = () => compose(card, id)
		$("[data-state]", card).hidden = !t
		$("[data-state]", card).onclick = () => {
			change({ ...threads.get(id), status: open ? "closed" : "open" })
			save(id)
			render()
		}
		list.append(card)
		if (!t) compose(card, id)
	}
	function render() {
		// Open on what needs you; stay on the chosen tab after that
		view ??= countIn("you") || !countIn("agent") ? "you" : "agent"
		const rows = visible()
		list.replaceChildren()
		$(".drawer-sub", drawer).hidden = !!scope
		$("[data-new]", drawer).hidden = !scope || !rows.length
		for (const b of $$(".seg button", drawer)) {
			b.setAttribute("aria-pressed", String(b.dataset.view === view))
			$(".seg-count", b).textContent = countIn(b.dataset.view)
		}
		$("[data-copy]", drawer).disabled = !rows.length
		rows.forEach(addCard)
		if (!rows.length && scope) addCard()
		if (!rows.length && !scope) list.innerHTML = `<p class="comments-empty">${{ you: "Nothing is waiting on you", agent: "Nothing is waiting on the agent", closed: "No closed threads", all: "No threads" }[view]}</p>`
	}
	function setScope(anchor) {
		scope = anchor
		view = undefined
		const heading = $("#drawer-title", drawer)
		heading.textContent = heading.title = scope ? anchorLabel(scope) : "Comments"
		$("[data-back]", drawer).hidden = !scope
		list.scrollTop = 0
	}
	$("[data-back]", drawer).onclick = () => { setScope(); render() }
	function show(anchor) {
		setScope(anchor)
		setSide(false)
		list.replaceChildren()
		$(".drawer-sub", drawer).hidden = $("[data-new]", drawer).hidden = true
		drawer.showModal()
		$("#comments-btn")?.setAttribute("aria-expanded", "true")
		if (loading) return
		if (live) load()
		else render()
	}
	for (const btn of triggers) btn.addEventListener("click", e => {
		e.preventDefault()
		e.stopPropagation()
		show(anchorOf(btn))
	})
	$("#comments-btn")?.addEventListener("click", () => show())
	$("[data-dismiss]", drawer).onclick = () => drawer.close()
	let drawerDown = false
	drawer.addEventListener("pointerdown", (e) => { drawerDown = e.target === drawer })
	drawer.addEventListener("click", (e) => {
		if (!drawerDown || e.target !== drawer) return
		drawerDown = false
		const r = drawer.getBoundingClientRect()
		if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) drawer.close()
	})
	drawer.addEventListener("close", () => {
		$("#comments-btn")?.setAttribute("aria-expanded", "false")
		flush()
	})
	$("[data-new]", drawer).onclick = () => { render(); addCard() }
	for (const b of $$(".seg button", drawer)) b.onclick = () => { view = b.dataset.view; render() }
	function markdown(rows) {
		const groups = new Map()
		for (const t of rows) {
			const label = anchorLabel(t.anchor) + (inAllView ? ` (${viewLabel(t.anchor)})` : "")
			if (!groups.has(label)) groups.set(label, [])
			groups.get(label).push(t)
		}
		const lines = [`## Review comments — ${root.dataset.docTitle || document.title}`]
		for (const [label, group] of groups) {
			lines.push(`### ${label}`)
			for (const t of group) {
				lines.push(`[${t.status}](${href(t.anchor)})`)
				for (const m of t.messages) lines.push(`**${m.author}:** ${m.text}`)
			}
		}
		return lines.join("\n\n") + "\n"
	}
	const btn = $("#drawer-copy", drawer)
	btn.onclick = async () => {
		const rows = visible()
		if (!rows.length) return
		const text = markdown(rows)
		const original = btn.innerHTML
		btn.disabled = true
		let copied = false
		try {
			await navigator.clipboard.writeText(text)
			copied = true
		} catch {
			const area = document.createElement("textarea")
			area.value = text
			area.style.cssText = "position:fixed;opacity:0"
			;(drawer.open ? drawer : document.body).append(area)
			area.select()
			try { copied = document.execCommand("copy") } finally { area.remove() }
		} finally {
			btn.innerHTML = icon(copied ? "check" : "error")
			setTimeout(() => { btn.innerHTML = original; btn.disabled = false }, 1500)
		}
	}
	function revealSchemaAnchor(arriving) {
		if (!location.hash) return
		const raw = decodeURIComponent(location.hash.slice(1))
		const anchor = localAnchor(raw)
		if (viewId && !document.getElementById(anchor) && !$(`[data-comment-target="${CSS.escape(anchor)}"]`)) {
			// This view doesn't have it, so open at the top
			return history.replaceState(null, "", location.pathname + location.search)
		}
		if (anchor !== raw) history.replaceState(null, "", `#${encodeURIComponent(anchor)}`)
		const host = $(`[data-comment-target="${CSS.escape(anchor)}"]`) ?? document.getElementById(anchor)?.closest(".rcard")
		if (host?.matches(".rcard")) {
			revealCard(host)
			host.scrollIntoView(arriving && viewId ? { behavior: "instant" } : undefined)
			return flash(host)
		}
		if (host && (host.id !== anchor || anchor !== raw || !host.getClientRects().length)) {
			if (host.closest(".prop-card-details")) host.closest(".prop-card-details").open = true
			if (!host.getClientRects().length) setDiffView("all")
			host.scrollIntoView({ behavior: arriving && viewId ? "instant" : "smooth" })
			flash(host)
		} else if (host && arriving && viewId) {
			// Coming from another view, land on the table rather than scroll the whole page to it
			host.scrollIntoView({ behavior: "instant" })
		}
	}
	window.addEventListener("hashchange", () => revealSchemaAnchor())
	boot()
	revealSchemaAnchor(true)
	// Escape closes popovers or mobile sheet
	document.addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || viewMenu?.matches(":popover-open")) return
		if (enumOwner) {
			const btn = enumOwner
			closeEnum()
			btn.focus()
		} else if (sidebar?.classList.contains("open") && isMobile()) {
			setSide(false)
			toggle?.focus()
		}
	})

})()
