var WorkspaceEditor = (() => {
    function escapeHtmlLocal(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    }

    function highlightCode(code) {
        let escaped = escapeHtmlLocal(code);
        escaped = escaped.replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g, '<span class="tok-comment">$1</span>');
        escaped = escaped.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g, '<span class="tok-string">$1</span>');
        escaped = escaped.replace(/\b(function|const|let|var|return|if|else|for|while|async|await|class|try|catch|throw|new|true|false|null|undefined|import|export)\b/g, '<span class="tok-keyword">$1</span>');
        escaped = escaped.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-number">$1</span>');
        return escaped;
    }
    function detectFileOutline(content, language, path) {
        const out = [];
        if (!content) return out;
        let lang = String(language || "").toLowerCase();
        if (!lang && path) {
            const p = String(path).toLowerCase();
            if (/\.css$/.test(p)) lang = "css";
            else if (/\.html?$/.test(p)) lang = "html";
        }
        const lines = content.split(/\r?\n/);

        if (lang === "css") {
            const re = /^\s*(?:([^{}@\n][^{}\n]*?)|(@[a-z-]+[^{}\n]*?))\s*\{/i;
            lines.forEach((ln, i) => {
                const m = re.exec(ln);
                if (!m) return;
                const raw = (m[1] || m[2] || "").trim();
                if (!raw) return;
                const isAt = /^@/.test(raw);
                out.push({ name: raw, line: i + 1, kind: isAt ? "at-rule" : "selector" });
            });
            return out;
        }

        if (lang === "html" || lang === "htm") {
            const re = /^\s*<([a-zA-Z][\w-]*)\b[^>]*\bid\s*=\s*["']([^"']+)["']/;
            lines.forEach((ln, i) => {
                const m = re.exec(ln);
                if (m) out.push({ name: `#${m[2]} (${m[1]})`, line: i + 1, kind: "id" });
            });
            return out;
        }

        if (typeof detectBasicFunctions !== "function") return out;
        const names = detectBasicFunctions(content);
        if (!names.length) return out;

        const seen = new Set();
        names.forEach(name => {
            const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const patterns = [
                new RegExp(`^[ \\t]*(?:async\\s+)?function\\s*\\*?\\s*${esc}\\s*\\(`, "m"),
                new RegExp(`^[ \\t]*(?:const|let|var)\\s+${esc}\\s*=`, "m"),
                new RegExp(`^[ \\t]*(?:async\\s+)?(?:static\\s+)?(?:get\\s+|set\\s+)?${esc}\\s*\\(`, "m"),
                new RegExp(`^[ \\t]*${esc}\\s*:\\s*(?:async\\s+)?function`, "m"),
                new RegExp(`\\bfunction\\s*\\*?\\s*${esc}\\s*\\(`, "m"),
                new RegExp(`\\b(?:const|let|var)\\s+${esc}\\s*=`, "m")
            ];
            let line = -1;
            for (const re of patterns) {
                const m = re.exec(content);
                if (!m) continue;
                const idx = content.slice(0, m.index).split(/\r?\n/).length;
                if (line === -1 || idx < line) line = idx;
            }
            if (line > 0 && !seen.has(name)) {
                seen.add(name);
                out.push({ name, line, kind: "function" });
            }
        });
        out.sort((a, b) => a.line - b.line);
        return out;
    }

    function renderFileEditorHtml(file) {
        const content = file && file.content ? file.content : "";
        const lines = content.split(/\r?\n/);
        const outline = detectFileOutline(content, file && file.language, file && file.path);

        return `
            <div class="editor-shell" data-editor-shell>
                <div class="editor-toolbar editor-find-row">
                    <input type="text" class="text-input editor-search" placeholder="Cari teks..." data-editor-search>
                    <input type="text" class="text-input editor-replace" placeholder="Ganti dengan..." data-editor-replace>
                    <label class="editor-case-label"><input type="checkbox" data-editor-case> Aa</label>
                    <button type="button" class="secondary-btn editor-btn" data-editor-btn-prev title="Sebelumnya (Shift+Enter)">↑</button>
                    <button type="button" class="secondary-btn editor-btn" data-editor-btn-next title="Berikutnya (Enter)">↓</button>
                    <button type="button" class="primary-btn editor-btn" data-editor-btn-replace>Replace</button>
                    <button type="button" class="secondary-btn editor-btn" data-editor-btn-replace-all>Replace All</button>
                    <span class="badge muted" data-editor-match-info>0 hasil</span>
                </div>
                <div class="editor-toolbar editor-fn-row">
                    <select class="text-input editor-fn-select" data-editor-fn-select>
                        <option value="">Lompat ke fungsi / selector...</option>
                        ${outline.map(o => `<option value="${escapeHtmlLocal(o.name)}" data-line="${o.line}">${escapeHtmlLocal(o.name)} (baris ${o.line})</option>`).join("")}
                    </select>
                    <span class="badge muted" data-editor-linecount>${lines.length} baris</span>
                    <span class="editor-zoom-controls" style="display:inline-flex;align-items:center;gap:4px;margin-left:auto;">
                        <button type="button" class="secondary-btn editor-btn" data-editor-zoom-out title="Perkecil teks" style="padding:4px 8px;">A−</button>
                        <button type="button" class="secondary-btn editor-btn" data-editor-zoom-reset title="Reset zoom" data-editor-zoom-label style="padding:4px 8px;min-width:48px;">100%</button>
                        <button type="button" class="secondary-btn editor-btn" data-editor-zoom-in title="Perbesar teks" style="padding:4px 8px;">A+</button>
                    </span>
                </div>
                <div class="editor-body">
                    <pre class="editor-lines" data-editor-lines>${lines.map((_, i) => i + 1).join("\n")}</pre>
                    <div class="editor-code-wrap">
                        <pre class="editor-highlight" data-editor-highlight aria-hidden="true">${highlightCode(content)}</pre>
                            <textarea id="fileContent" class="text-input textarea code-textarea editor-textarea" data-editor-textarea rows="14" spellcheck="false" wrap="off" style="white-space:pre;overflow:auto;">${escapeHtmlLocal(content)}</textarea>
                    </div>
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
        const fnSelect = shell.querySelector("[data-editor-fn-select]");
        const lineCountEl = shell.querySelector("[data-editor-linecount]");
        const zoomInBtn = shell.querySelector("[data-editor-zoom-in]");
        const zoomOutBtn = shell.querySelector("[data-editor-zoom-out]");
        const zoomResetBtn = shell.querySelector("[data-editor-zoom-reset]");
        const zoomLabelEl = shell.querySelector("[data-editor-zoom-label]");

        if (!textarea || !linesEl) return;

        let zoomPct = 100;
        const MIN_ZOOM = 55;
        const MAX_ZOOM = 220;
        function getBaseFontPx() {
            const cs = window.getComputedStyle(textarea);
            const fs = parseFloat(cs.fontSize);
            return (!isNaN(fs) && fs > 0) ? fs : 12;
        }
        const initialFontPx = getBaseFontPx();
        function getLineHeightPx() {
            const cs = window.getComputedStyle(textarea);
            const lh = parseFloat(cs.lineHeight);
            if (!isNaN(lh) && lh > 0) return lh;
            return (parseFloat(cs.fontSize) || 12) * 1.5;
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

        function sync() {
            const value = textarea.value;
            const lineArr = value.split(/\r?\n/);
            linesEl.textContent = lineArr.map((_, i) => i + 1).join("\n");
            if (highlightEl) highlightEl.innerHTML = highlightCode(value) + "\n";
            if (lineCountEl) lineCountEl.textContent = `${lineArr.length} baris`;
            linesEl.scrollTop = textarea.scrollTop;
            if (highlightEl) {
                highlightEl.scrollTop = textarea.scrollTop;
                highlightEl.scrollLeft = textarea.scrollLeft;
            }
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
            if (!newOcc.length) {
                updateMatchInfo([]);
                return;
            }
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

        textarea.addEventListener("input", () => {
            sync();
            if (searchEl && searchEl.value) updateMatchInfo(findOccurrences(searchEl.value));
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

        if (fnSelect) {
            fnSelect.addEventListener("change", () => {
                const opt = fnSelect.options[fnSelect.selectedIndex];
                if (!opt || !opt.value) return;
                const line = Number(opt.getAttribute("data-line")) || 0;
                if (line <= 0) return;
                let pos = 0;
                for (let i = 0; i < line - 1; i++) {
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

    return { renderFileEditorHtml, attachEditorBehavior, computeDiff, renderDiffHtml, highlightCode };
})();
