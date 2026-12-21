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

    function renderFileEditorHtml(file) {
        const content = file && file.content ? file.content : "";
        const lines = content.split(/\r?\n/);
        const funcs = (typeof detectBasicFunctions === "function") ? detectBasicFunctions(content) : [];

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
                        <option value="">Lompat ke fungsi...</option>
                        ${funcs.map(f => `<option value="${escapeHtmlLocal(f)}">${escapeHtmlLocal(f)}</option>`).join("")}
                    </select>
                    <span class="badge muted" data-editor-linecount>${lines.length} baris</span>
                </div>
                <div class="editor-body">
                    <pre class="editor-lines" data-editor-lines>${lines.map((_, i) => i + 1).join("\n")}</pre>
                    <div class="editor-code-wrap">
                        <pre class="editor-highlight" data-editor-highlight aria-hidden="true">${highlightCode(content)}</pre>
                        <textarea id="fileContent" class="text-input textarea code-textarea editor-textarea" data-editor-textarea rows="14" spellcheck="false">${escapeHtmlLocal(content)}</textarea>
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

        if (!textarea || !linesEl) return;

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
            textarea.scrollTop = Math.max(0, (lineNumber - 3) * 20);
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

        if (fnSelect) {
            fnSelect.addEventListener("change", () => {
                const fnName = fnSelect.value;
                if (!fnName) return;
                const regex = new RegExp(`\\b${fnName}\\s*\\(`);
                const match = regex.exec(textarea.value);
                if (!match) return;
                textarea.focus();
                textarea.setSelectionRange(match.index, match.index + fnName.length);
                scrollSelectionIntoView(match.index);
            });
        }

        sync();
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
