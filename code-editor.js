var WorkspaceEditor = (() => {
    function escapeHtmlLocal(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    }

    function highlightCode(code) {
        const src = String(code ?? "");
        const esc = s => String(s ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
        const tokenRe = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(function|const|let|var|return|if|else|for|while|async|await|class|try|catch|throw|new|true|false|null|undefined|import|export)\b|\b(\d+(?:\.\d+)?)\b/g;
        let out = "";
        let last = 0;
        let m;
        while ((m = tokenRe.exec(src)) !== null) {
            if (m.index > last) out += esc(src.slice(last, m.index));
            if (m[1]) out += '<span class="tok-comment">' + esc(m[1]) + '</span>';
            else if (m[2]) out += '<span class="tok-string">' + esc(m[2]) + '</span>';
            else if (m[3]) out += '<span class="tok-keyword">' + esc(m[3]) + '</span>';
            else if (m[4]) out += '<span class="tok-number">' + esc(m[4]) + '</span>';
            last = tokenRe.lastIndex;
        }
        if (last < src.length) out += esc(src.slice(last));
        return out;
    }

    function ensureEditorStyles() {
        if (document.getElementById("ai-editor-github-styles")) return;
        const style = document.createElement("style");
        style.id = "ai-editor-github-styles";
        style.textContent = `
            .editor-shell { display:flex; flex-direction:column; gap:8px; width:100%; position:relative; }
            .editor-github-bar { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; background:#161b22; border:1px solid #30363d; border-radius:8px; padding:8px 10px; }
            .editor-github-left, .editor-github-right { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
            .editor-top-btn { background:#21262d; border:1px solid #30363d; color:#c9d1d9; padding:4px 10px; border-radius:6px; font-size:12px; cursor:pointer; }
            .editor-top-btn:hover { background:#30363d; color:#fff; }
            .editor-file-path-badge { font-size:12px; color:#e6edf3; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; background:#0d1117; border:1px solid #30363d; padding:3px 8px; border-radius:6px; max-width:320px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
            .editor-stats-badge { font-size:12px; color:#8b949e; }
            .editor-zoom-controls { display:inline-flex; align-items:center; gap:4px; }
            .editor-toolbar { display:flex; align-items:center; gap:6px; flex-wrap:wrap; background:#161b22; border:1px solid #30363d; border-radius:8px; padding:6px 8px; }
            .editor-btn { padding:4px 8px !important; font-size:12px; }
            .editor-search, .editor-replace { min-width:120px; flex:1 1 140px; padding:6px 8px !important; font-size:12px; }
            .editor-case-label { font-size:12px; color:#8b949e; display:flex; align-items:center; gap:4px; }
            .editor-workspace { display:flex; gap:10px; align-items:stretch; position:relative; }
            .editor-main-pane { flex:1 1 auto; min-width:0; }
            .editor-body { display:flex; height:460px; max-height:68vh; min-height:260px; background:#0d1117; border:1px solid #30363d; border-radius:8px; overflow:hidden; }
            .editor-lines { margin:0; padding:10px 8px; text-align:right; color:#6e7681; user-select:none; background:#161b22; border-right:1px solid #30363d; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; overflow:hidden; flex:0 0 auto; height:100%; box-sizing:border-box; }
            .editor-code-wrap { position:relative; flex:1 1 auto; min-width:0; height:100%; overflow:hidden; }
            .editor-highlight { margin:0; padding:10px 12px; pointer-events:none; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; white-space:pre; tab-size:4; color:#c9d1d9; position:absolute; inset:0; overflow:hidden; box-sizing:border-box; }
            .editor-textarea { margin:0; padding:10px 12px; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; white-space:pre; tab-size:4; color:transparent; caret-color:#e6edf3; background:transparent; border:none; outline:none; resize:none; width:100%; height:100%; position:relative; z-index:1; overflow:auto; box-sizing:border-box; }
            .editor-textarea::selection { background:rgba(56,139,253,0.35); }
            .tok-comment { color:#8b949e; }
            .tok-string { color:#a5d6ff; }
            .tok-keyword { color:#ff7b72; }
            .tok-number { color:#79c0ff; }
            .editor-symbols-pane { display:none; flex-direction:column; background:#161b22; border:1px solid #30363d; border-radius:8px; overflow:hidden; max-height:68vh; }
            .editor-shell.symbols-open .editor-symbols-pane { display:flex; }
            @media (min-width: 821px) {
                .editor-shell.symbols-open .editor-symbols-pane { width:280px; flex:0 0 280px; }
            }
            @media (max-width: 820px) {
                .editor-body { height:55vh; min-height:240px; }
                .editor-shell.symbols-open .editor-symbols-pane { position:absolute; top:0; right:0; bottom:0; width:min(85%, 300px); z-index:30; box-shadow:-8px 0 24px rgba(0,0,0,.55); }
            }
            .editor-symbols-header { padding:12px; border-bottom:1px solid #30363d; display:flex; flex-direction:column; gap:8px; }
            .editor-symbols-title-row { display:flex; align-items:center; justify-content:space-between; }
            .editor-symbols-title-row h4 { margin:0; font-size:15px; color:#e6edf3; }
            .editor-symbols-close { background:transparent; border:none; color:#8b949e; cursor:pointer; font-size:16px; padding:2px 6px; border-radius:4px; }
            .editor-symbols-close:hover { background:#30363d; color:#fff; }
            .editor-symbols-desc { margin:0; font-size:12px; color:#8b949e; line-height:1.4; }
            .editor-symbols-filter { width:100%; padding:6px 8px !important; font-size:12px; box-sizing:border-box; }
            .editor-symbols-list { overflow-y:auto; padding:6px; display:flex; flex-direction:column; gap:2px; }
            .editor-symbol-item { display:flex; align-items:center; gap:8px; width:100%; text-align:left; background:transparent; border:none; color:#c9d1d9; padding:6px 8px; border-radius:6px; cursor:pointer; font-size:13px; font-family:inherit; }
            .editor-symbol-item:hover { background:#21262d; color:#fff; }
            .editor-symbol-badge { font-size:11px; padding:1px 6px; border-radius:4px; background:#30363d; color:#8b949e; font-family:monospace; flex:0 0 auto; }
            .editor-symbol-badge.badge-func { background:rgba(56,139,253,0.2); color:#79c0ff; }
            .editor-symbol-badge.badge-class { background:rgba(163,113,247,0.2); color:#d2a8ff; }
            .editor-symbol-badge.badge-css { background:rgba(63,185,80,0.2); color:#7ee787; }
            .editor-symbol-badge.badge-id { background:rgba(210,153,34,0.2); color:#e3b341; }
            .editor-symbol-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
            .editor-symbols-empty { padding:12px; font-size:12px; color:#8b949e; }
        `;
        document.head.appendChild(style);
    }

    function detectFileOutline(content, language, path) {
        const out = [];
        if (!content) return out;
        let lang = String(language || "").toLowerCase();
        if (!lang && path) {
            const p = String(path).toLowerCase();
            if (/\.css$/.test(p)) lang = "css";
            else if (/\.html?$/.test(p)) lang = "html";
            else if (/\.json$/.test(p)) lang = "json";
            else if (/\.(js|gs|ts|jsx|tsx)$/.test(p)) lang = "javascript";
        }
        const lines = content.split(/\r?\n/);

        if (lang === "css") {
            const re = /^\s*(?:(@[a-z-]+[^{}\n]*?)|([^{}@\n\/][^{}\n]*?))\s*\{/i;
            lines.forEach((ln, i) => {
                const trimmed = ln.trim();
                if (!trimmed || trimmed.startsWith("/*") || trimmed.startsWith("*") || trimmed.startsWith("//")) return;
                const m = re.exec(ln);
                if (!m) return;
                const isAt = !!m[1];
                const raw = (m[1] || m[2] || "").trim();
                if (!raw) return;
                out.push({ name: raw, line: i + 1, kind: isAt ? "atrule" : "css", badge: isAt ? "@" : "css" });
            });
            return out;
        }

        if (lang === "html" || lang === "htm") {
            const re = /^\s*<([a-zA-Z][\w-]*)\b[^>]*\bid\s*=\s*["']([^"']+)["']/;
            lines.forEach((ln, i) => {
                const m = re.exec(ln);
                if (m) out.push({ name: "#" + m[2] + " (" + m[1] + ")", line: i + 1, kind: "id", badge: "id" });
            });
            return out;
        }

        if (lang === "json") {
            const re = /^\s{0,2}"([^"]+)"\s*:/;
            lines.forEach((ln, i) => {
                const m = re.exec(ln);
                if (m) out.push({ name: m[1], line: i + 1, kind: "key", badge: "key" });
            });
            return out;
        }

        const controlKeywords = new Set([
            "if", "for", "while", "switch", "catch", "return", "else", "do",
            "try", "with", "function", "typeof", "instanceof", "new", "delete",
            "void", "throw", "await", "yield", "import", "export"
        ]);
        const map = new Map();
        const add = (name, line, kind, badge, priority = 1) => {
            if (!name || controlKeywords.has(name)) return;
            const existing = map.get(name);
            if (!existing || line < existing.line || (line === existing.line && priority > existing.priority)) {
                map.set(name, { name, line, kind, badge, priority });
            }
        };

        lines.forEach((ln, idx) => {
            const lineNo = idx + 1;
            const t = ln.trim();
            if (!t || t.startsWith("//") || t.startsWith("/*") || t.startsWith("*")) return;

            let m;
            if ((m = /^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(ln))) {
                add(m[1], lineNo, "function", "func", 5); return;
            }
            if ((m = /^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)\b/.exec(ln))) {
                add(m[1], lineNo, "class", "class", 5); return;
            }
            if ((m = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(ln))) {
                add(m[1], lineNo, "function", "func", 4); return;
            }
            if ((m = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b/.exec(ln))) {
                add(m[1], lineNo, "function", "func", 4); return;
            }
            if ((m = /^\s*([A-Za-z_$][\w$]*)\s*:\s*(?:async\s+)?function\b/.exec(ln))) {
                add(m[1], lineNo, "function", "func", 3); return;
            }
            if ((m = /^\s*(?:async\s+)?(?:static\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^)\n]*\)\s*\{/.exec(ln))) {
                const name = m[1];
                if (!controlKeywords.has(name)) add(name, lineNo, "function", "func", 2);
                return;
            }
            if ((m = /^(?:export\s+)?(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.exec(ln))) {
                add(m[2], lineNo, m[1], m[1], 1);
                return;
            }
        });

        if (typeof detectBasicFunctions === "function") {
            const names = detectBasicFunctions(content);
            names.forEach(name => {
                if (map.has(name)) return;
                const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                const re = new RegExp(`\\b(?:function\\s*\\*?\\s*${esc}\\s*\\(|(?:const|let|var)\\s+${esc}\\s*=|${esc}\\s*\\([^)]*\\)\\s*\\{)`);
                const m = re.exec(content);
                if (m) {
                    const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
                    add(name, lineNo, "function", "func", 3);
                }
            });
        }

        return Array.from(map.values()).sort((a, b) => a.line - b.line);
    }

    function renderSymbolsHtml(outline) {
        if (!outline || !outline.length) {
            return `<div class="editor-symbols-empty" data-editor-symbols-empty>Tidak ada symbol terdeteksi untuk file ini.</div>`;
        }
        return outline.map(s => `
            <button type="button" class="editor-symbol-item" data-symbol-line="${s.line}" data-symbol-name="${escapeHtmlLocal(String(s.name).toLowerCase())}">
                <span class="editor-symbol-badge badge-${escapeHtmlLocal(s.kind || "func")}">${escapeHtmlLocal(s.badge || "func")}</span>
                <span class="editor-symbol-name">${escapeHtmlLocal(s.name)}</span>
            </button>
        `).join("") + `<div class="editor-symbols-empty" data-editor-symbols-empty style="display:none;">Tidak ada symbol yang cocok dengan filter.</div>`;
    }

    function renderFileEditorHtml(file) {
        ensureEditorStyles();
        const content = file && file.content ? file.content : "";
        const lines = content.split(/\r?\n/);
        const loc = lines.filter(l => l.trim()).length;
        const bytes = (typeof TextEncoder !== "undefined")
            ? new TextEncoder().encode(content).length
            : content.length;
        const kbText = bytes < 1024 ? (bytes / 1024).toFixed(1) + " KB" : Math.round(bytes / 1024) + " KB";
        const outline = detectFileOutline(content, file && file.language, file && file.path);
        const fileName = (file && file.path) ? file.path : "untitled";

        return `
            <div class="editor-shell" data-editor-shell>
                <div class="editor-github-bar">
                    <div class="editor-github-left">
                        <button type="button" class="editor-top-btn" data-editor-top-btn title="Ke atas">↑ Top</button>
                        <span class="editor-file-path-badge" title="${escapeHtmlLocal(fileName)}">${escapeHtmlLocal(fileName)}</span>
                        <span class="editor-stats-badge" data-editor-stats>${lines.length} lines (${loc} loc) · ${kbText}</span>
                    </div>
                    <div class="editor-github-right">
                        <span class="editor-zoom-controls">
                            <button type="button" class="editor-top-btn" data-editor-zoom-out title="Perkecil teks">A−</button>
                            <button type="button" class="editor-top-btn" data-editor-zoom-reset title="Reset zoom" data-editor-zoom-label style="min-width:48px;">100%</button>
                            <button type="button" class="editor-top-btn" data-editor-zoom-in title="Perbesar teks">A+</button>
                        </span>
                        <button type="button" class="editor-top-btn" data-editor-symbols-toggle>Symbols</button>
                    </div>
                </div>

                <div class="editor-toolbar editor-find-row">
                    <input type="text" class="text-input editor-search" placeholder="Cari teks..." data-editor-search>
                    <input type="text" class="text-input editor-replace" placeholder="Ganti dengan..." data-editor-replace>
                    <label class="editor-case-label"><input type="checkbox" data-editor-case> Aa</label>
                    <button type="button" class="secondary-btn editor-btn" data-editor-btn-prev title="Sebelumnya (Shift+Enter)">↑</button>
                    <button type="button" class="secondary-btn editor-btn" data-editor-btn-next title="Berikutnya (Enter)">↓</button>
                    <button type="button" class="primary-btn editor-btn" data-editor-btn-replace>Replace</button>
                    <button type="button" class="secondary-btn editor-btn" data-editor-btn-replace-all>Replace All</button>
                    <span class="badge muted" data-editor-match-info>0 hasil</span>
                    <span class="badge muted" data-editor-linecount>${lines.length} baris</span>
                </div>

                <div class="editor-workspace">
                    <div class="editor-main-pane">
                        <div class="editor-body">
                            <pre class="editor-lines" data-editor-lines>${lines.map((_, i) => i + 1).join("\n")}</pre>
                            <div class="editor-code-wrap">
                                <pre class="editor-highlight" data-editor-highlight aria-hidden="true">${highlightCode(content)}</pre>
                                <textarea id="fileContent" class="text-input textarea code-textarea editor-textarea" data-editor-textarea rows="14" spellcheck="false" wrap="off">${escapeHtmlLocal(content)}</textarea>
                            </div>
                        </div>
                    </div>

                    <aside class="editor-symbols-pane" data-editor-symbols-pane>
                        <div class="editor-symbols-header">
                            <div class="editor-symbols-title-row">
                                <h4>Symbols</h4>
                                <button type="button" class="editor-symbols-close" data-editor-symbols-close title="Tutup">✕</button>
                            </div>
                            <p class="editor-symbols-desc">Find definitions and references for functions and other symbols in this file by clicking a symbol below or in the code.</p>
                            <input type="text" class="text-input editor-symbols-filter" placeholder="Filter symbols" data-editor-symbols-filter>
                        </div>
                        <div class="editor-symbols-list" data-editor-symbols-list>
                            ${renderSymbolsHtml(outline)}
                        </div>
                    </aside>
                </div>
            </div>
        `;
    }

    function attachEditorBehavior(root = document) {
        const shell = root.querySelector("[data-editor-shell]");
        if (!shell) return;

        const textarea = shell.querySelector("[data-editor-textarea]");
        const linesEl = shell.querySelector("[data-editor-lines]");
        const highlightEl = shell.querySelector("[data-editor-highlight]");
        const searchEl = shell.querySelector("[data-editor-search]");
        const replaceEl = shell.querySelector("[data-editor-replace]");
        const caseEl = shell.querySelector("[data-editor-case]");
        const btnPrev = shell.querySelector("[data-editor-btn-prev]");
        const btnNext = shell.querySelector("[data-editor-btn-next]");
        const btnReplace = shell.querySelector("[data-editor-btn-replace]");
        const btnReplaceAll = shell.querySelector("[data-editor-btn-replace-all]");
        const matchInfoEl = shell.querySelector("[data-editor-match-info]");
        const lineCountEl = shell.querySelector("[data-editor-linecount]");
        const statsEl = shell.querySelector("[data-editor-stats]");
        const topBtn = shell.querySelector("[data-editor-top-btn]");
        const zoomInBtn = shell.querySelector("[data-editor-zoom-in]");
        const zoomOutBtn = shell.querySelector("[data-editor-zoom-out]");
        const zoomResetBtn = shell.querySelector("[data-editor-zoom-reset]");
        const zoomLabelEl = shell.querySelector("[data-editor-zoom-label]");
        const symbolsToggle = shell.querySelector("[data-editor-symbols-toggle]");
        const symbolsClose = shell.querySelector("[data-editor-symbols-close]");
        const symbolsFilter = shell.querySelector("[data-editor-symbols-filter]");
        const symbolsList = shell.querySelector("[data-editor-symbols-list]");

        if (!textarea || !linesEl) return;

        // Buka sidebar default di desktop
        if (window.innerWidth > 820) {
            shell.classList.add("symbols-open");
        }

        let zoomPct = 100;
        const MIN_ZOOM = 55;
        const MAX_ZOOM = 220;
        const getBaseFontPx = () => {
            const cs = window.getComputedStyle(textarea);
            const fs = parseFloat(cs.fontSize);
            return (!isNaN(fs) && fs > 0) ? fs : 12;
        };
        const initialFontPx = getBaseFontPx();

        function getLineHeightPx() {
            const cs = window.getComputedStyle(textarea);
            const lh = parseFloat(cs.lineHeight);
            if (!isNaN(lh) && lh > 0) return lh;
            return (parseFloat(cs.fontSize) || 12) * 1.5;
        }

        function updateStats() {
            const value = textarea.value;
            const arr = value.split(/\r?\n/);
            const loc = arr.filter(l => l.trim()).length;
            const bytes = (typeof TextEncoder !== "undefined")
                ? new TextEncoder().encode(value).length
                : value.length;
            const kbText = bytes < 1024 ? (bytes / 1024).toFixed(1) + " KB" : Math.round(bytes / 1024) + " KB";
            if (statsEl) statsEl.textContent = `${arr.length} lines (${loc} loc) · ${kbText}`;
            if (lineCountEl) lineCountEl.textContent = `${arr.length} baris`;
        }

        function sync() {
            const value = textarea.value;
            const lineArr = value.split(/\r?\n/);
            linesEl.textContent = lineArr.map((_, i) => i + 1).join("\n");
            if (highlightEl) highlightEl.innerHTML = highlightCode(value) + "\n";
            updateStats();
            linesEl.scrollTop = textarea.scrollTop;
            if (highlightEl) {
                highlightEl.scrollTop = textarea.scrollTop;
                highlightEl.scrollLeft = textarea.scrollLeft;
            }
        }

        function applyZoom() {
            const oldLh = getLineHeightPx();
            const cs0 = window.getComputedStyle(textarea);
            const padTop = parseFloat(cs0.paddingTop) || 0;
            const topLine = Math.max(1, Math.floor(Math.max(0, textarea.scrollTop - padTop) / oldLh) + 1);
            const left = textarea.scrollLeft;
            const fontPx = Math.max(8, Math.round(initialFontPx * zoomPct / 100));
            const lhPx = Math.round(fontPx * 1.5 * 100) / 100;
            textarea.style.fontSize = fontPx + "px";
            textarea.style.lineHeight = lhPx + "px";
            if (highlightEl) {
                highlightEl.style.fontSize = fontPx + "px";
                highlightEl.style.lineHeight = lhPx + "px";
            }
            linesEl.style.fontSize = fontPx + "px";
            linesEl.style.lineHeight = lhPx + "px";
            if (zoomLabelEl) zoomLabelEl.textContent = zoomPct + "%";
            textarea.scrollTop = Math.max(0, padTop + (topLine - 1) * lhPx);
            textarea.scrollLeft = left;
            sync();
        }

        function setZoom(deltaOrPct, isReset) {
            if (isReset) zoomPct = 100;
            else zoomPct = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoomPct + deltaOrPct));
            applyZoom();
        }

        function findOccurrences(query) {
            const text = textarea.value;
            if (!query) return [];
            const cs = !!(caseEl && caseEl.checked);
            const hay = cs ? text : text.toLowerCase();
            const needle = cs ? query : query.toLowerCase();
            const occ = [];
            let pos = 0;
            while (pos <= hay.length) {
                const idx = hay.indexOf(needle, pos);
                if (idx === -1) break;
                occ.push({ start: idx, end: idx + needle.length });
                pos = idx + Math.max(1, needle.length);
            }
            return occ;
        }

        function updateMatchInfo(occ, selectedIndex = -1) {
            if (!matchInfoEl) return;
            if (!searchEl || !searchEl.value) { matchInfoEl.textContent = "0 hasil"; return; }
            if (!occ.length) { matchInfoEl.textContent = "0 hasil"; return; }
            if (selectedIndex >= 0) matchInfoEl.textContent = `${selectedIndex + 1}/${occ.length}`;
            else matchInfoEl.textContent = `${occ.length} hasil`;
        }

        function scrollSelectionIntoView(selectionStart) {
            const before = textarea.value.slice(0, selectionStart);
            const lineNumber = before.split(/\r?\n/).length;
            const lh = getLineHeightPx();
            const padTop = parseFloat(window.getComputedStyle(textarea).paddingTop) || 0;
            const targetTop = padTop + Math.max(0, lineNumber - 3) * lh;
            textarea.scrollTop = Math.max(0, targetTop);
            sync();
        }

        function jumpToLine(lineNumber) {
            let pos = 0;
            for (let i = 0; i < lineNumber - 1; i++) {
                const nl = textarea.value.indexOf("\n", pos);
                if (nl === -1) { pos = textarea.value.length; break; }
                pos = nl + 1;
            }
            const nextNl = textarea.value.indexOf("\n", pos);
            const lineEnd = nextNl === -1
                ? textarea.value.length
                : (nextNl > pos && textarea.value[nextNl - 1] === "\r" ? nextNl - 1 : nextNl);
            textarea.focus();
            textarea.setSelectionRange(pos, lineEnd);
            scrollSelectionIntoView(pos);
        }

        function selectOccurrence(occ, index) {
            const item = occ[index];
            textarea.focus();
            textarea.setSelectionRange(item.start, item.end);
            scrollSelectionIntoView(item.start);
            updateMatchInfo(occ, index);
        }

        function findNext(forward = true) {
            const query = searchEl ? searchEl.value : "";
            if (!query) { updateMatchInfo([]); return null; }
            const occ = findOccurrences(query);
            if (!occ.length) { updateMatchInfo([]); return null; }
            if (forward) {
                const selEnd = textarea.selectionEnd;
                let idx = occ.findIndex(o => o.start >= selEnd);
                if (idx === -1) idx = 0;
                selectOccurrence(occ, idx);
                return occ[idx];
            } else {
                const selStart = textarea.selectionStart;
                let idx = -1;
                for (let i = occ.length - 1; i >= 0; i--) {
                    if (occ[i].end <= selStart) { idx = i; break; }
                }
                if (idx === -1) idx = occ.length - 1;
                selectOccurrence(occ, idx);
                return occ[idx];
            }
        }

        function replaceCurrent() {
            const query = searchEl ? searchEl.value : "";
            const replacement = replaceEl ? replaceEl.value : "";
            if (!query) return;
            const occ = findOccurrences(query);
            if (!occ.length) { updateMatchInfo([]); return; }

            let targetIndex = occ.findIndex(o => o.start === textarea.selectionStart && o.end === textarea.selectionEnd);
            if (targetIndex === -1) {
                const selEnd = textarea.selectionEnd;
                targetIndex = occ.findIndex(o => o.start >= selEnd);
                if (targetIndex === -1) targetIndex = 0;
            }
            const target = occ[targetIndex];
            const value = textarea.value;
            textarea.value = value.slice(0, target.start) + replacement + value.slice(target.end);
            const newCursor = target.start + replacement.length;
            textarea.setSelectionRange(newCursor, newCursor);
            scrollSelectionIntoView(newCursor);

            const newOcc = findOccurrences(query);
            if (!newOcc.length) { updateMatchInfo([]); return; }
            let nextOcc = newOcc.find(o => o.start >= newCursor);
            if (!nextOcc) nextOcc = newOcc.find(o => o.start < target.start);
            if (nextOcc) {
                const idx = newOcc.indexOf(nextOcc);
                selectOccurrence(newOcc, idx);
            } else {
                textarea.setSelectionRange(newCursor, newCursor);
                sync();
                updateMatchInfo(newOcc);
            }
        }

        function replaceAll() {
            const query = searchEl ? searchEl.value : "";
            const replacement = replaceEl ? replaceEl.value : "";
            if (!query) return;
            const occ = findOccurrences(query);
            if (!occ.length) { updateMatchInfo([]); return; }
            const count = occ.length;
            let value = textarea.value;
            for (let i = occ.length - 1; i >= 0; i--) {
                const o = occ[i];
                value = value.slice(0, o.start) + replacement + value.slice(o.end);
            }
            textarea.value = value;
            textarea.setSelectionRange(0, 0);
            sync();
            updateMatchInfo(findOccurrences(query));
            if (typeof uiToast === "function") uiToast(`${count} teks diganti.`, "success", 2200);
        }

        function applySymbolsFilter() {
            if (!symbolsFilter || !symbolsList) return;
            const q = symbolsFilter.value.trim().toLowerCase();
            let visible = 0;
            symbolsList.querySelectorAll(".editor-symbol-item").forEach(btn => {
                const name = btn.getAttribute("data-symbol-name") || "";
                const match = !q || name.includes(q);
                btn.style.display = match ? "" : "none";
                if (match) visible++;
            });
            const emptyEl = symbolsList.querySelector("[data-editor-symbols-empty]");
            if (emptyEl) emptyEl.style.display = visible ? "none" : "";
        }

        function refreshSymbolsList() {
            if (!symbolsList) return;
            const outline = detectFileOutline(textarea.value, "", "");
            symbolsList.innerHTML = renderSymbolsHtml(outline);
            applySymbolsFilter();
        }

        let symbolTimer = null;
        textarea.addEventListener("input", () => {
            sync();
            if (searchEl && searchEl.value) updateMatchInfo(findOccurrences(searchEl.value));
            clearTimeout(symbolTimer);
            symbolTimer = setTimeout(refreshSymbolsList, 450);
        });
        textarea.addEventListener("scroll", () => {
            linesEl.scrollTop = textarea.scrollTop;
            if (highlightEl) {
                highlightEl.scrollTop = textarea.scrollTop;
                highlightEl.scrollLeft = textarea.scrollLeft;
            }
        });

        if (searchEl) {
            searchEl.addEventListener("input", () => updateMatchInfo(findOccurrences(searchEl.value)));
            searchEl.addEventListener("keydown", e => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (e.shiftKey) findNext(false); else findNext(true);
            });
        }
        if (replaceEl) {
            replaceEl.addEventListener("keydown", e => {
                if (e.key === "Enter") { e.preventDefault(); replaceCurrent(); }
            });
        }
        if (caseEl) caseEl.addEventListener("change", () => updateMatchInfo(findOccurrences(searchEl ? searchEl.value : "")));
        if (btnPrev) btnPrev.addEventListener("click", () => findNext(false));
        if (btnNext) btnNext.addEventListener("click", () => findNext(true));
        if (btnReplace) btnReplace.addEventListener("click", replaceCurrent);
        if (btnReplaceAll) btnReplaceAll.addEventListener("click", replaceAll);

        if (zoomInBtn) zoomInBtn.addEventListener("click", () => setZoom(10));
        if (zoomOutBtn) zoomOutBtn.addEventListener("click", () => setZoom(-10));
        if (zoomResetBtn) zoomResetBtn.addEventListener("click", () => setZoom(0, true));
        shell.addEventListener("wheel", e => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            setZoom(e.deltaY < 0 ? 10 : -10);
        }, { passive: false });

        if (topBtn) {
            topBtn.addEventListener("click", () => {
                textarea.scrollTop = 0;
                textarea.scrollLeft = 0;
                textarea.focus();
                textarea.setSelectionRange(0, 0);
                sync();
            });
        }

        if (symbolsToggle) {
            symbolsToggle.addEventListener("click", () => shell.classList.toggle("symbols-open"));
        }
        if (symbolsClose) {
            symbolsClose.addEventListener("click", () => shell.classList.remove("symbols-open"));
        }
        if (symbolsFilter) {
            symbolsFilter.addEventListener("input", applySymbolsFilter);
        }
        if (symbolsList) {
            symbolsList.addEventListener("click", e => {
                const btn = e.target.closest(".editor-symbol-item");
                if (!btn) return;
                const line = Number(btn.getAttribute("data-symbol-line")) || 0;
                if (line > 0) {
                    jumpToLine(line);
                    if (window.innerWidth <= 820) shell.classList.remove("symbols-open");
                }
            });
        }

        applyZoom();
    }

    function computeDiff(oldText, newText) {
        const oldLines = String(oldText || "").split(/\r?\n/);
        const newLines = String(newText || "").split(/\r?\n/);
        const n = oldLines.length, m = newLines.length;
        const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                dp[i][j] = oldLines[i] === newLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }
        const diff = [];
        let i = 0, j = 0;
        while (i < n && j < m) {
            if (oldLines[i] === newLines[j]) { diff.push({ type: "same", text: oldLines[i] }); i++; j++; }
            else if (dp[i + 1][j] >= dp[i][j + 1]) { diff.push({ type: "del", text: oldLines[i] }); i++; }
            else { diff.push({ type: "add", text: newLines[j] }); j++; }
        }
        while (i < n) diff.push({ type: "del", text: oldLines[i++] });
        while (j < m) diff.push({ type: "add", text: newLines[j++] });
        return diff;
    }

    function renderDiffHtml(diffItems) {
        const rows = diffItems.map(item => {
            const prefix = item.type === "add" ? "+" : item.type === "del" ? "-" : " ";
            return `<div class="diff-line diff-${item.type}">${prefix} ${escapeHtmlLocal(item.text)}</div>`;
        });
        return `<div class="diff-view">${rows.join("")}</div>`;
    }

    return { renderFileEditorHtml, attachEditorBehavior, computeDiff, renderDiffHtml, highlightCode, detectFileOutline };
})();
