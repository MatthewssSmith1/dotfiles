/*
 * Mockup controls bar and query-string state.
 *
 * Page contract:
 *   - Load <script src="controls.js"></script> in <head>.
 *   - Wrap the subject in <div id="mock-app"> (scroll-safe desktop, centered 375px phone frame, container-type: inline-size).
 *   - Read window.Mock.preset(), window.Mock.get(k), window.Mock.has(k); persist page state with window.Mock.set(obj) (null removes a key).
 *   - Define window.onMockPreset(id) (called on preset click after clearing page-owned params) and window.onMockChange() (called on theme/width change).
 */
(() => {
	const LAYOUT = "switcher"; // "switcher" (one variant per page) | "stack" (every variant on index.html)
	const VARIANTS = [
		{ name: "Explorer", file: "variant-explorer.html", direction: "<direction>" },
		{ name: "Ledger", file: "variant-ledger.html", direction: "<direction>" },
	];
	// Grouped one-click presets: [groupLabel, [[id, label], ...]]. Empty array hides presets.
	const PRESETS = [
		["State", [["default", "Default"], ["empty", "Empty"]]],
	];

	const RESERVED = ["p", "theme", "w"];
	const isIndex = /(^|\/)(index\.html)?$/.test(location.pathname);
	const isEmbedded = window !== parent;
	const currentFile = decodeURIComponent(location.pathname.split("/").pop() || "");
	const currentIdx = VARIANTS.findIndex((v) => v.file === currentFile);
	const firstPreset = PRESETS.flatMap(([, list]) => list || [])[0]?.[0] ?? null;

	if (LAYOUT === "switcher" && isIndex && VARIANTS.length) {
		location.replace(VARIANTS[0].file + location.search + location.hash);
		return;
	}

	const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
	const labelOf = (v) => (v.direction ? `${v.name}: ${v.direction}` : v.name);
	const read = () => new URLSearchParams(location.search);
	/* Keep route-like values readable: / : @ ~ are legal in a query */
	const formatParams = (params) => params.toString().replace(/%2F/gi, "/").replace(/%3A/gi, ":").replace(/%40/gi, "@").replace(/%7E/gi, "~");
	const write = (params) => {
		const q = formatParams(params);
		const url = location.pathname + (q ? "?" + q : "") + location.hash;
		if (location.pathname + location.search + location.hash !== url) history.replaceState(null, "", url);
	};

	const systemDark = matchMedia("(prefers-color-scheme: dark)");
	const isDark = () => {
		const t = read().get("theme");
		return t === "dark" ? true : t === "light" ? false : systemDark.matches;
	};
	const isPhone = () => read().get("w") === "phone";

	const applyLook = () => {
		const dark = isDark();
		const root = document.documentElement;
		root.classList.toggle("dark", dark);
		root.classList.toggle("phone", isPhone());
		root.style.colorScheme = dark ? "dark" : "light";
	};

	let bar = null;
	let stackFrames = [];

	function sync() {
		if (!bar) return;
		const activePreset = read().get("p") || firstPreset;
		const activeTheme = isDark() ? "dark" : "light";
		const activeWidth = isPhone() ? "phone" : "desktop";
		const press = (sel, on) => bar.querySelectorAll(sel).forEach((b) => b.setAttribute("aria-pressed", String(on(b))));
		press("[data-variant]", (b) => Number(b.dataset.variant) === currentIdx);
		press("[data-preset]", (b) => b.dataset.preset === activePreset);
		press("[data-theme]", (b) => b.dataset.theme === activeTheme);
		press("[data-width]", (b) => b.dataset.width === activeWidth);
	}

	const Mock = {
		get: (k) => read().get(k),
		has: (k) => read().has(k),
		preset: () => read().get("p") || firstPreset,
		set(obj) {
			const p = read();
			for (const [k, v] of Object.entries(obj)) v == null ? p.delete(k) : p.set(k, v);
			write(p);
			applyLook();
			sync();
		},
		_sync(search, presetId) {
			history.replaceState(null, "", location.pathname + search + location.hash);
			applyLook();
			if (presetId != null) window.onMockPreset?.(presetId);
			else window.onMockChange?.();
		},
	};
	window.Mock = Mock;

	const CSS = `
#mockbar { position: relative; z-index: 9999; flex-shrink: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 8px 12px; margin: 0; background: #18181b; color: #e4e4e7; font: 400 12px/1.4 Inter, ui-sans-serif, system-ui, sans-serif; letter-spacing: normal; text-transform: none; text-align: left; border: 0; border-bottom: 1px solid #000; box-sizing: border-box; }
#mockbar *, #mockbar *::before, #mockbar *::after { box-sizing: border-box; }
#mockbar .mgrp { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
#mockbar .mlbl { color: #71717a; margin: 0 2px 0 0; white-space: nowrap; }
#mockbar button { display: inline-flex; align-items: center; gap: 5px; font: inherit; font-weight: 400; letter-spacing: normal; text-transform: none; height: 26px; margin: 0; padding: 0 9px; border-radius: 6px; color: #a1a1aa; background: transparent; border: 1px solid #3f3f46; cursor: pointer; white-space: nowrap; }
#mockbar button:hover { color: #fff; }
#mockbar button[aria-pressed="true"] { background: #fafafa; color: #18181b; border-color: #fafafa; }
#mockbar button:focus-visible { outline: 2px solid #a1a1aa; outline-offset: 1px; }
#mockbar .mkey { font-size: 10px; opacity: .55; font-variant-numeric: tabular-nums; }
#mockbar .seg { display: inline-flex; }
#mockbar .seg button { border-radius: 0; }
#mockbar .seg button + button { margin-left: -1px; }
#mockbar .seg button:first-child { border-top-left-radius: 6px; border-bottom-left-radius: 6px; }
#mockbar .seg button:last-child { border-top-right-radius: 6px; border-bottom-right-radius: 6px; }
#mockbar .seg button[aria-pressed="true"] { position: relative; z-index: 1; }
#mockbar .mend { margin-left: auto; display: inline-flex; gap: 8px; }
html.mock-top body:has(> #mock-app) { margin: 0; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
html.mock-top #mock-app { flex: 1; min-height: 0; container-type: inline-size; overflow: auto; }
html.mock-top.phone body:has(> #mock-app) { overflow: auto; background: #e8e8ea; }
html.mock-top.phone.dark body:has(> #mock-app) { background: #050505; }
html.mock-top.phone #mockbar { position: sticky; top: 0; }
html.mock-top.phone #mock-app { flex: none; width: 375px; max-width: 100%; height: 780px; margin: 20px auto 40px; border-radius: 18px; outline: 1px solid rgb(128 128 128 / 28%); box-shadow: 0 20px 50px rgb(0 0 0 / 18%); background: var(--background, #fff); color: var(--foreground, inherit); box-sizing: border-box; }
html.mock-top.phone.dark #mock-app { background: var(--background, #0a0a0a); }
body:has(> #mock-stack) { margin: 0; }
#mock-stack { margin: 0; min-height: 100vh; background: #f4f4f5; color: #18181b; font: 400 14px/1.4 Inter, ui-sans-serif, system-ui, sans-serif; }
html.dark #mock-stack { background: #09090b; color: #fafafa; }
#mock-stack section { padding: 16px 12px; border-bottom: 1px solid rgb(128 128 128 / 25%); }
#mock-stack h2 { margin: 0 0 8px; font-size: 13px; font-weight: 600; }
#mock-stack iframe { display: block; width: 100%; border: 0; background: transparent; }
html.phone #mock-stack iframe { width: 375px; max-width: 100%; outline: 1px solid rgb(128 128 128 / 28%); border-radius: 14px; }
@media print { #mockbar { display: none !important; } }`;

	const style = document.createElement("style");
	style.id = "mock-controls-style";
	style.textContent = CSS;
	document.head.append(style);
	if (!isEmbedded) document.documentElement.classList.add("mock-top");
	applyLook();

	systemDark.addEventListener("change", () => {
		if (read().get("theme")) return;
		applyLook();
		sync();
		window.onMockChange?.();
	});

	if (isEmbedded) return;

	function goVariant(idx) {
		if (VARIANTS.length <= 1) return;
		const target = VARIANTS[(idx + VARIANTS.length) % VARIANTS.length];
		if (!target || target.file === currentFile) return;
		const cur = read();
		const next = new URLSearchParams();
		for (const k of RESERVED) if (cur.has(k)) next.set(k, cur.get(k));
		const q = formatParams(next);
		location.href = target.file + (q ? "?" + q : "");
	}

	const btn = (attr, val, html, title) =>
		`<button type="button" data-${attr}="${esc(val)}"${title ? ` title="${esc(title)}"` : ""}>${html}</button>`;

	const showVariants = LAYOUT === "switcher" && VARIANTS.length > 1;
	const variantHtml = showVariants
		? `<span class="seg" role="group" aria-label="Variants">${VARIANTS.map((v, i) =>
			btn("variant", i, `${esc(v.name)}${i < 9 ? `<span class="mkey">${i + 1}</span>` : ""}`, labelOf(v))
		).join("")}</span>`
		: "";
	const presetHtml = PRESETS.filter(([, list]) => list && list.length)
		.map(([label, list]) => `<span class="mgrp"><span class="mlbl">${esc(label)}</span>${list.map(([id, l]) => btn("preset", id, esc(l))).join("")}</span>`)
		.join("");

	bar = document.createElement("div");
	bar.id = "mockbar";
	bar.setAttribute("role", "toolbar");
	bar.setAttribute("aria-label", "Mockup controls");
	bar.innerHTML = variantHtml
		+ presetHtml
		+ `<span class="mend"><span class="seg">${btn("theme", "light", "Light")}${btn("theme", "dark", "Dark")}</span><span class="seg">${btn("width", "desktop", "Desktop")}${btn("width", "phone", "Phone 375")}</span></span>`;

	const syncFrames = (presetId) => {
		for (const f of stackFrames) f.contentWindow?.Mock?._sync?.(location.search, presetId);
	};

	bar.addEventListener("click", (e) => {
		const b = e.target.closest("button");
		if (!b) return;
		if (b.dataset.variant != null) return goVariant(Number(b.dataset.variant));
		if (b.dataset.preset != null) {
			const cur = read();
			const next = new URLSearchParams();
			next.set("p", b.dataset.preset);
			for (const k of ["theme", "w"]) if (cur.has(k)) next.set(k, cur.get(k));
			write(next);
			sync();
			if (stackFrames.length) syncFrames(b.dataset.preset);
			else window.onMockPreset?.(b.dataset.preset);
			return;
		}
		if (b.dataset.theme) Mock.set({ theme: b.dataset.theme });
		if (b.dataset.width) Mock.set({ w: b.dataset.width === "phone" ? "phone" : null });
		if (stackFrames.length) syncFrames(null);
		else window.onMockChange?.();
	});

	if (showVariants) {
		document.addEventListener("keydown", (e) => {
			if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
			const t = e.target;
			if (t && (t.isContentEditable || t.closest?.("input, textarea, select, [contenteditable]"))) return;
			const base = currentIdx >= 0 ? currentIdx : 0;
			if (e.key === "ArrowRight") { e.preventDefault(); goVariant(base + 1); }
			else if (e.key === "ArrowLeft") { e.preventDefault(); goVariant(base - 1); }
			else if (/^[1-9]$/.test(e.key) && Number(e.key) <= VARIANTS.length) { e.preventDefault(); goVariant(Number(e.key) - 1); }
		});
	}

	const mount = () => {
		document.body.prepend(bar);
		sync();
		if (LAYOUT === "stack" && isIndex) {
			const stack = document.createElement("main");
			stack.id = "mock-stack";
			stackFrames = VARIANTS.map((v) => {
				const section = document.createElement("section");
				const heading = document.createElement("h2");
				heading.textContent = labelOf(v);
				const frame = document.createElement("iframe");
				frame.src = v.file + location.search;
				frame.onload = () => {
					const root = frame.contentDocument?.documentElement;
					if (!root) return;
					const fit = () => {
						const h = root.scrollHeight > root.clientHeight ? root.scrollHeight : root.offsetHeight;
						frame.style.height = h + "px";
					};
					new ResizeObserver(fit).observe(root);
					fit();
				};
				section.append(heading, frame);
				stack.append(section);
				return frame;
			});
			document.body.append(stack);
		}
	};
	document.body ? mount() : document.addEventListener("DOMContentLoaded", mount);
})();
