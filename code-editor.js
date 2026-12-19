const WorkspaceEditor = (() => {
    function escapeHtmlLocal(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    }

    function highlightCode(code) {
        let escaped = escapeHtmlLocal(code);
        escaped = escaped.replace(
            /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g,
            '<span class="tok-comment">$1</span>'
        );
        escaped = escaped.replace(
            /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g,
            '<span class="tok-string">$1</span>'
        );
        escaped = escaped.replace(
            /\b(function|const|let|var|return|if|else|for|while|async|await|class|try|catch|throw|new|true|false|null|undefined|import|export)\b/g,
            '<span class="tok-keyword">$1</span>'
        );
        escaped = escaped.replace(
            /\b(\d+(?:\.\d+)?)\b/g,
            '<span class="tok-number">$1</span>'
        );
        return escaped;
    }

    function renderFileEditorHtml(file) {
        const content = file.content || "";
        const lines = content.split(/\r?\n/);
        const funcs = (typeof detectBasicFunctions === "function")
            ? detectBasicFunctions(content)
            : [];

        return `
            <div class="editor-shell" data-editor-shell>
                <div class="editor-toolbar">
                    <input type="text" class="text-input editor-search" placeholder="Cari teks..." data-editor-search>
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
                        <textarea
                            id="fileContent"
                            class="text-input textarea code-textarea editor-textarea"
                            data-editor-textarea
                            rows="12"
                            spellcheck="false"
                        >${escapeHtmlLocal(content)}</textarea>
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

        textarea.addEventListener("input", sync);
        textarea.addEventListener("scroll", () => {
            linesEl.scrollTop = textarea.scrollTop;
            if (highlightEl) {
                highlightEl.scrollTop = textarea.scrollTop;
                highlightEl.scrollLeft = textarea.scrollLeft;
            }
        });

        if (searchEl) {
            searchEl.addEventListener("keydown", e => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                const query = searchEl.value.trim();
                if (!query) return;
                const idx = textarea.value.toLowerCase().indexOf(query.toLowerCase());
                if (idx === -1) {
                    if (typeof uiToast === "function") uiToast("Teks tidak ditemukan.", "info", 1800);
                    return;
                }
                textarea.focus();
                textarea.setSelectionRange(idx, idx + query.length);
                const before = textarea.value.slice(0, idx);
                const lineNumber = before.split(/\r?\n/).length;
                textarea.scrollTop = Math.max(0, (lineNumber - 3) * 20);
                sync();
            });
        }

        if (fnSelect) {
            fnSelect.addEventListener("change", () => {
                const fnName = fnSelect.value;
                if (!fnName) return;
                const regex = new RegExp(`\\b${fnName}\\s*\\(`);
                const match = regex.exec(textarea.value);
                if (!match) return;
                textarea.focus();
                textarea.setSelectionRange(match.index, match.index + fnName.length);
                const lineNumber = textarea.value.slice(0, match.index).split(/\r?\n/).length;
                textarea.scrollTop = Math.max(0, (lineNumber - 3) * 20);
                sync();
            });
        }

        sync();
    }

    function computeDiff(oldText, newText) {
        const oldLines = String(oldText || "").split(/\r?\n/);
        const newLines = String(newText || "").split(/\r?\n/);

        const n = oldLines.length;
        const m = newLines.length;
        const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                dp[i][j] = oldLines[i] === newLines[j]
                    ? dp[i + 1][j + 1] + 1
                    : Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }

        const diff = [];
        let i = 0, j = 0;
        while (i < n && j < m) {
            if (oldLines[i] === newLines[j]) {
                diff.push({ type: "same", text: oldLines[i] });
                i++; j++;
            } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                diff.push({ type: "del", text: oldLines[i] });
                i++;
            } else {
                diff.push({ type: "add", text: newLines[j] });
                j++;
            }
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

    return {
        renderFileEditorHtml,
        attachEditorBehavior,
        computeDiff,
        renderDiffHtml,
        highlightCode
    };
})();
