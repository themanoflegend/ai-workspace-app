// C3 helper: collapse existing buttons into a ⋯ More menu
// Hides original buttons (still clickable via menu), adds a details/summary menu.
window._collapseIntoMoreMenu = function (parent, buttonIds, triggerLabel) {
    if (!parent || !buttonIds || !buttonIds.length) return null;
    var wrap = document.createElement("details");
    wrap.className = "toolbar-more-wrap";
    var summary = document.createElement("summary");
    summary.className = "secondary-btn toolbar-more-btn";
    summary.style.cssText = "list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:4px;";
    summary.textContent = triggerLabel || "⋯ More";
    wrap.appendChild(summary);
    var menu = document.createElement("div");
    menu.className = "toolbar-more-menu";
    for (var i = 0; i < buttonIds.length; i++) {
        (function (id) {
            var btn = parent.querySelector("#" + id);
            if (!btn) return;
            var origText = btn.textContent;
            btn.style.display = "none";
            var item = document.createElement("button");
            item.type = "button";
            item.className = "more-item";
            item.textContent = origText;
            item.dataset.mirrorOf = id;
            item.addEventListener("click", function (e) {
                e.stopPropagation();
                wrap.removeAttribute("open");
                var target = parent.querySelector("#" + id);
                if (target) target.click();
            });
            menu.appendChild(item);
        })(buttonIds[i]);
    }
    if (!menu.children.length) return null;
    wrap.appendChild(menu);
    if (!window.__c3MenuBound) {
        window.__c3MenuBound = true;
        document.addEventListener("click", function (e) {
            document.querySelectorAll(".toolbar-more-wrap[open]").forEach(function (el) {
                if (!el.contains(e.target)) el.removeAttribute("open");
            });
        });
    }
    return wrap;
};

var WorkspaceAgent = (() => {
    const MARK_FIND = ["---", "FIND", "---"].join(" ");
    const MARK_REPLACE = ["---", "REPLACE", "---"].join(" ");
    const TICK3 = String.fromCharCode(96, 96, 96);

    let currentPlan = null;
    let currentProjectId = null;
    let _lastQueueSim = null;
    let _lastQueueDR = {};

    // Patch Minor 1: safe getter untuk selectedModel global (hindari ReferenceError TDZ)
    function _getSelectedModel() {
        try {
            if (typeof selectedModel !== "undefined" && selectedModel) return selectedModel;
        } catch (e) {}
        if (typeof window !== "undefined" && window.selectedModel) return window.selectedModel;
        return "Gemini";
    }

    function ensurePanel() {
        let existing = document.getElementById("agentPanelBackdrop");
        if (existing) existing.remove();

        const backdrop = document.createElement("div");
        backdrop.id = "agentPanelBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal agent-modal" role="dialog" aria-modal="true">
                <h3 class="ui-modal-title">AI Developer Agent</h3>
                <div id="agentPanelBody">
                    <div class="form-field">
                        <label for="agentInstruction">Instruksi perubahan</label>
                        <textarea id="agentInstruction" class="text-input textarea" rows="3" placeholder="Contoh: Tambahkan validasi nomor WA di fungsi kirimWAHasilInterview..."></textarea>
                    </div>
                    <div class="button-row">
                        <button type="button" class="primary-btn" id="agentRunBtn">Analisis & Buat Plan</button>
                        <button type="button" class="secondary-btn" id="agentCloseBtn">Tutup</button>
                    </div>
                    <div id="agentStatus" class="muted-text"></div>
                    <div id="agentPlanArea"></div>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));

        backdrop.querySelector("#agentCloseBtn").addEventListener("click", () => {
            backdrop.classList.remove("open");
            setTimeout(() => backdrop.remove(), 180);
        });

        backdrop.addEventListener("click", e => {
            if (e.target === backdrop) {
                backdrop.classList.remove("open");
                setTimeout(() => backdrop.remove(), 180);
            }
        });

        return backdrop;
    }

    function extractJsonFromReply(text) {
        let cleaned = String(text || "").trim();
        // Patch A: hanya strip code fence di pinggir, jangan hapus backtick di dalam JSON
        const fullFence = cleaned.match(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i);
        if (fullFence) {
            cleaned = fullFence[1].trim();
        } else {
            cleaned = cleaned
                .replace(/^```(?:json)?\s*\r?\n?/i, "")
                .replace(/\r?\n?```\s*$/i, "");
        }
        const start = cleaned.indexOf("{");
        const end = cleaned.lastIndexOf("}");
        if (start === -1 || end === -1 || end <= start) {
            throw new Error("AI tidak mengembalikan JSON plan yang valid.");
        }
        return JSON.parse(cleaned.slice(start, end + 1));
    }

    async function runAgent(projectId, instruction) {
        const statusEl = document.getElementById("agentStatus");
        const planArea = document.getElementById("agentPlanArea");
        const runBtn = document.getElementById("agentRunBtn");

        if (!String(instruction == null ? "" : instruction).trim()) {
            if (typeof uiToast === "function") uiToast("Instruksi masih kosong.", "error", 2000);
            return;
        }

        if (runBtn) {
            runBtn.disabled = true;
            runBtn.textContent = "Berjalan...";
        }
        if (statusEl) statusEl.textContent = "Mengindeks project dan mengambil file relevan...";
        if (planArea) planArea.innerHTML = "";

        try {
            const project = await WorkspaceDB.getProject(projectId).catch(() => null);
            const index = await WorkspaceIndexer.indexProject(projectId);
            const retrieval = await WorkspaceIndexer.smartRetrieve(projectId, instruction, 6000);

            const metaCore = (window.WorkspaceMetaSkills && typeof WorkspaceMetaSkills.buildCorePrompt === "function")
                ? WorkspaceMetaSkills.buildCorePrompt() : "";
            const systemPrompt = [
                "Kamu adalah AI Developer Agent untuk AI Workspace.",
                "Tugasmu membuat rencana perubahan kode terstruktur dalam JSON valid saja tanpa teks lain.",
                "Format JSON wajib:",
                '{"summary":"ringkasan singkat","operations":[{"path":"path/file.js","action":"update|create|delete","content":"isi file baru lengkap","reason":"alasan"}]}',
                "Aturan:",
                "- Hanya ubah file yang benar-benar perlu.",
                "- Untuk action update/create, sertakan isi file LENGKAP hasil akhir, bukan potongan diff.",
                "- Jangan menghapus fungsi lain yang tidak terkait.",
                "- Jika ragu, buat perubahan sekecil mungkin.",
                "ATURAN BUKTI:",
                "- Klaim tentang isi file hanya boleh berdasarkan 'Konteks file relevan' di bawah.",
                "- Jika file yang diminta tidak ada di retrieval, nyatakan di summary dan jangan mengarang isinya.",
                "- Field 'reason' harus merujuk isi yang benar-benar ada di file/retrieval.",
                "- Jika tidak yakin, buat operasi sekecil mungkin atau set operations = [] dengan summary yang menjelaskan.",
                `Project: ${project ? project.name : projectId}`,
                `Total file terindeks: ${index.fileCount}, fungsi: ${index.functionCount}`,
                metaCore ? "\n## Aturan Kualitas (WAJIB)\n" + metaCore : ""
            ].filter(Boolean).join("\n");

            const userPrompt = [
                "Instruksi pengguna:",
                instruction,
                "",
                "Konteks file relevan (smart retrieval):",
                retrieval.text || "(tidak ada file relevan)"
            ].join("\n");

            if (statusEl) statusEl.textContent = "Meminta AI menyusun rencana perubahan...";

            const backendUrl = (await WorkspaceDB.getSetting("backendUrl", "")).trim();
            if (!backendUrl) throw new Error("Backend URL belum diatur di Settings.");
            const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();

            const _selModel = _getSelectedModel();
            const fallback = (typeof AVAILABLE_MODELS !== "undefined" ? AVAILABLE_MODELS : ["Gemini", "OpenRouter", "Groq"])
                .filter(p => p !== _selModel);

            const res = await fetch(backendUrl, {
                method: "POST",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({
                    action: "chat",
                    provider: _selModel,
                    fallbackProviders: fallback,
                    systemPrompt,
                    messages: [{ role: "user", content: userPrompt }],
                    token
                })
            });

            if (!res.ok) {
                let errText = "";
                try { errText = await res.text(); } catch (e) {}
                throw new Error("Backend HTTP " + res.status + (errText ? ": " + String(errText).slice(0, 200) : ""));
            }

            let data;
            try {
                data = await res.json();
            } catch (parseErr) {
                throw new Error("Respons backend bukan JSON valid. " + (parseErr && parseErr.message ? parseErr.message : ""));
            }
            if (!data || !data.ok) throw new Error((data && data.error) || "AI gagal merespons.");

            const plan = extractJsonFromReply(data.reply);
            if (!plan || !Array.isArray(plan.operations)) {
                throw new Error("Format plan tidak berisi operations.");
            }

            currentPlan = plan;
            currentProjectId = projectId;
            if (statusEl) statusEl.textContent = "Plan siap. Periksa diff sebelum menerapkan.";
            renderPlan(projectId, plan);
        } catch (error) {
            console.error("Agent error:", error);
            if (statusEl) statusEl.textContent = "Gagal: " + error.message;
            if (typeof uiToast === "function") uiToast("Agent gagal: " + error.message, "error", 3200);
        } finally {
            if (runBtn) {
                runBtn.disabled = false;
                runBtn.textContent = "Analisis & Buat Plan";
            }
        }
    }

    async function renderPlan(projectId, plan) {
        const planArea = document.getElementById("agentPlanArea");
        if (!planArea) return;

        const files = await WorkspaceDB.getFilesByProject(projectId);
        const fileByPath = {};
        files.forEach(f => { fileByPath[f.path] = f; });

        const blocks = [];
        for (const op of plan.operations) {
            const oldFile = fileByPath[op.path];
            const oldContent = oldFile ? oldFile.content || "" : "";
            const newContent = op.content || "";
            const diffHtml = op.action === "delete"
                ? `<p class="muted-text">File akan dihapus.</p>`
                : WorkspaceEditor.renderDiffHtml(WorkspaceEditor.computeDiff(oldContent, newContent));

            blocks.push(`
                <div class="project-card">
                    <div class="project-card-header">
                        <h3>${escapeHtml(op.path)}</h3>
                        <span class="badge status-active">${escapeHtml(op.action)}</span>
                    </div>
                    <p class="project-meta">${escapeHtml(op.reason || "")}</p>
                    ${diffHtml}
                </div>
            `);
        }

        planArea.innerHTML = `
            <div class="project-context-box">
                <h3>Ringkasan Plan</h3>
                <p class="project-desc">${escapeHtml(plan.summary || "-")}</p>
            </div>
            <div class="projects-list">${blocks.join("")}</div>
            <div class="button-row">
                <button type="button" class="primary-btn" id="agentApproveBtn">Setujui & Terapkan</button>
                <button type="button" class="danger-btn" id="agentRejectBtn">Tolak</button>
            </div>
        `;

        planArea.querySelector("#agentRejectBtn").addEventListener("click", () => {
            currentPlan = null;
            planArea.innerHTML = `<p class="muted-text">Plan ditolak. Tidak ada file yang diubah.</p>`;
        });

        planArea.querySelector("#agentApproveBtn").addEventListener("click", async () => {
            const btn = document.getElementById("agentApproveBtn");
            if (btn) {
                btn.disabled = true;
                btn.textContent = "Menerapkan...";
            }
            try {
                await applyPlan(projectId, plan);
                planArea.innerHTML = `<p class="muted-text">Perubahan berhasil diterapkan dan project sudah diindeks ulang.</p>`;
                if (typeof uiToast === "function") uiToast("Perubahan diterapkan.", "success", 2400);
                if (typeof setupProjectDetail === "function") {
                    setupProjectDetail().catch(() => {});
                }
            } catch (error) {
                console.error("Apply plan error:", error);
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = "Setujui & Terapkan";
                }
                if (typeof uiToast === "function") uiToast("Gagal menerapkan: " + error.message, "error", 3200);
            }
        });
    }

    async function applyPlan(projectId, plan) {
        const files = await WorkspaceDB.getFilesByProject(projectId);
        const fileByPath = {};
        const fileByVirtualPath = {};
        files.forEach(f => {
            if (!fileByPath[f.path]) fileByPath[f.path] = [];
            fileByPath[f.path].push(f);
            const sk = f.sourceKey || "legacy";
            fileByVirtualPath[sk + "/" + f.path] = f;
        });
        const _resolve = (rawPath) => {
            if (fileByVirtualPath[rawPath]) return { file: fileByVirtualPath[rawPath], ambiguous: false };
            const list = fileByPath[rawPath];
            if (list && list.length === 1) return { file: list[0], ambiguous: false };
            if (list && list.length > 1) return { file: null, ambiguous: true, candidates: list.map(f => ({ id: f.id, path: f.path, sourceKey: f.sourceKey || "legacy" })) };
            return { file: null, ambiguous: false };
        };

        for (const op of plan.operations) {
            const rawPath = String(op.path || "").trim();
            const rawAction = String(op.action || "").toLowerCase();

            if (!rawPath) { console.warn("[applyPlan] skip: path kosong", op); continue; }
            if (rawPath.indexOf("..") !== -1 || rawPath.charAt(0) === "/" || rawPath.charAt(0) === "\\" || /^[a-zA-Z]:/.test(rawPath)) {
                console.warn("[applyPlan] skip: path traversal/absolut:", rawPath);
                continue;
            }
            if (!/^[a-zA-Z0-9_\-./ :]+$/.test(rawPath)) {
                console.warn("[applyPlan] skip: path mengandung karakter tidak diizinkan:", rawPath);
                continue;
            }
            if (["update", "create", "delete"].indexOf(rawAction) === -1) {
                console.warn("[applyPlan] skip: action tidak valid:", rawAction);
                continue;
            }
            const _r = _resolve(rawPath);
            if (_r.ambiguous) {
                console.warn("[applyPlan] skip: path ambigu (" + _r.candidates.length + " file):", rawPath, _r.candidates.map(c => c.sourceKey));
                continue;
            }
            const existing = _r.file;
            if (rawAction === "update" && !existing) {
                console.warn("[applyPlan] skip: update ke file yang tidak ada:", rawPath);
                continue;
            }
            if (rawAction === "delete" && !existing) {
                console.warn("[applyPlan] skip: delete file yang tidak ada:", rawPath);
                continue;
            }

            op.path = existing ? existing.path : rawPath;
            op.action = rawAction;
            const path = op.path;

            if (op.action === "delete") {
                if (existing) {
                    await WorkspaceDB.saveVersion({
                        id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                        fileId: existing.id,
                        projectId,
                        path,
                        content: existing.content || "",
                        reason: "Before delete by AI Agent",
                        model: _getSelectedModel(),
                        createdAt: Date.now()
                    });
                    await WorkspaceDB.removeFile(existing.id);
                    delete fileByPath[path]; // sinkronisasi map agar op berikutnya tahu file sudah hilang
                }
                continue;
            }

            const newContent = op.content || "";
            if (existing) {
                await WorkspaceDB.saveVersion({
                    id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    fileId: existing.id,
                    projectId,
                    path,
                    content: existing.content || "",
                    reason: "Before update by AI Agent: " + (op.reason || ""),
                    model: _getSelectedModel(),
                    createdAt: Date.now()
                });
                existing.content = newContent;
                existing.updatedAt = Date.now();
                await WorkspaceDB.saveFile(existing);
            } else {
                const newFile = {
                    id: "file-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    projectId,
                    path,
                    language: WorkspaceIndexer.detectLanguage(path),
                    content: newContent,
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                };
                await WorkspaceDB.saveFile(newFile);
                if (!fileByPath[path]) fileByPath[path] = [];
                fileByPath[path].push(newFile);
                fileByVirtualPath["legacy/" + path] = newFile;
            }
        }

        await WorkspaceIndexer.indexProject(projectId);
        if (window.WorkspaceLCA && typeof WorkspaceLCA.scheduleIndexProject === "function") {
            WorkspaceLCA.scheduleIndexProject(projectId, 500);
        }
        try {
            const proj = await WorkspaceDB.getProject(projectId);
            if (proj && plan && plan.summary) {
                const stamp = new Date().toISOString();
                const ops = (plan.operations || []).map(o => `${o.action || "update"}:${o.path || ""}`).join(", ");
                const entry = `- [${stamp}] AI Agent: ${plan.summary}${ops ? " (" + ops + ")" : ""}`;
                proj.changeLog = (proj.changeLog ? proj.changeLog + "\n" : "") + entry;
                proj.updatedAt = Date.now();
                await WorkspaceDB.saveProject(proj);
            }
        } catch (e) { console.warn("Gagal update changeLog AI Agent:", e); }
    }

    async function rollbackVersion(versionId) {
        const version = await WorkspaceDB.getVersion(versionId);
        if (!version) throw new Error("Versi tidak ditemukan.");
        const file = await WorkspaceDB.getFile(version.fileId);
        if (!file) throw new Error("File asal tidak ditemukan.");

        await WorkspaceDB.saveVersion({
            id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
            fileId: file.id,
            projectId: file.projectId,
            path: file.path,
            content: file.content || "",
            reason: "Before rollback",
            model: _getSelectedModel(),
            createdAt: Date.now()
        });

        file.content = version.content;
        file.updatedAt = Date.now();
        await WorkspaceDB.saveFile(file);
        await WorkspaceIndexer.indexProject(file.projectId);
        return file;
    }

    function open(projectId) {
        currentProjectId = projectId;
        const backdrop = ensurePanel();
        const runBtn = backdrop.querySelector("#agentRunBtn");
        runBtn.addEventListener("click", () => {
            const instruction = backdrop.querySelector("#agentInstruction").value;
            runAgent(projectId, instruction);
        });
    }

    // === PATCH APPLIER & DEEP REVIEW ===
    function _esc(v) {
        return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    function _trimTrailingBlankLines(s) {
        const lines = String(s || "").split("\n");
        while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
        return lines.join("\n");
    }

    function parsePatchText(text) {
        let cleaned = String(text || "").replace(/\r\n/g, "\n").trim();
        if (cleaned.startsWith(TICK3) && cleaned.endsWith(TICK3)) {
            cleaned = cleaned.replace(new RegExp("^" + TICK3 + "[\\w-]*\\n"), "").replace(new RegExp("\\n" + TICK3 + "$"), "");
        }
        const lines = cleaned.split("\n");
        const blocks = [];
        let current = null;
        let mode = null;
        let buffer = [];

        const flushBuffer = () => {
            if (!current) return;
            const joined = buffer.join("\n");
            if (mode === "find") current.find = joined;
            else if (mode === "replace") current.replace = joined;
            buffer = [];
        };

        const unescapeOneLine = s => {
            return String(s ?? "");
        };

        const pushBlock = () => {
            flushBuffer();
            if (current && current.file && typeof current.find === "string" && typeof current.replace === "string") {
                blocks.push({
                    file: current.file,
                    find: _trimTrailingBlankLines(unescapeOneLine(current.find)),
                    replace: _trimTrailingBlankLines(unescapeOneLine(current.replace))
                });
            }
            current = null;
            mode = null;
        };

        const isFindLine = l => /^\s*-{3,}\s*FIND\s*-{3,}\s*$/i.test(l);
        const isReplaceLine = l => /^\s*-{3,}\s*REPLACE\s*-{3,}\s*$/i.test(l);

        for (const line of lines) {
            if (/^\s*FILE\s*:\s*/i.test(line)) {
                pushBlock();
                current = { file: line.replace(/^\s*FILE\s*:\s*/i, "").trim(), find: null, replace: null };
                mode = "header";
                continue;
            }
            if (current && isFindLine(line)) {
                flushBuffer();
                mode = "find";
                continue;
            }
            if (current && isReplaceLine(line)) {
                flushBuffer();
                mode = "replace";
                continue;
            }
            if (mode === "find" || mode === "replace") buffer.push(line);
        }
        pushBlock();
        return blocks;
    }

    function _findExactOccurrences(content, findText) {
        if (!findText) return [];
        const out = [];
        let pos = 0;
        while (pos <= content.length) {
            const idx = content.indexOf(findText, pos);
            if (idx === -1) break;
            const lineNum = content.slice(0, idx).split(/\r?\n/).length;
            out.push({ index: idx, line: lineNum, length: findText.length });
            pos = idx + Math.max(1, findText.length);
        }
        return out;
    }

    function _detectFunctionAtLine(content, lineNum) {
        const lines = String(content || "").split(/\r?\n/);
        const controlKw = new Set(["if", "for", "while", "switch", "catch", "return", "else", "do", "try", "function", "typeof", "new", "delete", "throw"]);
        for (let i = Math.min(lineNum - 1, lines.length - 1); i >= 0; i--) {
            const line = lines[i];
            let m;
            if ((m = /^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(line))) return m[1];
            if ((m = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(line))) return m[1];
            if ((m = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b/.exec(line))) return m[1];
            if ((m = /^\s*(?:async\s+)?(?:static\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/.exec(line))) {
                if (!controlKw.has(m[1])) return m[1];
            }
            if ((m = /^\s*class\s+([A-Za-z_$][\w$]*)\b/.exec(line))) return "(class " + m[1] + ")";
        }
        return null;
    }

    function _extractFullFunctionBlock(content, lineNum, maxChars = 12000) {
        const lines = String(content || "").split(/\r?\n/);
        const startLimit = Math.max(0, (lineNum || 1) - 200);
        let startIdx = -1;
        const headerRe = /^\s*(?:export\s+)?(?:async\s+)?(?:function\s*\*?\s*[A-Za-z_$][\w$]*\s*\(|(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?function\b|(?:async\s+)?(?:static\s+)?(?:get\s+|set\s+)?[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{|class\s+[A-Za-z_$][\w$]*\b)/;
        for (let i = Math.min(lineNum - 1, lines.length - 1); i >= startLimit; i--) {
            if (headerRe.test(lines[i])) { startIdx = i; break; }
        }
        if (startIdx === -1) return null;
        let depth = 0, started = false, endIdx = startIdx;
        let state = "code";
        let esc = false;
        for (let i = startIdx; i < lines.length && i < startIdx + 600; i++) {
            const line = lines[i];
            for (let ci = 0; ci < line.length; ci++) {
                const ch = line[ci];
                const next = line[ci + 1] || "";
                if (state === "lineComment") break;
                if (state === "blockComment") {
                    if (ch === "*" && next === "/") { state = "code"; ci++; }
                    continue;
                }
                if (state === "single" || state === "double" || state === "template") {
                    if (esc) { esc = false; continue; }
                    if (ch === "\\") { esc = true; continue; }
                    if (state === "single" && ch === "'") state = "code";
                    else if (state === "double" && ch === "\"") state = "code";
                    else if (state === "template" && ch === "`") state = "code";
                    continue;
                }
                if (ch === "/" && next === "/") { state = "lineComment"; break; }
                if (ch === "/" && next === "*") { state = "blockComment"; ci++; continue; }
                if (ch === "'") { state = "single"; continue; }
                if (ch === "\"") { state = "double"; continue; }
                if (ch === "`") { state = "template"; continue; }
                if (ch === "{") { depth++; started = true; }
                else if (ch === "}") { depth--; }
            }
            if (state === "lineComment") state = "code";
            endIdx = i;
            if (started && depth <= 0) break;
        }
        if (!started) endIdx = Math.min(lines.length - 1, startIdx + 80);
        const block = lines.slice(startIdx, endIdx + 1).join("\n");
        if (block.length > maxChars) return null;
        return { startLine: startIdx + 1, endLine: endIdx + 1, code: block };
    }

    async function _buildCrossFileContextForDeepReview(requests, currentFile, projectId, maxChars = 30000) {
        if (!requests || !projectId) return "";
        let files = [];
        try { files = await WorkspaceDB.getFilesByProject(projectId); } catch (e) { return ""; }
        if (!Array.isArray(files) || !files.length) return "";
        const norm = p => String(p || "").trim().replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();
        const findFile = (reqPath) => {
            const n = norm(reqPath);
            const base = n.split("/").pop();
            return files.find(f => norm(f.path) === n) ||
                   files.find(f => norm(f.path).split("/").pop() === base);
        };
        const currentPath = currentFile && currentFile.path ? norm(currentFile.path) : "";
        const parts = [];
        let total = 0;
        const perFileLimit = 15000;
        const requestedFiles = (requests.files || []).slice(0, 5);
        for (const reqPath of requestedFiles) {
            const f = findFile(reqPath);
            if (!f) {
                const line = "### FILE DIMINTA: " + reqPath + " — TIDAK DITEMUKAN di project";
                parts.push(line); total += line.length;
                if (total >= maxChars) break;
                continue;
            }
            if (norm(f.path) === currentPath) {
                const line = "### FILE DIMINTA: " + f.path + " — ini file target (kontennya sudah ada di konteks utama)";
                parts.push(line); total += line.length;
                continue;
            }
            let c = String(f.content || "");
            if (c.length > perFileLimit) c = c.slice(0, perFileLimit) + "\n... (dipotong, total " + c.length + " char)";
            const block = "### FILE DIMINTA: " + f.path + " (" + c.split(/\r?\n/).length + " baris)\n```" + (f.language || "") + "\n" + c + "\n```";
            if (total + block.length > maxChars && parts.length > 0) break;
            parts.push(block); total += block.length;
        }
        const requestedSyms = (requests.symbols || []).slice(0, 10);
        for (const sym of requestedSyms) {
            const f = findFile(sym.file);
            if (!f) {
                const line = "### SYMBOL DIMINTA: " + sym.file + " :: " + sym.name + " — FILE TIDAK DITEMUKAN";
                parts.push(line); total += line.length;
                if (total >= maxChars) break;
                continue;
            }
            const content = String(f.content || "");
            const lines = content.split(/\r?\n/);
            const escRe = String(sym.name || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const headerRe = new RegExp("^\\s*(?:export\\s+)?(?:async\\s+)?(?:function\\s*\\*?\\s*" + escRe + "\\s*\\(|(?:const|let|var)\\s+" + escRe + "\\s*=|class\\s+" + escRe + "\\b)");
            let startIdx = -1;
            for (let i = 0; i < lines.length; i++) { if (headerRe.test(lines[i])) { startIdx = i; break; } }
            if (startIdx === -1) {
                const line = "### SYMBOL DIMINTA: " + f.path + " :: " + sym.name + " — SYMBOL TIDAK DITEMUKAN";
                parts.push(line); total += line.length;
                continue;
            }
            const ex = (typeof _extractFullFunctionBlock === "function") ? _extractFullFunctionBlock(content, startIdx + 1, 8000) : null;
            let code = ex ? ex.code : lines.slice(startIdx, Math.min(lines.length, startIdx + 60)).join("\n");
            if (code.length > 8000) code = code.slice(0, 8000) + "\n... (dipotong)";
            const block = "### SYMBOL DIMINTA: " + f.path + " :: " + sym.name + (ex ? " (baris " + ex.startLine + "-" + ex.endLine + ")" : "") + "\n```" + (f.language || "") + "\n" + code + "\n```";
            if (total + block.length > maxChars && parts.length > 0) break;
            parts.push(block); total += block.length;
        }
        if (!parts.length) return "";
        return "## KONTEKS FILE/SYMBOL LINTAS FILE (diminta AI via [REQUEST_READ])\n" + parts.join("\n\n");
    }

    function _buildContextSnippet(content, lineNum, radius = 3) {
        const lines = content.split(/\r?\n/);
        const start = Math.max(0, lineNum - 1 - radius);
        const end = Math.min(lines.length, lineNum - 1 + radius + 1);
        const out = [];
        for (let i = start; i < end; i++) {
            const marker = (i + 1) === lineNum ? ">>> " : "    ";
            out.push(marker + String(i + 1).padStart(4, " ") + " | " + lines[i]);
        }
        return out.join("\n");
    }

    function _normalizePathLocal(p) {
        return String(p || "").trim().replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/{2,}/g, "/").toLowerCase();
    }

    function openPatchModal(projectId, initialText, options = {}) {
        let backdrop = document.getElementById("patchModalBackdrop");
        const _oldBgMini = document.getElementById("patchBgMini");
        const _wantNew = !!(initialText || (options && options.autoAnalyze));
        const _sameProject = !backdrop || !backdrop.__patchProjectId || String(backdrop.__patchProjectId) === String(projectId || "");
        if (backdrop && (backdrop.__isAnalyzing || (!_wantNew && _sameProject && (backdrop.__minimized || _oldBgMini)))) {
            backdrop.style.display = "";
            requestAnimationFrame(() => backdrop.classList.add("open"));
            backdrop.__minimized = false;
            if (_oldBgMini) _oldBgMini.remove();
            if (typeof uiToast === "function") {
                uiToast(backdrop.__isAnalyzing
                    ? "Melanjutkan sesi Patch Applier yang masih berjalan."
                    : "Melanjutkan sesi Patch Applier terakhir.", "info", 2400);
            }
            return backdrop;
        }
        if (backdrop) backdrop.remove();
        if (_oldBgMini) _oldBgMini.remove();

        const exampleText = [
            "FILE: app.js",
            MARK_FIND,
            "function contohLama() {",
            "    return 1;",
            "}",
            MARK_REPLACE,
            "function contohLama() {",
            "    return 2;",
            "}"
        ].join("\n");

        backdrop = document.createElement("div");
        backdrop.id = "patchModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.__patchProjectId = projectId || "";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:920px;max-height:95vh;max-height:95dvh;overflow-y:auto;box-sizing:border-box;position:relative;">
                <button type="button" id="patchModalXBtn" title="Tutup / Minimize" aria-label="Tutup" style="position:absolute;top:10px;right:10px;z-index:10;width:34px;height:34px;border-radius:50%;border:1px solid #3a4257;background:#1b2233;color:#e6e9f2;font-size:16px;font-weight:700;cursor:pointer;line-height:1;padding:0;">✕</button>
                <h3 class="ui-modal-title" style="padding-right:44px;">📋 Patch Applier</h3>
                <div id="patchStep1">
                    <div class="button-row" style="margin-top:0;margin-bottom:10px;">
                        <button type="button" class="secondary-btn" id="patchTabRawBtn" style="border-color:#8175ff;">📝 Tempel Patch Mentah</button>
                        <button type="button" class="secondary-btn" id="patchTabManualBtn">🧩 Manual (2 Kotak: FIND &amp; REPLACE)</button>
                    </div>
                    <div class="form-field">
                        <label for="patchProjectSelect">Project target</label>
                        <select id="patchProjectSelect" class="text-input"></select>
                    </div>
                    <div id="patchRawSection">
                        <p class="muted-text" style="margin:0 0 8px;">Tempel patch format <code>FILE: ... / ${MARK_FIND} / ${MARK_REPLACE}</code>. Bisa banyak blok sekaligus.</p>
                        <div class="form-field">
                            <label for="patchTextInput">Patch text</label>
                            <textarea id="patchTextInput" class="text-input textarea code-textarea" rows="10" placeholder="FILE: app.js&#10;${MARK_FIND}&#10;...&#10;${MARK_REPLACE}&#10;..." spellcheck="false"></textarea>
                        </div>
                        <details style="margin-bottom:8px;">
                            <summary class="muted-text" style="cursor:pointer;">Contoh format</summary>
                            <pre class="file-preview" style="margin-top:6px;">${_esc(exampleText)}</pre>
                        </details>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="primary-btn" id="patchAnalyzeBtn">Analisis Patch</button>
                            <button type="button" class="secondary-btn" id="patchRawQueueBtn">➕ Antri</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="secondary-btn" id="patchRunningBtnRaw" style="display:none;">⏳ Deep Review Berjalan</button>
                            <button type="button" class="secondary-btn" id="patchHistoryBtnRaw" style="display:none;">📜 Riwayat Deep Review</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;">
                            <button type="button" class="secondary-btn" id="patchOpenQueueBtn">📥 Antrean <span class="badge muted" data-queue-count>0</span></button>
                        </div>
                    </div>
                    <div id="patchManualSection" style="display:none;">
                        <p class="muted-text" style="margin:0 0 8px;">Pilih file + isi 2 kotak (FIND &amp; REPLACE). Bisa tambah beberapa blok, atau tempel format <code>FILE/FIND/REPLACE</code> di bawah untuk dipecah otomatis ke 2 kotak.</p>
                        <div class="button-row" style="margin-top:0;margin-bottom:8px;">
                            <button type="button" class="secondary-btn" id="patchManualAddBlockBtn">➕ Tambah Blok (FIND/REPLACE)</button>
                        </div>
                        <div id="patchManualBlocks"></div>
                        <details style="margin:10px 0;">
                            <summary class="muted-text" style="cursor:pointer;">Atau tempel format FILE / FIND / REPLACE di sini (dipecah ke 2 kotak)</summary>
                            <div style="margin-top:6px;">
                                <textarea id="patchManualRawParseInput" class="text-input textarea code-textarea" rows="6" placeholder="FILE: app.js&#10;--- FIND ---&#10;...&#10;--- REPLACE ---&#10;..." spellcheck="false"></textarea>
                                <div class="button-row">
                                    <button type="button" class="secondary-btn" id="patchManualParseBtn">Pecah ke Kotak Manual</button>
                                </div>
                            </div>
                        </details>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="primary-btn" id="patchManualAnalyzeBtn">Analisis Manual</button>
                            <button type="button" class="secondary-btn" id="patchManualQueueBtn">➕ Antri</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="secondary-btn" id="patchRunningBtnManual" style="display:none;">⏳ Deep Review Berjalan</button>
                            <button type="button" class="secondary-btn" id="patchHistoryBtnManual" style="display:none;">📜 Riwayat Deep Review</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;">
                            <button type="button" class="secondary-btn" id="patchOpenQueueBtnM">📥 Antrean <span class="badge muted" data-queue-count>0</span></button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);
        (function ensurePatchSteps() {
            const modalEl = backdrop.querySelector(".ui-modal") || backdrop;
            if (!backdrop.querySelector("#patchStep1")) {
                const s1 = document.createElement("div");
                s1.id = "patchStep1";
                s1.innerHTML = `
                    <div class="button-row" style="margin-top:0;margin-bottom:10px;">
                        <button type="button" class="secondary-btn" id="patchTabRawBtn" style="border-color:#8175ff;">📝 Tempel Patch Mentah</button>
                        <button type="button" class="secondary-btn" id="patchTabManualBtn">🧩 Manual (2 Kotak: FIND &amp; REPLACE)</button>
                    </div>
                    <div class="form-field">
                        <label for="patchProjectSelect">Project target</label>
                        <select id="patchProjectSelect" class="text-input"></select>
                    </div>
                    <div id="patchRawSection">
                        <div class="form-field">
                            <label for="patchTextInput">Patch text</label>
                            <textarea id="patchTextInput" class="text-input textarea code-textarea" rows="10" placeholder="FILE: app.js&#10;--- FIND ---&#10;...&#10;--- REPLACE ---&#10;..." spellcheck="false"></textarea>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="primary-btn" id="patchAnalyzeBtn">Analisis Patch</button>
                            <button type="button" class="secondary-btn" id="patchRawQueueBtn">➕ Antri</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="secondary-btn" id="patchRunningBtnRaw" style="display:none;">⏳ Deep Review Berjalan</button>
                            <button type="button" class="secondary-btn" id="patchHistoryBtnRaw" style="display:none;">📜 Riwayat Deep Review</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;">
                            <button type="button" class="secondary-btn" id="patchOpenQueueBtn">📥 Antrean <span class="badge muted" data-queue-count>0</span></button>
                        </div>
                    </div>
                    <div id="patchManualSection" style="display:none;">
                        <div id="patchManualBlocks"></div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="primary-btn" id="patchManualAnalyzeBtn">Analisis Manual</button>
                            <button type="button" class="secondary-btn" id="patchManualQueueBtn">➕ Antri</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                            <button type="button" class="secondary-btn" id="patchRunningBtnManual" style="display:none;">⏳ Deep Review Berjalan</button>
                            <button type="button" class="secondary-btn" id="patchHistoryBtnManual" style="display:none;">📜 Riwayat Deep Review</button>
                        </div>
                        <div class="button-row" style="flex-wrap:wrap;gap:6px;">
                            <button type="button" class="secondary-btn" id="patchOpenQueueBtnM">📥 Antrean <span class="badge muted" data-queue-count>0</span></button>
                        </div>
                    </div>`;
                modalEl.appendChild(s1);
            }
            if (!backdrop.querySelector("#patchStep2")) {
                const s2 = document.createElement("div");
                s2.id = "patchStep2";
                s2.style.display = "none";
                s2.innerHTML = `
                    <div id="patchAnalysisSummary" class="info-banner"></div>
                    <div id="patchAnalysisList"></div>
                    <div id="patchDeepReviewStatus" class="info-banner" style="display:none;"></div>
                    <div id="patchDeepReviewResults"></div>
                    <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                        <button type="button" class="secondary-btn" id="patchDeepReviewBtn">🔍 Deep Review (6 AI)</button>
                        <button type="button" class="secondary-btn" id="patchAnalyzeQueueBtn">➕ Antri</button>
                        <button type="button" class="primary-btn" id="patchApplyBtn">Terapkan</button>
                    </div>
                    <div class="button-row" style="flex-wrap:wrap;gap:6px;">
                        <button type="button" class="secondary-btn" id="patchOpenQueueBtn2">📥 Antrean <span class="badge muted" data-queue-count>0</span></button>
                        <button type="button" class="secondary-btn" id="patchBackBtn">← Kembali</button>
                    </div>`;
                modalEl.appendChild(s2);
            }
            if (!backdrop.querySelector("#patchStep3")) {
                const s3 = document.createElement("div");
                s3.id = "patchStep3";
                s3.style.display = "none";
                s3.innerHTML = `
                    <div id="patchResultList"></div>`;
                modalEl.appendChild(s3);
            }
        })();

        // C3: consolidate step 2 secondary buttons into ⋯ Lainnya
        try {
            var _step2C3 = backdrop.querySelector("#patchStep2");
            if (_step2C3 && window._collapseIntoMoreMenu) {
                var _applyBtnC3 = _step2C3.querySelector("#patchApplyBtn");
                if (_applyBtnC3 && _applyBtnC3.parentElement) {
                    var _menuC3 = window._collapseIntoMoreMenu(_step2C3, ["patchAnalyzeQueueBtn", "patchOpenQueueBtn2"], "⋯ Lainnya");
                    if (_menuC3) _applyBtnC3.parentElement.appendChild(_menuC3);
                }
            }
        } catch (_c3e) { console.warn("[c3] patch step2 menu:", _c3e); }

        requestAnimationFrame(() => backdrop.classList.add("open"));

        backdrop.__isAnalyzing = false;
        backdrop.__minimized = false;
        backdrop.__bgMiniEl = null;
        backdrop.__queueIds = Array.isArray(options.queueIds) ? options.queueIds.slice() : [];

        function _showBgMini(mode, label) {
            let el = document.getElementById("patchBgMini");
            if (!el) {
                el = document.createElement("div");
                el.id = "patchBgMini";
                el.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483645;display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:10px;background:#1b2233;border:1px solid #49466f;box-shadow:0 10px 30px rgba(0,0,0,.5);color:#e6e9f2;font-size:13px;cursor:pointer;";
                document.body.appendChild(el);
            }
            el.dataset.mode = mode || "running";
            if (mode === "done") {
                el.style.borderColor = "#3fb950";
                el.style.background = "#12261a";
            } else if (mode === "error") {
                el.style.borderColor = "#f85149";
                el.style.background = "#2a1416";
            } else {
                el.style.borderColor = "#49466f";
                el.style.background = "#1b2233";
            }
            el.textContent = label || (mode === "done" ? "✓ Analisis patch selesai — klik untuk buka" : "⏳ Analisis patch berjalan di latar belakang — klik untuk buka");
            el.onclick = () => {
                el.remove();
                if (!document.body.contains(backdrop)) return;
                backdrop.style.display = "";
                requestAnimationFrame(() => backdrop.classList.add("open"));
                backdrop.__minimized = false;
            };
            backdrop.__bgMiniEl = el;
        }

        function _hideBgMini() {
            const el = document.getElementById("patchBgMini");
            if (el) el.remove();
            backdrop.__bgMiniEl = null;
        }

        function _updateCloseLabels(running) {
            const isBg = !!running;
            const backBtn = backdrop.querySelector("#patchBackBtn");
            if (backBtn) {
                backBtn.textContent = isBg ? "⏸ Minimize" : "← Kembali";
            }
            const deepBtn = backdrop.querySelector("#patchDeepReviewBtn");
            if (deepBtn) {
                if (isBg) {
                    deepBtn.textContent = "⏹ Stop Deep Review";
                    deepBtn.classList.remove("secondary-btn");
                    deepBtn.classList.add("danger-btn");
                } else {
                    deepBtn.textContent = "🔍 Deep Review (6 AI)";
                    deepBtn.classList.remove("danger-btn");
                    deepBtn.classList.add("secondary-btn");
                }
            }
        }

        function _setAnalyzing(running, label) {
            if (!backdrop) return;
            backdrop.__isAnalyzing = !!running;
            if (!running) {
                backdrop.__abortRequested = false;
                backdrop.__aborted = false;
            }
            _updateCloseLabels(!!running);
            try {
                const btns = backdrop.querySelectorAll("#patchAnalyzeBtn, #patchManualAnalyzeBtn, #patchApplyBtn, #patchRawQueueBtn, #patchManualQueueBtn, #patchAnalyzeQueueBtn, #patchOpenQueueBtn, #patchOpenQueueBtnM, #patchOpenQueueBtn2");
                btns.forEach(b => {
                    if (running) {
                        if (!b.dataset.prevDisabled) b.dataset.prevDisabled = b.disabled ? "1" : "0";
                        b.disabled = true;
                    } else {
                        if (b.dataset.prevDisabled === "0") b.disabled = false;
                        delete b.dataset.prevDisabled;
                    }
                });
            } catch (e) {}
            if (running) {
                if (backdrop.__minimized || backdrop.style.display === "none") {
                    _showBgMini("running", label || "⏳ Analisis patch berjalan di latar belakang — klik untuk buka");
                }
            } else {
                if (backdrop.__minimized || backdrop.style.display === "none") {
                    _showBgMini("done", "✓ Analisis patch selesai — klik untuk buka");
                    if (typeof uiToast === "function") uiToast("Analisis patch selesai di latar belakang.", "success", 3000);
                } else {
                    _hideBgMini();
                }
            }
        }

        const closeModal = () => {
            if (backdrop.__isAnalyzing) {
                minimizeModal();
                return;
            }
            _hideBgMini();
            backdrop.classList.remove("open");
            setTimeout(() => backdrop.remove(), 180);
        };

        const minimizeModal = () => {
            if (backdrop.__isAnalyzing) {
                backdrop.classList.remove("open");
                backdrop.style.display = "none";
                backdrop.__minimized = true;
                _showBgMini("running", "⏳ Analisis/Deep Review berjalan di latar belakang — klik untuk buka");
                if (typeof uiToast === "function") uiToast("Modal diminimalkan. Proses tetap berjalan di latar belakang.", "info", 2600);
                return;
            }
            _hideBgMini();
            backdrop.classList.remove("open");
            setTimeout(() => backdrop.remove(), 180);
        };

        const stopAnalysis = () => {
            if (!backdrop.__isAnalyzing) return;
            backdrop.__abortRequested = true;
            backdrop.__aborted = true;
            if (typeof uiToast === "function") uiToast("⏹ Menghentikan proses...", "info", 2000);
        };

        const _xBtn = backdrop.querySelector("#patchModalXBtn");
        if (_xBtn) _xBtn.addEventListener("click", closeModal);
        const onSel = (sel, ev, fn) => {
            const el = backdrop.querySelector(sel);
            if (el) el.addEventListener(ev, fn);
            return el;
        };
        backdrop.addEventListener("click", e => { if (e.target === backdrop) closeModal(); });
        onSel("#patchCloseBtn1", "click", closeModal);
        onSel("#patchCloseBtn2", "click", closeModal);
        onSel("#patchCloseBtn3", "click", closeModal);
        onSel("#patchCloseBtn1M", "click", closeModal);
        const closeM = backdrop.querySelector("#patchCloseBtn1M");
        if (closeM) closeM.addEventListener("click", closeModal);

        const ta = backdrop.querySelector("#patchTextInput");
        if (initialText) ta.value = initialText;

        let lastAnalyses = null;
        let lastPid = null;
        backdrop.__deepFailCount = 0;

        try {
            const rawRow = backdrop.querySelector("#patchRawSection .button-row");
            if (rawRow && !backdrop.querySelector("#patchShowLastReviewBtn")) {
                const lastBtn = document.createElement("button");
                lastBtn.type = "button";
                lastBtn.className = "secondary-btn";
                lastBtn.id = "patchShowLastReviewBtn";
                lastBtn.textContent = "📜 Deep Review Terakhir";
                lastBtn.addEventListener("click", () => {
                    let saved = null;
                    try { saved = JSON.parse(localStorage.getItem("aiworkspace_last_deep_review_v1") || "null"); } catch (e) {}
                    if (!saved || !Array.isArray(saved.findings) || !saved.findings.length) {
                        if (typeof uiToast === "function") uiToast("Belum ada hasil Deep Review tersimpan.", "info", 2400);
                        return;
                    }
                    const st1 = backdrop.querySelector("#patchStep1"); if (st1) st1.style.display = "none";
                    const st2 = backdrop.querySelector("#patchStep2"); if (st2) st2.style.display = "";
                    lastAnalyses = null;
                    lastPid = saved.projectId || null;
                    const ds = backdrop.querySelector("#patchDeepReviewStatus");
                    if (ds) { ds.style.display = ""; ds.textContent = "Hasil Deep Review terakhir (" + new Date(saved.at).toLocaleString() + ")."; }
                    const dr = backdrop.querySelector("#patchDeepReviewResults");
                    if (dr) _renderDeepReviewResults(dr, saved.findings);
                    const applyBtn = backdrop.querySelector("#patchApplyBtn");
                    if (applyBtn) { applyBtn.disabled = true; applyBtn.textContent = "Terapkan (analisis dulu)"; }
                });
                rawRow.insertBefore(lastBtn, rawRow.querySelector("#patchCloseBtn1") || null);
            }
        } catch (e) {}

        // Tab switch Raw / Manual
        const tabRawBtn = backdrop.querySelector("#patchTabRawBtn");
        const tabManualBtn = backdrop.querySelector("#patchTabManualBtn");
        const rawSection = backdrop.querySelector("#patchRawSection");
        const manualSection = backdrop.querySelector("#patchManualSection");
        const setTab = (isManual) => {
            if (!rawSection || !manualSection) return;
            rawSection.style.display = isManual ? "none" : "";
            manualSection.style.display = isManual ? "" : "none";
            if (tabRawBtn) tabRawBtn.style.borderColor = isManual ? "" : "#8175ff";
            if (tabManualBtn) tabManualBtn.style.borderColor = isManual ? "#8175ff" : "";
        };
        if (tabRawBtn) tabRawBtn.addEventListener("click", () => setTab(false));
        if (tabManualBtn) tabManualBtn.addEventListener("click", () => setTab(true));

        let manualFilesCache = [];
        const manualBlocksWrap = backdrop.querySelector("#patchManualBlocks");
        let manualBlockCounter = 0;

        async function refreshManualFileCache(pid) {
            manualFilesCache = [];
            if (!pid) return;
            try {
                const files = await WorkspaceDB.getFilesByProject(pid) || [];
                manualFilesCache = files.slice().sort((a, b) => String(a.path || "").localeCompare(String(b.path || "")));
            } catch (e) { manualFilesCache = []; }
            // refresh all selects
            manualBlocksWrap.querySelectorAll(".pm-file-select").forEach(sel => {
                const cur = sel.value;
                const opts = [`<option value="">-- Pilih file --</option>`]
                    .concat(manualFilesCache.map(f => `<option value="${_esc(f.path)}" ${f.path === cur ? "selected" : ""}>${_esc(f.path)}</option>`));
                if (cur && !manualFilesCache.some(f => f.path === cur)) {
                    opts.push(`<option value="${_esc(cur)}" selected>${_esc(cur)} (tidak di project)</option>`);
                }
                sel.innerHTML = opts.join("");
            });
        }

        function addManualBlock(fileVal = "", findVal = "", replVal = "") {
            if (!manualBlocksWrap) return null;
            manualBlockCounter++;
            const blockEl = document.createElement("div");
            blockEl.className = "pm-block";
            blockEl.dataset.blockId = String(manualBlockCounter);
            const fileOpts = [`<option value="">-- Pilih file --</option>`]
                .concat(manualFilesCache.map(f => `<option value="${_esc(f.path)}" ${f.path === fileVal ? "selected" : ""}>${_esc(f.path)}</option>`));
            if (fileVal && !manualFilesCache.some(f => f.path === fileVal)) {
                fileOpts.push(`<option value="${_esc(fileVal)}" selected>${_esc(fileVal)} (tidak di project)</option>`);
            }
            blockEl.innerHTML = `
                <div class="form-field">
                    <label>File target <span class="muted-text">(blok #${manualBlockCounter})</span></label>
                    <select class="text-input pm-file-select">${fileOpts.join("")}</select>
                </div>
                <div class="form-field">
                    <label>− FIND (teks lama / yang dicari)</label>
                    <textarea class="text-input textarea code-textarea pm-find" rows="5" spellcheck="false" placeholder="Tempel potongan kode lama yang persis ada di file...">${_esc(findVal)}</textarea>
                </div>
                <div class="form-field">
                    <label>+ REPLACE (teks baru pengganti — boleh kosong untuk hapus)</label>
                    <textarea class="text-input textarea code-textarea pm-replace" rows="5" spellcheck="false" placeholder="Tempel teks baru pengganti...">${_esc(replVal)}</textarea>
                </div>
                <div class="button-row" style="margin-top:0;">
                    <button type="button" class="secondary-btn pm-remove-btn" style="padding:4px 10px;font-size:12px;">🗑 Hapus blok ini</button>
                </div>
                <hr style="border:none;border-top:1px solid #262d3d;margin:10px 0;">
            `;
            blockEl.querySelector(".pm-remove-btn").addEventListener("click", () => {
                if (manualBlocksWrap.querySelectorAll(".pm-block").length <= 1) {
                    if (typeof uiToast === "function") uiToast("Minimal harus ada 1 blok.", "info", 1800);
                    return;
                }
                blockEl.remove();
            });
            manualBlocksWrap.appendChild(blockEl);
            return blockEl;
        }

        // Load projects async + populate first manual block
        (async () => {
            const sel = backdrop.querySelector("#patchProjectSelect");
            let projects = [];
            try {
                if (window.WorkspaceDB && typeof WorkspaceDB.getAllProjects === "function") {
                    projects = await WorkspaceDB.getAllProjects();
                } else if (Array.isArray(window.projectsCache)) {
                    projects = window.projectsCache;
                }
            } catch (e) { projects = []; }
            if (!projects.length) {
                sel.innerHTML = `<option value="">-- Belum ada project --</option>`;
            } else {
                sel.innerHTML = projects.map(p => `<option value="${_esc(p.id)}" ${p.id === projectId ? "selected" : ""}>${_esc(p.name)}</option>`).join("");
            }
            if (sel.value) {
                await refreshManualFileCache(sel.value);
                if (!manualBlocksWrap.querySelector(".pm-block")) addManualBlock();
            }
           sel.addEventListener("change", async () => {
                await refreshManualFileCache(sel.value);
            });
            if (options && options.autoAnalyze) {
                setTimeout(() => {
                    const ab = backdrop.querySelector("#patchAnalyzeBtn");
                    if (ab) ab.click();
                }, 150);
            }
        })();

        const addBlockBtn = backdrop.querySelector("#patchManualAddBlockBtn");
        if (addBlockBtn) {
            addBlockBtn.addEventListener("click", () => {
                addManualBlock();
            });
        }

        const parseManualBtn = backdrop.querySelector("#patchManualParseBtn");
        if (parseManualBtn) {
            parseManualBtn.addEventListener("click", async () => {
                const rawInput = backdrop.querySelector("#patchManualRawParseInput");
                const rawText = rawInput ? rawInput.value : "";
                if (!rawText.trim()) {
                    if (typeof uiToast === "function") uiToast("Kotak format masih kosong.", "error", 2000);
                    return;
                }
                const parsed = parsePatchText(rawText);
                if (!parsed.length) {
                    if (typeof uiToast === "function") uiToast("Tidak ada blok FILE/FIND/REPLACE yang valid.", "error", 2400);
                    return;
                }
                manualBlocksWrap.innerHTML = "";
                parsed.forEach(b => addManualBlock(b.file, b.find, b.replace));
                if (rawInput) rawInput.value = "";
                if (typeof uiToast === "function") uiToast(`${parsed.length} blok dipecah ke kotak manual.`, "success", 2200);
            });
        }

        const manualAnalyzeBtn = backdrop.querySelector("#patchManualAnalyzeBtn");
        if (manualAnalyzeBtn) {
            manualAnalyzeBtn.addEventListener("click", async () => {
                if (backdrop.__isAnalyzing) return;
                const pid = backdrop.querySelector("#patchProjectSelect").value;
                if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
                const blocks = [];
                manualBlocksWrap.querySelectorAll(".pm-block").forEach(blockEl => {
                    const filePath = blockEl.querySelector(".pm-file-select").value;
                    const findRaw = String(blockEl.querySelector(".pm-find").value || "").replace(/\r\n/g, "\n");
                    const replRaw = String(blockEl.querySelector(".pm-replace").value || "").replace(/\r\n/g, "\n");
                    if (!filePath && !findRaw.trim()) return; // skip empty block
                    if (!filePath) { if (typeof uiToast === "function") uiToast("Ada blok yang belum pilih file.", "error", 2200); throw new Error("skip"); }
                    if (!findRaw.trim()) { if (typeof uiToast === "function") uiToast("Ada blok yang FIND-nya kosong.", "error", 2200); throw new Error("skip"); }
                    blocks.push({
                        file: filePath,
                        find: _trimTrailingBlankLines(findRaw),
                        replace: _trimTrailingBlankLines(replRaw)
                    });
                });
                if (!blocks.length) {
                    if (typeof uiToast === "function") uiToast("Belum ada blok FIND/REPLACE yang diisi.", "error", 2200);
                    return;
                }
                const _st1 = backdrop.querySelector("#patchStep1"); if (_st1) _st1.style.display = "none";
                const _st2 = backdrop.querySelector("#patchStep2"); if (_st2) _st2.style.display = "";
                _setAnalyzing(true, "⏳ Menganalisis patch manual...");
                try {
                    lastAnalyses = await _renderPatchAnalysis(backdrop, pid, blocks, options);
                    lastPid = pid;
                    backdrop.__deepFailCount = 0;
                    const ds = backdrop.querySelector("#patchDeepReviewStatus");
                    if (ds) { ds.style.display = "none"; ds.textContent = ""; }
                    const dr = backdrop.querySelector("#patchDeepReviewResults");
                    if (dr) dr.innerHTML = "";
                } finally {
                    _setAnalyzing(false);
                }
            });
        }

        const manualQueueBtn = backdrop.querySelector("#patchManualQueueBtn");
        if (manualQueueBtn) {
            manualQueueBtn.addEventListener("click", async () => {
                const pid = backdrop.querySelector("#patchProjectSelect").value;
                const blocks = [];
                const blockEls = Array.from(manualBlocksWrap.querySelectorAll(".pm-block"));
                for (const blockEl of blockEls) {
                    const filePath = blockEl.querySelector(".pm-file-select").value;
                    const findRaw = String(blockEl.querySelector(".pm-find").value || "").replace(/\r\n/g, "\n");
                    const replRaw = String(blockEl.querySelector(".pm-replace").value || "").replace(/\r\n/g, "\n");
                    if (!filePath && !findRaw.trim()) continue;
                    if (!filePath) { if (typeof uiToast === "function") uiToast("Ada blok yang belum pilih file.", "error", 2200); return; }
                    if (!findRaw.trim()) { if (typeof uiToast === "function") uiToast("Ada blok yang FIND-nya kosong.", "error", 2200); return; }
                    blocks.push({ file: filePath, find: _trimTrailingBlankLines(findRaw), replace: _trimTrailingBlankLines(replRaw) });
                }
                if (!blocks.length) {
                    if (typeof uiToast === "function") uiToast("Belum ada blok FIND/REPLACE yang diisi.", "error", 2200);
                    return;
                }
                const text = blocks.map(b => "FILE: " + b.file + "\n" + MARK_FIND + "\n" + b.find + "\n" + MARK_REPLACE + "\n" + b.replace).join("\n\n");
                let projName = "";
                try {
                    if (pid && typeof WorkspaceDB !== "undefined" && WorkspaceDB.getProject) {
                        const proj = await WorkspaceDB.getProject(pid);
                        projName = proj ? (proj.name || "") : "";
                    }
                } catch (e) {}
                const label = "Manual Patch" + (projName ? " — " + projName : "") + " (" + blocks.length + " blok)";
                if (typeof isPatchQueued === "function" && isPatchQueued(text)) {
                    let openQ = true;
                    if (typeof uiConfirm === "function") {
                        openQ = await uiConfirm("Patch ini sudah ada di antrean (data sama persis). Tidak ditambahkan ulang. Buka Antrean sekarang?", "Sudah Ada di Antrean");
                    }
                    try {
                        manualBlocksWrap.querySelectorAll(".pm-block").forEach(blockEl => {
                            const fEl = blockEl.querySelector(".pm-find");
                            const rEl = blockEl.querySelector(".pm-replace");
                            if (fEl) fEl.value = "";
                            if (rEl) rEl.value = "";
                        });
                        const rawParseEl = backdrop.querySelector("#patchManualRawParseInput");
                        if (rawParseEl) rawParseEl.value = "";
                    } catch (e) {}
                    if (openQ) {
                        closeModal();
                        setTimeout(() => {
                            if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
                                WorkspaceAgent.openPatchQueueModal(pid || null);
                            }
                        }, 220);
                    }
                    return;
                }
                addToPatchQueue(text, label);
                try {
                    manualBlocksWrap.querySelectorAll(".pm-block").forEach(blockEl => {
                        const fEl = blockEl.querySelector(".pm-find");
                        const rEl = blockEl.querySelector(".pm-replace");
                        if (fEl) fEl.value = "";
                        if (rEl) rEl.value = "";
                    });
                    const rawParseEl = backdrop.querySelector("#patchManualRawParseInput");
                    if (rawParseEl) rawParseEl.value = "";
                } catch (e) {}
                if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();
                if (typeof uiToast === "function") uiToast("Masuk antrean: " + blocks.length + " blok. Tutup modal dengan ✕ untuk keluar.", "success", 2800);
            });
        }

        const setStepDisplay = (id, display) => {
            const el = backdrop.querySelector(id);
            if (el) el.style.display = display;
        };
        const onEl = (sel, ev, fn) => {
            const el = backdrop.querySelector(sel);
            if (el) el.addEventListener(ev, fn);
            return el;
        };

        onEl("#patchCloseBtn1", "click", closeModal);
        onEl("#patchCloseBtn2", "click", closeModal);
        onEl("#patchCloseBtn3", "click", closeModal);
        onEl("#patchCloseBtn1M", "click", closeModal);

        function bindOpenQueueBtn(sel) {
            const b = backdrop.querySelector(sel);
            if (!b) return;
            b.addEventListener("click", () => {
                if (backdrop.__isAnalyzing) {
                    if (typeof uiToast === "function") uiToast("Tunggu analisis selesai sebelum pindah ke Antrean.", "info", 2400);
                    return;
                }
                const pidEl = backdrop.querySelector("#patchProjectSelect");
                const pid = pidEl ? pidEl.value : null;
                closeModal();
                setTimeout(() => {
                    if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
                        WorkspaceAgent.openPatchQueueModal(pid || null);
                    }
                }, 220);
            });
        }
        bindOpenQueueBtn("#patchOpenQueueBtn");
        bindOpenQueueBtn("#patchOpenQueueBtnM");
        bindOpenQueueBtn("#patchOpenQueueBtn2");

        onEl("#patchAnalyzeQueueBtn", "click", async () => {
            if (backdrop.__isAnalyzing) {
                if (typeof uiToast === "function") uiToast("Tunggu analisis selesai.", "info", 2200);
                return;
            }
            if (!lastAnalyses || !lastAnalyses.length) {
                if (typeof uiToast === "function") uiToast("Belum ada hasil analisis. Klik Analisis terlebih dahulu.", "info", 2200);
                return;
            }
            const blocks = [];
            lastAnalyses.forEach(a => { if (a && a.block) blocks.push(a.block); });
            if (!blocks.length) return;
            const normalized = blocks.map(b => "FILE: " + b.file + "\n" + MARK_FIND + "\n" + b.find + "\n" + MARK_REPLACE + "\n" + b.replace).join("\n\n");
            if (typeof isPatchQueued === "function" && isPatchQueued(normalized)) {
                let openQ = true;
                if (typeof uiConfirm === "function") {
                    openQ = await uiConfirm("Patch ini sudah ada di antrean (data sama persis). Tidak ditambahkan ulang. Buka Antrean sekarang?", "Sudah Ada di Antrean");
                }
                if (ta) ta.value = "";
                if (openQ) {
                    const pidSel = backdrop.querySelector("#patchProjectSelect");
                    const pidNow = pidSel ? pidSel.value : null;
                    closeModal();
                    setTimeout(() => {
                        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
                            WorkspaceAgent.openPatchQueueModal(pidNow || null);
                        }
                    }, 220);
                }
                return;
            }
            addToPatchQueue(normalized, "Analisis Patch (" + blocks.length + " blok)");
            if (ta) ta.value = "";
            if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();
            if (typeof uiToast === "function") uiToast("Masuk antrean: " + blocks.length + " blok. Tutup modal dengan ✕ untuk keluar.", "success", 2800);
        });

        onEl("#patchAnalyzeBtn", "click", async () => {
            if (backdrop.__isAnalyzing) return;
            const text = ta.value.trim();
            const pid = backdrop.querySelector("#patchProjectSelect").value;
            if (!text) { if (typeof uiToast === "function") uiToast("Patch masih kosong.", "error"); return; }
            if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
            const blocks = parsePatchText(text);
            if (!blocks.length) { if (typeof uiToast === "function") uiToast("Tidak ada blok FIND/REPLACE yang valid.", "error"); return; }

            setStepDisplay("#patchStep1", "none");
            setStepDisplay("#patchStep2", "");
            _setAnalyzing(true, "⏳ Menganalisis patch (raw)...");
            try {
                lastAnalyses = await _renderPatchAnalysis(backdrop, pid, blocks, options);
                lastPid = pid;
                backdrop.__deepFailCount = 0;
                const ds = backdrop.querySelector("#patchDeepReviewStatus");
                if (ds) { ds.style.display = "none"; ds.textContent = ""; }
                const dr = backdrop.querySelector("#patchDeepReviewResults");
                if (dr) dr.innerHTML = "";
            } finally {
                _setAnalyzing(false);
            }
        });

        const rawQueueBtn = backdrop.querySelector("#patchRawQueueBtn");
        if (rawQueueBtn) {
            rawQueueBtn.addEventListener("click", async () => {
                const text = ta.value.trim();
                if (!text) { if (typeof uiToast === "function") uiToast("Patch masih kosong.", "error", 2200); return; }
                const blocks = parsePatchText(text);
                if (!blocks.length) { if (typeof uiToast === "function") uiToast("Tidak ada blok FILE/FIND/REPLACE yang valid.", "error", 2400); return; }
                const normalized = blocks.map(b => "FILE: " + b.file + "\n" + MARK_FIND + "\n" + b.find + "\n" + MARK_REPLACE + "\n" + b.replace).join("\n\n");
                const pid = backdrop.querySelector("#patchProjectSelect").value;
                let projName = "";
                try {
                    if (pid && typeof WorkspaceDB !== "undefined" && WorkspaceDB.getProject) {
                        const proj = await WorkspaceDB.getProject(pid);
                        projName = proj ? (proj.name || "") : "";
                    }
                } catch (e) {}
                const label = "Raw Patch" + (projName ? " — " + projName : "") + " (" + blocks.length + " blok)";
                if (typeof isPatchQueued === "function" && isPatchQueued(normalized)) {
                    let openQ = true;
                    if (typeof uiConfirm === "function") {
                        openQ = await uiConfirm("Patch ini sudah ada di antrean (data sama persis). Tidak ditambahkan ulang. Buka Antrean sekarang?", "Sudah Ada di Antrean");
                    }
                    if (ta) ta.value = "";
                    if (openQ) {
                        closeModal();
                        setTimeout(() => {
                            if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
                                WorkspaceAgent.openPatchQueueModal(pid || null);
                            }
                        }, 220);
                    }
                    return;
                }
                addToPatchQueue(normalized, label);
                if (ta) ta.value = "";
                if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();
                if (typeof uiToast === "function") uiToast("Masuk antrean: " + blocks.length + " blok. Tutup modal dengan ✕ untuk keluar.", "success", 2800);
            });
        }

        onEl("#patchDeepReviewBtn", "click", async () => {
            if (backdrop.__isAnalyzing) {
                stopAnalysis();
                return;
            }
            if (!lastAnalyses || !lastPid) {
                if (typeof uiToast === "function") uiToast("Klik Analisis Patch terlebih dahulu.", "info");
                return;
            }
            _setAnalyzing(true, "⏳ Deep Review berjalan...");
            try {
                await _runDeepPatchReview(backdrop, lastPid, lastAnalyses);
            } finally {
                _setAnalyzing(false);
            }
        });

        onEl("#patchBackBtn", "click", () => {
            if (backdrop.__isAnalyzing) {
                minimizeModal();
                return;
            }
            setStepDisplay("#patchStep1", "");
            setStepDisplay("#patchStep2", "none");
        });

        function bindStep1Auxiliary(btnRunningSel, btnHistorySel) {
            const runningBtn = backdrop.querySelector(btnRunningSel);
            if (runningBtn) {
                runningBtn.addEventListener("click", () => {
                    if (!backdrop.__isAnalyzing) {
                        if (typeof uiToast === "function") uiToast("Tidak ada Deep Review yang sedang berjalan.", "info", 2200);
                        return;
                    }
                    setStepDisplay("#patchStep1", "none");
                    setStepDisplay("#patchStep2", "");
                    if (typeof uiToast === "function") uiToast("Menampilkan Deep Review yang sedang berjalan.", "info", 2200);
                });
                runningBtn.style.display = backdrop.__isAnalyzing ? "" : "none";
            }
            const historyBtn = backdrop.querySelector(btnHistorySel);
            if (historyBtn) {
                let saved = null;
                try { saved = JSON.parse(localStorage.getItem("aiworkspace_last_deep_review_v1") || "null"); } catch (e) {}
                if (saved && Array.isArray(saved.findings) && saved.findings.length) {
                    historyBtn.style.display = "";
                    historyBtn.addEventListener("click", () => {
                        const st1 = backdrop.querySelector("#patchStep1"); if (st1) st1.style.display = "none";
                        const st2 = backdrop.querySelector("#patchStep2"); if (st2) st2.style.display = "";
                        lastAnalyses = null;
                        lastPid = saved.projectId || null;
                        const ds = backdrop.querySelector("#patchDeepReviewStatus");
                        if (ds) { ds.style.display = ""; ds.textContent = "Hasil Deep Review terakhir (" + new Date(saved.at).toLocaleString() + ")."; }
                        const dr = backdrop.querySelector("#patchDeepReviewResults");
                        if (dr) _renderDeepReviewResults(dr, saved.findings);
                        const applyBtn = backdrop.querySelector("#patchApplyBtn");
                        if (applyBtn) { applyBtn.disabled = true; applyBtn.textContent = "Terapkan (analisis dulu)"; }
                    });
                } else {
                    historyBtn.style.display = "none";
                }
            }
        }
        bindStep1Auxiliary("#patchRunningBtnRaw", "#patchHistoryBtnRaw");
        bindStep1Auxiliary("#patchRunningBtnManual", "#patchHistoryBtnManual");
    }

    async function _renderPatchAnalysis(backdrop, projectId, blocks, options = {}) {
        const listEl = backdrop.querySelector("#patchAnalysisList");
        const summaryEl = backdrop.querySelector("#patchAnalysisSummary");

        const files = await WorkspaceDB.getFilesByProject(projectId);
        const fileByPath = {};
        files.forEach(f => { fileByPath[_normalizePathLocal(f.path || "")] = f; });

        const analyses = [];
        for (const block of blocks) {
            const pathKey = _normalizePathLocal(block.file || "");
            let file = fileByPath[pathKey];
            if (!file && (pathKey.indexOf("gh:") === 0 || pathKey.indexOf("as:") === 0)) {
                const slashIdx = pathKey.indexOf("/");
                if (slashIdx > 0) {
                    const sk = pathKey.slice(0, slashIdx);
                    const innerPath = pathKey.slice(slashIdx + 1);
                    file = files.find(f => (f.sourceKey || "legacy") === sk && _normalizePathLocal(f.path || "") === innerPath);
                }
            }
            if (!file) {
                const basename = pathKey.split("/").pop();
                const matches = files.filter(f => {
                    const fp = _normalizePathLocal(f.path || "");
                    return fp === basename || fp.endsWith("/" + basename);
                });
                if (matches.length === 1) file = matches[0];
                else if (matches.length > 1) {
                    analyses.push({ block, file: null, status: "ambiguous", occurrences: [], candidates: matches.map(m => ({ id: m.id, path: m.path, sourceKey: m.sourceKey || "legacy" })) });
                    continue;
                }
            }
            if (!file) {
                analyses.push({ block, file: null, status: "no-file", occurrences: [] });
                continue;
            }
            const occurrences = _findExactOccurrences(file.content || "", block.find);
            let status;
            if (occurrences.length === 0) status = "not-found";
            else if (occurrences.length === 1) status = "unique";
            else status = "multiple";
            analyses.push({ block, file, status, occurrences });
        }

        const okCount = analyses.filter(a => a.status === "unique").length;
        const multiCount = analyses.filter(a => a.status === "multiple").length;
        const notFoundCount = analyses.filter(a => a.status === "not-found").length;
        const noFileCount = analyses.filter(a => a.status === "no-file").length;
        const ambigCount = analyses.filter(a => a.status === "ambiguous").length;
        summaryEl.innerHTML = `<strong>${analyses.length} blok:</strong> ${okCount} cocok unik`
            + (multiCount ? ` · <span style="color:#e3b341;">${multiCount} perlu pilih lokasi</span>` : "")
            + (ambigCount ? ` · <span style="color:#e3b341;">${ambigCount} path ambigu</span>` : "")
            + (notFoundCount ? ` · <span style="color:#f85149;">${notFoundCount} FIND tidak ditemukan</span>` : "")
            + (noFileCount ? ` · <span style="color:#f85149;">${noFileCount} file tidak ada</span>` : "");

        listEl.innerHTML = "";
        analyses.forEach((a, idx) => {
            const card = document.createElement("div");
            card.className = "project-card";
            card.style.marginBottom = "8px";

            if (a.status === "ambiguous") {
                card.style.padding = "10px 12px";
                card.style.marginBottom = "4px";
                const candHtml = (a.candidates || []).map(c => `<li><code>${_esc(c.sourceKey)}/${_esc(c.path)}</code></li>`).join("");
                card.innerHTML = `
                    <div class="project-card-header">
                        <h3>📄 ${_esc(a.block.file)}</h3>
                        <span class="badge" style="background:rgba(227,179,65,0.2);color:#e3b341;">⚠ Ambigu (${(a.candidates || []).length} file)</span>
                    </div>
                    <p class="muted-text">Path ambigu. Gunakan virtual path <code>sourceKey/path</code> di FILE:. Pilihan:</p>
                    <ul style="margin:4px 0 4px 18px;">${candHtml}</ul>
                    <p class="muted-text">Blok dilewati sampai FILE: diperjelas.</p>
                `;
            } else if (a.status === "no-file") {
                card.style.padding = "10px 12px";
                card.style.marginBottom = "4px";
                card.innerHTML = `
                    <div class="project-card-header">
                        <h3>📄 ${_esc(a.block.file)}</h3>
                        <span class="badge" style="background:rgba(248,81,73,0.2);color:#f85149;">File tidak ada</span>
                    </div>
                    <p class="muted-text">File tidak ditemukan di project. Blok dilewati.</p>
                `;
            } else if (a.status === "not-found") {
                card.style.padding = "10px 12px";
                card.style.marginBottom = "4px";
                card.innerHTML = `
                    <div class="project-card-header">
                        <h3>📄 ${_esc(a.file.path)}</h3>
                        <span class="badge" style="background:rgba(248,81,73,0.2);color:#f85149;">FIND tidak ditemukan</span>
                    </div>
                    <p class="muted-text">Teks FIND tidak cocok persis dengan isi file (mungkin beda spasi/indentasi/newline). Blok dilewati.</p>
                    <details>
                        <summary>Lihat FIND yang dicari</summary>
                        <pre class="file-preview" style="margin-top:6px;">${_esc(a.block.find)}</pre>
                    </details>
                `;
            } else if (a.status === "unique") {
                card.innerHTML = `
                    <div class="project-card-header">
                        <h3>📄 ${_esc(a.file.path)}</h3>
                        <span class="badge status-active">✓ Cocok 1× (baris ${a.occurrences[0].line})</span>
                    </div>
                    <details>
                        <summary>Lihat preview perubahan</summary>
                        <div style="margin-top:6px;">
                            <div class="muted-text" style="font-size:11px;">- Akan diganti:</div>
                            <pre class="file-preview" style="max-height:180px;">${_esc(a.block.find)}</pre>
                            <div class="muted-text" style="font-size:11px;margin-top:6px;">+ Menjadi:</div>
                            <pre class="file-preview" style="max-height:180px;">${_esc(a.block.replace)}</pre>
                        </div>
                    </details>
                `;
            } else {
                const occHtml = a.occurrences.map((occ, oidx) => {
                    const fnName = _detectFunctionAtLine(a.file.content, occ.line);
                    const snippet = _buildContextSnippet(a.file.content, occ.line, 3);
                    return `
                        <label class="patch-occurrence" style="display:flex;gap:8px;padding:8px;border:1px solid #30363d;border-radius:6px;margin-bottom:6px;cursor:pointer;">
                            <input type="checkbox" data-occurrence-checkbox data-block="${idx}" data-occ="${oidx}" style="margin-top:4px;">
                            <div style="flex:1;min-width:0;">
                                <div><strong>Baris ${occ.line}</strong>${fnName ? ` · di <code>${_esc(fnName)}</code>` : ""}</div>
                                <pre class="file-preview" style="margin-top:4px;font-size:11px;line-height:1.4;">${_esc(snippet)}</pre>
                            </div>
                        </label>
                    `;
                }).join("");
                card.innerHTML = `
                    <div class="project-card-header">
                        <h3>📄 ${_esc(a.file.path)}</h3>
                        <span class="badge" style="background:rgba(227,179,65,0.2);color:#e3b341;">⚠ Muncul ${a.occurrences.length}×</span>
                    </div>
                    <p class="muted-text">Pilih lokasi mana yang diganti. Yang tidak dicentang → dilewati.</p>
                    <div class="button-row" style="margin-bottom:8px;">
                        <button type="button" class="secondary-btn" data-select-all="${idx}">Pilih semua (ganti semua)</button>
                        <button type="button" class="secondary-btn" data-clear-all="${idx}">Kosongkan</button>
                    </div>
                    <div>${occHtml}</div>
                `;
            }
            listEl.appendChild(card);
        });

        listEl.querySelectorAll("[data-select-all]").forEach(btn => {
            btn.addEventListener("click", () => {
                const b = btn.dataset.selectAll;
                listEl.querySelectorAll(`[data-occurrence-checkbox][data-block="${b}"]`).forEach(cb => cb.checked = true);
            });
        });
        listEl.querySelectorAll("[data-clear-all]").forEach(btn => {
            btn.addEventListener("click", () => {
                const b = btn.dataset.clearAll;
                listEl.querySelectorAll(`[data-occurrence-checkbox][data-block="${b}"]`).forEach(cb => cb.checked = false);
            });
        });

        // C2: update Deep Review button label based on resume availability
        try {
            const _applicable2 = analyses.filter(a => (a.status === "unique" || a.status === "multiple") && a.file);
            if (_applicable2.length) {
                const _ph = _drPatchHash(_applicable2);
                const _sid = _drSessionId(projectId, _ph);
                const _sess = await _drLoadSession(_sid);
                const _drBtn = backdrop.querySelector("#patchDeepReviewBtn");
                if (_drBtn) {
                    if (_sess && _sess.status && _sess.status !== "completed") {
                        const _dc = _sess.doneTaskIds ? Object.keys(_sess.doneTaskIds).length : 0;
                        _drBtn.textContent = "▶ Lanjutkan Deep Review (" + _dc + " selesai)";
                        _drBtn.title = "Melanjutkan checkpoint " + _dc + " task";
                    } else {
                        _drBtn.textContent = "🔍 Deep Review (6 AI)";
                        _drBtn.title = "";
                    }
                }
            }
        } catch (_e) { console.warn("[dr] resume hint fail:", _e); }

        const applyBtn = backdrop.querySelector("#patchApplyBtn");
        applyBtn.disabled = false;
        applyBtn.textContent = "Terapkan";
        applyBtn.onclick = async () => {
            if ((backdrop.__deepFailCount || 0) > 0 && typeof uiConfirm === "function") {
                const ok = await uiConfirm(`Deep Review menemukan ${backdrop.__deepFailCount} FAIL/ERROR. Tetap terapkan patch?`, "Konfirmasi Terapkan");
                if (!ok) return;
            }
            applyBtn.disabled = true;
            applyBtn.textContent = "Menerapkan...";
            try {
                const decisions = analyses.map((a, idx) => {
                    if (a.status === "unique") return { blockIdx: idx, apply: true, occurrenceIndices: [0] };
                    if (a.status === "multiple") {
                        const checked = listEl.querySelectorAll(`[data-occurrence-checkbox][data-block="${idx}"]:checked`);
                        const indices = Array.from(checked).map(cb => Number(cb.dataset.occ));
                        return { blockIdx: idx, apply: indices.length > 0, occurrenceIndices: indices };
                    }
                    return { blockIdx: idx, apply: false, occurrenceIndices: [] };
                });
                const results = await _applyPatchDecisions(analyses, decisions);
                backdrop.querySelector("#patchStep2").style.display = "none";
                backdrop.querySelector("#patchStep3").style.display = "";
                _renderPatchResults(backdrop.querySelector("#patchResultList"), results);
                _renderPatchResults(backdrop.querySelector("#patchResultList"), results);
                if (results.length && options && typeof options.onApplied === "function") {
                    try { options.onApplied(results); } catch (err) { console.warn("onApplied error:", err); }
                }
                if (typeof uiToast === "function" && results.length) uiToast(`Patch diterapkan ke ${results.length} file.`, "success", 2800);
            } catch (e) {
                console.error("Patch apply error:", e);
                if (typeof uiToast === "function") uiToast("Gagal menerapkan: " + (e.message || e), "error", 3600);
                applyBtn.disabled = false;
                applyBtn.textContent = "Terapkan";
            }
        };
        return analyses;
    }

    async function _applyPatchDecisions(analyses, decisions) {
        const results = [];
        const byFile = new Map();
        decisions.forEach(dec => {
            if (!dec.apply || !dec.occurrenceIndices.length) return;
            const a = analyses[dec.blockIdx];
            if (!a || !a.file) return;
            if (!byFile.has(a.file.id)) byFile.set(a.file.id, { file: a.file, edits: [] });
            byFile.get(a.file.id).edits.push({
                block: a.block,
                occurrences: dec.occurrenceIndices.map(i => a.occurrences[i]).filter(Boolean)
            });
        });

        const skippedInfo = [];
        let projectIdForIndex = null;
        for (const [fileId, entry] of byFile.entries()) {
            let file = entry.file;
            try {
                if (typeof WorkspaceDB !== "undefined" && WorkspaceDB.getFile) {
                    const fresh = await WorkspaceDB.getFile(fileId);
                    if (!fresh) {
                        const p = (file && file.path) || fileId;
                        console.warn("[patch] skip " + p + " — file sudah dihapus");
                        skippedInfo.push(p + " (file sudah dihapus)");
                        continue;
                    }
                    file = fresh;
                }
            } catch (e) {}
            const oldContent = file.content || "";
            if (!projectIdForIndex) projectIdForIndex = file.projectId;

            const replacements = [];
            let verifyFail = "";
            for (const edit of entry.edits) {
                if (verifyFail) break;
                for (const occ of edit.occurrences) {
                    const expected = edit.block.find;
                    const actual = oldContent.slice(occ.index, occ.index + expected.length);
                    if (actual !== expected) { verifyFail = "file berubah sejak analisis"; break; }
                    replacements.push({ start: occ.index, end: occ.index + occ.length, replacement: edit.block.replace });
                }
            }
            if (verifyFail) {
                console.warn("[patch] skip " + file.path + " — " + verifyFail);
                skippedInfo.push(file.path + " (" + verifyFail + ")");
                continue;
            }
            replacements.sort((a, b) => b.start - a.start);
            let overlap = false;
            for (let i = 0; i < replacements.length - 1; i++) {
                if (replacements[i].start < replacements[i + 1].end) { overlap = true; break; }
            }
            if (overlap) {
                console.warn("[patch] skip " + file.path + " — replacement overlap");
                skippedInfo.push(file.path + " (replacement overlap)");
                continue;
            }
            let newContent = oldContent;
            for (const r of replacements) {
                newContent = newContent.slice(0, r.start) + r.replacement + newContent.slice(r.end);
            }

            try {
                await WorkspaceDB.saveVersion({
                    id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    fileId: file.id,
                    projectId: file.projectId,
                    path: file.path,
                    content: oldContent,
                    reason: "Before Patch Applier (" + replacements.length + " replacements)",
                    model: "patch-applier",
                    createdAt: Date.now()
                });
            } catch (e) { console.warn("saveVersion failed:", e); }
            var _extCheck = String(file.path || "").toLowerCase();
            if (/\.(js|gs)$/.test(_extCheck)) {
                try {
                    new Function(newContent);
                } catch (synErr) {
                    var synMsg = "Patch ditolak: hasil edit " + file.path + " membuat sintaks rusak (" + synErr.message + "). Kemungkinan REPLACE terpotong.";
                    console.error("[patch-syntax-guard]", synMsg);
                    if (typeof uiToast === "function") uiToast(synMsg, "error", 5200);
                    skippedInfo.push(file.path + " (syntax error: " + synErr.message + ")");
                    continue;
                }
            }

            file.content = newContent;
            file.updatedAt = Date.now();
            try {
                await WorkspaceDB.saveFile(file);
            } catch (saveErr) {
                console.warn("[patch] saveFile gagal untuk " + file.path + ":", saveErr);
                skippedInfo.push(file.path + " (gagal simpan: " + (saveErr && saveErr.message ? saveErr.message : String(saveErr)) + ")");
                continue;
            }
            results.push({ file: file.path, replacements: replacements.length });
        }

        if (projectIdForIndex) {
            try {
                if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(projectIdForIndex).catch(function (idxErr) { console.warn("[patch] WorkspaceIndexer gagal reindex:", idxErr); });
                if (window.WorkspaceLCA && typeof WorkspaceLCA.scheduleIndexProject === "function") {
                    WorkspaceLCA.scheduleIndexProject(projectIdForIndex);
                }
            } catch (e) { console.warn("Reindex after patch failed:", e); }
        }

        try {
            if (typeof currentPage !== "undefined" && currentPage === "projects" && typeof openPage === "function") {
                await openPage("projects", { keepDetail: true }).catch(() => {});
            }
        } catch (e) {}

        if (skippedInfo.length && typeof uiToast === "function") {
            uiToast("File dilewati (tidak diubah): " + skippedInfo.join("; "), "error", 4500);
        }
        return results;
    }

    // === C2: Deep Review Resumable helpers ===
    function _hashContent(str) {
        let h = 5381;
        const s = String(str || "");
        for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
        return (h >>> 0).toString(16);
    }
    function _drTaskId(fileId, roleId, fileHash) {
        return String(fileId || "") + "::" + String(roleId || "") + "::" + (fileHash || "0");
    }
    function _drSessionId(projectId, patchHash) {
        return "dr-" + String(projectId || "none") + "-" + String(patchHash || "0");
    }
    async function _drLoadSession(sessionId) {
        try {
            if (!window.WorkspaceDB || typeof WorkspaceDB.getAuditSession !== "function") return null;
            return await WorkspaceDB.getAuditSession(sessionId);
        } catch (e) { return null; }
    }
    async function _drSaveSession(session) {
        try {
            if (!window.WorkspaceDB || typeof WorkspaceDB.saveAuditSession !== "function") return;
            session.updatedAt = Date.now();
            await WorkspaceDB.saveAuditSession(session);
        } catch (e) { console.warn("[dr] save session:", e); }
    }
    function _drPatchHash(analyses) {
        const sig = (analyses || [])
            .filter(a => (a.status === "unique" || a.status === "multiple") && a.file)
            .map(a => ({
                f: String(a.block.file || ""),
                fn: String(a.block.find || ""),
                r: String(a.block.replace || "")
            }))
            .sort((x, y) => x.f.localeCompare(y.f) || x.fn.localeCompare(y.fn));
        return _hashContent(JSON.stringify(sig));
    }

    async function _runDeepPatchReview(backdrop, projectId, analyses) {
        const statusEl = backdrop.querySelector("#patchDeepReviewStatus");
        const resultsEl = backdrop.querySelector("#patchDeepReviewResults");
        if (!statusEl || !resultsEl) return;
        backdrop.__abortRequested = false;

        const applicable = analyses.filter(a => (a.status === "unique" || a.status === "multiple") && a.file);
        if (!applicable.length) {
            statusEl.style.display = "";
            statusEl.textContent = "Tidak ada blok yang bisa diterapkan untuk Deep Review.";
            return;
        }

        const byFile = new Map();
        applicable.forEach(a => {
            if (!byFile.has(a.file.id)) byFile.set(a.file.id, { file: a.file, blocks: [] });
            byFile.get(a.file.id).blocks.push(a);
        });

        const roles = [
            { id: "syntax", name: "Syntax Validator", mode: "coding",
              prompt: "Kamu Syntax Validator. Periksa apakah kode REPLACE valid sintaks untuk bahasanya: kurung/kuota seimbang, keyword valid, tidak ada typo, struktur JS/HTML/CSS wajar. Fokus hanya sintaks." },
            { id: "logic", name: "Logic Reviewer", mode: "reasoning",
              prompt: "Kamu Logic Reviewer. Periksa apakah perubahan dari FIND ke REPLACE konsisten secara logika: tujuan tercapai, efek samping tak diinginkan, variable scope, urutan eksekusi, return value." },
            { id: "bug", name: "Bug Hunter", mode: "coding",
              prompt: "Kamu Bug Hunter. Cari kemungkinan bug yang ditimbulkan patch: null/undefined, off-by-one, race condition, error handling hilang, type mismatch." },
            { id: "callsite", name: "Call-site Checker", mode: "reasoning",
              prompt: "Kamu Call-site Checker. Apakah fungsi/variabel yang diubah masih dipanggil dengan benar oleh bagian lain? Apakah signature/nama berubah sehingga caller perlu disesuaikan?" },
            { id: "regression", name: "Regression Risk", mode: "reasoning",
              prompt: "Kamu Regression Risk Analyzer. Apakah patch berpotensi memutus perilaku lain? Ada duplikat logika atau tempat lain yang juga perlu diubah? Nilai risiko regresi." },
            { id: "security", name: "Security Reviewer", mode: "coding",
              prompt: "Kamu Security Reviewer. Apakah patch menimbulkan celah keamanan: injection (SQL/cmd/XSS), validasi input, secret handling, path traversal?" }
        ];

        const _patchHash = _drPatchHash(applicable);
        const _sessionId = _drSessionId(projectId, _patchHash);
        let _prevSession = await _drLoadSession(_sessionId);
        const _isResume = !!(_prevSession && _prevSession.status && _prevSession.status !== "completed");
        const _priorDoneIds = _isResume && _prevSession.doneTaskIds ? Object.assign({}, _prevSession.doneTaskIds) : {};
        const _priorFindings = _isResume && Array.isArray(_prevSession.findings) ? _prevSession.findings.slice() : [];
        const _fileHashes = {};
        byFile.forEach(function (entry, fid) { _fileHashes[fid] = _hashContent(entry.file.content || ""); });

        const _validDoneIds = {};
        const _priorFindingsFiltered = [];
        _priorFindings.forEach(function (f) {
            if (f && f._drTaskId && _priorDoneIds[f._drTaskId]) {
                var _fid = String(f._drTaskId).split("::")[0];
                var _expectFh = _fileHashes[_fid];
                if (_expectFh && f._drTaskId === _drTaskId(_fid, f.roleId, _expectFh)) {
                    _priorFindingsFiltered.push(f);
                    _validDoneIds[f._drTaskId] = true;
                }
            }
        });

        statusEl.style.display = "";
        resultsEl.innerHTML = "";
        const findings = _priorFindingsFiltered.slice();
        let processed = Object.keys(_validDoneIds).length;
        const total = byFile.size * roles.length;

        const _session = {
            id: _sessionId,
            kind: "deep-review",
            projectId: projectId || null,
            patchHash: _patchHash,
            tasks: [],
            doneTaskIds: Object.assign({}, _validDoneIds),
            findings: findings.slice(),
            status: "running",
            createdAt: _isResume && _prevSession.createdAt ? _prevSession.createdAt : Date.now(),
            updatedAt: Date.now()
        };
        await _drSaveSession(_session);
        let _drSaveTimer = null;
        const _drScheduleSave = function () {
            if (_drSaveTimer) return;
            _drSaveTimer = setTimeout(async function () {
                _drSaveTimer = null;
                _session.doneTaskIds = Object.assign({}, _validDoneIds);
                _session.findings = findings.map(function (f) { return Object.assign({}, f); });
                await _drSaveSession(_session);
            }, 800);
        };
        if (_isResume && processed > 0) {
            statusEl.textContent = "▶ Melanjutkan Deep Review dari checkpoint: " + processed + "/" + total + " task selesai.";
        }

        for (const [fileId, entry] of byFile.entries()) {
            if (backdrop.__abortRequested) break;
            const file = entry.file;
            const content = file.content || "";
            const blocksText = entry.blocks.map((b, i) => {
                const statusLabel = b.status === "unique" ? "UNIQUE" : "MULTIPLE (" + b.occurrences.length + " lokasi)";
                return `### Blok #${i + 1} [${statusLabel}]\n${MARK_FIND}\n${b.block.find}\n${MARK_REPLACE}\n${b.block.replace}`;
            }).join("\n\n");

            let fileSnippet = content;
            if (content.length > 8000) {
                const seen = new Set();
                const snippets = [];
                entry.blocks.forEach(b => {
                    (b.occurrences || []).forEach(occ => {
                        const bucket = Math.floor(occ.line / 30) * 30;
                        if (seen.has(bucket)) return;
                        seen.add(bucket);
                        const lines = content.split(/\r?\n/);
                        let fnHeaderLine = -1;
                        for (let li = occ.line - 1; li >= Math.max(0, occ.line - 200); li--) {
                            if (/^\s*(?:async\s+)?function\s+\w+|^\s*const\s+\w+\s*=\s*(?:async\s*)?\(|^\s*\w+\s*\([^)]*\)\s*\{/.test(lines[li])) {
                                fnHeaderLine = li;
                                break;
                            }
                        }
                        const fullFn = _extractFullFunctionBlock(content, occ.line, 12000);
                        if (fullFn) {
                            snippets.push(`### FUNGSI UTUH sekitar baris ${occ.line} (baris ${fullFn.startLine}–${fullFn.endLine}):\n${fullFn.code}`);
                            return;
                        }
                        const s = Math.max(0, fnHeaderLine >= 0 ? Math.min(fnHeaderLine, occ.line - 1 - 60) : occ.line - 1 - 60);
                        const e = Math.min(lines.length, occ.line - 1 + 60);
                        const headerNote = fnHeaderLine >= 0 ? `\n(Header fungsi induk di baris ${fnHeaderLine + 1} — perhatikan keyword async/parameter)` : "";
                        snippets.push(`### Sekitar baris ${occ.line}${headerNote}:\n${lines.slice(s, e).join("\n")}`);
                    });
                });
                fileSnippet = snippets.join("\n\n") + "\n\n(PERHATIAN: ini SNIPPET PARSIAL sekitar baris perubahan, BUKAN file penuh. Fungsi bisa berlanjut di luar potongan ini — jangan simpulkan fungsi tidak ditutup / syntax error hanya dari snippet ini. Jika perlu, keluarkan [REQUEST_READ] untuk meminta file penuh.)";
            }
            if (fileSnippet.length > 30000 && window.WorkspaceTeam && typeof WorkspaceTeam.teamRead === "function") {
                try {
                    const qText = (entry.blocks || []).map(function (b) {
                        return (b && b.block && b.block.find) ? String(b.block.find).slice(0, 200) : "";
                    }).filter(Boolean).join(" | ");
                    const tr = await WorkspaceTeam.teamRead({
                        items: [{ label: file.path, text: fileSnippet }],
                        question: "Analisis patch untuk file ini: " + (qText || file.path),
                        projectId: projectId || null,
                        maxShards: Math.max(2, Math.min(4, Math.ceil(fileSnippet.length / 8000)))
                    });
                    if (tr && tr.contextText) fileSnippet = tr.contextText;
                } catch (e) { console.warn("teamRead deepreview gagal:", e); }
                if (fileSnippet.length > 30000) fileSnippet = fileSnippet.slice(0, 30000) + "\n... (dipotong)";
            }

            // Symbol index dari konten penuh (bukan snippet) — mencegah false positive "X tidak terdefinisi"
            try {
                var _symList = _extractSymbolsForDeepReview(content);
                if (_symList.length) {
                    fileSnippet += "\n\n## Simbol di file ini (dari konten penuh, termasuk bagian yang dipotong)\n" + _symList.join(", ");
                }
            } catch (_symErr) {}
            // Project-wide symbols (best-effort) — tutup false positive lintas file
            try {
                if (window.WorkspaceDB && typeof WorkspaceDB.getFilesByProject === "function" && projectId) {
                    var _allProjectFiles = await WorkspaceDB.getFilesByProject(projectId);
                    var _otherSymbolLines = [];
                    for (var _fi = 0; _fi < _allProjectFiles.length && _fi < 100; _fi++) {
                        var _pf = _allProjectFiles[_fi];
                        if (_pf.id === file.id) continue; // skip file sendiri
                        var _otherSyms = _extractSymbolsForDeepReview(_pf.content);
                        if (_otherSyms.length) {
                            _otherSymbolLines.push("- " + (_pf.path || "?") + ": " + _otherSyms.slice(0, 25).join(", "));
                        }
                    }
                    if (_otherSymbolLines.length) {
                        fileSnippet += "\n\n## Simbol di file lain (project) — jangan laporkan 'tidak terdefinisi' jika ada di sini\n" + _otherSymbolLines.join("\n");
                    }
                }
            } catch (_projSymErr) {}

            // Collision index for this project (CSS/ID/global duplicates)
            try {
                if (projectId && window.WorkspaceAudit && typeof WorkspaceAudit.buildProjectCollisionIndex === "function") {
                    var _allFilesForColl = await WorkspaceDB.getFilesByProject(projectId);
                    var _collIdx = WorkspaceAudit.buildProjectCollisionIndex(_allFilesForColl);
                    if (_collIdx) fileSnippet += "\n\n" + _collIdx;
                }
            } catch (_collErr) {}

            var ROLE_MAX = 3;
            var roleNext = 0;
            var drWorker = async function () {
                while (true) {
                    if (backdrop.__abortRequested) return;
                    if (roleNext >= roles.length) return;
                    var role = roles[roleNext++];
                    if (_validDoneIds[_drTaskId(fileId, role.id, _fileHashes[fileId])]) continue;
                    var pNow = ++processed;
                    statusEl.textContent = `Deep Review ${pNow}/${total}: ${role.name} — ${file.path}...`;
                    try {
                        var result = await _callDeepReviewAgent(role, file, fileSnippet, blocksText, projectId, false);
                        if (result && result.needsFullFile) {
                            var req = result.readRequest || { files: [], symbols: [] };
                            var reqDesc = (req.files.length ? req.files.length + " file" : "") +
                                          (req.symbols.length ? (req.files.length ? " + " : "") + req.symbols.length + " symbol" : "");
                            statusEl.textContent = `Deep Review ${pNow}/${total}: ${role.name} — ${file.path} (memuat file target penuh + ${reqDesc || "cross-file"} yang diminta AI)...`;
                            var fullForRetry = content;
                            if (fullForRetry.length > 60000) {
                                fullForRetry = fullForRetry.slice(0, 30000) + "\n\n... [tengah dipotong, total " + content.length + " karakter] ...\n\n" + fullForRetry.slice(-30000);
                            }
                            var crossCtx = "";
                            try { crossCtx = await _buildCrossFileContextForDeepReview(req, file, projectId, 30000); } catch (e) { console.warn("crossFile DR gagal:", e); }
                            var combined = fileSnippet + "\n\n## FILE TARGET PENUH (diminta untuk verifikasi)\n" + fullForRetry + (crossCtx ? "\n\n" + crossCtx : "");
                            result = await _callDeepReviewAgent(role, file, combined, blocksText, projectId, true);
                        }
                        if (!result.needsFullFile && result.verdict === "UNCERTAIN") {
                            statusEl.textContent = `Deep Review ${pNow}/${total}: ${role.name} — ${file.path} (UNCERTAIN → retry dengan file target penuh + hint)...`;
                            var fullForRetry2 = content;
                            if (fullForRetry2.length > 60000) {
                                fullForRetry2 = fullForRetry2.slice(0, 30000) + "\n\n... [tengah dipotong] ...\n\n" + fullForRetry2.slice(-30000);
                            }
                            var hintSuffix = "\n\n## CATATAN VERIFIKASI (karena jawabanmu sebelumnya UNCERTAIN)\nKamu menyatakan UNCERTAIN pada pass sebelumnya. Konten FILE PENUH target disertakan. Jika masih butuh file/symbol lain untuk verifikasi (mis. signature fungsi lintas file, isi file lain), sertakan [REQUEST_READ]{\"files\":[...],\"symbols\":[...]}[/REQUEST_READ] di akhir jawaban. Jika tidak ada yang bisa diverifikasi lebih lanjut, jelaskan alasan UNCERTAIN dengan jelas.";
                            result = await _callDeepReviewAgent(role, file, fileSnippet + "\n\n## FILE TARGET PENUH\n" + fullForRetry2 + hintSuffix, blocksText, projectId, true);
                        }
                        var _tid = _drTaskId(fileId, role.id, _fileHashes[fileId]);
                        findings.push({ file: file.path, role: role.name, roleId: role.id, verdict: result.verdict, summary: result.summary, blocks: entry.blocks, _drTaskId: _tid });
                        _validDoneIds[_tid] = true;
                        _drScheduleSave();
                    } catch (e) {
                        var _tid2 = _drTaskId(fileId, role.id, _fileHashes[fileId]);
                        findings.push({ file: file.path, role: role.name, roleId: role.id, verdict: "ERROR", summary: "Gagal: " + (e && e.message ? e.message : String(e)), blocks: entry.blocks, _drTaskId: _tid2 });
                        _validDoneIds[_tid2] = true;
                        _drScheduleSave();
                    }
                }
            };
            var drWorkers = [];
            for (var dw = 0; dw < Math.min(ROLE_MAX, roles.length); dw++) drWorkers.push(drWorker());
            await Promise.all(drWorkers);
        }

        if (_drSaveTimer) { clearTimeout(_drSaveTimer); _drSaveTimer = null; }

        if (backdrop.__abortRequested) {
            _session.doneTaskIds = Object.assign({}, _validDoneIds);
            _session.findings = findings.map(function (f) { return Object.assign({}, f); });
            _session.status = "paused";
            await _drSaveSession(_session);
            statusEl.textContent = "⏹ Dihentikan. Klik Deep Review lagi untuk melanjutkan dari checkpoint (" + Object.keys(_validDoneIds).length + "/" + total + ").";
            return;
        }

        const _cleanFindings = findings.map(function (f) { var c = Object.assign({}, f); delete c._drTaskId; return c; });
        _session.doneTaskIds = Object.assign({}, _validDoneIds);
        _session.findings = _cleanFindings.slice();
        _session.status = "completed";
        await _drSaveSession(_session);

        const counts = { PASS: 0, WARN: 0, FAIL: 0, ERROR: 0, UNKNOWN: 0 };
        _cleanFindings.forEach(f => { counts[f.verdict] = (counts[f.verdict] || 0) + 1; });
        backdrop.__deepFailCount = counts.FAIL + counts.ERROR;

        try {
            const compact = _cleanFindings.map(f => ({
                file: f.file,
                role: f.role,
                roleId: f.roleId,
                verdict: f.verdict,
                summary: f.summary,
                blocks: Array.isArray(f.blocks) ? f.blocks.map(b => ({
                    status: b.status,
                    occurrences: Array.isArray(b.occurrences) ? b.occurrences.length : (Number(b.occurrences) || 0),
                    block: b && b.block ? { file: b.block.file, find: b.block.find, replace: b.block.replace } : null
                })) : []
            }));
            localStorage.setItem("aiworkspace_last_deep_review_v1", JSON.stringify({ at: Date.now(), projectId, findings: compact }));
        } catch (e) {}

        statusEl.textContent = `Deep Review selesai: ${counts.PASS} PASS, ${counts.WARN} WARN, ${counts.FAIL} FAIL, ${counts.ERROR} ERROR`
            + (backdrop.__deepFailCount > 0 ? " — klik Terapkan akan meminta konfirmasi." : ".");
        _renderDeepReviewResults(resultsEl, _cleanFindings);
    }

    function _extractSymbolsForDeepReview(content) {
        var out = [];
        var seen = {};
        var lines = String(content || "").split(/\r?\n/);
        var patterns = [
            /^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/,
            /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
            /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b/,
            /^\s*class\s+([A-Za-z_$][\w$]*)\b/
        ];
        for (var i = 0; i < lines.length; i++) {
            var ln = lines[i];
            for (var p = 0; p < patterns.length; p++) {
                var m = patterns[p].exec(ln);
                if (m && m[1] && !seen[m[1]]) {
                    seen[m[1]] = true;
                    out.push(m[1]);
                }
            }
        }
        return out;
    }

    async function _callDeepReviewAgent(role, file, fileSnippet, blocksText, projectId, isFullFile = false) {
        if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
            return { verdict: "ERROR", summary: "ChatAdvanced tidak tersedia.", needsFullFile: false };
        }
        let chain = [];
        if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") {
            try { chain = WorkspaceModels.resolveModelChain(role.mode || "coding", "", "auto"); } catch (e) {}
        }
        if (!chain || !chain.length) chain = [{ provider: "Gemini", modelId: "" }];
        const primary = chain[0];

        const metaCore = (window.WorkspaceMetaSkills && typeof WorkspaceMetaSkills.buildCorePrompt === "function")
            ? WorkspaceMetaSkills.buildCorePrompt() : "";

        let _projKnowledgeDR = "";
        try {
            const _pDR = await WorkspaceDB.getProject(projectId).catch(() => null);
            if (_pDR && _pDR.knowledge) {
                _projKnowledgeDR = String(_pDR.knowledge).trim();
                if (_projKnowledgeDR.length > 30000) _projKnowledgeDR = _projKnowledgeDR.slice(0, 30000) + "\n... (dipotong)";
            }
        } catch (e) {}

        const fullFileNote = isFullFile
            ? "Kamu SUDAH menerima FILE PENUH (atau potongan aman 60k jika file sangat besar). Berikan VERDICT final. JANGAN keluarkan [REQUEST_READ] lagi."
            : "Kamu menerima SNIPPET PARSIAL atau potongan file. Jika perlu file penuh untuk memastikan sintaks, penutupan fungsi, atau call-site, keluarkan tepat SATU blok di akhir jawaban: [REQUEST_READ]{\"files\":[\"" + String(file.path || "") + "\"],\"symbols\":[]}[/REQUEST_READ] . Sistem akan mengirim ulang file penuh. Jika snippet sudah cukup, jangan keluarkan blok itu.";

        const systemPrompt = [
            role.prompt,
            "Jawab dalam Bahasa Indonesia. Format WAJIB:",
            "VERDICT: PASS | WARN | FAIL | ERROR",
            "ALASAN: (maks 3 kalimat)",
            "DETAIL: (opsional, bullet kalau perlu)",
            metaCore ? "\n## Aturan Kualitas (WAJIB)\n" + metaCore : "",
            "ATURAN BUKTI: Klaim hanya berdasarkan konten file dan patch yang diberikan. Jika konteks tidak cukup, tulis VERDICT: WARN dan sebut kekurangannya.",
            "ATURAN DIFF PARSIAL (WAJIB): Blok FIND dan REPLACE di bagian 'Patch yang akan diterapkan' adalah POTONGAN DIFF (hanya baris yang berubah), BUKAN fungsi atau file utuh. Jika REPLACE hanya berisi header function + beberapa baris (mis. 'async function X(...) {' lalu 'var y = ...'), itu adalah SISIPAN ke dalam fungsi yang sudah ada. JANGAN laporkan 'kurung kurawal tidak ditutup', 'syntax error', 'fungsi tidak selesai', atau 'if tanpa penutup' berdasarkan isi REPLACE saja. Penilaian sintaks harus mempertimbangkan konten file ASLI + hasil penggabungan FIND→REPLACE. Jika snippet file juga dipotong sehingga bagian penutup fungsi tidak terlihat, tulis VERDICT: WARN (bukan FAIL) dan sebutkan 'snippet terpotong, perlu file penuh'.",
            fullFileNote,
            "PENTING: Daftar 'Simbol di file ini' (jika ada) adalah semua fungsi/variabel/class yang ADA di file — termasuk bagian yang dipotong dari snippet. JANGAN laporkan 'X tidak terdefinisi' jika X ada di daftar tersebut.",
            "ATURAN COLLISION: Jika 'Project Collision Index' tersedia di konteks, gunakan untuk mendeteksi tabrakan CSS selector / HTML ID / function name. Jika patch (FIND→REPLACE) menambah duplikat baru atau mengubah duplikat -> laporkan WARN (menambah) atau PASS (menghilangkan). JANGAN mengarang duplikat yang tidak ada di index.",
            _projKnowledgeDR ? "\n## PROJECT KNOWLEDGE (acuan utama — JANGAN laporkan sebagai bug jika perilaku kode SESUAI aturan bisnis di bawah ini; jika klaim temuan bertentangan, turunkan ke WARN atau sebut 'sesuai knowledge')\n" + _projKnowledgeDR : ""
        ].filter(Boolean).join("\n");

        const userPrompt = [
            `File: ${file.path}`,
            `Bahasa: ${file.language || "text"}`,
            "",
            isFullFile ? "## Konten FILE PENUH" : "## Konten file (snippet)",
            fileSnippet,
            "",
            "## Patch yang akan diterapkan",
            blocksText,
            "",
            "Lakukan analisis sesuai peranmu. Jawab dengan VERDICT / ALASAN / DETAIL."
        ].join("\n");

        const payload = {
            action: "chat",
            provider: primary.provider,
            modelId: primary.modelId || "",
            modelCandidates: chain.map(m => ({ provider: m.provider, modelId: m.modelId || "" })),
            systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
            projectId: projectId || null
        };

        const data = await ChatAdvanced.requestWithFallback(payload);
        const rawReply = String(data.reply || "").trim();
        const normReply = rawReply.replace(/\*+/g, "").replace(/`+/g, "");
        const m = normReply.match(/VERDICT\s*[:\-–—]\s*[\[\]\(\)\{\}]*\s*(PASS|WARN|FAIL|ERROR|UNKNOWN)\b/i);
        const verdict = m ? m[1].toUpperCase() : "UNKNOWN";

        let readReq = null;
        if (!isFullFile) {
            const rrm = rawReply.match(/\[REQUEST_READ\]([\s\S]*?)\[\/REQUEST_READ\]/i);
            if (rrm) {
                try {
                    const parsed = JSON.parse(String(rrm[1]).trim());
                    if (parsed && (Array.isArray(parsed.files) || Array.isArray(parsed.symbols))) {
                        readReq = {
                            files: Array.isArray(parsed.files) ? parsed.files.map(String).filter(Boolean).slice(0, 5) : [],
                            symbols: Array.isArray(parsed.symbols)
                                ? parsed.symbols.filter(s => s && s.file && s.name).map(s => ({ file: String(s.file), name: String(s.name) })).slice(0, 10)
                                : []
                        };
                    }
                } catch (e) {}
            }
        }
        const hasReadRequest = !!(readReq && (readReq.files.length || readReq.symbols.length));
        const summary = hasReadRequest
            ? rawReply.replace(/\[REQUEST_READ\][\s\S]*?\[\/REQUEST_READ\]/gi, "").trim()
            : rawReply;
        return { verdict, summary: summary || rawReply, needsFullFile: hasReadRequest, readRequest: readReq };
    }

    function _copyTextOrModal(text, title) {
        const done = () => { if (typeof uiToast === "function") uiToast("Disalin (" + text.length + " char).", "success", 2200); };
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(done).catch(() => _showCopyTextModal(text, title));
                return;
            }
        } catch (e) {}
        _showCopyTextModal(text, title);
    }
    function _showCopyTextModal(text, title) {
        const old = document.getElementById("drCopyFallback");
        if (old) old.remove();
        const wrap = document.createElement("div");
        wrap.id = "drCopyFallback";
        wrap.className = "ui-modal-backdrop open";
        wrap.style.zIndex = "2147483001";
        wrap.innerHTML = `<div class="ui-modal" role="dialog" aria-modal="true" style="max-width:720px;max-height:90vh;overflow:auto;">
            <h3 class="ui-modal-title">${_esc(title || "Salin Teks")}</h3>
            <p class="muted-text">Tekan tombol Salin, atau tekan lama di kotak teks → Select All → Copy.</p>
            <textarea id="drCopyFallbackTa" class="text-input textarea code-textarea" rows="14" readonly></textarea>
            <div class="ui-modal-actions">
                <button type="button" class="primary-btn" id="drCopyFallbackCopy">Salin</button>
                <button type="button" class="secondary-btn" id="drCopyFallbackClose">Tutup</button>
            </div>
        </div>`;
        document.body.appendChild(wrap);
        const ta = wrap.querySelector("#drCopyFallbackTa");
        ta.value = text;
        setTimeout(() => { try { ta.focus(); ta.select(); } catch (e) {} }, 50);
        wrap.querySelector("#drCopyFallbackClose").addEventListener("click", () => wrap.remove());
        wrap.addEventListener("click", e => { if (e.target === wrap) wrap.remove(); });
        wrap.querySelector("#drCopyFallbackCopy").addEventListener("click", () => {
            try { ta.select(); document.execCommand("copy"); if (typeof uiToast === "function") uiToast("Disalin.", "success", 1800); } catch (e) {}
        });
    }

    function _downloadTextFile(text, filename) {
        try {
            var blob = new Blob([String(text || "")], { type: "text/markdown;charset=utf-8" });
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = filename || ("deep-review-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".md");
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        } catch (e) {
            if (typeof uiToast === "function") uiToast("Gagal download: " + e.message, "error", 2400);
        }
    }

    function _openDeepReviewHistoryModal(onLoad) {
        const HIST_KEY = "aiworkspace_deep_review_history_v1";
        let hist = [];
        try { hist = JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); } catch (e) {}
        if (!Array.isArray(hist)) hist = [];
        const old = document.getElementById("drHistoryBackdrop");
        if (old) old.remove();
        const bd = document.createElement("div");
        bd.id = "drHistoryBackdrop";
        bd.className = "ui-modal-backdrop";
        bd.style.zIndex = "2147483641";
        const rows = hist.length ? hist.map((h, i) => {
            const c = h.counts || {};
            const when = new Date(h.at || 0).toLocaleString();
            const files = Array.from(new Set((h.findings || []).map(f => f.file).filter(Boolean)));
            return `<div class="project-card" style="margin-bottom:8px;border-left:3px solid ${(c.FAIL || c.ERROR) ? '#f85149' : (c.WARN ? '#e3b341' : '#3fb950')};">
                <div class="project-card-header">
                    <h3 style="margin:0;font-size:14px;">${_esc(when)}</h3>
                    <span class="badge">${(h.findings || []).length} temuan · ${files.length} file</span>
                </div>
                <p class="muted-text" style="margin:4px 0;font-size:12px;">
                    ${c.PASS ? `<span style="color:#3fb950;">✓ ${c.PASS} PASS</span>` : ""}
                    ${c.WARN ? ` · <span style="color:#e3b341;">⚠ ${c.WARN} WARN</span>` : ""}
                    ${(c.FAIL || c.ERROR) ? ` · <span style="color:#f85149;">✗ ${(c.FAIL || 0) + (c.ERROR || 0)} FAIL/ERROR</span>` : ""}
                </p>
                <p class="muted-text" style="margin:4px 0;font-size:11px;">${_esc(files.slice(0, 4).join(", ") || "-")}${files.length > 4 ? "…" : ""}</p>
                <div class="button-row" style="margin-top:6px;">
                    <button type="button" class="primary-btn" data-dr-h-load="${i}" style="font-size:12px;padding:4px 10px;">📖 Buka</button>
                    <button type="button" class="secondary-btn" data-dr-h-del="${i}" style="font-size:12px;padding:4px 10px;">🗑 Hapus</button>
                </div>
            </div>`;
        }).join("") : '<p class="muted-text">Belum ada riwayat Deep Review.</p>';
        bd.innerHTML = `<div class="ui-modal" role="dialog" aria-modal="true" style="max-width:720px;max-height:92vh;overflow-y:auto;box-sizing:border-box;">
            <h3 class="ui-modal-title">📜 Riwayat Deep Review</h3>
            <div style="margin-top:8px;">${rows}</div>
            <div class="ui-modal-actions">
                <button type="button" class="secondary-btn" id="drHistClearAll">🗑 Kosongkan Semua</button>
                <button type="button" class="secondary-btn" id="drHistClose">Tutup</button>
            </div>
        </div>`;
        document.body.appendChild(bd);
        requestAnimationFrame(() => bd.classList.add("open"));
        const close = () => { bd.classList.remove("open"); setTimeout(() => bd.remove(), 180); };
        bd.addEventListener("click", e => { if (e.target === bd) close(); });
        bd.querySelector("#drHistClose").addEventListener("click", close);
        bd.querySelector("#drHistClearAll").addEventListener("click", async () => {
            if (typeof uiConfirm === "function") {
                const ok = await uiConfirm("Kosongkan semua riwayat Deep Review?", "Kosongkan Riwayat");
                if (!ok) return;
            }
            try { localStorage.removeItem(HIST_KEY); } catch (e) {}
            close();
            _openDeepReviewHistoryModal(onLoad);
        });
        bd.querySelectorAll("[data-dr-h-load]").forEach(btn => {
            btn.addEventListener("click", () => {
                const h = hist[Number(btn.getAttribute("data-dr-h-load"))];
                if (!h) return;
                close();
                if (typeof onLoad === "function") onLoad(h);
            });
        });
        bd.querySelectorAll("[data-dr-h-del]").forEach(btn => {
            btn.addEventListener("click", () => {
                const idx = Number(btn.getAttribute("data-dr-h-del"));
                hist.splice(idx, 1);
                try { localStorage.setItem(HIST_KEY, JSON.stringify(hist)); } catch (e) {}
                close();
                _openDeepReviewHistoryModal(onLoad);
            });
        });
    }

    async function _askVerifierOneModel(modelInfo, systemPrompt, userPrompt, projectId) {
        try {
            const payload = {
                action: "chat",
                provider: modelInfo.provider,
                modelId: modelInfo.modelId || "",
                systemPrompt,
                messages: [{ role: "user", content: userPrompt }],
                projectId: projectId || null
            };
            const data = await ChatAdvanced.requestWithFallback(payload);
            const reply = String(data.reply || "").trim();
            const m = reply.match(/\[[\s\S]*\]/);
            if (!m) return null;
            return JSON.parse(m[0]);
        } catch (e) { return null; }
    }

    function _voteVerifierLabels(voteLists, count) {
        const out = [];
        for (let i = 0; i < count; i++) {
            const votes = [];
            voteLists.forEach(list => {
                if (Array.isArray(list)) {
                    const item = list.find(x => (Number(x.index) || 0) === i + 1) || list[i];
                    if (item && item.label) {
                        const raw = String(item.label).toUpperCase().replace(/[^A-Z_]/g, "");
                        const lbl = (raw === "VALID" || raw === "FALSE_POSITIVE" || raw === "UNCERTAIN") ? raw : "UNCERTAIN";
                        votes.push({ label: lbl, reason: String(item.reason || "") });
                    }
                }
            });
            if (!votes.length) { out.push({ label: "UNCERTAIN", reason: "Semua model gagal merespons." }); continue; }
            const tally = {};
            votes.forEach(v => { tally[v.label] = (tally[v.label] || 0) + 1; });
            const top = Object.keys(tally).sort((a, b) => tally[b] - tally[a]);
            const winner = top[0];
            if (votes.length >= 2 && tally[winner] >= 2) {
                out.push({ label: winner, reason: votes.find(v => v.label === winner).reason, votes: tally });
            } else if (votes.length === 1) {
                out.push({ label: winner, reason: votes[0].reason, votes: tally });
            } else {
                out.push({ label: "UNCERTAIN", reason: "Suara terpecah: " + Object.keys(tally).map(k => k + "=" + tally[k]).join(", "), votes: tally });
            }
        }
        return out;
    }

    function _runFullFileVerification(backdrop, findings, projectId) {
        const problemFindings = findings.filter(f => ["FAIL", "ERROR", "WARN", "UNKNOWN"].includes(f.verdict));
        if (!problemFindings.length) {
            if (typeof uiToast === "function") uiToast("Tidak ada temuan WARN/FAIL/ERROR/UNKNOWN untuk diverifikasi.", "info", 2400);
            return;
        }
        const filesSet = new Set();
        problemFindings.forEach(f => { if (f.file) filesSet.add(f.file); });
        const fileList = Array.from(filesSet);

        const old = document.getElementById("verifyConfirmBackdrop");
        if (old) old.remove();
        const bd = document.createElement("div");
        bd.id = "verifyConfirmBackdrop";
        bd.className = "ui-modal-backdrop";
        bd.style.zIndex = "2147483642";
        bd.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:560px;">
                <h3 class="ui-modal-title">🔎 Verifikasi Temuan (File Penuh + 3 AI Voting)</h3>
                <div class="ui-modal-message">
                    Ditemukan <strong>${problemFindings.length}</strong> temuan berstatus WARN / FAIL / ERROR / UNKNOWN dari <strong>${fileList.length}</strong> file.<br><br>
                    Verifikasi akan membaca <strong>file penuh</strong> dari IndexedDB (kondisi ASLI sebelum patch) dan meminta <strong>3 AI (Gemini + Groq + OpenRouter)</strong> voting memeriksa ulang setiap temuan terhadap file penuh + patch FIND/REPLACE usulan.<br><br>
                    <strong>Verdict asli TIDAK diubah</strong> — hanya ditambah label:<br>
                    <ul style="margin:6px 0 6px 18px;">
                        <li><strong style="color:#f85149;">VALID</strong> — temuan benar (ada bukti di file + patch usulan)</li>
                        <li><strong style="color:#3fb950;">FALSE_POSITIVE</strong> — temuan salah (salah baca diff / klaim tanpa bukti)</li>
                        <li><strong style="color:#e3b341;">UNCERTAIN</strong> — suara voting terpecah / butuh konteks</li>
                    </ul>
                    <strong>File yang akan diperiksa:</strong>
                    <div style="max-height:140px;overflow-y:auto;margin-top:6px;padding:8px;background:#0f1320;border:1px solid #2a3145;border-radius:8px;font-family:monospace;font-size:12px;">
                        ${fileList.map(p => "• " + _esc(p)).join("<br>")}
                    </div>
                </div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" data-verify-cancel>Nanti Saja</button>
                    <button type="button" class="primary-btn" data-verify-ok>Verifikasi Sekarang</button>
                </div>
            </div>`;
        document.body.appendChild(bd);
        requestAnimationFrame(() => bd.classList.add("open"));
        const close = () => { bd.classList.remove("open"); setTimeout(() => bd.remove(), 180); };
        bd.addEventListener("click", e => { if (e.target === bd) close(); });
        bd.querySelector("[data-verify-cancel]").addEventListener("click", close);
        bd.querySelector("[data-verify-ok]").addEventListener("click", () => {
            close();
            _executeFullFileVerification(backdrop, findings, problemFindings, fileList, projectId);
        });
    }

    async function _executeFullFileVerification(backdrop, findings, problemFindings, fileList, projectId) {
        const statusEl = backdrop ? backdrop.querySelector("#patchDeepReviewStatus") : null;
        const resultsEl = backdrop ? backdrop.querySelector("#patchDeepReviewResults") : null;
        if (statusEl) { statusEl.style.display = ""; statusEl.textContent = "🔎 Memverifikasi temuan dengan file penuh (3 AI voting)..."; }
        if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
            if (typeof uiToast === "function") uiToast("ChatAdvanced tidak tersedia untuk verifikasi.", "error", 2600);
            return;
        }

        const byFile = new Map();
        problemFindings.forEach(f => {
            if (!byFile.has(f.file)) byFile.set(f.file, []);
            byFile.get(f.file).push(f);
        });

        let checked = 0;
        for (const [filePath, fileFindings] of byFile.entries()) {
            checked++;
            if (statusEl) statusEl.textContent = `🔎 Verifikasi ${checked}/${byFile.size}: ${filePath}...`;
            if (typeof uiToast === "function") uiToast(`🔎 Verifikasi ${checked}/${byFile.size}: ${filePath}`, "info", 1800);

            let fullContent = "";
            try {
                const allFiles = await WorkspaceDB.getFilesByProject(projectId);
                let target = null;
                const _skm = String(filePath).match(/^(gh:[^/]+\/[^/]+|as:[^/]+|manual)\/(.+)$/);
                if (_skm) {
                    target = allFiles.find(f => (f.sourceKey || "legacy") === _skm[1] && f.path === _skm[2]) || null;
                }
                if (!target) {
                    target = allFiles.find(f => String(f.path || "") === filePath) ||
                        allFiles.find(f => String(f.path || "").split("/").pop() === String(filePath).split("/").pop());
                }
                fullContent = target ? String(target.content || "") : "";
            } catch (e) { fullContent = ""; }

            if (!fullContent) {
                fileFindings.forEach(f => { f.verify = { label: "UNCERTAIN", reason: "File tidak ditemukan di IndexedDB.", at: Date.now() }; });
                continue;
            }

            const findingsText = fileFindings.map((f, i) => {
                const blocks = Array.isArray(f.blocks) ? f.blocks : [];
                const blocksText = blocks.map((b, bi) => {
                    const find = b && b.block ? b.block.find : (b.find || "");
                    const repl = b && b.block ? b.block.replace : (b.replace || "");
                    return `### Blok #${bi + 1}\n--- FIND ---\n${String(find).slice(0, 800)}\n--- REPLACE ---\n${String(repl).slice(0, 800)}`;
                }).join("\n\n");
                return `[#${i + 1}] Role: ${f.role} | Verdict: ${f.verdict}\nSummary:\n${String(f.summary || "").slice(0, 1500)}${blocksText ? "\n\n## Patch FIND/REPLACE yang diusulkan (BELUM diterapkan):\n" + blocksText : ""}`;
            }).join("\n\n---\n\n");

            let _projKnowledge = "";
            try {
                const _pkProj = await WorkspaceDB.getProject(projectId).catch(() => null);
                if (_pkProj && _pkProj.knowledge) {
                    _projKnowledge = String(_pkProj.knowledge).trim();
                    if (_projKnowledge.length > 30000) _projKnowledge = _projKnowledge.slice(0, 30000) + "\n... (dipotong)";
                }
            } catch (e) {}
            const systemPrompt = [
                "Kamu Diff Verifier. Tugasmu memeriksa ulang temuan Deep Review terhadap KODE FILE PENUH yang disediakan.",
                "",
                "Untuk setiap temuan, tentukan label:",
                "  VALID = temuan benar dan ada bukti nyata di file + patch usulan.",
                "  FALSE_POSITIVE = temuan salah — klaim tanpa bukti, salah baca diff, atau kode sebenarnya sudah benar.",
                "  UNCERTAIN = butuh konteks tambahan (mis. interaksi antar-file atau runtime), jangan asal VALID.",
                "",
                "ATURAN:",
                "- BACA SELURUH FIND dan REPLACE sampai baris TERAKHIR sebelum menyimpulkan. Jangan hanya membaca baris pembuka.",
                "- Jika REPLACE lebih panjang dari FIND dan berisi FIND yang sama (utuh, tidak diubah) ditambah kode baru di atas/bawahnya → itu SISIPAN (INSERT), BUKAN penggantian. Fungsi lama masih ada.",
                "- Klaim 'X diganti Y' atau 'breaking change' atau 'call-site rusak' WAJIB menyebut bukti dari REPLACE bahwa X benar-benar sudah tidak ada. Kalau tidak bisa, tulis label UNCERTAIN dan sebut 'butuh verifikasi file penuh'.",
                "- File yang diberikan adalah FILE ASLI (SEBELUM patch diterapkan). Patch FIND/REPLACE di bawah adalah USULAN yang belum masuk ke file.",
                "- Nilai apakah klaim role benar berdasarkan file ASLI + usulan patch. Jika klaim soal 'REPLACE bikin X' → cek REPLACE-nya sampai selesai.",
                "- Verdict asli TIDAK diubah. Hanya beri label tambahan.",
                "- Klaim VALID WAJIB merujuk nama fungsi/baris yang benar-benar ada di file atau isi REPLACE.",
                "- Jika ragu, pakai UNCERTAIN.",
                "- Jangan berasumsi isi file yang tidak ada di konteks.",
                _projKnowledge ? "\n## PROJECT KNOWLEDGE (acuan utama — perilaku kode yang SESUAI aturan bisnis di bawah ini BUKAN bug)\n" + _projKnowledge + "\nJika klaim temuan bertentangan dengan knowledge (mis. 'kolom X tidak boleh diubah = sengaja'), label FALSE_POSITIVE." : "",
                "",
                "Balas HANYA dengan JSON array, format PERSIS:",
                '[{"index":1,"label":"VALID|FALSE_POSITIVE|UNCERTAIN","reason":"alasan singkat 1-2 kalimat"}]'
            ].join("\n");

            const userPrompt = [
                `File: ${filePath}`,
                `Total temuan yang diverifikasi: ${fileFindings.length}`,
                "",
                "## FILE PENUH (kondisi ASLI sebelum patch — acuan utama):",
                "```",
                fullContent.slice(0, 60000),
                "```",
                "",
                "## TEMUAN YANG DICURIGAI FALSE POSITIVE (dengan patch usulan):",
                findingsText,
                "",
                "Balas JSON array sesuai format. Jangan ada teks lain di luar JSON."
            ].join("\n");

            try {
                const VOTER_PROVIDERS = ["Gemini", "Groq", "OpenRouter"];
                const voteLists = await Promise.all(VOTER_PROVIDERS.map(prov => _askVerifierOneModel(
                    { provider: prov, modelId: "" }, systemPrompt, userPrompt, projectId
                )));
                const successVotes = voteLists.filter(v => Array.isArray(v)).length;
                if (statusEl) statusEl.textContent = `🔎 Verifikasi ${checked}/${byFile.size}: ${filePath}... (${successVotes}/3 model merespons)`;
                const voted = _voteVerifierLabels(voteLists, fileFindings.length);
                voted.forEach((v, idx) => {
                    if (idx < fileFindings.length) {
                        fileFindings[idx].verify = {
                            label: v.label,
                            reason: String(v.reason || "").slice(0, 400),
                            votes: v.votes || null,
                            at: Date.now()
                        };
                    }
                });
            } catch (e) {
                fileFindings.forEach(f => { f.verify = { label: "UNCERTAIN", reason: "Verifikasi gagal: " + (e && e.message ? e.message : String(e)), at: Date.now() }; });
            }
        }

        const validCount = problemFindings.filter(f => f.verify && f.verify.label === "VALID").length;
        const fpCount = problemFindings.filter(f => f.verify && f.verify.label === "FALSE_POSITIVE").length;
        const uncCount = problemFindings.filter(f => f.verify && f.verify.label === "UNCERTAIN").length;
        if (statusEl) statusEl.textContent = `✓ Verifikasi selesai: ${validCount} VALID, ${fpCount} FALSE_POSITIVE, ${uncCount} UNCERTAIN.`;
        if (resultsEl) _renderDeepReviewResults(resultsEl, findings);
        if (typeof uiToast === "function") uiToast(`✓ Verifikasi: ${validCount} VALID · ${fpCount} FALSE_POSITIVE · ${uncCount} UNCERTAIN`, "success", 4200);
    }

    function _renderDeepReviewResults(listEl, findings) {
        if (!findings.length) {
            listEl.innerHTML = `<p class="muted-text">Tidak ada temuan.</p>`;
            return;
        }
        const counts = { PASS: 0, WARN: 0, FAIL: 0, ERROR: 0, UNKNOWN: 0 };
        findings.forEach(f => { counts[f.verdict] = (counts[f.verdict] || 0) + 1; });
        const summaryHtml = `<div class="info-banner" style="background:rgba(56,139,253,0.15);margin-bottom:8px;">
            <strong>Ringkasan Deep Review:</strong>
            ${counts.PASS ? `<span style="color:#3fb950;">✓ ${counts.PASS} PASS</span>` : ""}
            ${counts.WARN ? ` · <span style="color:#e3b341;">⚠ ${counts.WARN} WARN</span>` : ""}
            ${counts.FAIL ? ` · <span style="color:#f85149;">✗ ${counts.FAIL} FAIL</span>` : ""}
            ${counts.ERROR ? ` · <span style="color:#f85149;">! ${counts.ERROR} ERROR</span>` : ""}
            ${counts.UNKNOWN ? ` · <span style="color:#8b949e;">? ${counts.UNKNOWN} UNKNOWN</span>` : ""}
        </div>`;

        const buildFollowupMessage = (subset, opts = {}) => {
            const includeBlocks = opts.includeBlocks !== false;
            const lines = [];
            lines.push(opts.header || "# [Deep Review Patch] Bantu cek temuan");
            lines.push("");
            lines.push("Mohon analisis temuan Deep Review berikut: mana yang benar-benar perlu diperbaiki, dampaknya, dan usulkan patch koreksi (FILE / FIND / REPLACE) bila perlu.");
            lines.push("");
            const byFile = new Map();
            subset.forEach(f => {
                if (!byFile.has(f.file)) byFile.set(f.file, { findings: [], blocks: [], seen: new Set() });
                const entry = byFile.get(f.file);
                entry.findings.push(f);
                if (includeBlocks && Array.isArray(f.blocks)) {
                    f.blocks.forEach(b => {
                        const find = b && b.block ? b.block.find : "";
                        const repl = b && b.block ? b.block.replace : "";
                        const key = find + "\u0000" + repl;
                        if (!entry.seen.has(key)) { entry.seen.add(key); entry.blocks.push(b); }
                    });
                }
            });
            let fi = 0;
            for (const [file, entry] of byFile.entries()) {
                fi++;
                const verdicts = {};
                entry.findings.forEach(f => { verdicts[f.verdict] = (verdicts[f.verdict] || 0) + 1; });
                lines.push("## " + fi + ". " + file + " (" + Object.keys(verdicts).map(k => k + "×" + verdicts[k]).join(", ") + ")");
                if (includeBlocks && entry.blocks.length) {
                    entry.blocks.forEach((b, bi) => {
                        const occCount = Array.isArray(b.occurrences) ? b.occurrences.length : (Number(b.occurrences) || 0);
                        lines.push("");
                        lines.push("### Blok #" + (bi + 1) + " (" + (b.status === "unique" ? "UNIQUE" : "MULTIPLE " + occCount + "×") + ")");
                        lines.push(MARK_FIND);
                        lines.push(b.block ? b.block.find : "");
                        lines.push(MARK_REPLACE);
                        lines.push(b.block ? b.block.replace : "");
                    });
                }
                lines.push("");
                lines.push("### Temuan per Role:");
                entry.findings.forEach(f => {
                    lines.push("- **" + f.role + " [" + f.verdict + "]**");
                    lines.push(String(f.summary || "").replace(/\r?\n/g, "\n  "));
                    lines.push("");
                });
            }
            lines.push("---");
            lines.push("Utamakan WARN/FAIL yang penting. Berikan (1) ringkasan, (2) perbaikan yang disarankan, (3) patch koreksi FILE / FIND / REPLACE bila perlu.");
            return lines.join("\n");
        };

        const sendToChat = (subset, opts) => {
            const text = buildFollowupMessage(subset, opts);
            const modal = document.getElementById("patchModalBackdrop");
            if (modal) { modal.classList.remove("open"); setTimeout(() => modal.remove(), 180); }
            if (typeof prefillChatPrompt === "function") prefillChatPrompt(text);
            else if (typeof uiToast === "function") uiToast("prefillChatPrompt tidak tersedia. Salin manual dari detail.", "error", 3200);
        };

        try {
            const _taEl = document.getElementById("patchTextInput");
            const _patchTextForHash = _taEl ? String(_taEl.value || "").trim() : "";
            const _modalBd = document.getElementById("patchModalBackdrop");
            const _qids = (_modalBd && Array.isArray(_modalBd.__queueIds)) ? _modalBd.__queueIds : [];
            const _sum = _summarizeReviewFindings(findings);
            const _reviewObj = { at: Date.now(), counts: _sum.counts, worst: _sum.worst, findings: (findings || []).map(function(f){ return { file: f.file, role: f.role, roleId: f.roleId, verdict: f.verdict, summary: f.summary, verify: f.verify || null, blocks: (f.blocks || []).map(function(b){ return { status: b.status, occurrences: Array.isArray(b.occurrences) ? b.occurrences.length : (Number(b.occurrences) || 0), block: b && b.block ? { file: b.block.file, find: String(b.block.find || "").slice(0, 800), replace: String(b.block.replace || "").slice(0, 800) } : null }; }) }; }), projectId: (_modalBd && _modalBd.__patchProjectId) || null };
            const _savedHashes = {};
            function _saveHash(h) { if (h && !_savedHashes[h]) { _savedHashes[h] = true; _savePatchReviewForHash(h, _reviewObj); } }
            if (_patchTextForHash) {
                _saveHash(_hashPatch(_patchTextForHash));
                try {
                    var _nblocks = parsePatchText(_patchTextForHash);
                    if (_nblocks && _nblocks.length) {
                        var _ntext = _nblocks.map(function (b) {
                            return "FILE: " + b.file + "\n" + MARK_FIND + "\n" + b.find + "\n" + MARK_REPLACE + "\n" + b.replace;
                        }).join("\n\n");
                        _saveHash(_hashPatch(_ntext));
                    }
                } catch (_ne) {}
            }
            _qids.forEach(function (id) { _saveHash(id); });
            try {
                var _q = getPatchQueue();
                if (Array.isArray(_q) && _q.length && _patchTextForHash) {
                    var _curHashes = {};
                    _curHashes[_hashPatch(_patchTextForHash)] = true;
                    try {
                        var _cb = parsePatchText(_patchTextForHash);
                        if (_cb && _cb.length) {
                            var _cn = _cb.map(function (b) {
                                return "FILE: " + b.file + "\n" + MARK_FIND + "\n" + b.find + "\n" + MARK_REPLACE + "\n" + b.replace;
                            }).join("\n\n");
                            _curHashes[_hashPatch(_cn)] = true;
                        }
                    } catch (_ce) {}
                    _q.forEach(function (it) {
                        if (!it || !it.id || _savedHashes[it.id]) return;
                        if (_curHashes[it.id]) _saveHash(it.id);
                    });
                }
            } catch (_qe) {}
        } catch (_e) {}

        const passFindings = findings.filter(f => f.verdict === "PASS");
        const warnFindings = findings.filter(f => f.verdict === "WARN");
        const failFindings = findings.filter(f => f.verdict === "FAIL" || f.verdict === "ERROR");
        const unknownFindings = findings.filter(f => !["PASS", "WARN", "FAIL", "ERROR"].includes(f.verdict));
        const nonPassFindings = findings.filter(f => f.verdict !== "PASS");
        const warnFailFindings = nonPassFindings;
        let globalBtnHtml = `<div class="button-row" style="margin-bottom:8px;flex-wrap:wrap;gap:6px;">`;
        if (findings.length) {
            globalBtnHtml += `<button type="button" class="primary-btn" data-dr-send-all="1">💬 Kirim Semua ke Chat (${findings.length})</button>`;
        }
        if (failFindings.length) {
            globalBtnHtml += `<button type="button" class="primary-btn" data-dr-send-fail="1">💬 Kirim FAIL ke Chat (${failFindings.length})</button>`;
        }
        if (warnFindings.length || unknownFindings.length) {
            const _warnUnk = warnFindings.length + unknownFindings.length;
            const _warnLabel = unknownFindings.length ? "WARN+UNKNOWN" : "WARN";
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-send-warn="1">💬 Kirim ${_warnLabel} ke Chat (${_warnUnk})</button>`;
        }
        if (warnFindings.length) {
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-copy-warn="1">📋 Copy WARN (${warnFindings.length})</button>`;
        }
        if (unknownFindings.length) {
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-copy-unknown="1">📋 Copy UNKNOWN (${unknownFindings.length})</button>`;
        }
        if (failFindings.length) {
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-copy-fail="1">📋 Copy FAIL (${failFindings.length})</button>`;
        }
        if (passFindings.length) {
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-copy-pass="1">📋 Copy PASS (${passFindings.length})</button>`;
        }
        if (warnFindings.length) {
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-dl-warn="1">⬇ Download WARN (${warnFindings.length})</button>`;
        }
        if (failFindings.length) {
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-dl-fail="1">⬇ Download FAIL (${failFindings.length})</button>`;
        }
        if (warnFailFindings.length) {
            globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-dl-both="1">⬇ Download WARN+FAIL+UNKNOWN (${warnFailFindings.length})</button>`;
        }
        if (failFindings.length || warnFindings.length || unknownFindings.length) {
            const _verifyCount = failFindings.length + warnFindings.length + unknownFindings.length;
            globalBtnHtml += `<button type="button" class="primary-btn" data-dr-verify="1" style="background:#2f6f57;border-color:#3fb950;" title="Baca file penuh & 3 AI voting verifikasi apakah temuan ini false positive">🔎 Verifikasi dengan File Penuh (${_verifyCount})</button>`;
        }
        globalBtnHtml += `<button type="button" class="secondary-btn" data-dr-history="1" title="Lihat semua riwayat Deep Review (max 20)">📜 Riwayat Deep Review</button>`;
        globalBtnHtml += `</div>`;

        const itemsHtml = findings.map((f, i) => {
            const color = f.verdict === "PASS" ? "#3fb950" : f.verdict === "WARN" ? "#e3b341" : "#f85149";
            const isProblem = f.verdict === "FAIL" || f.verdict === "ERROR";
            const verifyHtml = (() => {
                if (!f.verify || !f.verify.label) return "";
                const vl = String(f.verify.label).toUpperCase();
                const vColor = vl === "VALID" ? "#f85149" : (vl === "FALSE_POSITIVE" ? "#3fb950" : "#e3b341");
                const vLabel = vl === "VALID" ? "✓ VALID — dikonfirmasi AI masih relevan"
                    : (vl === "FALSE_POSITIVE" ? "✗ FALSE POSITIVE — dikonfirmasi AI"
                    : "⚠ UNCERTAIN — butuh konteks tambahan");
                let votesStr = "";
                if (f.verify.votes && typeof f.verify.votes === "object") {
                    const parts = Object.keys(f.verify.votes).map(k => k + "=" + f.verify.votes[k]);
                    if (parts.length) votesStr = ` <span class="muted-text" style="font-size:10.5px;">(voting: ${_esc(parts.join(", "))})</span>`;
                }
                return `<div style="margin-top:6px;padding:6px 10px;border-left:3px solid ${vColor};background:${vColor}18;border-radius:6px;font-size:12px;">
                    <strong style="color:${vColor};">${vLabel}</strong>${votesStr}
                    <div class="muted-text" style="margin-top:3px;font-size:11px;">${_esc(f.verify.reason || "")}</div>
                </div>`;
            })();
            const btnRow = `<div class="button-row" style="margin-top:6px;flex-wrap:wrap;gap:6px;">` +
                `<button type="button" class="secondary-btn" data-dr-copy-one="${i}" style="font-size:12px;padding:4px 8px;">📋 Copy</button>` +
                (isProblem ? `<button type="button" class="secondary-btn" data-dr-send-one="${i}" style="font-size:12px;padding:4px 8px;">💬 Kirim ini ke Chat</button>` : "") +
                `</div>`;
            return `
                <div class="project-card" style="margin-bottom:6px;border-left:3px solid ${color};">
                    <div class="project-card-header">
                        <h3 style="margin:0;font-size:14px;">${_esc(f.role)} · ${_esc(f.file)}</h3>
                        <span class="badge" style="background:${color}22;color:${color};">${_esc(f.verdict)}</span>
                    </div>
                    <details>
                        <summary class="muted-text" style="cursor:pointer;">Lihat detail</summary>
                        <pre class="file-preview" style="margin-top:6px;white-space:pre-wrap;">${_esc(f.summary)}</pre>
                    </details>
                    ${verifyHtml}
                    ${btnRow}
                </div>
            `;
        }).join("");

        listEl.innerHTML = summaryHtml + globalBtnHtml + itemsHtml;

        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
        listEl.querySelectorAll("[data-dr-copy-one]").forEach(btn => btn.addEventListener("click", () => {
            const f = findings[Number(btn.dataset.drCopyOne)];
            if (f) _copyTextOrModal(buildFollowupMessage([f]), "Copy " + f.role);
        }));
        listEl.querySelectorAll("[data-dr-send-one]").forEach(btn => btn.addEventListener("click", () => {
            const f = findings[Number(btn.dataset.drSendOne)];
            if (f) sendToChat([f]);
        }));
        const bindGlobalCopy = (sel, subset, header, title) => {
            const btn = listEl.querySelector(sel);
            if (btn && subset.length) btn.addEventListener("click", () => _copyTextOrModal(buildFollowupMessage(subset, { header: header }), title));
        };
        const bindGlobalSend = (sel, subset, header) => {
            const btn = listEl.querySelector(sel);
            if (btn && subset.length) btn.addEventListener("click", () => sendToChat(subset, { header: header }));
        };
        bindGlobalCopy("[data-dr-copy-warn]", warnFindings, "# [Deep Review] WARN", "Copy WARN");
        bindGlobalCopy("[data-dr-copy-fail]", failFindings, "# [Deep Review] FAIL/ERROR", "Copy FAIL");
        bindGlobalCopy("[data-dr-copy-pass]", passFindings, "# [Deep Review] PASS", "Copy PASS");
        bindGlobalCopy("[data-dr-copy-unknown]", unknownFindings, "# [Deep Review] UNKNOWN", "Copy UNKNOWN");
        bindGlobalSend("[data-dr-send-all]", findings, "# [Deep Review Patch] Bantu cek semua temuan");
        bindGlobalSend("[data-dr-send-fail]", failFindings, "# [Deep Review Patch] Bantu cek FAIL/ERROR");
        bindGlobalSend("[data-dr-send-warn]", warnFindings.concat(unknownFindings), "# [Deep Review Patch] Bantu cek WARN+UNKNOWN");
        const verifyBtn = listEl.querySelector("[data-dr-verify]");
        if (verifyBtn) {
            verifyBtn.addEventListener("click", () => {
                const _modalBd = document.getElementById("patchModalBackdrop");
                const _pid = (_modalBd && _modalBd.__patchProjectId) ? _modalBd.__patchProjectId : null;
                _runFullFileVerification(_modalBd, findings, _pid);
            });
        }
        const historyBtn = listEl.querySelector("[data-dr-history]");
        if (historyBtn) {
            historyBtn.addEventListener("click", () => {
                _openDeepReviewHistoryModal(function (h) {
                    if (!h || !Array.isArray(h.findings)) return;
                    const _md = document.getElementById("patchModalBackdrop");
                    if (_md) {
                        const _st1 = _md.querySelector("#patchStep1"); if (_st1) _st1.style.display = "none";
                        const _st2 = _md.querySelector("#patchStep2"); if (_st2) _st2.style.display = "";
                    }
                    const _resultsEl = document.getElementById("patchDeepReviewResults");
                    const _statusEl = document.getElementById("patchDeepReviewStatus");
                    if (_statusEl) { _statusEl.style.display = ""; _statusEl.textContent = "📜 Riwayat Deep Review " + new Date(h.at || 0).toLocaleString(); }
                    if (_resultsEl) _renderDeepReviewResults(_resultsEl, h.findings);
                });
            });
        }
        const dlWarn = listEl.querySelector("[data-dr-dl-warn]");
        if (dlWarn) dlWarn.addEventListener("click", () => _downloadTextFile(buildFollowupMessage(warnFindings, { header: "# [Deep Review] WARN" }), "deep-review-warn-" + stamp + ".md"));
        const dlFail = listEl.querySelector("[data-dr-dl-fail]");
        if (dlFail) dlFail.addEventListener("click", () => _downloadTextFile(buildFollowupMessage(failFindings, { header: "# [Deep Review] FAIL/ERROR" }), "deep-review-fail-" + stamp + ".md"));
        const dlBoth = listEl.querySelector("[data-dr-dl-both]");
        if (dlBoth) dlBoth.addEventListener("click", () => _downloadTextFile(buildFollowupMessage(warnFailFindings, { header: "# [Deep Review] WARN+FAIL+UNKNOWN" }), "deep-review-warn-fail-unknown-" + stamp + ".md"));
    }

    function _renderPatchResults(listEl, results) {
        if (!results.length) {
            listEl.innerHTML = `<p class="muted-text">Tidak ada perubahan yang diterapkan.</p>`;
            return;
        }
        listEl.innerHTML = `
            <div class="info-banner" style="background:rgba(63,185,80,0.15);border-color:rgba(63,185,80,0.4);">
                ✓ Patch diterapkan ke ${results.length} file. Versi lama tersimpan di Riwayat Versi untuk rollback.
            </div>
            <ul>
                ${results.map(r => `<li><strong>${_esc(r.file)}</strong> — ${r.replacements} penggantian</li>`).join("")}
            </ul>
        `;
    }

    function _splitBaseName(filePath, partIndex) {
        const p = String(filePath || "file.txt").replace(/\\/g, "/");
        const slash = p.lastIndexOf("/");
        const dir = slash !== -1 ? p.slice(0, slash + 1) : "";
        const base = slash !== -1 ? p.slice(slash + 1) : p;
        const dot = base.lastIndexOf(".");
        const name = dot > 0 ? base.slice(0, dot) : base;
        const ext = dot > 0 ? base.slice(dot) : "";
        return dir + name + "-part" + partIndex + ext;
    }

    function _splitTextContent(content, mode, value) {
        const lines = String(content || "").split(/\r?\n/);
        if (!lines.length) return [];
        if (mode === "kb") {
            const kb = Math.max(1, parseInt(value, 10) || 10);
            const chunks = [];
            let cur = [], curLen = 0;
            lines.forEach(l => {
                const addLen = l.length + 1;
                if (cur.length && (curLen + addLen) > kb * 1024) {
                    chunks.push(cur.join("\n"));
                    cur = []; curLen = 0;
                }
                cur.push(l); curLen += addLen;
            });
            if (cur.length) chunks.push(cur.join("\n"));
            return chunks;
        }
        let chunkSize = 1;
        if (mode === "parts") {
            const n = Math.max(1, Math.min(50, parseInt(value, 10) || 2));
            chunkSize = Math.max(1, Math.ceil(lines.length / n));
        } else {
            chunkSize = Math.max(1, parseInt(value, 10) || 100);
        }
        const chunks = [];
        for (let i = 0; i < lines.length; i += chunkSize) {
            chunks.push(lines.slice(i, i + chunkSize).join("\n"));
        }
        return chunks;
    }

    function _splitJsonContent(content, partsCount) {
        let parsed;
        try { parsed = JSON.parse(content); } catch (e) { return null; }
        const n = Math.max(1, Math.min(50, parseInt(partsCount, 10) || 2));
        let entries;
        let isArray = false;
        if (Array.isArray(parsed)) { entries = parsed; isArray = true; }
        else if (parsed && typeof parsed === "object") entries = Object.entries(parsed);
        else return null;
        if (!entries.length) return null;
        const chunkSize = Math.max(1, Math.ceil(entries.length / n));
        const chunks = [];
        for (let i = 0; i < entries.length; i += chunkSize) {
            chunks.push(entries.slice(i, i + chunkSize));
        }
        return chunks.map((chunk, i) => {
            const data = isArray ? chunk : Object.fromEntries(chunk);
            return JSON.stringify({ _part: i + 1, _total: chunks.length, data }, null, 2);
        });
    }

    async function createSplitFiles(file, projectId, opts) {
        const content = String(file.content || "");
        const mode = opts.mode || "parts";
        const value = opts.value || 2;
        let chunks;
        if (opts.structureJson && /\.json$/i.test(file.path || "") && mode === "parts") {
            chunks = _splitJsonContent(content, value);
        }
        if (!chunks) chunks = _splitTextContent(content, mode, value);
        chunks = (chunks || []).filter(c => String(c).trim() !== "");
        if (!chunks.length) throw new Error("Tidak ada konten untuk dipecah.");
        if (chunks.length > 50) throw new Error("Terlalu banyak part (>50). Perbesar ukuran part.");

        const targetPid = projectId || file.projectId;
        const baseSource = opts.markManual ? "manual" : (file.source || "manual");
        const created = [];
        const now = Date.now();
        for (let i = 0; i < chunks.length; i++) {
            const partPath = _splitBaseName(file.path, i + 1);
            await WorkspaceDB.saveFile({
                id: "file-" + now + "-" + i + "-" + Math.random().toString(36).slice(2, 6),
                projectId: targetPid,
                path: partPath,
                language: file.language || "",
                content: chunks[i],
                source: baseSource,
                role: file.role || "",
                registryKey: opts.markManual ? "" : (file.registryKey || ""),
                createdAt: now,
                updatedAt: now
            });
            created.push(partPath);
        }
        if (opts.removeOriginal && file.id) {
            await WorkspaceDB.removeFile(file.id).catch(() => {});
        }
        try {
            if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(targetPid).catch(() => {});
            if (window.WorkspaceLCA && typeof WorkspaceLCA.scheduleIndexProject === "function") WorkspaceLCA.scheduleIndexProject(targetPid);
        } catch (e) {}
        return created;
    }

    function openSplitFileModal(file, projectId) {
        if (!file) return;
        let backdrop = document.getElementById("splitModalBackdrop");
        if (backdrop) backdrop.remove();
        backdrop = document.createElement("div");
        backdrop.id = "splitModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:560px;">
                <h3 class="ui-modal-title">✂ Pecah File</h3>
                <div class="muted-text" style="margin-bottom:8px;">File: <strong>${_esc(file.path)}</strong> · ${_esc((String(file.content || "").split(/\\r?\\n/).length + " baris"))}</div>
                <div class="form-field">
                    <label>Mode pecah</label>
                    <select id="splitMode" class="text-input">
                        <option value="parts">Jumlah part</option>
                        <option value="lines">Per N baris</option>
                        <option value="kb">Per N KB</option>
                    </select>
                </div>
                <div class="form-field">
                    <label for="splitValue">Nilai (part / baris / KB)</label>
                    <input type="number" id="splitValue" class="text-input" value="4" min="1" max="50">
                </div>
                <div class="form-field checkbox-field">
                    <label><input type="checkbox" id="splitStructureJson" checked> JSON struktur-aware (jika file .json, mode jumlah part)</label>
                </div>
                <div class="form-field checkbox-field">
                    <label><input type="checkbox" id="splitMarkManual" checked> Tandai hasil sebagai Manual (tidak ikut Push)</label>
                </div>
                <div class="form-field checkbox-field">
                    <label><input type="checkbox" id="splitRemoveOriginal"> Hapus file asli setelah dipecah</label>
                </div>
                <div id="splitStatus" class="muted-text"></div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" id="splitCancelBtn">Batal</button>
                    <button type="button" class="primary-btn" id="splitRunBtn">Pecah Sekarang</button>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = () => { backdrop.classList.remove("open"); setTimeout(() => backdrop.remove(), 180); };
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
        backdrop.querySelector("#splitCancelBtn").addEventListener("click", close);
        backdrop.querySelector("#splitRunBtn").addEventListener("click", async () => {
            const btn = backdrop.querySelector("#splitRunBtn");
            const status = backdrop.querySelector("#splitStatus");
            const mode = backdrop.querySelector("#splitMode").value;
            const value = Number(backdrop.querySelector("#splitValue").value) || 2;
            const structureJson = backdrop.querySelector("#splitStructureJson").checked;
            const markManual = backdrop.querySelector("#splitMarkManual").checked;
            const removeOriginal = backdrop.querySelector("#splitRemoveOriginal").checked;
            if (removeOriginal) {
                if (typeof uiConfirm === "function") {
                    const ok = await uiConfirm("Hapus file asli setelah dipecah? Tindakan ini menghapus file asal.", "Konfirmasi Pecah");
                    if (!ok) return;
                }
            }
            btn.disabled = true; btn.textContent = "Memecah...";
            try {
                const created = await createSplitFiles(file, projectId || file.projectId, { mode, value, structureJson, markManual, removeOriginal });
                if (typeof uiToast === "function") uiToast(`${created.length} file dibuat: ${created.slice(0,3).join(", ")}${created.length>3?"…":""}`, "success", 3200);
                close();
                if (typeof rerenderProjectDetail === "function") rerenderProjectDetail().catch(() => {});
            } catch (e) {
                status.textContent = "Gagal: " + (e && e.message ? e.message : String(e));
                btn.disabled = false; btn.textContent = "Pecah Sekarang";
            }
        });
    }

    const PATCH_QUEUE_KEY = "aiworkspace_patch_queue_v1";
    const PATCH_SKIPPED_KEY = "aiworkspace_patch_skipped_v1";

    function _hashPatch(str) {
        let h = 0;
        const s = String(str || "");
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
        return String(h);
    }
    function getPatchQueue() {
        try { const arr = JSON.parse(localStorage.getItem(PATCH_QUEUE_KEY) || "[]"); return Array.isArray(arr) ? arr : []; }
        catch (e) { return []; }
    }
    function savePatchQueue(list) {
        try { localStorage.setItem(PATCH_QUEUE_KEY, JSON.stringify(list || [])); } catch (e) {}
        try { window.dispatchEvent(new CustomEvent("patch-queue-changed")); } catch (e) {}
    }
    function addToPatchQueue(text, label) {
        const t = String(text || "").trim();
        if (!t) return null;
        const id = _hashPatch(t);
        const q = getPatchQueue();
        const existing = q.find(x => x.id === id);
        if (existing) return existing;
        const item = { id, text: t, label: label || "", addedAt: Date.now() };
        q.push(item);
        savePatchQueue(q);
        return item;
    }
    function removeFromPatchQueue(id) {
        const q = getPatchQueue().filter(x => x.id !== id);
        savePatchQueue(q);
        return q;
    }
    function removeFromPatchQueueByText(text) {
        return removeFromPatchQueue(_hashPatch(String(text || "").trim()));
    }
    function updatePatchQueueItem(oldId, newText, newLabel) {
        const t = String(newText || "").trim();
        if (!t) return null;
        const q = getPatchQueue();
        const idx = q.findIndex(x => x.id === oldId);
        if (idx === -1) return null;
        const newId = _hashPatch(t);
        if (newId !== oldId && q.some(x => x.id === newId)) return { conflict: true, id: newId };
        const item = { id: newId, text: t, label: (newLabel != null && String(newLabel).trim()) || q[idx].label || "", addedAt: q[idx].addedAt || Date.now() };
        q[idx] = item;
        savePatchQueue(q);
        return item;
    }
    function clearPatchQueue() { savePatchQueue([]); }
    function isPatchQueued(text) {
        const id = _hashPatch(String(text || "").trim());
        return getPatchQueue().some(x => x.id === id);
    }
    function markPatchQueueError(id, msg) {
        const q = getPatchQueue();
        const idx = q.findIndex(x => x.id === id);
        if (idx === -1) return;
        if (msg) {
            q[idx].lastError = String(msg);
            q[idx].failedAt = Date.now();
        } else {
            delete q[idx].lastError;
            delete q[idx].failedAt;
        }
        savePatchQueue(q);
    }
    function getSkippedPatches() {
        try { const arr = JSON.parse(localStorage.getItem(PATCH_SKIPPED_KEY) || "[]"); return Array.isArray(arr) ? arr : []; }
        catch (e) { return []; }
    }
    function isPatchSkipped(text) {
        return getSkippedPatches().includes(_hashPatch(String(text || "").trim()));
    }
    function setPatchSkipped(text, skip) {
        const id = _hashPatch(String(text || "").trim());
        let s = getSkippedPatches();
        if (skip) { if (!s.includes(id)) s.push(id); }
        else s = s.filter(x => x !== id);
        try { localStorage.setItem(PATCH_SKIPPED_KEY, JSON.stringify(s)); } catch (e) {}
    }

    function _resolveFileByVirtualOrPath(files, fileByPath, rawPath) {
        const pk = _normalizePathLocal(rawPath || "");
        const skMatch = pk.match(/^(gh:[^/]+\/[^/]+|as:[^/]+|manual)\/(.+)$/);
        if (skMatch) {
            const sk = skMatch[1], inner = skMatch[2];
            const f = files.find(function (x) { return (x.sourceKey || "legacy") === sk && _normalizePathLocal(x.path || "") === inner; });
            if (f) return { file: f, ambiguous: false };
            return { file: null, ambiguous: false, reason: "virtual-path not found" };
        }
        if (fileByPath[pk] && fileByPath[pk].length === 1) return { file: fileByPath[pk][0], ambiguous: false };
        if (fileByPath[pk] && fileByPath[pk].length > 1) return { file: null, ambiguous: true, candidates: fileByPath[pk] };
        const base = pk.split("/").pop();
        const matches = files.filter(function (x) {
            const fp = _normalizePathLocal(x.path || "");
            return fp === base || fp.endsWith("/" + base);
        });
        if (matches.length === 1) return { file: matches[0], ambiguous: false };
        if (matches.length > 1) return { file: null, ambiguous: true, candidates: matches };
        return { file: null, ambiguous: false };
    }

    async function _simulateQueueSequence(projectId, items) {
        var files = await WorkspaceDB.getFilesByProject(projectId);
        var fileByPath = {};
        files.forEach(function (f) {
            var k = _normalizePathLocal(f.path || "");
            if (!fileByPath[k]) fileByPath[k] = [];
            fileByPath[k].push(f);
        });
        var virtual = {};
        files.forEach(function (f) { virtual[f.id] = f.content || ""; });
        var sim = { at: Date.now(), projectId: projectId, items: [], virtualBeforeByItem: {}, virtualAfterAll: {} };
        for (var ii = 0; ii < items.length; ii++) {
            var item = items[ii];
            var blocks = parsePatchText(item.text || "");
            var itemSim = { itemId: item.id, label: item.label || "", blocks: [], status: "ready" };
            var before = {};
            blocks.forEach(function (b) {
                var _r = _resolveFileByVirtualOrPath(files, fileByPath, b.file || "");
                var f = _r.file;
                if (f && before[f.id] === undefined) before[f.id] = virtual[f.id];
            });
            sim.virtualBeforeByItem[item.id] = before;
            var allOk = true;
            for (var bi = 0; bi < blocks.length; bi++) {
                var b = blocks[bi];
                var _r2 = _resolveFileByVirtualOrPath(files, fileByPath, b.file || "");
                var f2 = _r2.file;
                if (_r2.ambiguous) { itemSim.blocks.push({ blockIdx: bi, file: b.file, status: "ambiguous", reason: "Path ambigu (" + (_r2.candidates || []).length + " file); pakai virtual path sourceKey/path" }); allOk = false; continue; }
                if (!f2) { itemSim.blocks.push({ blockIdx: bi, file: b.file, status: "no-file", reason: "File tidak ada" }); allOk = false; continue; }
                var cur = virtual[f2.id] || "";
                var occ = _findExactOccurrences(cur, b.find);
                if (occ.length === 0) {
                    var repTrim = String(b.replace || "").trim();
                    var already = repTrim.length >= 16 && cur.indexOf(repTrim) !== -1;
                    itemSim.blocks.push({ blockIdx: bi, file: f2.path, fileId: f2.id, status: already ? "already-applied" : "conflict", reason: already ? "Sudah diterapkan (REPLACE sudah ada di virtual)" : "FIND tidak ditemukan di virtual (diubah item sebelumnya)" });
                    if (!already) allOk = false;
                } else if (occ.length === 1) {
                    itemSim.blocks.push({ blockIdx: bi, file: f2.path, fileId: f2.id, status: "unique", occurrences: occ });
                    virtual[f2.id] = cur.slice(0, occ[0].index) + b.replace + cur.slice(occ[0].index + b.find.length);
                } else {
                    itemSim.blocks.push({ blockIdx: bi, file: f2.path, fileId: f2.id, status: "multiple", occurrences: occ, reason: "FIND muncul >1× di virtual" });
                    allOk = false;
                }
            }
            itemSim.status = allOk ? "ready" : "conflict";
            sim.items.push(itemSim);
        }
        Object.keys(virtual).forEach(function (fid) { sim.virtualAfterAll[fid] = virtual[fid]; });
        return sim;
    }

    function _buildSimulationContextForDeepReview(item, sim) {
        if (!sim || !sim.items) return "";
        var idx = sim.items.findIndex(function (x) { return x.itemId === item.id; });
        if (idx === -1) return "";
        var it = sim.items[idx];
        var lines = [];
        lines.push("## HASIL SIMULASI URUTAN (antrean patch)");
        lines.push("- Posisi item: " + (idx + 1) + "/" + sim.items.length);
        lines.push("- Status simulasi item ini: " + (it.status === "ready" ? "siap" : "konflik"));
        (it.blocks || []).forEach(function (b, i) {
            lines.push("- Blok #" + (i + 1) + " [" + b.file + "] → " + b.status + (b.reason ? " — " + b.reason : ""));
        });
        var fids = {};
        (it.blocks || []).forEach(function (b) { if (b.fileId) fids[b.fileId] = true; });
        var others = sim.items.filter(function (x, xi) {
            return xi !== idx && (x.blocks || []).some(function (b) { return b.fileId && fids[b.fileId]; });
        });
        if (others.length) {
            lines.push("- Item lain di antrean yang menyentuh file sama:");
            others.forEach(function (o) {
                var oi = sim.items.findIndex(function (x) { return x.itemId === o.itemId; });
                lines.push("  - #" + (oi + 1) + " " + (o.label || "(tanpa label)") + " → " + o.status);
            });
        }
        return lines.join("\n");
    }

    async function _deepReviewQueueItem(projectId, item, sim) {
        if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
            return { findings: [], error: "ChatAdvanced tidak tersedia.", at: Date.now(), itemId: item.id };
        }
        var blocks = parsePatchText(item.text || "");
        if (!blocks.length) return { findings: [], error: "Tidak ada blok valid.", at: Date.now(), itemId: item.id };
        var files = await WorkspaceDB.getFilesByProject(projectId);
        var fileByPath = {};
        files.forEach(function (f) { fileByPath[_normalizePathLocal(f.path || "")] = f; });
        var firstBlock = blocks[0];
        var pk = _normalizePathLocal(firstBlock.file || "");
        var file = null;
        var _skm = pk.match(/^(gh:[^/]+\/[^/]+|as:[^/]+|manual)\/(.+)$/);
        if (_skm) {
            file = files.find(function (x) { return (x.sourceKey || "legacy") === _skm[1] && _normalizePathLocal(x.path || "") === _skm[2]; });
        }
        if (!file) {
            const _list = Array.isArray(fileByPath[pk]) ? fileByPath[pk] : (fileByPath[pk] ? [fileByPath[pk]] : []);
            if (_list.length === 1) file = _list[0];
            else if (_list.length > 1) return { findings: [], error: "Path ambigu (" + _list.length + " file). Pakai virtual path sourceKey/path di FILE:.", at: Date.now(), itemId: item.id };
        }
        if (!file) { var base = pk.split("/").pop(); var _m = files.filter(function (x) { return _normalizePathLocal(x.path || "").split("/").pop() === base; }); if (_m.length === 1) file = _m[0]; }
        if (!file) return { findings: [], error: "File tidak ditemukan.", at: Date.now(), itemId: item.id };
        var virtualBefore = file.content || "";
        if (sim && sim.virtualBeforeByItem && sim.virtualBeforeByItem[item.id] && sim.virtualBeforeByItem[item.id][file.id] !== undefined) {
            virtualBefore = sim.virtualBeforeByItem[item.id][file.id];
        }
        var itemSim = sim && sim.items ? sim.items.find(function (x) { return x.itemId === item.id; }) : null;
        var blocksText = blocks.map(function (b, i) {
            var st = (itemSim && itemSim.blocks[i]) ? itemSim.blocks[i].status.toUpperCase() : "?";
            return "### Blok #" + (i + 1) + " [" + st + "]\n" + MARK_FIND + "\n" + b.find + "\n" + MARK_REPLACE + "\n" + b.replace;
        }).join("\n\n");
        var simCtx = _buildSimulationContextForDeepReview(item, sim);
        var fileSnippet = virtualBefore;
        if (fileSnippet.length > 20000) fileSnippet = fileSnippet.slice(0, 12000) + "\n\n... [dipotong] ...\n\n" + fileSnippet.slice(-6000);
        fileSnippet = "File: " + (file.path || "") + "\n```" + (file.language || "") + "\n" + fileSnippet + "\n```" + (simCtx ? "\n\n" + simCtx : "");

        var roles = [
            { id: "syntax", name: "Syntax Validator", mode: "coding", prompt: "Kamu Syntax Validator. Periksa apakah kode REPLACE valid sintaks untuk bahasanya: kurung/kuota seimbang, keyword valid, tidak ada typo, struktur JS/HTML/CSS wajar. Fokus hanya sintaks." },
            { id: "logic", name: "Logic Reviewer", mode: "reasoning", prompt: "Kamu Logic Reviewer. Periksa apakah perubahan dari FIND ke REPLACE konsisten secara logika: tujuan tercapai, efek samping tak diinginkan, variable scope, urutan eksekusi, return value." },
            { id: "bug", name: "Bug Hunter", mode: "coding", prompt: "Kamu Bug Hunter. Cari kemungkinan bug yang ditimbulkan patch: null/undefined, off-by-one, race condition, error handling hilang, type mismatch." },
            { id: "callsite", name: "Call-site Checker", mode: "reasoning", prompt: "Kamu Call-site Checker. Apakah fungsi/variabel yang diubah masih dipanggil dengan benar oleh bagian lain? Apakah signature/nama berubah sehingga caller perlu disesuaikan?" },
            { id: "regression", name: "Regression Risk", mode: "reasoning", prompt: "Kamu Regression Risk Analyzer. Apakah patch berpotensi memutus perilaku lain? Ada duplikat logika atau tempat lain yang juga perlu diubah? Nilai risiko regresi." },
            { id: "security", name: "Security Reviewer", mode: "coding", prompt: "Kamu Security Reviewer. Apakah patch menimbulkan celah keamanan: injection (SQL/cmd/XSS), validasi input, secret handling, path traversal?" }
        ];

        var findings = [];
        for (var ri = 0; ri < roles.length; ri++) {
            var role = roles[ri];
            try {
                var result = await _callDeepReviewAgent(role, file, fileSnippet, blocksText, projectId, false);
                if (result && result.needsFullFile) {
                    var req = result.readRequest || { files: [], symbols: [] };
                    var crossCtx = "";
                    try { crossCtx = await _buildCrossFileContextForDeepReview(req, file, projectId, 30000); } catch (e) {}
                    var fullC = virtualBefore;
                    if (fullC.length > 60000) fullC = fullC.slice(0, 30000) + "\n\n... [tengah dipotong] ...\n\n" + fullC.slice(-30000);
                    var combined = fileSnippet + "\n\n## FILE TARGET PENUH\n" + fullC + (crossCtx ? "\n\n" + crossCtx : "");
                    result = await _callDeepReviewAgent(role, file, combined, blocksText, projectId, true);
                }
                findings.push({ file: file.path, role: role.name, roleId: role.id, verdict: result.verdict, summary: result.summary });
            } catch (e) {
                findings.push({ file: file.path, role: role.name, roleId: role.id, verdict: "ERROR", summary: "Gagal: " + (e && e.message ? e.message : String(e)) });
            }
        }
        var counts = { PASS: 0, WARN: 0, FAIL: 0, ERROR: 0, UNKNOWN: 0 };
        findings.forEach(function (f) { counts[f.verdict] = (counts[f.verdict] || 0) + 1; });
        return { findings: findings, counts: counts, at: Date.now(), itemId: item.id, filePath: file.path };
    }

    async function applyQueueItemsDirect(projectId, items) {
        const files = await WorkspaceDB.getFilesByProject(projectId);
        const fileByPath = {};
        files.forEach(f => {
            const k = _normalizePathLocal(f.path || "");
            if (!fileByPath[k]) fileByPath[k] = [];
            fileByPath[k].push(f);
        });
        const combinedAnalyses = [];
        const combinedDecisions = [];
        const applicableItemIds = [];
        const skippedBlocks = [];
        let totalBlocks = 0;

        for (const item of items) {
            const blocks = parsePatchText(item.text || "");
            if (!blocks.length) { skippedBlocks.push({ file: "(item kosong)", reason: "tidak ada blok FIND/REPLACE" }); continue; }
            let allResolved = true;
            const itemAnalyses = [];
            for (const block of blocks) {
                totalBlocks++;
                const pathKey = _normalizePathLocal(block.file || "");
                let file = null;
                const _skm = pathKey.match(/^(gh:[^/]+\/[^/]+|as:[^/]+|manual)\/(.+)$/);
                if (_skm) {
                    file = files.find(f => (f.sourceKey || "legacy") === _skm[1] && _normalizePathLocal(f.path || "") === _skm[2]) || null;
                }
                if (!file) {
                    const _list = Array.isArray(fileByPath[pathKey]) ? fileByPath[pathKey] : (fileByPath[pathKey] ? [fileByPath[pathKey]] : []);
                    if (_list.length === 1) file = _list[0];
                    else if (_list.length > 1) {
                        allResolved = false;
                        skippedBlocks.push({ file: block.file, reason: "path ambigu (" + _list.length + " file) — pakai virtual path sourceKey/path" });
                        itemAnalyses.push({ block, file: null, status: "ambiguous", occurrences: [] });
                        continue;
                    }
                }
                if (!file) {
                    const base = pathKey.split("/").pop();
                    const _m = files.filter(f => {
                        const fp = _normalizePathLocal(f.path || "");
                        return fp === base || fp.endsWith("/" + base);
                    });
                    if (_m.length === 1) file = _m[0];
                }
                if (!file) {
                    allResolved = false;
                    skippedBlocks.push({ file: block.file, reason: "file tidak ada" });
                    itemAnalyses.push({ block, file: null, status: "no-file", occurrences: [] });
                    continue;
                }
                const occurrences = _findExactOccurrences(file.content || "", block.find);
                let status = occurrences.length === 0 ? "not-found" : occurrences.length === 1 ? "unique" : "multiple";
                if (status === "not-found") {
                    const rep = String(block.replace || "");
                    const repTrim = rep.trim();
                    const isSpecific = repTrim.length >= 16 || rep.split("\n").length >= 2;
                    if (isSpecific && (file.content || "").includes(repTrim)) {
                        status = "already-applied";
                    }
                }
                if (status !== "unique" && status !== "already-applied") {
                    allResolved = false;
                    skippedBlocks.push({ file: file.path, reason: status === "multiple" ? "FIND muncul >1×" : "FIND tidak ditemukan" });
                }
                itemAnalyses.push({ block, file, status, occurrences });
            }
            if (allResolved) {
                applicableItemIds.push(item.id);
                itemAnalyses.forEach(a => {
                    if (a.status !== "unique") return;
                    const idx = combinedAnalyses.length;
                    combinedAnalyses.push(a);
                    combinedDecisions.push({ blockIdx: idx, apply: true, occurrenceIndices: [0] });
                });
            }
        }

        let results = [];
        if (combinedAnalyses.length) {
            results = await _applyPatchDecisions(combinedAnalyses, combinedDecisions);
        }
        const updatedPaths = {};
        results.forEach(function (r) {
            const k = _normalizePathLocal(r.file || "");
            if (k) updatedPaths[k] = true;
        });
        const appliedIds = [];
        const failedItems = [];
        for (const item of items) {
            if (applicableItemIds.indexOf(item.id) === -1) continue;
            const blocks = parsePatchText(item.text || "");
            let allAlready = blocks.length > 0;
            let hasUnique = false;
            const targetPaths = [];
            for (const b of blocks) {
                const key = _normalizePathLocal(b.file || "");
                targetPaths.push(key);
                // cek di file target apakah block sudah diterapkan
                let f = null;
                const pathKey = key;
                f = files.find(x => _normalizePathLocal(x.path || "") === pathKey) ||
                    files.find(x => _normalizePathLocal(x.path || "").split("/").pop() === pathKey.split("/").pop());
                if (f) {
                    const occ = _findExactOccurrences(f.content || "", b.find);
                    const repTrim = String(b.replace || "").trim();
                    const isAlready = occ.length === 0 && repTrim.length >= 16 && (f.content || "").includes(repTrim);
                    if (!isAlready) allAlready = false;
                    if (occ.length === 1) hasUnique = true;
                } else {
                    allAlready = false;
                }
            }
            const pathOk = targetPaths.length === 0 || targetPaths.every(function (p) {
                const base = p.split("/").pop();
                return Object.keys(updatedPaths).some(function (up) { return up === p || up.split("/").pop() === base; });
            });
            if (allAlready || pathOk) {
                appliedIds.push(item.id);
                markPatchQueueError(item.id, "");
            } else {
                failedItems.push({ id: item.id, reason: "Tidak diterapkan (overlap / syntax error / file berubah)" });
                markPatchQueueError(item.id, "Tidak diterapkan (overlap / syntax error / file berubah)");
            }
        }
        const partialSkip = skippedBlocks.length > 0 || failedItems.length > 0;
        return { results, skippedBlocks, totalBlocks, appliedIds, failedItems, partialSkip };
    }

    var PATCH_REVIEWS_KEY = "aiworkspace_patch_reviews_v1";
    function _getPatchReviewsMap() {
        try { var o = JSON.parse(localStorage.getItem(PATCH_REVIEWS_KEY) || "{}"); return (o && typeof o === "object") ? o : {}; }
        catch (e) { return {}; }
    }
    function _savePatchReviewsMap(map) {
        try {
            localStorage.setItem(PATCH_REVIEWS_KEY, JSON.stringify(map || {}));
        } catch (e) {
            // Quota likely full. Trim oldest entries by `at` to free space.
            try {
                var arr = Object.keys(map || {}).map(function (k) { return { k: k, at: (map[k] && map[k].at) || 0 }; });
                arr.sort(function (a, b) { return b.at - a.at; });
                var kept = {};
                arr.slice(0, Math.max(1, Math.floor(arr.length / 2))).forEach(function (x) { kept[x.k] = map[x.k]; });
                localStorage.setItem(PATCH_REVIEWS_KEY, JSON.stringify(kept));
                if (window.console && console.warn) console.warn("[patch-reviews] quota exceeded — trimmed to " + Object.keys(kept).length + " newest entries");
            } catch (e2) {
                if (window.console && console.warn) console.warn("[patch-reviews] quota exceeded — trim failed:", e2 && e2.message);
            }
        }
    }
    function _savePatchReviewForHash(hash, review) {
        if (!hash || !review) return;
        var map = _getPatchReviewsMap();
        map[hash] = review;
        var keys = Object.keys(map);
        if (keys.length > 200) {
            keys.sort(function (a, b) { return (map[b] && map[b].at || 0) - (map[a] && map[a].at || 0); });
            var trimmed = {};
            keys.slice(0, 150).forEach(function (k) { trimmed[k] = map[k]; });
            map = trimmed;
        }
        _savePatchReviewsMap(map);
    }
    function _getPatchReview(hash) {
        if (!hash) return null;
        var map = _getPatchReviewsMap();
        return map[hash] || null;
    }
    function _summarizeReviewFindings(findings) {
        var counts = { PASS: 0, WARN: 0, FAIL: 0, ERROR: 0 };
        (findings || []).forEach(function (f) {
            var v = String((f && f.verdict) || "").toUpperCase();
            if (v === "FAIL") counts.FAIL++;
            else if (v === "ERROR") counts.ERROR++;
            else if (v === "WARN") counts.WARN++;
            else if (v === "PASS") counts.PASS++;
        });
        var worst = (counts.FAIL || counts.ERROR) ? "FAIL" : (counts.WARN ? "WARN" : (counts.PASS ? "PASS" : "INFO"));
        return { counts: counts, worst: worst };
    }
    function openPatchReviewDetailModal(review, title) {
        var old = document.getElementById("patchReviewDetailBackdrop");
        if (old) old.remove();
        var findings = (review && Array.isArray(review.findings)) ? review.findings : [];
        var counts = (review && review.counts) ? review.counts : _summarizeReviewFindings(findings).counts;
        var backdrop = document.createElement("div");
        backdrop.id = "patchReviewDetailBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.style.zIndex = "2147483640";
        var summaryHtml =
            '<div class="info-banner" style="margin-bottom:10px;">' +
            'PASS: ' + (counts.PASS || 0) +
            ' · WARN: ' + (counts.WARN || 0) +
            ' · FAIL: ' + ((counts.FAIL || 0) + (counts.ERROR || 0)) +
            (review && review.at ? ' · ' + new Date(review.at).toLocaleString() : '') +
            '</div>';
        var itemsHtml = findings.map(function (f) {
            var color = f.verdict === "PASS" ? "#3fb950" : f.verdict === "WARN" ? "#e3b341" : "#f85149";
            return '<div class="project-card" style="margin-bottom:6px;border-left:3px solid ' + color + ';">' +
                '<div class="project-card-header">' +
                '<h3 style="margin:0;font-size:14px;">' + _esc(f.role || "?") + ' · ' + _esc(f.file || "-") + '</h3>' +
                '<span class="badge" style="background:' + color + '22;color:' + color + ';">' + _esc(f.verdict || "?") + '</span>' +
                '</div>' +
                '<pre class="file-preview" style="margin-top:6px;white-space:pre-wrap;font-size:12px;">' + _esc(f.summary || "") + '</pre>' +
                '</div>';
        }).join("");
        backdrop.innerHTML =
            '<div class="ui-modal" role="dialog" aria-modal="true" style="max-width:720px;max-height:90vh;overflow-y:auto;box-sizing:border-box;">' +
            '<h3 class="ui-modal-title">' + _esc(title || "Detail Temuan Deep Review") + '</h3>' +
            summaryHtml +
            '<div>' + (itemsHtml || '<p class="muted-text">Tidak ada temuan.</p>') + '</div>' +
            '<div class="ui-modal-actions"><button type="button" class="secondary-btn" id="patchReviewDetailCloseBtn">Tutup</button></div>' +
            '</div>';
        document.body.appendChild(backdrop);
        requestAnimationFrame(function () { backdrop.classList.add("open"); });
        var close = function () { backdrop.classList.remove("open"); setTimeout(function () { backdrop.remove(); }, 180); };
        var cb = backdrop.querySelector("#patchReviewDetailCloseBtn");
        if (cb) cb.addEventListener("click", close);
        backdrop.addEventListener("click", function (e) { if (e.target === backdrop) close(); });
    }

    function openEditQueueItemModal(itemId, onUpdated) {
        const q = getPatchQueue();
        const item = q.find(x => x.id === itemId);
        if (!item) { if (typeof uiToast === "function") uiToast("Item antrean tidak ditemukan.", "error", 2400); return; }
        const old = document.getElementById("pqEditBackdrop");
        if (old) old.remove();
        const backdrop = document.createElement("div");
        backdrop.id = "pqEditBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.style.zIndex = "2147483641";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:720px;max-height:92vh;overflow-y:auto;box-sizing:border-box;">
                <h3 class="ui-modal-title">✏ Edit Patch Antrean</h3>
                <div class="form-field">
                    <label for="pqEditLabel">Label</label>
                    <input type="text" id="pqEditLabel" class="text-input" value="${_esc(item.label || "")}">
                </div>
                <div class="form-field">
                    <label for="pqEditText">Isi Patch (format FILE / --- FIND --- / --- REPLACE ---)</label>
                    <textarea id="pqEditText" class="text-input textarea code-textarea" rows="16" spellcheck="false">${_esc(item.text || "")}</textarea>
                </div>
                <div id="pqEditInfo" class="muted-text"></div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" id="pqEditCancel">Batal</button>
                    <button type="button" class="primary-btn" id="pqEditSave">Simpan Perubahan</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));

        const taEl = backdrop.querySelector("#pqEditText");
        const labelEl = backdrop.querySelector("#pqEditLabel");
        const infoEl = backdrop.querySelector("#pqEditInfo");

        function refreshInfo() {
            const blocks = parsePatchText(taEl.value || "");
            const files = Array.from(new Set(blocks.map(b => b.file).filter(Boolean)));
            infoEl.textContent = blocks.length
                ? blocks.length + " blok valid · " + files.length + " file: " + files.join(", ")
                : "Belum ada blok valid.";
        }
        taEl.addEventListener("input", refreshInfo);
        refreshInfo();

        const close = () => { backdrop.classList.remove("open"); setTimeout(() => backdrop.remove(), 180); };
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
        backdrop.querySelector("#pqEditCancel").addEventListener("click", close);

        backdrop.querySelector("#pqEditSave").addEventListener("click", () => {
            const newText = String(taEl.value || "").trim();
            const newLabel = String(labelEl.value || "").trim();
            if (!newText) {
                if (typeof uiToast === "function") uiToast("Isi patch tidak boleh kosong.", "error", 2400);
                return;
            }
            const blocks = parsePatchText(newText);
            if (!blocks.length) {
                if (typeof uiToast === "function") uiToast("Format tidak valid: butuh minimal satu blok FILE / FIND / REPLACE.", "error", 3000);
                return;
            }
            const res = updatePatchQueueItem(itemId, newText, newLabel);
            if (!res) {
                if (typeof uiToast === "function") uiToast("Gagal menyimpan: item tidak ditemukan.", "error", 2400);
                return;
            }
            if (res.conflict) {
                if (typeof uiToast === "function") uiToast("Patch yang sama sudah ada di antrean (duplikat). Tidak disimpan.", "error", 3000);
                return;
            }
            close();
            if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();
            if (typeof uiToast === "function") uiToast("Item antrean diperbarui.", "success", 2200);
            if (typeof onUpdated === "function") onUpdated();
        });
    }

    function openPatchQueueModal(projectId) {
        let backdrop = document.getElementById("patchQueueBackdrop");
        if (backdrop) backdrop.remove();
        backdrop = document.createElement("div");
        backdrop.id = "patchQueueBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:760px;max-height:92vh;overflow-y:auto;box-sizing:border-box;">
                <h3 class="ui-modal-title">📥 Antrean Patch</h3>
                <div class="form-field">
                    <label for="patchQueueProjectSelect">Project target</label>
                    <select id="patchQueueProjectSelect" class="text-input"></select>
                </div>
                <div id="patchQueueList" style="margin:8px 0;"></div>
                <div id="patchQueueStatus" class="muted-text"></div>
                <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                    <button type="button" class="primary-btn" id="patchQueueAnalyzeAllBtn">🔍 Analisis Semua</button>
                    <button type="button" class="secondary-btn" id="patchQueueApplyAllBtn">⚡ Terapkan Langsung (unik)</button>
                    <button type="button" class="primary-btn" id="patchQueueDRAllBtn" style="background:#2f6f57;border-color:#3fb950;">🔮 Deep Review Semua</button>
                    <button type="button" class="secondary-btn" id="patchQueueApplySeqBtn">🚀 Terapkan Berurutan</button>
                    <button type="button" class="danger-btn" id="patchQueueStopBtn" style="display:none;">⏹ Stop</button>
                </div>
                <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                    <button type="button" class="secondary-btn" id="patchQueueRunningBtn" style="display:none;">⏳ Deep Review Berjalan</button>
                    <button type="button" class="secondary-btn" id="patchQueueHistoryBtn" style="display:none;">📜 Riwayat Deep Review</button>
                </div>
                <div class="button-row" style="flex-wrap:wrap;gap:6px;">
                    <button type="button" class="secondary-btn" id="patchQueueOpenPatchBtn">📋 Buka Patch Applier</button>
                    <button type="button" class="danger-btn" id="patchQueueClearBtn">🗑 Kosongkan</button>
                    <button type="button" class="secondary-btn" id="patchQueueCloseBtn">Tutup</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = () => { backdrop.classList.remove("open"); setTimeout(() => backdrop.remove(), 180); };
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
        backdrop.querySelector("#patchQueueCloseBtn").addEventListener("click", close);

        // C3: consolidate queue modal secondary actions into ⋯ Lainnya
        try {
            var _qFirstRowC3 = backdrop.querySelector("#patchQueueAnalyzeAllBtn");
            if (_qFirstRowC3 && _qFirstRowC3.parentElement && window._collapseIntoMoreMenu) {
                var _qMenuC3 = window._collapseIntoMoreMenu(backdrop, [
                    "patchQueueAnalyzeAllBtn",
                    "patchQueueApplyAllBtn",
                    "patchQueueOpenPatchBtn",
                    "patchQueueClearBtn"
                ], "⋯ Lainnya");
                if (_qMenuC3) _qFirstRowC3.parentElement.appendChild(_qMenuC3);
            }
        } catch (_c3e) { console.warn("[c3] queue modal menu:", _c3e); }

        const listEl = backdrop.querySelector("#patchQueueList");
        const statusEl = backdrop.querySelector("#patchQueueStatus");

        function renderQueue() {
            const q = getPatchQueue();
            if (!q.length) {
                listEl.innerHTML = `<p class="muted-text">Antrean kosong. Klik "➕ Antri" pada bubble patch.</p>`;
                return;
            }
            listEl.innerHTML = "";
            q.forEach(item => {
                const blocks = parsePatchText(item.text || "");
                const fileNames = Array.from(new Set(blocks.map(b => b.file).filter(Boolean)));
                const row = document.createElement("div");
                row.className = "project-card";
                row.style.marginBottom = "8px";
                const _rev = _getPatchReview(item.id);
                const _errBadge = item.lastError
                    ? '<span class="badge" style="background:rgba(248,81,73,0.2);color:#f85149;border:1px solid #7a3d4f;" title="' + _esc(item.lastError) + '">⚠ Gagal</span>'
                    : '';
                var _simBadge = '';
                if (_lastQueueSim && _lastQueueSim.items) {
                    var _si = _lastQueueSim.items.find(function (x) { return x.itemId === item.id; });
                    if (_si) {
                        if (_si.status === "ready") _simBadge = '<span class="badge" style="background:rgba(63,185,80,0.2);color:#3fb950;" title="Simulasi urutan: semua FIND cocok">✓ Sim siap</span>';
                        else {
                            var _rr = (_si.blocks || []).filter(function (b) { return b.status !== "unique" && b.status !== "already-applied"; }).map(function (b) { return b.status + ": " + (b.reason || ""); }).join("; ");
                            _simBadge = '<span class="badge" style="background:rgba(227,179,65,0.2);color:#e3b341;" title="' + _esc(_rr) + '">⚠ Sim konflik</span>';
                        }
                    }
                }
                var _drBadge = '';
                if (_lastQueueDR && _lastQueueDR[item.id] && _lastQueueDR[item.id].counts) {
                    var _dc = _lastQueueDR[item.id].counts;
                    var _dp = [];
                    if ((_dc.FAIL || 0) + (_dc.ERROR || 0) > 0) _dp.push("FAIL " + ((_dc.FAIL || 0) + (_dc.ERROR || 0)));
                    if (_dc.WARN) _dp.push("WARN " + _dc.WARN);
                    if (_dc.PASS && !_dp.length) _dp.push("PASS " + _dc.PASS);
                    var _dl = _dp.length ? _dp.join(" · ") : "?";
                    var _dc2 = ((_dc.FAIL || 0) + (_dc.ERROR || 0) > 0) ? "#f85149" : (_dc.WARN ? "#e3b341" : "#3fb950");
                    _drBadge = '<span class="badge" style="background:' + _dc2 + '22;color:' + _dc2 + ';" title="Deep Review item ini">🔮 ' + _esc(_dl) + '</span>';
                }
                let _revBadge = '<button type="button" class="badge muted" data-pq-review="' + _esc(item.id) + '" style="cursor:pointer;" title="Belum ada hasil Deep Review">Belum direview</button>';
                if (_rev && _rev.counts) {
                    const _c = _rev.counts;
                    const _parts = [];
                    if ((_c.FAIL || 0) + (_c.ERROR || 0) > 0) _parts.push("FAIL " + ((_c.FAIL || 0) + (_c.ERROR || 0)));
                    if (_c.WARN) _parts.push("WARN " + _c.WARN);
                    if (_c.PASS && !_parts.length) _parts.push("PASS " + _c.PASS);
                    const _label = _parts.length ? _parts.join(" · ") : "PASS";
                    const _color = (_rev.worst === "FAIL") ? "#f85149" : (_rev.worst === "WARN" ? "#e3b341" : "#3fb950");
                    _revBadge = '<button type="button" class="badge" data-pq-review="' + _esc(item.id) + '" style="cursor:pointer;border:1px solid ' + _color + ';background:' + _color + '22;color:' + _color + ';" title="Klik untuk lihat detail temuan">' + _esc(_label) + '</button>';
                }
                row.innerHTML = `
                    <div class="project-card-header">
                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                            <input type="checkbox" class="pq-item-cb" data-pq-id="${_esc(item.id)}" checked>
                            <h3 style="margin:0;font-size:14px;">${_esc(item.label || "Patch")}</h3>
                        </label>
                        <span style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;">
                            ${_errBadge}
                            ${_simBadge}
                            ${_drBadge}
                            ${_revBadge}
                            <span class="badge">${blocks.length} blok · ${fileNames.length} file</span>
                        </span>
                    </div>
                    <p class="muted-text" style="margin:4px 0;">File: ${_esc(fileNames.join(", ") || "-")} · Ditambahkan: ${new Date(item.addedAt).toLocaleString()}</p>
                    ${item.lastError ? '<p class="muted-text" style="margin:4px 0;color:#ffb3c1;">⚠ Gagal: ' + _esc(item.lastError) + '</p>' : ''}
                    <details>
                        <summary class="muted-text" style="cursor:pointer;">Lihat isi patch</summary>
                        <pre class="file-preview" style="margin-top:6px;max-height:180px;">${_esc(item.text)}</pre>
                    </details>
                    <div class="button-row" style="margin-top:6px;flex-wrap:wrap;gap:6px;">
                        <button type="button" class="primary-btn pq-apply-one-btn" data-pq-apply="${_esc(item.id)}" style="font-size:12px;padding:4px 10px;">▶ Terapkan</button>
                        <button type="button" class="secondary-btn pq-dr-one-btn" data-pq-dr="${_esc(item.id)}" style="font-size:12px;padding:4px 10px;">🔮 Deep Review</button>
                        <button type="button" class="secondary-btn pq-edit-btn" data-pq-edit="${_esc(item.id)}" style="font-size:12px;padding:4px 10px;">✏ Edit</button>
                        <button type="button" class="secondary-btn pq-up-btn" data-pq-up="${_esc(item.id)}" title="Naik" style="font-size:12px;padding:4px 8px;">↑</button>
                        <button type="button" class="secondary-btn pq-down-btn" data-pq-down="${_esc(item.id)}" title="Turun" style="font-size:12px;padding:4px 8px;">↓</button>
                        <button type="button" class="secondary-btn pq-del-btn" data-pq-del="${_esc(item.id)}" style="font-size:12px;padding:4px 10px;">🗑 Hapus dari antrean</button>
                    </div>`;
                listEl.appendChild(row);
            });
            listEl.querySelectorAll("[data-pq-edit]").forEach(btn => {
                btn.addEventListener("click", () => {
                    openEditQueueItemModal(btn.getAttribute("data-pq-edit"), renderQueue);
                });
            });
            listEl.querySelectorAll("[data-pq-del]").forEach(btn => {
                btn.addEventListener("click", () => {
                    removeFromPatchQueue(btn.getAttribute("data-pq-del"));
                    renderQueue();
                });
            });
            listEl.querySelectorAll("[data-pq-apply]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const pid = backdrop.querySelector("#patchQueueProjectSelect").value;
                    if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
                    const id = btn.getAttribute("data-pq-apply");
                    const item = getPatchQueue().find(x => x.id === id);
                    if (!item) return;
                    btn.disabled = true; btn.textContent = "⏳...";
                    try {
                        const res = await applyQueueItemsDirect(pid, [item]);
                        if (res && res.appliedIds && res.appliedIds.indexOf(id) !== -1) {
                            removeFromPatchQueue(id);
                            if (typeof uiToast === "function") uiToast("Item diterapkan.", "success", 2200);
                            if (typeof rerenderProjectDetail === "function" && activeDetailProjectId === pid) rerenderProjectDetail().catch(() => {});
                        } else {
                            markPatchQueueError(id, "Tidak diterapkan (overlap / syntax error / file berubah)");
                            if (typeof uiToast === "function") uiToast("Item gagal diterapkan; tetap di antrean.", "error", 3200);
                        }
                        renderQueue();
                    } catch (e) {
                        btn.disabled = false; btn.textContent = "▶ Terapkan";
                        if (typeof uiToast === "function") uiToast("Gagal: " + (e && e.message ? e.message : e), "error", 3000);
                    }
                });
            });
            listEl.querySelectorAll("[data-pq-dr]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const pid = backdrop.querySelector("#patchQueueProjectSelect").value;
                    if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
                    const id = btn.getAttribute("data-pq-dr");
                    const item = getPatchQueue().find(x => x.id === id);
                    if (!item) return;
                    btn.disabled = true; btn.textContent = "⏳ DR...";
                    try {
                        if (!_lastQueueSim) _lastQueueSim = await _simulateQueueSequence(pid, getPatchQueue());
                        const dr = await _deepReviewQueueItem(pid, item, _lastQueueSim);
                        _lastQueueDR[id] = dr;
                        if (typeof uiToast === "function") uiToast("🔮 Deep Review item selesai.", "success", 2200);
                        renderQueue();
                    } catch (e) {
                        btn.disabled = false; btn.textContent = "🔮 Deep Review";
                        if (typeof uiToast === "function") uiToast("DR gagal: " + (e && e.message ? e.message : e), "error", 3200);
                    }
                });
            });
            listEl.querySelectorAll("[data-pq-up]").forEach(btn => {
                btn.addEventListener("click", () => {
                    const id = btn.getAttribute("data-pq-up");
                    const q = getPatchQueue();
                    const idx = q.findIndex(x => x.id === id);
                    if (idx <= 0) return;
                    const tmp = q[idx - 1]; q[idx - 1] = q[idx]; q[idx] = tmp;
                    savePatchQueue(q); renderQueue();
                });
            });
            listEl.querySelectorAll("[data-pq-down]").forEach(btn => {
                btn.addEventListener("click", () => {
                    const id = btn.getAttribute("data-pq-down");
                    const q = getPatchQueue();
                    const idx = q.findIndex(x => x.id === id);
                    if (idx === -1 || idx >= q.length - 1) return;
                    const tmp = q[idx + 1]; q[idx + 1] = q[idx]; q[idx] = tmp;
                    savePatchQueue(q); renderQueue();
                });
            });
            listEl.querySelectorAll("[data-pq-review]").forEach(btn => {
                btn.addEventListener("click", function (e) {
                    e.preventDefault(); e.stopPropagation();
                    var id = btn.getAttribute("data-pq-review");
                    var rev = _getPatchReview(id);
                    if (!rev || !rev.findings || !rev.findings.length) {
                        if (typeof uiToast === "function") uiToast("Belum ada hasil Deep Review untuk patch ini.", "info", 2600);
                        return;
                    }
                    openPatchReviewDetailModal(rev, "Temuan Deep Review — " + (rev.worst || ""));
                });
            });
        }

        function getSelectedItems() {
            const ids = Array.from(listEl.querySelectorAll(".pq-item-cb:checked")).map(cb => cb.getAttribute("data-pq-id"));
            return getPatchQueue().filter(x => ids.includes(x.id));
        }

        (async () => {
            const sel = backdrop.querySelector("#patchQueueProjectSelect");
            let projects = [];
            try { projects = await WorkspaceDB.getAllProjects(); } catch (e) { projects = []; }
            if (!projects.length) sel.innerHTML = `<option value="">-- Belum ada project --</option>`;
            else sel.innerHTML = projects.map(p => `<option value="${_esc(p.id)}" ${p.id === projectId ? "selected" : ""}>${_esc(p.name)}</option>`).join("");
        })();

        renderQueue();

        backdrop.querySelector("#patchQueueStopBtn").addEventListener("click", function () {
            backdrop.__abortDR = true;
            backdrop.__abortSeq = true;
            if (typeof uiToast === "function") uiToast("⏹ Menghentikan proses...", "info", 1800);
        });

        backdrop.querySelector("#patchQueueDRAllBtn").addEventListener("click", async function () {
            const pid = backdrop.querySelector("#patchQueueProjectSelect").value;
            const items = getSelectedItems();
            if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
            if (!items.length) { if (typeof uiToast === "function") uiToast("Tidak ada patch terpilih.", "error"); return; }
            const stopBtn = backdrop.querySelector("#patchQueueStopBtn");
            if (stopBtn) stopBtn.style.display = "";
            backdrop.__abortDR = false;
            _lastQueueDR = {};
            statusEl.textContent = "Simulasi urutan...";
            try { _lastQueueSim = await _simulateQueueSequence(pid, items); } catch (e) { statusEl.textContent = "Simulasi gagal: " + (e && e.message ? e.message : e); if (stopBtn) stopBtn.style.display = "none"; return; }
            renderQueue();
            let done = 0;
            for (let i = 0; i < items.length; i++) {
                if (backdrop.__abortDR) break;
                const item = items[i];
                statusEl.textContent = "Deep Review " + (i + 1) + "/" + items.length + ": " + (item.label || item.id) + "...";
                try {
                    const dr = await _deepReviewQueueItem(pid, item, _lastQueueSim);
                    _lastQueueDR[item.id] = dr;
                    done++;
                } catch (e) { console.warn("[queue DR]", e); }
                renderQueue();
            }
            if (stopBtn) stopBtn.style.display = "none";
            statusEl.textContent = (backdrop.__abortDR ? "⏹ Dihentikan: " : "✓ Deep Review selesai: ") + done + "/" + items.length + " item.";
            if (typeof uiToast === "function") uiToast("🔮 Deep Review " + done + " item selesai.", "success", 3000);
        });

        backdrop.querySelector("#patchQueueApplySeqBtn").addEventListener("click", async function () {
            const pid = backdrop.querySelector("#patchQueueProjectSelect").value;
            const items = getSelectedItems();
            if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
            if (!items.length) { if (typeof uiToast === "function") uiToast("Tidak ada patch terpilih.", "error"); return; }
            const stopBtn = backdrop.querySelector("#patchQueueStopBtn");
            if (stopBtn) stopBtn.style.display = "";
            backdrop.__abortSeq = false;
            let applied = 0, failed = 0;
            for (let i = 0; i < items.length; i++) {
                if (backdrop.__abortSeq) break;
                const item = items[i];
                statusEl.textContent = "Terapkan " + (i + 1) + "/" + items.length + ": " + (item.label || item.id) + "...";
                try {
                    const res = await applyQueueItemsDirect(pid, [item]);
                    if (res && res.appliedIds && res.appliedIds.indexOf(item.id) !== -1) { removeFromPatchQueue(item.id); applied++; }
                    else { markPatchQueueError(item.id, "Tidak diterapkan (overlap / syntax error / file berubah)"); failed++; }
                } catch (e) { markPatchQueueError(item.id, "Error: " + (e && e.message ? e.message : e)); failed++; }
                renderQueue();
            }
            if (stopBtn) stopBtn.style.display = "none";
            statusEl.textContent = "✓ Terapkan berurutan: " + applied + " berhasil, " + failed + " gagal.";
            if (typeof uiToast === "function") uiToast("🚀 Terapkan berurutan: " + applied + " berhasil" + (failed ? ", " + failed + " gagal (tetap di antrean)" : ""), "success", 3200);
            if (typeof rerenderProjectDetail === "function" && activeDetailProjectId === pid) rerenderProjectDetail().catch(() => {});
        });

        backdrop.querySelector("#patchQueueAnalyzeAllBtn").addEventListener("click", () => {
            const pid = backdrop.querySelector("#patchQueueProjectSelect").value;
            const items = getSelectedItems();
            if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
            if (!items.length) { if (typeof uiToast === "function") uiToast("Tidak ada patch terpilih.", "error"); return; }
            const combined = items.map(x => x.text).join("\n\n");
            const ids = items.map(x => x.id);
            close();
            openPatchModal(pid, combined, {
                autoAnalyze: true,
                queueIds: ids,
                onApplied: () => {
                    ids.forEach(id => removeFromPatchQueue(id));
                    if (typeof uiToast === "function") uiToast(`${ids.length} item antrean selesai diterapkan.`, "success", 2600);
                }
            });
        });

        backdrop.querySelector("#patchQueueApplyAllBtn").addEventListener("click", async () => {
            const pid = backdrop.querySelector("#patchQueueProjectSelect").value;
            const items = getSelectedItems();
            if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error"); return; }
            if (!items.length) { if (typeof uiToast === "function") uiToast("Tidak ada patch terpilih.", "error"); return; }
            statusEl.textContent = "Menerapkan blok unik...";
            try {
                const res = await applyQueueItemsDirect(pid, items);
                const failCount = (res.failedItems || []).length;
                const skipCount = res.skippedBlocks.length;
                (res.appliedIds || []).forEach(id => removeFromPatchQueue(id));
                if (failCount > 0 || res.partialSkip) {
                    statusEl.textContent = `Selesai: ${res.results.length} file diperbarui, ${res.totalBlocks} blok diproses. ` +
                        (failCount ? `${failCount} item gagal (tetap di antrean, ditandai ⚠ Gagal). ` : "") +
                        (skipCount ? `${skipCount} blok dilewati.` : "");
                    if (typeof uiToast === "function") uiToast("Sebagian diterapkan; item gagal tetap di antrean dengan tanda ⚠ Gagal.", "info", 3800);
                } else {
                    statusEl.textContent = `Selesai: ${res.results.length} file diperbarui, ${res.totalBlocks} blok diproses.`;
                    if (typeof uiToast === "function") uiToast(`Antrean diterapkan: ${res.results.length} file.`, "success", 3000);
                }
                renderQueue();
                if (typeof rerenderProjectDetail === "function" && activeDetailProjectId === pid) rerenderProjectDetail().catch(() => {});
            } catch (e) {
                statusEl.textContent = "Gagal: " + (e && e.message ? e.message : String(e));
            }
        });

        backdrop.querySelector("#patchQueueClearBtn").addEventListener("click", async () => {
            if (typeof uiConfirm === "function") {
                const ok = await uiConfirm("Hapus semua patch dari antrean?", "Kosongkan Antrean");
                if (!ok) return;
            }
            clearPatchQueue();
            renderQueue();
        });

        backdrop.querySelector("#patchQueueOpenPatchBtn").addEventListener("click", () => {
            const pidEl = backdrop.querySelector("#patchQueueProjectSelect");
            const pid = pidEl ? pidEl.value : null;
            close();
            setTimeout(() => {
                if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") {
                    WorkspaceAgent.openPatchModal(pid || null);
                }
            }, 220);
        });

        const runningBtnQ = backdrop.querySelector("#patchQueueRunningBtn");
        if (runningBtnQ) {
            const patchBackdrop = document.getElementById("patchModalBackdrop");
            if (patchBackdrop && patchBackdrop.__isAnalyzing) {
                runningBtnQ.style.display = "";
                runningBtnQ.addEventListener("click", () => {
                    close();
                    setTimeout(() => {
                        const bd = document.getElementById("patchModalBackdrop");
                        if (bd) {
                            bd.style.display = "";
                            requestAnimationFrame(() => bd.classList.add("open"));
                            if (bd.__bgMiniEl) { bd.__bgMiniEl.remove(); bd.__bgMiniEl = null; }
                            bd.__minimized = false;
                        }
                    }, 220);
                });
            } else {
                runningBtnQ.style.display = "none";
            }
        }

        const historyBtnQ = backdrop.querySelector("#patchQueueHistoryBtn");
        if (historyBtnQ) {
            let savedQ = null;
            try { savedQ = JSON.parse(localStorage.getItem("aiworkspace_last_deep_review_v1") || "null"); } catch (e) {}
            if (savedQ && Array.isArray(savedQ.findings) && savedQ.findings.length) {
                historyBtnQ.style.display = "";
                historyBtnQ.addEventListener("click", () => {
                    close();
                    setTimeout(() => {
                        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") {
                            WorkspaceAgent.openPatchModal(savedQ.projectId || null);
                        }
                        setTimeout(() => {
                            const hRaw = document.getElementById("patchHistoryBtnRaw");
                            const hMan = document.getElementById("patchHistoryBtnManual");
                            if (hRaw && hRaw.style.display !== "none") hRaw.click();
                            else if (hMan) hMan.click();
                        }, 400);
                    }, 220);
                });
            } else {
                historyBtnQ.style.display = "none";
            }
        }
    }

    return { open, runAgent, applyPlan, rollbackVersion, openPatchModal, parsePatchText, openSplitFileModal, createSplitFiles,
        getPatchQueue, addToPatchQueue, removeFromPatchQueue, removeFromPatchQueueByText, updatePatchQueueItem, clearPatchQueue, isPatchQueued,
        getSkippedPatches, isPatchSkipped, setPatchSkipped, openPatchQueueModal, openEditQueueItemModal, applyQueueItemsDirect };
})();

// ===== FULL PROJECT AUDIT =====
var WorkspaceAudit = (function () {
    var AUDIT_ROLES = [
        {
            id: "bug", name: "Bug Hunter", emoji: "🐛", mode: "coding",
            prompt: "Kamu Bug Hunter. Cari kemungkinan bug di kode: null/undefined, off-by-one, race condition, error handling hilang, type mismatch, urutan eksekusi salah. Setiap temuan: lokasi (fungsi/baris), gejala, penyebab, dampak, usul perbaikan."
        },
        {
            id: "security", name: "Security Reviewer", emoji: "🔐", mode: "coding",
            prompt: "Kamu Security Reviewer. Periksa celah keamanan: XSS (innerHTML dengan data tak ter-escape), injection (SQL/cmd/eval), secret exposure, path traversal, unsafe eval/Function, dsb. Klasifikasikan severity yang akurat."
        },
        {
            id: "reviewer", name: "Code Reviewer", emoji: "🔍", mode: "coding",
            prompt: "Kamu Code Reviewer senior. Berikan kritik konstruktif: potensi bug, masalah arsitektur, duplikasi, dead code, saran perbaikan. Hindari basa-basi."
        },
        {
            id: "logic", name: "Logic Reviewer", emoji: "🧠", mode: "reasoning",
            prompt: "Kamu Logic Reviewer. Periksa konsistensi logika: tujuan tercapai, efek samping, variable scope, urutan eksekusi, return value salah, edge case tak tertangani."
        },
        {
            id: "callsite", name: "Call-site Checker", emoji: "🔗", mode: "reasoning",
            prompt: "Kamu Call-site Checker. Periksa apakah fungsi/variabel didefinisikan dan dipanggil dengan benar (signature, argumen, return). Tandai juga fungsi yang tidak pernah dipakai."
        },
        {
            id: "perf", name: "Performance Analyst", emoji: "⚡", mode: "coding",
            prompt: "Kamu Performance Analyst. Cari masalah performa: O(n²) loops, N+1, memory leak, listener tak dilepas, sync blocking, DOM manipulation berlebihan, recompute yang bisa di-cache."
        },
        {
            id: "collision", name: "Collision Detector", emoji: "💥", mode: "coding",
            prompt: "Kamu Collision Detector. Tugasmu mendeteksi TABRAKAN lintas file:\n- CSS selector duplikat (class/id/property sama di >1 file, nilai berbeda/tabrakan)\n- HTML ID duplikat (id harus unik per halaman)\n- Function/class/var global duplikat (nama sama didefinisikan di >1 file)\n- z-index layering conflicts (elemen saling menutupi)\n- Event handler race (dua handler di event sama)\nGunakan 'Project Collision Index' yang disediakan (deterministik). JANGAN mengarang duplikat yang tidak ada di index. Laporkan sebagai WARN/FAIL.\nFormat: lokasi (file + selector/id/fn), gejala, dampak, usul perbaikan singkat."
        }
    ];

    var _state = {
        isRunning: false,
        isPaused: false,
        isPausedManual: false,
        offlinePaused: false,
        abortRequested: false,
        currentProjectId: null,
        currentProjectName: "",
        minimized: false,
        findings: [],
        backdrop: null,
        session: null,
        selectedFileIds: [],
        tasks: [],
        doneTaskIds: {},
        processedTasks: 0,
        totalTasks: 0,
        _checkpointTimer: null,
        _offlineHooked: false,
        recheckAllRunning: false,
        recheckAllAbort: false,
        verifyAllRunning: false,
        verifyAllAbort: false,
        _staleChecked: false,
        prevSession: null,
        prevFindingsMap: {},
        prevMatchedIds: {},
        prevResolved: [],
        generateAllRunning: false,
        generateAllAbort: false,
        forceIncremental: false
    };

    var AUDIT_EXCLUDE_RULES = {
        protectMinChars: 4000,
        protectedRoles: ["frontend", "backend"]
    };

    function _isFileProtectedFromExclude(file, project) {
        if (!file) return false;
        var role = (typeof getFileRole === "function") ? getFileRole(file, project) : (file.role || "manual");
        var size = String(file.content || "").length;
        if (AUDIT_EXCLUDE_RULES.protectedRoles.indexOf(role) !== -1 && size >= AUDIT_EXCLUDE_RULES.protectMinChars) return true;
        return false;
    }

    function _esc(v) {
        return String(v == null ? "" : v)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;")
            .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    // Patch A: strip markdown (bold/italic/backtick) sebelum parsing label
    function _stripMdLoose(s) {
        return String(s == null ? "" : s)
            .replace(/\*+/g, "")
            .replace(/_+/g, " ")
            .replace(/`+/g, "");
    }

    function _parseSeverity(reply, verdict) {
        var clean = _stripMdLoose(reply);
        var m = clean.match(/SEVERITY\s*:\s*(CRITICAL|HIGH|MEDIUM|LOW|INFO)/i);
        if (m) return m[1].toUpperCase();
        if (verdict === "FAIL" || verdict === "ERROR") return "HIGH";
        if (verdict === "WARN") return "MEDIUM";
        var s = clean.toLowerCase();
        if (s.indexOf("critical") !== -1 || s.indexOf("kritis") !== -1) return "CRITICAL";
        if (s.indexOf("security") !== -1 || s.indexOf("keamanan") !== -1) return "HIGH";
        return "INFO";
    }

    function _parseVerdict(reply) {
        var clean = _stripMdLoose(reply).replace(/\r/g, " ");
        // Normalisasi pola "**VERDICT:** WARN" / "VERDICT : WARN" / "VERDICT: **WARN**"
        clean = clean.replace(/VERDICT\s*[:\-–—]\s*/ig, "VERDICT: ");
        var m = clean.match(/VERDICT\s*:\s*[\[\]\(\)\{\}\*\_\`]*\s*(PASS|WARN|FAIL|ERROR|UNKNOWN)\b/i);
        if (m) return m[1].toUpperCase();
        // Fallback: kata kunci verdict di awal baris
        var m2 = clean.match(/(?:^|\n)\s*(?:\[\s*)?(PASS|WARN|FAIL|ERROR)\b/i);
        if (m2) return m2[1].toUpperCase();
        return "UNKNOWN";
    }

    // 4.1: deteksi pola unverified dari grounding-gate
    function _isUnverified(reply) {
        var s = String(reply || "");
        if (s.indexOf("BELUM TERVERIFIKASI") !== -1) return true;
        if (/\[REQUEST_READ\]/i.test(s)) return true;
        if (/UNVERIFIED|NOT VERIFIED|CANNOT VERIFY/i.test(s)) return true;
        return false;
    }

    // 4.1: downgrade hanya noise murni. HIGH/CRITICAL/FAIL tidak pernah diturunkan.
    function _shouldDowngradeUnverified(severity, verdict, reply) {
        if (!_isUnverified(reply)) return false;
        if (verdict !== "WARN") return false;
        if (severity === "CRITICAL" || severity === "HIGH") return false;
        return true;
    }

    // ===== PATCH 6: DAFTAR SIMBOL PROJECT =====
    // Untuk role callsite & logic: beri daftar nama fungsi/class dari file lain
    // agar tidak false-positive "fungsi tidak terdefinisi"
    function _extractSymbolsFromContent(content) {
        var out = [];
        var seen = {};
        var lines = String(content || "").split(/\r?\n/);
        var patterns = [
            /^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/,
            /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
            /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b/,
            /^\s*class\s+([A-Za-z_$][\w$]*)\b/
        ];
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            for (var p = 0; p < patterns.length; p++) {
                var m = line.match(patterns[p]);
                if (m && m[1]) {
                    var name = m[1];
                    if (!seen[name]) {
                        seen[name] = true;
                        out.push(name);
                    }
                    break;
                }
            }
        }
        return out;
    }

    function _buildProjectCollisionIndex(files) {
        if (!Array.isArray(files) || !files.length) return "";
        var cssSelMap = {};
        var idMap = {};
        var globalMap = {};

        files.forEach(function(f) {
            var path = f.path || "?";
            var content = String(f.content || "");
            var lang = (f.language || "").toLowerCase();
            var pLower = path.toLowerCase();
            var ext = pLower.includes(".") ? pLower.split(".").pop() : "";

            if (/css|scss|sass|less/.test(lang) || ext === "css" || ext === "scss" || ext === "sass") {
                var ruleRe = /([^{}\n]+?)\s*\{[^{}]*\}/g;
                var rm;
                while ((rm = ruleRe.exec(content)) !== null) {
                    var sel = rm[1].trim().replace(/\s+/g, " ");
                    if (!sel || sel.length > 80) continue;
                    if (sel.indexOf("@") === 0) continue;
                    sel.split(",").forEach(function(s) {
                        var one = s.trim().replace(/\s+/g, " ");
                        if (!one || one.length > 60) return;
                        if (!cssSelMap[one]) cssSelMap[one] = [];
                        if (cssSelMap[one].indexOf(path) === -1) cssSelMap[one].push(path);
                    });
                }
            }

            if (/html|htm/.test(lang) || ext === "html" || ext === "htm") {
                var idRe = /\bid\s*=\s*["']([^"']+)["']/g;
                var im;
                while ((im = idRe.exec(content)) !== null) {
                    var id = im[1].trim();
                    if (!id) continue;
                    if (!idMap[id]) idMap[id] = [];
                    if (idMap[id].indexOf(path) === -1) idMap[id].push(path);
                }
            }

            if (/js|javascript|gs|ts/.test(lang) || ext === "js" || ext === "gs" || ext === "ts") {
                var gRe = /^(?:export\s+)?(?:async\s+)?(?:function\s*\*?\s*|class\s+|(?:const|let|var)\s+)([A-Za-z_$][\w$]*)\b/gm;
                var gm;
                while ((gm = gRe.exec(content)) !== null) {
                    var name = gm[1];
                    if (!name) continue;
                    if (!globalMap[name]) globalMap[name] = [];
                    if (globalMap[name].indexOf(path) === -1) globalMap[name].push(path);
                }
            }
        });

        var dupSels = Object.keys(cssSelMap).filter(function(k) { return cssSelMap[k].length > 1; });
        var dupIds = Object.keys(idMap).filter(function(k) { return idMap[k].length > 1; });
        var dupGlobals = Object.keys(globalMap).filter(function(k) { return globalMap[k].length > 1; });

        var lines = [];
        lines.push("");
        lines.push("## Project Collision Index (deterministik dari scan kode)");
        lines.push("Duplikat di bawah dihitung otomatis dari scan file project. Duplikat muncul di >1 file = potensi tabrakan.");

        if (dupSels.length) {
            lines.push("");
            lines.push("### CSS Selector Duplikat (" + dupSels.length + ")");
            dupSels.slice(0, 50).forEach(function(sel) {
                lines.push("- `" + sel + "` -> " + cssSelMap[sel].join(", "));
            });
        }
        if (dupIds.length) {
            lines.push("");
            lines.push("### HTML ID Duplikat (" + dupIds.length + ")");
            dupIds.slice(0, 50).forEach(function(id) {
                lines.push("- `#" + id + "` -> " + idMap[id].join(", "));
            });
        }
        if (dupGlobals.length) {
            lines.push("");
            lines.push("### Global Identifier Duplikat (" + dupGlobals.length + ")");
            dupGlobals.slice(0, 50).forEach(function(name) {
                lines.push("- `" + name + "` -> " + globalMap[name].join(", "));
            });
        }
        if (!dupSels.length && !dupIds.length && !dupGlobals.length) {
            lines.push("");
            lines.push("- Tidak ada duplikat signifikan terdeteksi dari scan kode.");
        }
        return lines.join("\n");
    }

    function _buildProjectSymbolIndex(files) {
        if (!files || !files.length) return "";
        var lines = [];
        lines.push("");
        lines.push("## Simbol yang tersedia di project (dari file lain)");
        lines.push("Gunakan ini untuk verifikasi call-site lintas file. JANGAN laporkan 'fungsi X tidak terdefinisi' jika X ada di daftar ini.");
        var totalFiles = 0;
        for (var i = 0; i < files.length && totalFiles < 100; i++) {
            var f = files[i];
            var syms = _extractSymbolsFromContent(f.content);
            if (!syms.length) continue;
            lines.push("- " + (f.path || "(unknown)") + ": " + syms.slice(0, 25).join(", "));
            totalFiles++;
        }
        if (totalFiles === 0) return "";
        return lines.join("\n");
    }

    function _buildFileContext(file, allPaths, project) {
        var content = String(file.content || "");
        var shown = content;
        var truncated = false;
        if (content.length > 20000) {
            shown = content.slice(0, 12000) + "\n\n... [konten tengah dipotong, total " + content.length + " karakter] ...\n\n" + content.slice(-6000);
            truncated = true;
        }
        var lines = [];
        lines.push("File: " + (file.path || "(unknown)"));
        lines.push("Bahasa: " + (file.language || "text"));
        lines.push("Ukuran: " + content.length + " karakter" + (truncated ? " (dipotong untuk audit)" : ""));
        lines.push("Peran: " + (file.role || "manual") + " · Sumber: " + (file.source || "manual"));
        lines.push("");
        lines.push("## Konten file");
        lines.push("```" + (file.language || ""));
        lines.push(shown);
        lines.push("```");
        if (truncated) {
            lines.push("");
            lines.push("⚠️ KONTEN DIPOTONG: hanya 12000 char awal + 6000 char akhir dari total " + content.length + " karakter.");
            lines.push("Bagian tengah TIDAK diberikan ke kamu.");
            lines.push("");
            lines.push("ATURAN TAMBAHAN (melengkapi grounding-gate):");
            lines.push("- JANGAN laporkan syntax error, closure hilang, atau fungsi tak tertutup yang mungkin disebabkan pemotongan ini.");
            lines.push("- TETAP laporkan bug/celah keamanan/logika salah yang KAMU LIHAT di bagian yang diberikan.");
            lines.push("- Jika butuh verifikasi tengah, tulis VERDICT: WARN + ALASAN: 'butuh file lengkap untuk verifikasi X' — jangan klaim bug tanpa bukti.");
        }
        if (allPaths && allPaths.length > 1) {
            lines.push("");
            lines.push("## File lain di project");
            lines.push(allPaths.slice(0, 60).map(function (p) { return "- " + p; }).join("\n"));
        }
        if (project) {
            lines.push("");
            lines.push("## Info project");
            lines.push("Nama: " + (project.name || "-"));
            if (project.stack) lines.push("Stack: " + project.stack);
            if (project.description) lines.push("Deskripsi: " + project.description.slice(0, 500));
            if (project.knowledge) {
                lines.push("");
                lines.push("## PROJECT KNOWLEDGE (acuan utama — JANGAN laporkan sebagai bug jika perilaku kode SESUAI aturan bisnis di bawah ini)");
                var _kbTxt = String(project.knowledge).trim();
                if (_kbTxt.length > 40000) _kbTxt = _kbTxt.slice(0, 40000) + "\n... (dipotong)";
                lines.push(_kbTxt);
            }
        }
        return lines.join("\n");
    }

    var _SHARD_THRESHOLD = 16000;
    var _DEFAULT_MAX_SHARDS = 4;
    var _MAX_SHARDS_HARD = 8;

    function _splitTextByLines(content, targetChars, maxShards) {
        var lines = String(content || "").split("\n");
        var totalLines = lines.length;
        if (!totalLines) return [{ text: "", startLine: 1, endLine: 1 }];
        var totalChars = content.length;
        var shardCount = Math.max(1, Math.min(maxShards, Math.ceil(totalChars / targetChars)));
        if (shardCount <= 1) return [{ text: content, startLine: 1, endLine: totalLines }];
        var perShard = Math.ceil(totalLines / shardCount);
        var out = [];
        for (var i = 0; i < totalLines; i += perShard) {
            var start = i + 1;
            var end = Math.min(i + perShard, totalLines);
            out.push({ text: lines.slice(i, end).join("\n"), startLine: start, endLine: end });
        }
        return out;
    }

    function _buildFileContextSharded(file, allPaths, project, maxShards) {
        var content = String(file.content || "");
        var totalChars = content.length;
        var totalLines = content.split("\n").length;
        var allPathsBlock = "";
        if (allPaths && allPaths.length > 1) {
            allPathsBlock = "\n\n## File lain di project\n" + allPaths.slice(0, 60).map(function (p) { return "- " + p; }).join("\n");
        }
        var projBlock = "";
        if (project) {
            var plines = ["\n\n## Info project", "Nama: " + (project.name || "-")];
            if (project.stack) plines.push("Stack: " + project.stack);
            if (project.description) plines.push("Deskripsi: " + project.description.slice(0, 500));
            if (project.knowledge) {
                var _kbShard = String(project.knowledge).trim();
                if (_kbShard.length > 35000) _kbShard = _kbShard.slice(0, 35000) + "\n... (dipotong)";
                if (_kbShard) {
                    plines.push("");
                    plines.push("## PROJECT KNOWLEDGE (acuan utama — JANGAN laporkan sebagai bug jika perilaku kode SESUAI aturan bisnis di bawah ini)");
                    plines.push(_kbShard);
                }
            }
            projBlock = plines.join("\n");
        }
        if (totalChars <= _SHARD_THRESHOLD) {
            var one = _buildFileContext(file, allPaths, project);
            return [{ contextText: one, shardIndex: 1, shardTotal: 1, startLine: 1, endLine: totalLines }];
        }
        var safeMaxShards = Math.max(2, Math.min(_MAX_SHARDS_HARD, maxShards || _DEFAULT_MAX_SHARDS));
        var parts = _splitTextByLines(content, _SHARD_THRESHOLD, safeMaxShards);
        var shardTotal = parts.length;
        var out = [];
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            var lines = [];
            lines.push("File: " + (file.path || "(unknown)"));
            lines.push("Bahasa: " + (file.language || "text"));
            lines.push("Ukuran total: " + totalChars + " karakter (file besar — dipecah jadi " + shardTotal + " bagian)");
            lines.push("Peran: " + (file.role || "manual") + " · Sumber: " + (file.source || "manual"));
            lines.push("Bagian: " + (i + 1) + "/" + shardTotal + " (baris " + p.startLine + "–" + p.endLine + " dari " + totalLines + ")");
            lines.push("");
            lines.push("## Konten file (bagian ini saja)");
            lines.push("```" + (file.language || ""));
            lines.push(p.text);
            lines.push("```");
            lines.push("");
            lines.push("ATURAN TAMBAHAN (bagian shard):");
            lines.push("- Ini adalah POTONGAN file besar (bagian " + (i + 1) + "/" + shardTotal + "). Bagian lain tidak kamu lihat.");
            lines.push("- JANGAN laporkan 'fungsi tidak tertutup', 'kurung tidak balance', atau 'syntax error' yang mungkin hanya karena potongan.");
            lines.push("- TETAP laporkan bug/celah keamanan/logika salah yang terlihat di potongan ini.");
            lines.push("- Klaim soal simbol yang didefinisikan di luar bagian ini harus ditandai BELUM TERVERIFIKASI.");
            var ctx = lines.join("\n") + allPathsBlock + projBlock;
            out.push({ contextText: ctx, shardIndex: i + 1, shardTotal: shardTotal, startLine: p.startLine, endLine: p.endLine });
        }
        return out;
    }

    function _buildSystemPrompt(role) {
        var metaCore = (window.WorkspaceMetaSkills && typeof WorkspaceMetaSkills.buildCorePrompt === "function")
            ? WorkspaceMetaSkills.buildCorePrompt() : "";
        var lines = [
            role.prompt,
            "Jawab dalam Bahasa Indonesia. Format WAJIB:",
            "SEVERITY: CRITICAL | HIGH | MEDIUM | LOW | INFO",
            "VERDICT: PASS | WARN | FAIL | ERROR",
            "ALASAN: (maks 3 kalimat)",
            "DETAIL: (bullet, opsional)"
        ];
        if (metaCore) lines.push("\n## Aturan Kualitas (WAJIB)\n" + metaCore);
        lines.push("ATURAN BUKTI: Klaim hanya berdasarkan konten file yang diberikan. Jika konteks tidak cukup, tulis VERDICT: WARN dan jelaskan.");
        lines.push("PENTING: Daftar 'Simbol di file ini' (jika ada) adalah semua fungsi/variabel/class yang ADA di file — termasuk yang tidak tampak di snippet. JANGAN laporkan 'X tidak terdefinisi' jika X ada di daftar tersebut. Referensi ke fungsi/variabel dari daftar itu valid.");
        lines.push("Jika tidak ada temuan signifikan: SEVERITY: INFO, VERDICT: PASS.");
        return lines.join("\n");
    }

    // ===== PATCH 5: CACHE PER FILE HASH =====
    var _AUDIT_CACHE_KEY = "aiworkspace_audit_cache_v1";
    var _AUDIT_CACHE_MAX = 200;

    function _hashFile(content) {
        var h = 5381, s = String(content || "");
        for (var i = 0; i < s.length; i++) {
            h = ((h << 5) + h) + s.charCodeAt(i);
            h = h | 0;
        }
        return (h >>> 0).toString(16).padStart(8, "0");
    }

    function _loadAuditCache() {
        try { return JSON.parse(localStorage.getItem(_AUDIT_CACHE_KEY) || "{}"); }
        catch (e) { return {}; }
    }

    function _evictAuditCache(cache) {
        var keys = Object.keys(cache);
        if (keys.length <= _AUDIT_CACHE_MAX) return cache;
        var entries = keys.map(function (k) { return { key: k, at: cache[k].at || 0 }; });
        entries.sort(function (a, b) { return b.at - a.at; });
        var kept = {};
        entries.slice(0, _AUDIT_CACHE_MAX).forEach(function (e) { kept[e.key] = cache[e.key]; });
        return kept;
    }

    function _saveAuditCache(cache) {
        cache = _evictAuditCache(cache);
        try { localStorage.setItem(_AUDIT_CACHE_KEY, JSON.stringify(cache)); }
        catch (e) {
            var entries = Object.keys(cache).map(function (k) { return { key: k, at: cache[k].at || 0 }; });
            entries.sort(function (a, b) { return b.at - a.at; });
            var trimmed = {};
            entries.slice(0, Math.floor(_AUDIT_CACHE_MAX / 2)).forEach(function (e) { trimmed[e.key] = cache[e.key]; });
            try { localStorage.setItem(_AUDIT_CACHE_KEY, JSON.stringify(trimmed)); } catch (e2) {}
        }
    }

    function _cacheGet(file, roleId, suffix) {
        var cache = _loadAuditCache();
        var key = _hashFile(file.content) + "::" + roleId + (suffix || "");
        return cache[key] || null;
    }

    function _cacheSet(file, roleId, result, suffix) {
        var cache = _loadAuditCache();
        var key = _hashFile(file.content) + "::" + roleId + (suffix || "");
        cache[key] = {
            severity: result.severity,
            verdict: result.verdict,
            summary: String(result.summary || "").slice(0, 3000),
            provider: result.provider || "",
            model: result.model || "",
            unverified: !!result.unverified,
            downgraded: !!result.downgraded,
            at: Date.now(),
            filePath: file.path || ""
        };
        _saveAuditCache(cache);
    }

    function _clearAuditCache() {
        try { localStorage.removeItem(_AUDIT_CACHE_KEY); return true; }
        catch (e) { return false; }
    }

    function _exportAuditCache() {
        return JSON.stringify({
            version: 1,
            exportedAt: Date.now(),
            cache: _loadAuditCache()
        }, null, 2);
    }

    function _importAuditCache(jsonStr) {
        try {
            if (typeof jsonStr !== "string" || !jsonStr.trim()) return { ok: false, reason: "empty" };
            var parsed = JSON.parse(jsonStr);
            if (!parsed || typeof parsed !== "object" || parsed.version !== 1 || !parsed.cache || typeof parsed.cache !== "object") {
                return { ok: false, reason: "format" };
            }
            var incoming = parsed.cache;
            var current = _loadAuditCache();
            if (!current || typeof current !== "object") current = {};
            var merged = 0, replaced = 0, skipped = 0;
            Object.keys(incoming).forEach(function (k) {
                var entry = incoming[k];
                if (!entry || typeof entry !== "object" || typeof entry.severity !== "string" || typeof entry.verdict !== "string") {
                    skipped++;
                    return;
                }
                if (current[k]) replaced++; else merged++;
                current[k] = entry;
            });
            _saveAuditCache(current);
            return { ok: true, merged: merged, replaced: replaced, skipped: skipped };
        } catch (e) {
            return { ok: false, reason: "parse" };
        }
    }

    async function _callAuditRole(role, file, contextText, projectId, shardKey) {
        var _shardSuffix = "::" + (projectId || "") + "::" + (shardKey || "1/1");
        if (!role || !file) {
            return { severity: "INFO", verdict: "ERROR", summary: "Role atau file tidak tersedia.", unverified: false, downgraded: false };
        }
        if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
            return { severity: "INFO", verdict: "ERROR", summary: "ChatAdvanced tidak tersedia.", unverified: false, downgraded: false };
        }
        var _cached = _cacheGet(file, role.id, _shardSuffix);
        if (_cached) {
            return {
                severity: _cached.severity,
                verdict: _cached.verdict,
                summary: _cached.summary,
                provider: _cached.provider || "",
                model: _cached.model || "",
                durationMs: 0,
                unverified: !!_cached.unverified,
                downgraded: !!_cached.downgraded,
                fromCache: true
            };
        }
        var chain = [];
        if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") {
            try { chain = WorkspaceModels.resolveModelChain(role.mode || "coding", "", "auto"); } catch (e) {}
        }
        if (!chain || !chain.length) chain = [{ provider: "Gemini", modelId: "" }];
        var primary = chain[0];

        var payload = {
            action: "chat",
            provider: primary.provider,
            modelId: primary.modelId || "",
            modelCandidates: chain.map(function (m) { return { provider: m.provider, modelId: m.modelId || "" }; }),
            systemPrompt: _buildSystemPrompt(role),
            messages: [{ role: "user", content: contextText + "\n\nLakukan analisis sesuai peranmu. Jawab dengan SEVERITY / VERDICT / ALASAN / DETAIL." }],
            projectId: projectId || null
        };

        var t0 = Date.now();
        try {
            var data = await ChatAdvanced.requestWithFallback(payload);
            var reply = String(data.reply || "").trim();
            var verdict = _parseVerdict(reply);
            var severity = _parseSeverity(reply, verdict);
            var unverified = _isUnverified(reply);
            var downgraded = _shouldDowngradeUnverified(severity, verdict, reply);
            if (downgraded) severity = "INFO";
            if (window.WorkspaceCost && typeof WorkspaceCost.recordUsage === "function" && data.usage) {
                WorkspaceCost.recordUsage({
                    provider: data.usedProvider || primary.provider,
                    model: data.usedModelId || data.model || primary.modelId,
                    usage: data.usage,
                    chatId: null,
                    projectId: projectId || null,
                    fallbackUsed: !!data.fallbackUsed
                }).catch(function () {});
            }
            var _result = {
                severity: severity, verdict: verdict, summary: reply,
                provider: data.usedProvider || primary.provider,
                model: data.model || data.usedModelId || primary.modelId || "",
                durationMs: Date.now() - t0,
                unverified: unverified,
                downgraded: downgraded
            };
            if (_result.verdict !== "ERROR") _cacheSet(file, role.id, _result, _shardSuffix);
            return _result;
        } catch (e) {
            return {
                severity: "INFO", verdict: "ERROR",
                summary: "Gagal: " + (e && e.message ? e.message : String(e)),
                durationMs: Date.now() - t0,
                unverified: false,
                downgraded: false
            };
        }
    }

    function _ensureBackdrop() {
        var existing = document.getElementById("auditModalBackdrop");
        if (existing) existing.remove();
        var backdrop = document.createElement("div");
        backdrop.id = "auditModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML =
            '<div class="ui-modal" role="dialog" aria-modal="true" style="max-width:920px;max-height:95vh;overflow-y:auto;box-sizing:border-box;position:relative;">' +
            '<button type="button" id="auditModalXBtn" title="Tutup / Minimize" style="position:absolute;top:10px;right:10px;z-index:10;width:34px;height:34px;border-radius:50%;border:1px solid #3a4257;background:#1b2233;color:#e6e9f2;font-size:16px;font-weight:700;cursor:pointer;line-height:1;padding:0;">✕</button>' +
            '<button type="button" id="auditModalMinBtn" title="Minimize" style="position:absolute;top:10px;right:50px;z-index:10;width:34px;height:34px;border-radius:50%;border:1px solid #3a4257;background:#1b2233;color:#e6e9f2;font-size:16px;font-weight:700;cursor:pointer;line-height:1;padding:0;">—</button>' +
            '<h3 class="ui-modal-title" style="padding-right:88px;">🩺 Full Project Audit</h3>' +
            '<div id="auditStepOptions">' +
            '<div class="form-field"><label>Project target</label><select id="auditProjectSelect" class="text-input"></select></div>' +
            '<div class="form-field"><label>Mode audit</label><div style="display:flex;gap:12px;flex-wrap:wrap;">' +
            '<label style="display:flex;gap:6px;align-items:center;"><input type="radio" name="auditMode" value="quick" checked> Quick (1 file pilihan)</label>' +
            '<label style="display:flex;gap:6px;align-items:center;"><input type="radio" name="auditMode" value="full"> Full (semua file / batas)</label>' +
            '</div></div>' +
            '<div class="form-field" id="auditQuickFileField"><label>File yang diaudit</label><select id="auditQuickFileSelect" class="text-input"></select></div>' +
            '<div class="form-field" id="auditFullOpts" style="display:none;"><label>Pilih file yang diaudit (Full mode)</label><div class="button-row" style="gap:6px;margin-bottom:6px;"><button type="button" class="secondary-btn" id="auditFileSelectAllBtn" style="font-size:12px;padding:4px 10px;">Pilih Semua</button><button type="button" class="secondary-btn" id="auditFileClearAllBtn" style="font-size:12px;padding:4px 10px;">Kosongkan</button></div><div id="auditFileChecklistBox" style="max-height:200px;overflow-y:auto;border:1px solid #2b3244;border-radius:8px;padding:8px;background:#121622;font-size:12px;"><span class="muted-text">Pilih project dulu.</span></div></div>' +
            '<div class="form-field" id="auditShardField"><label>Maks shard per file besar (1 = tanpa sharding, default 4)</label><input type="number" id="auditMaxShardsInput" class="text-input" value="4" min="1" max="8"></div>' +
            '<div class="form-field"><label>Pilih AI Reviewer (role)</label><div id="auditRolesBox" style="display:grid;grid-template-columns:1fr 1fr;gap:4px;"></div><small class="muted-text">Setiap file diperiksa oleh tiap role. File &gt; ~16.000 karakter otomatis dipecah jadi beberapa bagian (shard) agar tidak terpotong; tiap bagian tetap diperiksa semua role. Contoh: 10 file × 3 role = 30 panggilan AI (~5-15 menit). Coba Quick dulu untuk uji.</small></div>' +
            '<div id="auditPrevSessionInfo" style="margin-bottom:6px;"></div>' +
            '<div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
            '<button type="button" class="primary-btn" id="auditRunBtn">🩺 Mulai Audit</button>' +
            '<button type="button" class="secondary-btn" id="auditUpdateBtn" title="Pakai cache file tidak berubah + gabungkan fix/status temuan lama">🔄 Update Audit (Incremental)</button>' +
            '<button type="button" class="secondary-btn" id="auditPauseBtn" style="display:none;">⏸ Pause Audit</button>' +
            '<button type="button" class="danger-btn" id="auditStopBtn" style="display:none;">⏹ Stop Audit</button>' +
            '</div>' +
            '<div class="button-row" style="flex-wrap:wrap;gap:6px;">' +
            '<button type="button" class="secondary-btn" id="auditHistoryBtn">📜 Riwayat Audit</button>' +
            '<button type="button" class="secondary-btn" id="auditLastReportBtn">📜 Lihat Laporan Terakhir</button>' +
            '<button type="button" class="secondary-btn" id="auditClearCacheBtn" title="Hapus cache hasil audit per file">🧹 Clear Cache</button>' +
            '<button type="button" class="secondary-btn" id="auditExportCacheBtn" title="Export cache ke file JSON">📤 Export Cache</button>' +
            '<button type="button" class="secondary-btn" id="auditImportCacheBtn" title="Import cache dari file JSON">📥 Import Cache</button>' +
            '<input type="file" id="auditImportCacheFile" accept="application/json,.json" style="display:none;">' +
            '</div>' +
            '</div>' +
            '<div id="auditStepResults" style="display:none;">' +
            '<div id="auditProgressBar" class="info-banner"></div>' +
            '<div id="auditSummaryBar" class="info-banner"></div>' +
            '<div id="auditFilterBar" class="button-row" style="flex-wrap:wrap;gap:4px;margin-bottom:6px;"></div>' +
            '<div id="auditBgPanel" class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:6px;display:none;">' +
            '<button type="button" class="secondary-btn" id="auditRecheckAllBtn" style="font-size:12px;padding:4px 10px;">🔄 Cek Ulang Semua</button>' +
            '<button type="button" class="secondary-btn" id="auditVerifyAllBtn" style="font-size:12px;padding:4px 10px;">🔎 Cek Validitas Semua</button>' +
            '<button type="button" class="danger-btn" id="auditStopBgBtn" style="display:none;font-size:12px;padding:4px 10px;">⏹ Stop</button>' +
            '<span id="auditBgStatus" class="muted-text" style="font-size:11px;"></span>' +
            '</div>' +
            '<div id="auditFindingsList"></div>' +
            '<div class="button-row" style="flex-wrap:wrap;gap:6px;margin-top:10px;">' +
            '<button type="button" class="secondary-btn" id="auditDownloadBtn">⬇ Download…</button>' +
            '<button type="button" class="primary-btn" id="auditCopyMdBtn">📋 Copy Laporan MD</button>' +
            '<button type="button" class="secondary-btn" id="auditSendChatBtn">💬 Kirim ke Chat</button>' +
            '<button type="button" class="secondary-btn" id="auditBackBtn">← Kembali</button>' +
            '</div>' +
            '</div>' +
            '</div>';
        document.body.appendChild(backdrop);
        requestAnimationFrame(function () { backdrop.classList.add("open"); });
        return backdrop;
    }

    function _showBgMini(mode, label) {
        var el = document.getElementById("auditBgMini");
        if (!el) {
            el = document.createElement("div");
            el.id = "auditBgMini";
            el.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483645;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:#1b2233;border:1px solid #49466f;box-shadow:0 10px 30px rgba(0,0,0,.5);color:#e6e9f2;font-size:12.5px;max-width:min(520px,calc(100vw - 32px));";
            document.body.appendChild(el);
        }
        el.dataset.mode = mode || "running";
        if (mode === "done") { el.style.borderColor = "#3fb950"; el.style.background = "#12261a"; }
        else if (mode === "error") { el.style.borderColor = "#f85149"; el.style.background = "#2a1416"; }
        else if (mode === "paused") { el.style.borderColor = "#e3b341"; el.style.background = "#2a2416"; }
        else { el.style.borderColor = "#49466f"; el.style.background = "#1b2233"; }
        var statusText = label || "🩺 Audit berjalan di latar belakang";
        var btns = "";
        if (_state.isRunning) {
            if (_state.isPaused) {
                btns += '<button type="button" data-mini-btn="resume" title="Lanjut" style="background:#1f3a30;border:1px solid #2f6f57;color:#7be0b0;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;">▶</button>';
            } else {
                btns += '<button type="button" data-mini-btn="pause" title="Jeda" style="background:#3a3320;border:1px solid #7a6a3d;color:#f0cf86;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;">⏸</button>';
            }
            btns += '<button type="button" data-mini-btn="stop" title="Stop" style="background:#3a1f29;border:1px solid #7a3d4f;color:#ffb3c1;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;">⏹</button>';
        }
        el.innerHTML = '<span class="audit-mini-label" style="cursor:pointer;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(statusText) + '</span>' + btns;
        var labelEl = el.querySelector(".audit-mini-label");
        if (labelEl) {
            labelEl.onclick = function () {
                if (!_state.backdrop || !document.body.contains(_state.backdrop)) { el.remove(); return; }
                _state.backdrop.style.display = "";
                requestAnimationFrame(function () { _state.backdrop.classList.add("open"); });
                _state.minimized = false;
                el.remove();
            };
        }
        var pauseMini = el.querySelector('[data-mini-btn="pause"]');
        if (pauseMini) pauseMini.onclick = function (e) {
            e.stopPropagation();
            if (!_state.isRunning) return;
            _state.isPausedManual = true;
            _state.isPaused = true;
            _updatePauseUI();
            _saveSessionNow("paused").catch(function(){});
            if (typeof uiToast === "function") uiToast("⏸ Audit dijeda manual. Klik ▶ untuk lanjut.", "info", 2200);
            _showBgMini("paused", "⏸ Dijeda — " + (_state.processedTasks || 0) + "/" + (_state.totalTasks || 0) + " selesai");
        };
        var resumeMini = el.querySelector('[data-mini-btn="resume"]');
        if (resumeMini) resumeMini.onclick = function (e) {
            e.stopPropagation();
            if (!_state.isRunning) return;
            _state.isPausedManual = false;
            _state.offlinePaused = false;
            _state.isPaused = false;
            _updatePauseUI();
            if (typeof uiToast === "function") uiToast("▶️ Audit dilanjutkan.", "info", 2000);
            _showBgMini("running", "🩺 Audit berjalan (" + (_state.processedTasks || 0) + "/" + (_state.totalTasks || 0) + ")");
        };
        var stopMini = el.querySelector('[data-mini-btn="stop"]');
        if (stopMini) stopMini.onclick = function (e) {
            e.stopPropagation();
            _state.abortRequested = true;
            _state.isPaused = false;
            _state.isPausedManual = false;
            _state.offlinePaused = false;
            if (typeof uiToast === "function") uiToast("⏹ Menghentikan audit...", "info", 2000);
        };
    }

    function _hideBgMini() {
        var el = document.getElementById("auditBgMini");
        if (el) el.remove();
    }

    function _close(bd) {
        if (_state.isRunning) {
            bd.classList.remove("open");
            bd.style.display = "none";
            _state.minimized = true;
            _showBgMini(_state.isPaused ? "paused" : "running", _state.isPaused ? "⏸ Dijeda — klik untuk buka" : "🩺 Audit berjalan di latar belakang — klik untuk buka");
            if (typeof uiToast === "function") uiToast(_state.isPaused ? "Modal diminimalkan. Audit dijeda." : "Modal diminimalkan. Audit tetap jalan.", "info", 2600);
            return;
        }
        _hideBgMini();
        bd.classList.remove("open");
        setTimeout(function () { bd.remove(); }, 180);
    }

    async function _loadProjectsIntoSelect(bd) {
        var sel = bd.querySelector("#auditProjectSelect");
        if (!sel) return;
        var projects = [];
        try { if (window.WorkspaceDB) projects = await WorkspaceDB.getAllProjects(); } catch (e) {}
        if (!projects.length) { sel.innerHTML = '<option value="">-- Belum ada project --</option>'; return; }
        sel.innerHTML = projects.map(function (p) {
            return '<option value="' + _esc(p.id) + '"' + (p.id === _state.currentProjectId ? " selected" : "") + '>' + _esc(p.name || p.id) + '</option>';
        }).join("");
        sel.addEventListener("change", function () {
            _state.currentProjectId = sel.value;
            _loadFileList(bd);
            _loadFileChecklist(bd);
            _refreshPrevSessionInfo(bd).catch(function () {});
        });
    }

    async function _loadFileList(bd) {
        var sel = bd.querySelector("#auditQuickFileSelect");
        if (!sel || !_state.currentProjectId) return;
        sel.innerHTML = '<option value="">-- Memuat file... --</option>';
        try {
            var files = await WorkspaceDB.getFilesByProject(_state.currentProjectId);
            if (!files.length) { sel.innerHTML = '<option value="">-- Project belum punya file --</option>'; return; }
            files.sort(function (a, b) { return String(a.path || "").localeCompare(String(b.path || "")); });
            sel.innerHTML = files.map(function (f) {
                var size = String(f.content || "").length;
                return '<option value="' + _esc(f.id) + '">' + _esc(f.path || "(unknown)") + ' (' + size + ' char)</option>';
            }).join("");
        } catch (e) { sel.innerHTML = '<option value="">-- Gagal memuat file --</option>'; }
    }

    async function _refreshPrevSessionInfo(bd) {
        var sel = bd.querySelector("#auditProjectSelect");
        var infoEl = bd.querySelector("#auditPrevSessionInfo");
        var updBtn = bd.querySelector("#auditUpdateBtn");
        if (!infoEl || !sel) return;
        var pid = sel.value;
        if (!pid) { infoEl.innerHTML = ""; if (updBtn) updBtn.disabled = true; return; }
        var sessions = [];
        try {
            if (window.WorkspaceDB && typeof WorkspaceDB.getAuditSessionsByProject === "function") {
                sessions = await WorkspaceDB.getAuditSessionsByProject(pid);
            }
        } catch (e) { sessions = []; }
        sessions = (sessions || []).filter(function(x) { return x && x.kind !== "deep-review"; });
        if (!sessions || !sessions.length) {
            infoEl.innerHTML = '<span class="muted-text">Belum ada sesi audit sebelumnya untuk project ini.</span>';
            if (updBtn) updBtn.disabled = true;
            return;
        }
        sessions.sort(function (a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); });
        var s = sessions[0];
        var total = (s.findings || []).length;
        var withFix = (s.findings || []).filter(function (f) { return f.fix; }).length;
        infoEl.innerHTML = '<div class="info-banner" style="margin-bottom:6px;">Sesi terakhir: ' + new Date(s.updatedAt || s.createdAt || 0).toLocaleString() + ' · ' + total + ' temuan (' + withFix + ' punya fix) · status ' + _esc(s.status || "-") + '. <strong>Update Audit</strong> akan memakai cache file tidak berubah + menggabungkan fix/status temuan lama.</div>';
        if (updBtn) updBtn.disabled = false;
    }

    function _bindEvents(bd) {
        var xBtn = bd.querySelector("#auditModalXBtn");
        if (xBtn) xBtn.addEventListener("click", function () { _close(bd); });
        var minBtn = bd.querySelector("#auditModalMinBtn");
        if (minBtn) minBtn.addEventListener("click", function () { _close(bd); });
        bd.addEventListener("click", function (e) { if (e.target === bd) _close(bd); });

        var rolesBox = bd.querySelector("#auditRolesBox");
        if (rolesBox) {
            var defaults = ["bug", "security", "reviewer"];
            rolesBox.innerHTML = AUDIT_ROLES.map(function (r) {
                var checked = defaults.indexOf(r.id) !== -1;
                return '<label style="display:flex;gap:6px;align-items:center;padding:3px 0;"><input type="checkbox" data-audit-role="' + r.id + '"' + (checked ? " checked" : "") + '> <span>' + r.emoji + ' ' + _esc(r.name) + '</span></label>';
            }).join("");
        }

        bd.querySelectorAll('input[name="auditMode"]').forEach(function (radio) {
            radio.addEventListener("change", function () {
                var isFull = bd.querySelector('input[name="auditMode"]:checked').value === "full";
                bd.querySelector("#auditQuickFileField").style.display = isFull ? "none" : "";
                bd.querySelector("#auditFullOpts").style.display = isFull ? "" : "none";
                if (isFull) _loadFileChecklist(bd).catch(function () {});
            });
        });

        var _selAll = bd.querySelector("#auditFileSelectAllBtn");
        if (_selAll) _selAll.addEventListener("click", function () {
            bd.querySelectorAll("[data-audit-pick-file]").forEach(function (cb) { cb.checked = true; });
            _syncSelectedFilesFromChecklist(bd);
        });
        var _clrAll = bd.querySelector("#auditFileClearAllBtn");
        if (_clrAll) _clrAll.addEventListener("click", function () {
            bd.querySelectorAll("[data-audit-pick-file]").forEach(function (cb) { cb.checked = false; });
            _syncSelectedFilesFromChecklist(bd);
        });

        var runBtn = bd.querySelector("#auditRunBtn");
        if (runBtn) runBtn.addEventListener("click", function () { _runAudit(bd); });

        var updBtn = bd.querySelector("#auditUpdateBtn");
        if (updBtn) updBtn.addEventListener("click", function () {
            _state.forceIncremental = true;
            _runAudit(bd);
        });

        var _rcAll = bd.querySelector("#auditRecheckAllBtn");
        if (_rcAll) _rcAll.addEventListener("click", function () {
            var fb = bd.querySelector("#auditFilterBar");
            _recheckAllFindings(bd, _state.findings, (fb && fb.dataset.currentFilter) || "ALL");
        });
        var _vfAll = bd.querySelector("#auditVerifyAllBtn");
        if (_vfAll) _vfAll.addEventListener("click", function () {
            var fb = bd.querySelector("#auditFilterBar");
            _verifyAllFindings(bd, _state.findings, (fb && fb.dataset.currentFilter) || "ALL");
        });
        var _stopBg = bd.querySelector("#auditStopBgBtn");
        if (_stopBg) _stopBg.addEventListener("click", function () {
            _state.recheckAllAbort = true;
            _state.verifyAllAbort = true;
            if (typeof uiToast === "function") uiToast("⏹ Menghentikan proses...", "info", 2000);
        });
        var stopBtn = bd.querySelector("#auditStopBtn");
        if (stopBtn) stopBtn.addEventListener("click", function () {
            _state.abortRequested = true;
            _state.isPaused = false;
            if (typeof uiToast === "function") uiToast("⏹ Menghentikan audit...", "info", 2000);
        });

        var pauseBtn = bd.querySelector("#auditPauseBtn");
        if (pauseBtn) pauseBtn.addEventListener("click", function () {
            if (!_state.isRunning) return;
            if (_state.offlinePaused) {
                if (typeof uiToast === "function") uiToast("📴 Masih offline. Audit akan lanjut otomatis saat online.", "info", 2400);
                return;
            }
            if (_state.isPaused) {
                _state.isPaused = false;
                _state.isPausedManual = false;
            } else {
                _state.isPaused = true;
                _state.isPausedManual = true;
                _saveSessionNow("paused").catch(function(){});
            }
            _updatePauseUI();
            if (_state.minimized) _showBgMini(_state.isPaused ? "paused" : "running", _state.isPaused ? "⏸ Dijeda — " + _state.processedTasks + "/" + _state.totalTasks : "🩺 Audit berjalan (" + _state.processedTasks + "/" + _state.totalTasks + ")");
            if (typeof uiToast === "function") uiToast(_state.isPaused ? "⏸ Audit dijeda manual." : "▶️ Audit dilanjutkan.", "info", 2000);
        });

        var histBtn = bd.querySelector("#auditHistoryBtn");
        if (histBtn) histBtn.addEventListener("click", function () {
            _openAuditHistoryModal(_state.currentProjectId);
        });

        var lastBtn = bd.querySelector("#auditLastReportBtn");
        if (lastBtn) lastBtn.addEventListener("click", function () {
            var report = loadLastReport();
            if (!report) { if (typeof uiToast === "function") uiToast("Belum ada laporan audit tersimpan.", "info", 2200); return; }
            _state.findings = report.findings || [];
            bd.querySelector("#auditStepOptions").style.display = "none";
            bd.querySelector("#auditStepResults").style.display = "";
            bd.querySelector("#auditProgressBar").textContent = "📜 Laporan terakhir (" + new Date(report.at).toLocaleString() + ") — " + (report.projectName || "");
            _showResults(bd, _state.findings);
        });

        var clearBtn = bd.querySelector("#auditClearCacheBtn");
        if (clearBtn) clearBtn.addEventListener("click", function () {
            if (_state.isRunning) {
                if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2000);
                return;
            }
            if (_clearAuditCache()) {
                if (typeof uiToast === "function") uiToast("🧹 Cache audit dihapus. Audit berikutnya akan cold start.", "success", 2600);
            }
        });

        var exportBtn = bd.querySelector("#auditExportCacheBtn");
        if (exportBtn) exportBtn.addEventListener("click", function () {
            var json = _exportAuditCache();
            try {
                var blob = new Blob([json], { type: "application/json" });
                var url = URL.createObjectURL(blob);
                var a = document.createElement("a");
                a.href = url;
                a.download = "aiworkspace_audit_cache_" + new Date().toISOString().slice(0, 10) + ".json";
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
                if (typeof uiToast === "function") uiToast("📤 Cache diexport (" + json.length + " char).", "success", 2400);
            } catch (e) {
                if (typeof uiToast === "function") uiToast("Gagal export: " + e.message, "error", 2600);
            }
        });

        var importBtn = bd.querySelector("#auditImportCacheBtn");
        var importFile = bd.querySelector("#auditImportCacheFile");
        if (importBtn && importFile) {
            importBtn.addEventListener("click", function () { importFile.click(); });
            importFile.addEventListener("change", function () {
                var f = importFile.files && importFile.files[0];
                if (!f) return;
                var reader = new FileReader();
                reader.onload = function () {
                    var res = _importAuditCache(String(reader.result || ""));
                    if (res.ok) {
                        var _msg = "📥 Cache diimport: " + res.merged + " baru, " + res.replaced + " ditimpa";
                        if (res.skipped) _msg += ", " + res.skipped + " entri tidak valid dilewati";
                        if (typeof uiToast === "function") uiToast(_msg + ".", "success", 3400);
                    } else {
                        if (typeof uiToast === "function") uiToast("Import gagal: " + res.reason, "error", 2600);
                    }
                    importFile.value = "";
                };
                reader.readAsText(f);
            });
        }

        var dlBtn = bd.querySelector("#auditDownloadBtn");
        if (dlBtn) dlBtn.addEventListener("click", function () { _openAuditDownloadModal(bd); });

        var copyBtn = bd.querySelector("#auditCopyMdBtn");
        if (copyBtn) copyBtn.addEventListener("click", function () {
            var md = exportMarkdown({ at: Date.now(), projectName: _state.currentProjectName, findings: _state.findings });
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(md).then(function () {
                    if (typeof uiToast === "function") uiToast("Laporan audit disalin (" + md.length + " char).", "success", 2400);
                }).catch(function () {
                    if (typeof uiToast === "function") uiToast("Gagal menyalin. Salin manual.", "error", 2600);
                });
            }
        });

        var sendBtn = bd.querySelector("#auditSendChatBtn");
        if (sendBtn) sendBtn.addEventListener("click", function () {
            var md = exportMarkdown({ at: Date.now(), projectName: _state.currentProjectName, findings: _state.findings });
            if (typeof prefillChatPrompt === "function") prefillChatPrompt("# [Full Audit] Temuan\n\n" + md);
            else if (typeof uiToast === "function") uiToast("prefillChatPrompt tidak tersedia.", "error", 2600);
        });

        var backBtn = bd.querySelector("#auditBackBtn");
        if (backBtn) backBtn.addEventListener("click", function () {
            if (_state.isRunning) { if (typeof uiToast === "function") uiToast("Tunggu audit selesai.", "info", 2000); return; }
            bd.querySelector("#auditStepResults").style.display = "none";
            bd.querySelector("#auditStepOptions").style.display = "";
        });

        // C3: consolidate cache actions into ⋯ Cache
        try {
            var _histBtnC3 = bd.querySelector("#auditHistoryBtn");
            if (_histBtnC3 && _histBtnC3.parentElement && window._collapseIntoMoreMenu) {
                var _cacheMenuC3 = window._collapseIntoMoreMenu(bd, ["auditClearCacheBtn", "auditExportCacheBtn", "auditImportCacheBtn"], "⋯ Cache");
                if (_cacheMenuC3) _histBtnC3.parentElement.appendChild(_cacheMenuC3);
            }
        } catch (_c3e) { console.warn("[c3] audit cache menu:", _c3e); }
    }

    function _computeCounts(findings) {
        var c = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
        findings.forEach(function (f) { if (f.resolved) return; if (c[f.severity] != null) c[f.severity]++; });
        return c;
    }

    function _openAuditDownloadModal(bd) {
        var old = document.getElementById("auditDownloadBackdrop");
        if (old) old.remove();
        var allFindings = _dedupeFindings(_state.findings);
        var filterBar = bd ? bd.querySelector("#auditFilterBar") : null;
        var curFilter = (filterBar && filterBar.dataset.currentFilter) || "ALL";
        var sevs = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];
        var counts = _computeCounts(allFindings);
        var filesSet = {};
        allFindings.forEach(function (f) { if (f.file) filesSet[f.file] = true; });
        var fileList = Object.keys(filesSet).sort();
        var bdEl = document.createElement("div");
        bdEl.id = "auditDownloadBackdrop";
        bdEl.className = "ui-modal-backdrop";
        bdEl.style.zIndex = "2147483643";
        bdEl.innerHTML =
            '<div class="ui-modal" role="dialog" aria-modal="true" style="max-width:640px;max-height:92vh;overflow-y:auto;box-sizing:border-box;">' +
            '<h3 class="ui-modal-title">⬇ Download Laporan Audit</h3>' +
            '<div class="muted-text" style="margin-bottom:8px;">Pilih severity dan file yang mau diunduh. Total temuan: ' + allFindings.length + '.</div>' +
            '<div class="form-field"><label>Severity</label><div id="auditDlSevs" style="display:grid;grid-template-columns:1fr 1fr;gap:4px;"></div>' +
            '<div class="button-row" style="margin-top:6px;gap:6px;"><button type="button" class="secondary-btn" id="auditDlNoInfoBtn" style="font-size:12px;padding:4px 10px;">Tanpa INFO</button>' +
            '<button type="button" class="secondary-btn" id="auditDlAllSevBtn" style="font-size:12px;padding:4px 10px;">Centang Semua</button></div></div>' +
            '<div class="form-field"><label>File (opsional)</label><div id="auditDlFiles" style="max-height:160px;overflow-y:auto;border:1px solid #2b3244;border-radius:8px;padding:8px;background:#121622;font-size:12px;"></div>' +
            '<div class="button-row" style="margin-top:6px;gap:6px;"><button type="button" class="secondary-btn" id="auditDlAllFilesBtn" style="font-size:12px;padding:4px 10px;">Centang Semua File</button>' +
            '<button type="button" class="secondary-btn" id="auditDlNoFilesBtn" style="font-size:12px;padding:4px 10px;">Kosongkan File</button></div></div>' +
            '<div class="ui-modal-actions">' +
            '<button type="button" class="secondary-btn" id="auditDlCancelBtn">Batal</button>' +
            '<button type="button" class="primary-btn" id="auditDlGoBtn">⬇ Download</button>' +
            '</div></div>';
        document.body.appendChild(bdEl);
        requestAnimationFrame(function () { bdEl.classList.add("open"); });
        var close = function () { bdEl.classList.remove("open"); setTimeout(function () { bdEl.remove(); }, 180); };
        bdEl.addEventListener("click", function (e) { if (e.target === bdEl) close(); });
        bdEl.querySelector("#auditDlCancelBtn").addEventListener("click", close);
        var sevBox = bdEl.querySelector("#auditDlSevs");
        sevBox.innerHTML = sevs.map(function (s) {
            var checked = (curFilter === "ALL") ? (s !== "INFO" ? "checked" : "") : (s === curFilter ? "checked" : "");
            return '<label style="display:flex;align-items:center;gap:6px;padding:3px 0;cursor:pointer;"><input type="checkbox" data-audit-dl-sev="' + s + '" ' + checked + '> <span>' + s + ' <span class="muted-text">(' + (counts[s] || 0) + ')</span></span></label>';
        }).join("");
        var filesBox = bdEl.querySelector("#auditDlFiles");
        if (!fileList.length) {
            filesBox.innerHTML = '<span class="muted-text">Tidak ada file.</span>';
        } else {
            filesBox.innerHTML = fileList.map(function (p) {
                return '<label style="display:flex;align-items:center;gap:6px;padding:2px 0;cursor:pointer;"><input type="checkbox" data-audit-dl-file="' + _esc(p) + '" checked> <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(p) + '</span></label>';
            }).join("");
        }
        bdEl.querySelector("#auditDlNoInfoBtn").addEventListener("click", function () {
            var cb = bdEl.querySelector('[data-audit-dl-sev="INFO"]');
            if (cb) cb.checked = false;
        });
        bdEl.querySelector("#auditDlAllSevBtn").addEventListener("click", function () {
            bdEl.querySelectorAll("[data-audit-dl-sev]").forEach(function (cb) { cb.checked = true; });
        });
        bdEl.querySelector("#auditDlAllFilesBtn").addEventListener("click", function () {
            bdEl.querySelectorAll("[data-audit-dl-file]").forEach(function (cb) { cb.checked = true; });
        });
        bdEl.querySelector("#auditDlNoFilesBtn").addEventListener("click", function () {
            bdEl.querySelectorAll("[data-audit-dl-file]").forEach(function (cb) { cb.checked = false; });
        });
        bdEl.querySelector("#auditDlGoBtn").addEventListener("click", function () {
            var chosenSev = {};
            bdEl.querySelectorAll("[data-audit-dl-sev]:checked").forEach(function (cb) { chosenSev[cb.getAttribute("data-audit-dl-sev")] = true; });
            var chosenFiles = {};
            var anyFileChecked = false;
            bdEl.querySelectorAll("[data-audit-dl-file]").forEach(function (cb) {
                if (cb.checked) { anyFileChecked = true; chosenFiles[cb.getAttribute("data-audit-dl-file")] = true; }
            });
            if (!Object.keys(chosenSev).length) { if (typeof uiToast === "function") uiToast("Pilih minimal 1 severity.", "error", 2200); return; }
            var subset = allFindings.filter(function (f) {
                if (!chosenSev[f.severity]) return false;
                if (anyFileChecked && !chosenFiles[f.file]) return false;
                return true;
            });
            if (!subset.length) { if (typeof uiToast === "function") uiToast("Tidak ada temuan yang cocok dengan pilihan.", "info", 2400); return; }
            var md = exportMarkdown({ at: Date.now(), projectName: _state.currentProjectName, findings: subset });
            var sevLabel = Object.keys(chosenSev).join("-").toLowerCase();
            var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
            _downloadAuditText(md, "audit-" + sevLabel + "-" + stamp + ".md");
            if (typeof uiToast === "function") uiToast("⬇ Download " + subset.length + " temuan (" + sevLabel + ").", "success", 2800);
            close();
        });
    }

    // ===== PATCH 7: DEDUPE DETERMINISTIK =====
    // Temuan dari role berbeda dengan prefix summary sama (per file) = masalah yang sama.
    // Digabung jadi 1 kartu: severity tertinggi, semua role disebut, detail bisa di-expand.
    var _SEV_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
    function _sevRank(s) { return _SEV_ORDER[s] != null ? _SEV_ORDER[s] : 9; }

    function _dedupeKey(f) {
        var norm = String(f.summary || "")
            .toLowerCase()
            .replace(/\s+/g, " ")
            .replace(/[\.,;:!?]+/g, " ")
            .trim()
            .slice(0, 80);
        var shardTag = (f.shardTotal && f.shardTotal > 1) ? ("::s" + f.shardIndex + "/" + f.shardTotal) : "";
        return String(f.file || "") + shardTag + "::" + norm;
    }

    function _dedupeFindings(findings) {
        if (!findings || !findings.length) return [];
        var byKey = new Map();
        for (var i = 0; i < findings.length; i++) {
            var f = findings[i];
            var key = _dedupeKey(f);
            if (!byKey.has(key)) {
                byKey.set(key, {
                    findingId: f.findingId || "",
                    originals: [f],
                    file: f.file,
                    fileId: f.fileId,
                    role: f.role,
                    roleId: f.roleId,
                    emoji: f.emoji,
                    severity: f.severity,
                    verdict: f.verdict,
                    summary: f.summary,
                    provider: f.provider || "",
                    durationMs: f.durationMs || 0,
                    unverified: !!f.unverified,
                    downgraded: !!f.downgraded,
                    fromCache: !!f.fromCache,
                    shardIndex: f.shardIndex || 0,
                    shardTotal: f.shardTotal || 1,
                    startLine: f.startLine || 0,
                    endLine: f.endLine || 0,
                    status: f.status || "open",
                    resolved: !!f.resolved,
                    resolvedAt: f.resolvedAt || 0,
                    fix: f.fix || null,
                    fixGeneratedAt: f.fixGeneratedAt || 0,
                    fixQueuedAt: f.fixQueuedAt || 0,
                    fixAppliedAt: f.fixAppliedAt || 0,
                    verify: f.verify || null,
                    recheckStatus: f.recheckStatus || "",
                    recheckedAt: f.recheckedAt || 0,
                    recheckModel: f.recheckModel || "",
                    recheckProvider: f.recheckProvider || "",
                    fileHashAtCheck: f.fileHashAtCheck || "",
                    mergedCount: 1,
                    allRoles: [{ name: f.role, emoji: f.emoji || "•", roleId: f.roleId }],
                    mergedSummaries: [{
                        role: f.role, emoji: f.emoji || "•",
                        severity: f.severity, verdict: f.verdict, summary: f.summary
                    }]
                });
            } else {
                var ex = byKey.get(key);
                ex.originals.push(f);
                ex.mergedCount++;
                ex.allRoles.push({ name: f.role, emoji: f.emoji || "•", roleId: f.roleId });
                ex.mergedSummaries.push({
                    role: f.role, emoji: f.emoji || "•",
                    severity: f.severity, verdict: f.verdict, summary: f.summary
                });
                if (_sevRank(f.severity) < _sevRank(ex.severity)) {
                    ex.severity = f.severity;
                    ex.verdict = f.verdict;
                    ex.summary = f.summary;
                    ex.provider = f.provider || ex.provider;
                    ex.durationMs = f.durationMs || 0;
                }
                if (f.unverified) ex.unverified = true;
                if (!f.fromCache) ex.fromCache = false;
                if (f.resolved) ex.resolved = true;
                if (f.resolvedAt && !ex.resolvedAt) ex.resolvedAt = f.resolvedAt;
                if (!ex.fix && f.fix) ex.fix = f.fix;
                if (f.fixGeneratedAt && !ex.fixGeneratedAt) ex.fixGeneratedAt = f.fixGeneratedAt;
                if (f.fixQueuedAt && !ex.fixQueuedAt) ex.fixQueuedAt = f.fixQueuedAt;
                if (f.fixAppliedAt && !ex.fixAppliedAt) ex.fixAppliedAt = f.fixAppliedAt;
                if (!ex.verify && f.verify) ex.verify = f.verify;
                if (!ex.recheckStatus && f.recheckStatus) ex.recheckStatus = f.recheckStatus;
                if (f.recheckedAt && !ex.recheckedAt) ex.recheckedAt = f.recheckedAt;
                if (!ex.recheckModel && f.recheckModel) ex.recheckModel = f.recheckModel;
                if (!ex.recheckProvider && f.recheckProvider) ex.recheckProvider = f.recheckProvider;
                if (!ex.fileHashAtCheck && f.fileHashAtCheck) ex.fileHashAtCheck = f.fileHashAtCheck;
                if (f.status && ex.status === "open") ex.status = f.status;
            }
        }
        var out = [];
        byKey.forEach(function (item) {
            if (item.mergedCount > 1) {
                item.emoji = item.allRoles.map(function (r) { return r.emoji; }).join("");
                item.role = item.allRoles.map(function (r) { return r.name; }).join(", ");
            }
            out.push(item);
        });
        return out;
    }

    function _sessionSnapshot() {
        var st = _state;
        if (!st.session) return null;
        return {
            id: st.session.id,
            projectId: st.session.projectId,
            projectName: st.session.projectName,
            mode: st.session.mode,
            roles: (st.session.roles || []).slice(),
            selectedFileIds: (st.selectedFileIds || []).slice(),
            tasks: st.tasks.map(function(t) { return Object.assign({}, t); }),
            doneTaskIds: Object.keys(st.doneTaskIds),
            findings: st.findings.slice(),
            counts: _computeCounts(st.findings),
            status: st.session.status,
            createdAt: st.session.createdAt,
            updatedAt: Date.now()
        };
    }

    async function _saveSessionNow(status) {
        if (!_state.session) return;
        if (status) _state.session.status = status;
        var snap = _sessionSnapshot();
        try {
            if (window.WorkspaceDB && typeof WorkspaceDB.saveAuditSession === "function") {
                await WorkspaceDB.saveAuditSession(snap);
            } else {
                try { localStorage.setItem("aiworkspace_audit_session_v1", JSON.stringify(snap)); } catch (e) {}
            }
        } catch (e) { console.warn("[audit] save session gagal:", e); }
    }

    function _scheduleSessionSave() {
        if (!_state.session) return;
        if (_state._checkpointTimer) return;
        _state._checkpointTimer = setTimeout(function() {
            _state._checkpointTimer = null;
            _saveSessionNow().catch(function(){});
        }, 500);
    }

    function _updatePauseUI() {
        if (!_state.backdrop) return;
        var btn = _state.backdrop.querySelector("#auditPauseBtn");
        if (!btn) return;
        if (!_state.isRunning) {
            btn.textContent = "⏸ Pause Audit";
            btn.disabled = false;
            return;
        }
        if (_state.offlinePaused) {
            btn.textContent = "📴 Offline — auto-resume";
            btn.disabled = true;
        } else if (_state.isPaused) {
            btn.textContent = "▶️ Resume Audit";
            btn.disabled = false;
        } else {
            btn.textContent = "⏸ Pause Audit";
            btn.disabled = false;
        }
    }

    function _hookOfflineAutoPause() {
        if (_state._offlineHooked) return;
        _state._offlineHooked = true;
        window.addEventListener("offline", function() {
            if (_state.isRunning && !_state.isPausedManual && !_state.abortRequested) {
                _state.offlinePaused = true;
                _state.isPaused = true;
                _updatePauseUI();
                if (typeof uiToast === "function") uiToast("📴 Offline — audit dijeda otomatis. Akan lanjut saat online.", "info", 3200);
                _saveSessionNow("paused").catch(function(){});
            }
        });
        window.addEventListener("online", function() {
            if (_state.offlinePaused && !_state.isPausedManual && _state.isRunning) {
                _state.offlinePaused = false;
                _state.isPaused = false;
                _updatePauseUI();
                if (typeof uiToast === "function") uiToast("🌐 Online — audit dilanjutkan otomatis.", "success", 2800);
            }
        });
    }

    async function _markStaleAuditSessions() {
        if (_state._staleChecked) return;
        _state._staleChecked = true;
        if (_state.isRunning) return;
        try {
            if (!window.WorkspaceDB || typeof WorkspaceDB.getAllAuditSessions !== "function") return;
            var all = await WorkspaceDB.getAllAuditSessions();
            var stale = all.filter(function(s) { return s && s.status === "running"; });
            for (var i = 0; i < stale.length; i++) {
                stale[i].status = "interrupted";
                await WorkspaceDB.saveAuditSession(stale[i]).catch(function(){});
            }
        } catch (e) {}
    }

    async function _loadExcludeFilesList(bd) {
        var box = bd.querySelector("#auditExcludeFilesBox");
        if (!box || !_state.currentProjectId) return;
        var project = null;
        try { project = await WorkspaceDB.getProject(_state.currentProjectId); } catch (e) {}
        var files = [];
        try { files = await WorkspaceDB.getFilesByProject(_state.currentProjectId); } catch (e) {}
        if (!files.length) { box.innerHTML = '<span class="muted-text">Belum ada file.</span>'; return; }
        files.sort(function (a, b) { return String(a.path || "").localeCompare(String(b.path || "")); });
        box.innerHTML = files.map(function (f) {
            var protectedFile = _isFileProtectedFromExclude(f, project);
            var checked = _state.excludeFiles.indexOf(f.id) !== -1;
            var size = String(f.content || "").length;
            var badge = protectedFile ? ' <span class="badge" style="background:#2a2f3d;color:#9299aa;font-size:10px;">terlindungi</span>' : '';
            return '<label style="display:flex;align-items:center;gap:6px;padding:3px 0;cursor:' + (protectedFile ? 'not-allowed;' : 'pointer;') + 'opacity:' + (protectedFile ? '0.6;' : '1;') + ';"><input type="checkbox" data-audit-exclude-file="' + _esc(f.id) + '" ' + (protectedFile ? 'disabled ' : '') + (checked && !protectedFile ? 'checked ' : '') + '> <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(f.path || "(unknown)") + ' <span class="muted-text">(' + size + ' char)</span></span>' + badge + '</label>';
        }).join("");
        box.querySelectorAll("[data-audit-exclude-file]").forEach(function (cb) {
            cb.addEventListener("change", function () {
                var fid = cb.getAttribute("data-audit-exclude-file");
                if (cb.checked) { if (_state.excludeFiles.indexOf(fid) === -1) _state.excludeFiles.push(fid); }
                else { _state.excludeFiles = _state.excludeFiles.filter(function (x) { return x !== fid; }); }
            });
        });
    }

    async function _loadFileChecklist(bd) {
        var box = bd.querySelector("#auditFileChecklistBox");
        if (!box || !_state.currentProjectId) return;
        var files = [];
        try { files = await WorkspaceDB.getFilesByProject(_state.currentProjectId); } catch (e) {}
        if (!files.length) { box.innerHTML = '<span class="muted-text">Belum ada file.</span>'; _state.selectedFileIds = []; return; }
        files.sort(function (a, b) { return String(a.path || "").localeCompare(String(b.path || "")); });
        var prev = {};
        (_state.selectedFileIds || []).forEach(function (id) { prev[id] = true; });
        var hasPrev = Object.keys(prev).length > 0;
        box.innerHTML = files.map(function (f) {
            var checked = hasPrev ? !!prev[f.id] : true;
            var size = String(f.content || "").length;
            return '<label style="display:flex;align-items:center;gap:6px;padding:3px 0;cursor:pointer;"><input type="checkbox" data-audit-pick-file="' + _esc(f.id) + '" ' + (checked ? 'checked ' : '') + '> <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(f.path || "(unknown)") + ' <span class="muted-text">(' + size + ' char)</span></span></label>';
        }).join("");
        box.querySelectorAll("[data-audit-pick-file]").forEach(function (cb) {
            cb.addEventListener("change", function () { _syncSelectedFilesFromChecklist(bd); });
        });
        _syncSelectedFilesFromChecklist(bd);
    }

    function _syncSelectedFilesFromChecklist(bd) {
        var box = bd.querySelector("#auditFileChecklistBox");
        if (!box) return;
        var ids = [];
        box.querySelectorAll("[data-audit-pick-file]:checked").forEach(function (cb) {
            ids.push(cb.getAttribute("data-audit-pick-file"));
        });
        _state.selectedFileIds = ids;
    }

    async function _buildAuditTasks(bd, pid, mode, roleIds, files, selectedFiles, project) {
        var roles = AUDIT_ROLES.filter(function (r) { return roleIds.indexOf(r.id) !== -1; });
        var maxShardsInput = bd.querySelector("#auditMaxShardsInput");
        var maxShards = maxShardsInput ? Math.max(1, Math.min(_MAX_SHARDS_HARD, Number(maxShardsInput.value) || _DEFAULT_MAX_SHARDS)) : _DEFAULT_MAX_SHARDS;
        var allPaths = files.map(function (f) { return f.path || "(unknown)"; });
        var effectiveFiles = selectedFiles.slice();
        var shardsByFile = {};
        var tasks = [];
        effectiveFiles.forEach(function (file) {
            var shards = _buildFileContextSharded(file, allPaths, project, maxShards);
            shardsByFile[file.id] = shards;
            shards.forEach(function (sh) {
                roles.forEach(function (role) {
                    tasks.push({
                        fileId: file.id,
                        path: file.path,
                        roleId: role.id,
                        shardIndex: sh.shardIndex,
                        shardTotal: sh.shardTotal,
                        startLine: sh.startLine,
                        endLine: sh.endLine,
                        hash: _hashFile(file.content || ""),
                        taskId: file.id + "::" + role.id + "::" + sh.shardIndex + "/" + sh.shardTotal
                    });
                });
            });
        });
        return { tasks: tasks, roles: roles, shardsByFile: shardsByFile, effectiveFiles: effectiveFiles };
    }

    async function _viewAuditSessionReport(session) {
        if (!session) return;
        if (session.kind === "deep-review") {
            if (typeof uiToast === "function") uiToast("Sesi ini Deep Review, bukan Audit. Tidak bisa dibuka sebagai laporan audit.", "info", 2800);
            return;
        }
        var bd = _state.backdrop;
        if (!bd || !document.body.contains(bd)) {
            bd = _ensureBackdrop();
            _state.backdrop = bd;
            _bindEvents(bd);
            await _loadProjectsIntoSelect(bd);
        }
        _state.currentProjectId = session.projectId;
        _state.currentProjectName = session.projectName || "";
        _state.findings = (session.findings || []).slice();
        _state.session = session;
        _state.tasks = (session.tasks || []).slice();
        _state.doneTaskIds = {};
        (session.doneTaskIds || []).forEach(function (id) { _state.doneTaskIds[id] = true; });
        _state.processedTasks = Object.keys(_state.doneTaskIds).length;
        _state.totalTasks = _state.tasks.length;
        bd.querySelector("#auditStepOptions").style.display = "none";
        bd.querySelector("#auditStepResults").style.display = "";
        var pb = bd.querySelector("#auditProgressBar");
        if (pb) pb.textContent = "📜 Laporan sesi (" + new Date(session.updatedAt || session.createdAt || 0).toLocaleString() + ") — " + (session.projectName || "");
        _showResults(bd, _state.findings);
    }

    async function _resumeAuditSession(sessionId) {
        if (_state.isRunning) {
            if (typeof uiToast === "function") uiToast("Audit lain sedang berjalan.", "error", 2200);
            return;
        }
        var session = null;
        try {
            if (window.WorkspaceDB && typeof WorkspaceDB.getAuditSession === "function") session = await WorkspaceDB.getAuditSession(sessionId);
        } catch (e) {}
        if (!session) {
            if (typeof uiToast === "function") uiToast("Sesi audit tidak ditemukan.", "error", 2200);
            return;
        }
        if (session.kind === "deep-review") {
            if (typeof uiToast === "function") uiToast("Sesi ini Deep Review, bukan Audit. Tidak bisa di-resume dari sini.", "info", 2800);
            return;
        }
        var bd = _state.backdrop;
        if (!bd || !document.body.contains(bd)) {
            bd = _ensureBackdrop();
            _state.backdrop = bd;
            _bindEvents(bd);
            await _loadProjectsIntoSelect(bd);
        }
        _state.currentProjectId = session.projectId;
        _state.currentProjectName = session.projectName || "";
        _state.selectedFileIds = (session.selectedFileIds || []).slice();
        _state.session = session;
        _state.findings = (session.findings || []).slice();
        _state.doneTaskIds = {};
        (session.doneTaskIds || []).forEach(function (id) { _state.doneTaskIds[id] = true; });
        _state.tasks = (session.tasks || []).slice();
        _state.processedTasks = Object.keys(_state.doneTaskIds).length;
        _state.totalTasks = _state.tasks.length;
        await _executeAuditTasks(bd);
    }

    function _openAuditHistoryModal(filterProjectId) {
        var old = document.getElementById("auditHistoryBackdrop");
        if (old) old.remove();
        var bd = document.createElement("div");
        bd.id = "auditHistoryBackdrop";
        bd.className = "ui-modal-backdrop";
        bd.style.zIndex = "2147483644";
        bd.innerHTML =
            '<div class="ui-modal" role="dialog" aria-modal="true" style="max-width:760px;max-height:92vh;overflow-y:auto;box-sizing:border-box;">' +
            '<h3 class="ui-modal-title">📜 Riwayat Audit</h3>' +
            '<div class="button-row" style="margin-bottom:8px;gap:6px;">' +
            '<button type="button" class="secondary-btn" data-audit-hist-tab="global" style="border-color:#8175ff;">🌐 Global</button>' +
            '<button type="button" class="secondary-btn" data-audit-hist-tab="project">📁 Project Ini</button>' +
            '</div>' +
            '<div id="auditHistoryList" class="muted-text">Memuat riwayat...</div>' +
            '<div class="ui-modal-actions"><button type="button" class="secondary-btn" id="auditHistoryCloseBtn">Tutup</button></div>' +
            '</div>';
        document.body.appendChild(bd);
        requestAnimationFrame(function() { bd.classList.add("open"); });
        var close = function() { bd.classList.remove("open"); setTimeout(function() { bd.remove(); }, 180); };
        bd.addEventListener("click", function(e) { if (e.target === bd) close(); });
        bd.querySelector("#auditHistoryCloseBtn").addEventListener("click", close);
        var listEl = bd.querySelector("#auditHistoryList");
        var currentTab = filterProjectId ? "project" : "global";

        function setActiveTab(tab) {
            currentTab = tab;
            bd.querySelectorAll("[data-audit-hist-tab]").forEach(function(btn) {
                btn.style.borderColor = (btn.getAttribute("data-audit-hist-tab") === tab) ? "#8175ff" : "";
            });
        }
        bd.querySelectorAll("[data-audit-hist-tab]").forEach(function(btn) {
            btn.addEventListener("click", function() { setActiveTab(btn.getAttribute("data-audit-hist-tab")); renderList(); });
        });

        async function renderList() {
            listEl.innerHTML = '<span class="muted-text">Memuat...</span>';
            var sessions = [];
            try {
                if (window.WorkspaceDB && typeof WorkspaceDB.getAllAuditSessions === "function") {
                    if (currentTab === "project" && filterProjectId) {
                        sessions = await WorkspaceDB.getAuditSessionsByProject(filterProjectId);
                    } else {
                        sessions = await WorkspaceDB.getAllAuditSessions();
                    }
                }
            } catch (e) { sessions = []; }
            sessions = (sessions || []).filter(function(s) { return s && s.kind !== "deep-review"; });
            if (!sessions.length) {
                listEl.innerHTML = '<p class="muted-text">Belum ada riwayat audit' + (currentTab === "project" ? " untuk project ini" : "") + '.</p>';
                return;
            }
            listEl.innerHTML = "";
            sessions.forEach(function(s) {
                var card = document.createElement("div");
                card.className = "project-card";
                card.style.marginBottom = "8px";
                var stLabel = s.status === "completed" ? "✓ Selesai"
                    : s.status === "paused" ? "⏸ Dijeda"
                    : s.status === "interrupted" ? "⚠ Terputus"
                    : s.status === "aborted" ? "⏹ Dihentikan"
                    : "▶ Berjalan";
                var stColor = s.status === "completed" ? "#3fb950"
                    : s.status === "paused" ? "#e3b341"
                    : s.status === "interrupted" ? "#e3b341"
                    : s.status === "aborted" ? "#f85149"
                    : "#8175ff";
                var doneCount = Array.isArray(s.doneTaskIds) ? s.doneTaskIds.length : 0;
                var totalCount = Array.isArray(s.tasks) ? s.tasks.length : doneCount;
                card.innerHTML =
                    '<div class="project-card-header">' +
                    '<h3 style="margin:0;font-size:14px;">' + _esc(s.projectName || s.projectId || "(project)") + '</h3>' +
                    '<span class="badge" style="background:' + stColor + '22;color:' + stColor + ';">' + _esc(stLabel) + '</span>' +
                    '</div>' +
                    '<p class="muted-text" style="margin:4px 0;font-size:11.5px;">' +
                    '📅 ' + new Date(s.updatedAt || s.createdAt || 0).toLocaleString() +
                    ' · Progres ' + doneCount + '/' + totalCount +
                    ' · Temuan ' + ((s.findings || []).length) +
                    ' · Mode ' + _esc(s.mode || "-") +
                    '</p>' +
                    '<div class="button-row" style="margin-top:6px;gap:6px;">' +
                    (s.status !== "completed" ? '<button type="button" class="primary-btn" data-audit-hist-resume="' + _esc(s.id) + '" style="font-size:12px;padding:4px 10px;">▶ Resume</button>' : '') +
                    '<button type="button" class="secondary-btn" data-audit-hist-recheck="' + _esc(s.id) + '" style="font-size:12px;padding:4px 10px;">🔄 Perbarui</button>' +
                    '<button type="button" class="secondary-btn" data-audit-hist-view="' + _esc(s.id) + '" style="font-size:12px;padding:4px 10px;">📖 Lihat Laporan</button>' +
                    '<button type="button" class="danger-btn" data-audit-hist-del="' + _esc(s.id) + '" style="font-size:12px;padding:4px 10px;">🗑 Hapus</button>' +
                    '</div>';
                listEl.appendChild(card);
            });
            listEl.querySelectorAll("[data-audit-hist-resume]").forEach(function(btn) {
                btn.addEventListener("click", function() {
                    var id = btn.getAttribute("data-audit-hist-resume");
                    close();
                    setTimeout(function() { _resumeAuditSession(id); }, 200);
                });
            });
            listEl.querySelectorAll("[data-audit-hist-view]").forEach(function(btn) {
                btn.addEventListener("click", async function() {
                    var id = btn.getAttribute("data-audit-hist-view");
                    var s = sessions.find(function(x) { return x.id === id; });
                    if (!s) return;
                    close();
                    await _viewAuditSessionReport(s);
                });
            });
            listEl.querySelectorAll("[data-audit-hist-recheck]").forEach(function(btn) {
                btn.addEventListener("click", async function() {
                    var id = btn.getAttribute("data-audit-hist-recheck");
                    var s = sessions.find(function(x) { return x.id === id; });
                    if (!s) return;
                    close();
                    await _viewAuditSessionReport(s);
                    _recheckAllFindings(_state.backdrop, _state.findings, "ALL");
                });
            });
            listEl.querySelectorAll("[data-audit-hist-del]").forEach(function(btn) {
                btn.addEventListener("click", async function() {
                    var id = btn.getAttribute("data-audit-hist-del");
                    var ok = (typeof uiConfirm === "function") ? await uiConfirm("Hapus sesi audit ini dari riwayat?", "Hapus Sesi") : true;
                    if (!ok) return;
                    try {
                        if (window.WorkspaceDB && typeof WorkspaceDB.removeAuditSession === "function") {
                            await WorkspaceDB.removeAuditSession(id);
                        }
                    } catch (e) {}
                    renderList();
                });
            });
        }

        setActiveTab(currentTab);
        renderList();
    }

    async function _executeAuditTasks(bd) {
        _state.isRunning = true;
        _state.abortRequested = false;
        _state.isPaused = false;
        _state.isPausedManual = false;
        _state.offlinePaused = false;
        bd.querySelector("#auditStepOptions").style.display = "none";
        bd.querySelector("#auditStepResults").style.display = "";
        bd.querySelector("#auditRunBtn").disabled = true;
        bd.querySelector("#auditStopBtn").style.display = "";
        var pauseBtn = bd.querySelector("#auditPauseBtn");
        if (pauseBtn) pauseBtn.style.display = "";
        _updatePauseUI();
        bd.querySelector("#auditSummaryBar").innerHTML = "";
        bd.querySelector("#auditFilterBar").innerHTML = "";
        bd.querySelector("#auditFilterBar").dataset.built = "";
        bd.querySelector("#auditFilterBar").dataset.currentFilter = "ALL";
        bd.querySelector("#auditFindingsList").innerHTML = "";
        await _saveSessionNow("running");
        var result = await _auditRunLoop(bd);
        await _auditFinalize(bd, result.loopError, result.errors);
    }

    // [cleanup] _auditFinalize duplikat (yang kedua) dihapus. Definisi aktif ada di atas setelah _executeAuditTasks.

    async function _auditRunLoop(bd) {
        var tasks = _state.tasks || [];
        var total = tasks.length;
        var projectId = _state.currentProjectId;
        var files = [];
        try { files = await WorkspaceDB.getFilesByProject(projectId); } catch (e) {}
        var fileById = {};
        files.forEach(function (f) { fileById[f.id] = f; });
        var project = null;
        try { project = await WorkspaceDB.getProject(projectId); } catch (e) {}
        var allPaths = files.map(function (f) { return f.path || "(unknown)"; });
        var roleById = {};
        AUDIT_ROLES.forEach(function (r) { roleById[r.id] = r; });
        var maxShardsInput = bd.querySelector("#auditMaxShardsInput");
        var maxShards = maxShardsInput ? Math.max(1, Math.min(_MAX_SHARDS_HARD, Number(maxShardsInput.value) || _DEFAULT_MAX_SHARDS)) : _DEFAULT_MAX_SHARDS;
        var symbolIndex = "";
        try { if (files.length > 1) symbolIndex = _buildProjectSymbolIndex(files); } catch (e) {}
        var collisionIndex = "";
        try { if (files.length > 1) collisionIndex = _buildProjectCollisionIndex(files); } catch (e) {}
        var env = { projectId: projectId, project: project, allPaths: allPaths, maxShards: maxShards, symbolIndex: symbolIndex, collisionIndex: collisionIndex, fileById: fileById, roleById: roleById, shardsByFile: {}, errors: 0 };
        var loopError = null;
        try {
            var pendingTasks = tasks.filter(function (t) { return !_state.doneTaskIds[t.taskId]; });
            var MAX_CONCURRENT = 3;
            var nextIdx = 0;
            var uiThrottle = null;
            var throttledShow = function () {
                if (uiThrottle) return;
                uiThrottle = setTimeout(function () {
                    uiThrottle = null;
                    if (!_state.isRunning) return;
                    try { _showResults(bd, _state.findings); } catch (e) {}
                }, 800);
            };
            var auditWorker = async function () {
                while (true) {
                    await _waitIfPaused();
                    if (_state.abortRequested) return;
                    if (nextIdx >= pendingTasks.length) return;
                    var task = pendingTasks[nextIdx++];
                    var file = fileById[task.fileId];
                    var role = roleById[task.roleId];
                    if (!file || !role) continue;
                    var progressText = "🩺 Audit " + (_state.processedTasks + 1) + "/" + total + ": " + role.name + " — " + (file.path || "?") + (task.shardTotal > 1 ? " [bagian " + task.shardIndex + "/" + task.shardTotal + "]" : "");
                    var pb = bd.querySelector("#auditProgressBar");
                    if (pb) pb.textContent = progressText;
                    if (_state.minimized) _showBgMini(_state.isPaused ? "paused" : "running", progressText);
                    try {
                        var r = await _runAuditTask(bd, task, env);
                        if (r && r.isError) env.errors++;
                        _state.doneTaskIds[task.taskId] = true;
                        _scheduleSessionSave();
                        throttledShow();
                    } catch (e) {
                        console.error("[audit-worker] err:", e);
                        env.errors++;
                    }
                }
            };
            var workers = [];
            for (var wi = 0; wi < MAX_CONCURRENT; wi++) workers.push(auditWorker());
            await Promise.all(workers);
            if (uiThrottle) { clearTimeout(uiThrottle); uiThrottle = null; }
            try { _showResults(bd, _state.findings); } catch (e) {}
        } catch (e) {
            loopError = e;
            console.error("[audit] loop error:", e);
        }
        return { loopError: loopError, errors: env.errors };
    }

    async function _auditFinalize(bd, loopError, errors) {
        _state.isRunning = false;
        _state.isPaused = false;
        _state.isPausedManual = false;
        _state.offlinePaused = false;
        bd.querySelector("#auditRunBtn").disabled = false;
        bd.querySelector("#auditStopBtn").style.display = "none";
        var pauseBtnEnd = bd.querySelector("#auditPauseBtn");
        if (pauseBtnEnd) { pauseBtnEnd.style.display = "none"; pauseBtnEnd.textContent = "⏸ Pause Audit"; }
        var tasks = _state.tasks || [];
        var total = tasks.length;
        var processed = _state.processedTasks;
        if (_state.prevFindingsMap && Object.keys(_state.prevFindingsMap).length) {
            var newIds = {};
            _state.findings.forEach(function (f) { if (f.findingId) newIds[f.findingId] = true; });
            Object.keys(_state.prevFindingsMap).forEach(function (fid) {
                if (newIds[fid]) return;
                var pf = _state.prevFindingsMap[fid];
                var resolvedItem = Object.assign({}, pf, {
                    findingId: fid,
                    resolved: true,
                    status: (pf.status === "fix_applied") ? "resolved_after_fix" : "resolved"
                });
                _state.findings.push(resolvedItem);
            });
        }
        var _cacheHits = _state.findings.filter(function (f) { return f.fromCache; }).length;
        var statusAfter = loopError ? "aborted" : (_state.abortRequested ? "aborted" : "completed");
        await _saveSessionNow(statusAfter);
        var finalMsg = loopError
            ? "⚠ Audit error: " + (loopError && loopError.message ? loopError.message : String(loopError))
            : (_state.abortRequested
                ? "⏹ Audit dihentikan (" + processed + "/" + total + " selesai, " + _cacheHits + " dari cache)."
                : "✓ Audit selesai (" + processed + "/" + total + " selesai, " + (errors || 0) + " error, " + _cacheHits + " dari cache).");
        var pb2 = bd.querySelector("#auditProgressBar");
        if (pb2) pb2.textContent = finalMsg;
        var fileIdSet = {};
        tasks.forEach(function (t) { fileIdSet[t.fileId] = 1; });
        var roleIdSet = {};
        tasks.forEach(function (t) { roleIdSet[t.roleId] = 1; });
        _saveReport({
            at: Date.now(), projectId: _state.currentProjectId, projectName: _state.currentProjectName,
            filesCount: Object.keys(fileIdSet).length, rolesCount: Object.keys(roleIdSet).length,
            findings: _state.findings, counts: _computeCounts(_state.findings)
        });
        _showResults(bd, _state.findings);
        if (_state.minimized) {
            _showBgMini(statusAfter === "aborted" ? "error" : "done", statusAfter === "aborted" ? "⏹ Audit dihentikan — klik untuk buka" : "✓ Audit selesai — klik untuk buka");
            if (typeof uiToast === "function") uiToast(statusAfter === "aborted" ? "Audit dihentikan." : "Audit selesai di latar belakang.", statusAfter === "aborted" ? "info" : "success", 3000);
        }
    }

    function _prepareAuditContext(file, task, env) {
        if (!env.shardsByFile[file.id]) {
            try { env.shardsByFile[file.id] = _buildFileContextSharded(file, env.allPaths, env.project, env.maxShards); }
            catch (e) { env.shardsByFile[file.id] = [{ contextText: _buildFileContext(file, env.allPaths, env.project), shardIndex: 1, shardTotal: 1, startLine: 1, endLine: 0 }]; }
        }
        var shards = env.shardsByFile[file.id];
        var shard = shards[0];
        for (var si = 0; si < shards.length; si++) {
            if (shards[si].shardIndex === task.shardIndex && shards[si].shardTotal === task.shardTotal) { shard = shards[si]; break; }
        }
        return shard ? shard.contextText : _buildFileContext(file, env.allPaths, env.project);
    }

    function _normalizeFindingKeyText(s) {
        return String(s || "").toLowerCase().replace(/\s+/g, " ").replace(/[.,;:!?]+/g, " ").trim().slice(0, 120);
    }
    function _makeFindingId(filePath, roleId, summary) {
        return _hashFile(String(filePath || "") + "::" + String(roleId || "") + "::" + _normalizeFindingKeyText(summary));
    }
    function _recordAuditFinding(file, role, task, res) {
        var fPath = file.path || "(unknown)";
        var fid = _makeFindingId(fPath, role.id, res.summary);
        var prev = (_state.prevFindingsMap && _state.prevFindingsMap[fid]) || null;
        var base = {
            findingId: fid,
            file: fPath, fileId: file.id, role: role.name, roleId: role.id, emoji: role.emoji,
            severity: res.severity, verdict: res.verdict, summary: res.summary, provider: res.provider || "",
            durationMs: res.durationMs || 0, unverified: !!res.unverified, downgraded: !!res.downgraded, fromCache: !!res.fromCache,
            shardIndex: task.shardIndex, shardTotal: task.shardTotal, startLine: task.startLine, endLine: task.endLine,
            status: "open",
            fix: null,
            fixGeneratedAt: 0,
            fixQueuedAt: 0,
            fixAppliedAt: 0,
            resolved: false
        };
        if (prev) {
            if (prev.fix) { base.fix = prev.fix; base.fixGeneratedAt = prev.fixGeneratedAt || 0; base.status = prev.status || "fix_generated"; }
            if (prev.status) base.status = prev.status;
            if (prev.fixQueuedAt) base.fixQueuedAt = prev.fixQueuedAt;
            if (prev.fixAppliedAt) base.fixAppliedAt = prev.fixAppliedAt;
            if (prev.verify) base.verify = prev.verify;
            if (_state.prevMatchedIds) _state.prevMatchedIds[fid] = true;
        }
        _state.findings.push(base);
    }

    async function _runAuditTask(bd, task, env) {
        var file = env.fileById[task.fileId];
        var role = env.roleById[task.roleId];
        var fileContext = _prepareAuditContext(file, task, env);
        _state.processedTasks++;
        try {
            var _ctx = fileContext;
            if (env.symbolIndex && (role.id === "callsite" || role.id === "logic")) _ctx = fileContext + env.symbolIndex;
            if (env.collisionIndex && role.id === "collision") _ctx = fileContext + env.collisionIndex;
            var res = await _callAuditRole(role, file, _ctx, env.projectId, task.shardIndex + "/" + task.shardTotal);
            _recordAuditFinding(file, role, task, res);
            return { isError: res.verdict === "ERROR" };
        } catch (e) {
            _recordAuditFinding(file, role, task, { severity: "INFO", verdict: "ERROR", summary: "Gagal: " + (e && e.message ? e.message : String(e)) });
            return { isError: true };
        }
    }

    async function _waitIfPaused() {
        while (_state.isPaused && !_state.abortRequested) {
            await new Promise(function (res) { setTimeout(res, 300); });
        }
    }

    async function _runAudit(bd) {
        if (_state.isRunning) return;
        var pid = bd.querySelector("#auditProjectSelect").value;
        if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error", 2200); return; }
        var mode = bd.querySelector('input[name="auditMode"]:checked').value;
        var roleIds = Array.from(bd.querySelectorAll("[data-audit-role]:checked")).map(function (cb) { return cb.dataset.auditRole; });
        if (!roleIds.length) { if (typeof uiToast === "function") uiToast("Pilih minimal 1 role.", "error", 2200); return; }
        var files = [];
        try { files = await WorkspaceDB.getFilesByProject(pid); } catch (e) {}
        if (!files.length) { if (typeof uiToast === "function") uiToast("Project ini belum punya file.", "error", 2200); return; }
        var selectedFiles = [];
        if (mode === "quick") {
            var fid = bd.querySelector("#auditQuickFileSelect").value;
            if (!fid) { if (typeof uiToast === "function") uiToast("Pilih file yang mau diaudit.", "error", 2200); return; }
            var f = files.find(function (x) { return x.id === fid; });
            if (f) selectedFiles = [f];
        } else {
            _syncSelectedFilesFromChecklist(bd);
            var chosen = {};
            (_state.selectedFileIds || []).forEach(function (id) { chosen[id] = true; });
            selectedFiles = files.filter(function (x) { return chosen[x.id]; });
            if (!selectedFiles.length) { if (typeof uiToast === "function") uiToast("Pilih minimal 1 file untuk diaudit.", "error", 2200); return; }
        }
        if (!selectedFiles.length) { if (typeof uiToast === "function") uiToast("Tidak ada file cocok.", "error", 2200); return; }
        var project = null;
        try { project = await WorkspaceDB.getProject(pid); } catch (e) {}
        _state.currentProjectId = pid;
        _state.currentProjectName = project ? (project.name || pid) : pid;
        var built = await _buildAuditTasks(bd, pid, mode, roleIds, files, selectedFiles, project);
        if (!built.tasks.length) { if (typeof uiToast === "function") uiToast("Tidak ada file yang diaudit (semua dikecualikan?).", "error", 2400); return; }
        var total = built.tasks.length;
        if (total > 30 && typeof uiConfirm === "function") {
            var totalShards = Object.keys(built.shardsByFile).reduce(function (s, k) { return s + built.shardsByFile[k].length; }, 0);
            var okBig = await uiConfirm("Audit akan melakukan " + total + " panggilan AI (" + built.effectiveFiles.length + " file, " + totalShards + " bagian, × " + built.roles.length + " role). Bisa memakan waktu dan kuota. Lanjutkan?", "Konfirmasi Audit Besar");
            if (!okBig) return;
        }
        var prevSession = null;
        try {
            if (window.WorkspaceDB && typeof WorkspaceDB.getAuditSessionsByProject === "function") {
                var prevList = await WorkspaceDB.getAuditSessionsByProject(pid);
                prevList = (prevList || []).filter(function(s) { return s && s.kind !== "deep-review"; });
                if (prevList && prevList.length) {
                    prevList.sort(function (a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); });
                    prevSession = prevList[0];
                }
            }
        } catch (e) {}
        _state.prevSession = prevSession;
        _state.prevFindingsMap = {};
        _state.prevMatchedIds = {};
        _state.prevResolved = [];
        if (prevSession && Array.isArray(prevSession.findings)) {
            prevSession.findings.forEach(function (f) {
                if (!f) return;
                var fid = f.findingId || _makeFindingId(f.file, f.roleId, f.summary);
                f.findingId = fid;
                _state.prevFindingsMap[fid] = f;
            });
        }
        _state.forceIncremental = false;
        _state.session = {
            id: "audit-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
            projectId: pid, projectName: _state.currentProjectName,
            mode: mode, roles: roleIds.slice(), createdAt: Date.now(), status: "running"
        };
        _state.tasks = built.tasks;
        _state.doneTaskIds = {};
        _state.processedTasks = 0;
        _state.totalTasks = total;
        _state.findings = [];
        await _executeAuditTasks(bd);
    }

    async function _runAuditLegacy(bd) {
        return; // [DEPRECATED] dead code — lihat _runAudit. Stub no-op; sisa body di bawah tidak dijalankan.
        if (_state.isRunning) return;
        var pid = bd.querySelector("#auditProjectSelect").value;
        if (!pid) { if (typeof uiToast === "function") uiToast("Pilih project target.", "error", 2200); return; }
        var mode = bd.querySelector('input[name="auditMode"]:checked').value;
        var roleIds = Array.from(bd.querySelectorAll("[data-audit-role]:checked")).map(function (cb) { return cb.dataset.auditRole; });
        if (!roleIds.length) { if (typeof uiToast === "function") uiToast("Pilih minimal 1 role.", "error", 2200); return; }

        var files = [];
        try { files = await WorkspaceDB.getFilesByProject(pid); } catch (e) {}
        if (!files.length) { if (typeof uiToast === "function") uiToast("Project ini belum punya file.", "error", 2200); return; }

        var selectedFiles = [];
        if (mode === "quick") {
            var fid = bd.querySelector("#auditQuickFileSelect").value;
            if (!fid) { if (typeof uiToast === "function") uiToast("Pilih file yang mau diaudit.", "error", 2200); return; }
            var f = files.find(function (x) { return x.id === fid; });
            if (f) selectedFiles = [f];
        } else {
            var maxFiles = Math.max(1, Math.min(50, Number(bd.querySelector("#auditMaxFilesInput").value) || 10));
            var nonEmpty = files.filter(function (x) { return String(x.content || "").trim().length >= 50; });
            nonEmpty.sort(function (a, b) { return String(a.path || "").localeCompare(String(b.path || "")); });
            selectedFiles = nonEmpty.slice(0, maxFiles);
        }
        if (!selectedFiles.length) { if (typeof uiToast === "function") uiToast("Tidak ada file cocok.", "error", 2200); return; }

        var project = null;
        try { project = await WorkspaceDB.getProject(pid); } catch (e) {}
        _state.currentProjectName = project ? (project.name || pid) : pid;

        var roles = AUDIT_ROLES.filter(function (r) { return roleIds.indexOf(r.id) !== -1; });
        var maxShardsInput = bd.querySelector("#auditMaxShardsInput");
        var maxShards = maxShardsInput ? Math.max(1, Math.min(_MAX_SHARDS_HARD, Number(maxShardsInput.value) || _DEFAULT_MAX_SHARDS)) : _DEFAULT_MAX_SHARDS;
        var allPaths = files.map(function (f) { return f.path || "(unknown)"; });
        var shardsPerFile = selectedFiles.map(function (f) {
            return { file: f, shards: _buildFileContextSharded(f, allPaths, project, maxShards) };
        });
        var totalShards = shardsPerFile.reduce(function (s, e) { return s + e.shards.length; }, 0);
        var total = shardsPerFile.reduce(function (s, e) { return s + e.shards.length * roles.length; }, 0);

        if (total > 30 && typeof uiConfirm === "function") {
            var okBig = await uiConfirm(
                "Audit akan melakukan " + total + " panggilan AI (" + selectedFiles.length + " file, " + totalShards + " bagian, × " + roles.length + " role). Bisa memakan waktu dan kuota. Lanjutkan?",
                "Konfirmasi Audit Besar"
            );
            if (!okBig) return;
        }

        _state.isRunning = true;
        _state.abortRequested = false;
        _state.isPaused = false;
        _state.findings = [];
        bd.querySelector("#auditStepOptions").style.display = "none";
        bd.querySelector("#auditStepResults").style.display = "";
        bd.querySelector("#auditRunBtn").disabled = true;
        bd.querySelector("#auditStopBtn").style.display = "";
        var _pauseBtnStart = bd.querySelector("#auditPauseBtn");
        if (_pauseBtnStart) { _pauseBtnStart.style.display = ""; _pauseBtnStart.textContent = "⏸ Pause Audit"; }
        bd.querySelector("#auditSummaryBar").innerHTML = "";
        bd.querySelector("#auditFilterBar").innerHTML = "";
        bd.querySelector("#auditFilterBar").dataset.built = "";
        bd.querySelector("#auditFindingsList").innerHTML = "";

        var processed = 0, errors = 0;

        // Patch 6: bangun indeks simbol project sekali untuk role callsite & logic
        var symbolIndex = "";
        try {
            if (files.length > 1) symbolIndex = _buildProjectSymbolIndex(files);
        } catch (e) { console.warn("[audit] symbolIndex build failed:", e); }
        var collisionIndex = "";
        try {
            if (files.length > 1) collisionIndex = _buildProjectCollisionIndex(files);
        } catch (e) { console.warn("[audit] collisionIndex build failed:", e); }

        for (var fi = 0; fi < selectedFiles.length; fi++) {
            await _waitIfPaused();
            if (_state.abortRequested) break;
            var file = selectedFiles[fi];
            var fileContext = _buildFileContext(file, allPaths, project);
            for (var ri = 0; ri < roles.length; ri++) {
                await _waitIfPaused();
                if (_state.abortRequested) break;
                var role = roles[ri];
                processed++;
                var progressText = "🩺 Audit " + processed + "/" + total + ": " + role.name + " — " + (file.path || "?");
                bd.querySelector("#auditProgressBar").textContent = progressText;
                if (_state.minimized) _showBgMini("running", progressText);
                try {
                    var _ctx = fileContext;
                    if (symbolIndex && (role.id === "callsite" || role.id === "logic")) {
                        _ctx = fileContext + symbolIndex;
                    }
                    if (collisionIndex && role.id === "collision") {
                        _ctx = fileContext + collisionIndex;
                    }
                    var res = await _callAuditRole(role, file, _ctx, pid);
                    _state.findings.push({
                        file: file.path || "(unknown)",
                        fileId: file.id,
                        role: role.name,
                        roleId: role.id,
                        emoji: role.emoji,
                        severity: res.severity,
                        verdict: res.verdict,
                        summary: res.summary,
                        provider: res.provider || "",
                        durationMs: res.durationMs || 0,
                        unverified: !!res.unverified,
                        downgraded: !!res.downgraded,
                        fromCache: !!res.fromCache
                    });
                    if (res.verdict === "ERROR") errors++;
                } catch (e) {
                    errors++;
                    _state.findings.push({
                        file: file.path || "(unknown)", fileId: file.id,
                        role: role.name, roleId: role.id, emoji: role.emoji,
                        severity: "INFO", verdict: "ERROR",
                        summary: "Gagal: " + (e && e.message ? e.message : String(e)),
                        unverified: false, downgraded: false
                    });
                }
                _showResults(bd, _state.findings);
            }
        }

        _state.isRunning = false;
        _state.isPaused = false;
        bd.querySelector("#auditRunBtn").disabled = false;
        bd.querySelector("#auditStopBtn").style.display = "none";
        var _pauseBtnEnd = bd.querySelector("#auditPauseBtn");
        if (_pauseBtnEnd) { _pauseBtnEnd.style.display = "none"; _pauseBtnEnd.textContent = "⏸ Pause Audit"; }
        var _cacheHits = _state.findings.filter(function (f) { return f.fromCache; }).length;
        bd.querySelector("#auditProgressBar").textContent = _state.abortRequested
            ? "⏹ Audit dihentikan (" + processed + "/" + total + " selesai, " + _cacheHits + " dari cache)."
            : "✓ Audit selesai (" + processed + "/" + total + " selesai, " + errors + " error, " + _cacheHits + " dari cache).";

        var report = {
            at: Date.now(), projectId: pid, projectName: _state.currentProjectName,
            filesCount: selectedFiles.length, rolesCount: roles.length,
            findings: _state.findings, counts: _computeCounts(_state.findings)
        };
        _saveReport(report);
        _showResults(bd, _state.findings);
        if (_state.minimized) {
            _showBgMini("done", "✓ Audit selesai — klik untuk buka");
            if (typeof uiToast === "function") uiToast("Audit selesai di latar belakang.", "success", 3000);
        }
    }

    function _showResults(bd, findings) {
        findings = _dedupeFindings(findings);
        var counts = _computeCounts(findings);
        var unvCount = findings.filter(function (f) { return f.unverified; }).length;
        var bgPanel = bd.querySelector("#auditBgPanel");
        if (bgPanel) bgPanel.style.display = "";
        var summary = bd.querySelector("#auditSummaryBar");
        if (summary) {
            summary.innerHTML = '<strong>Ringkasan:</strong> ' +
                (counts.CRITICAL ? '<span style="color:#f85149;">✗ ' + counts.CRITICAL + ' CRITICAL</span> · ' : '') +
                (counts.HIGH ? '<span style="color:#f85149;">✗ ' + counts.HIGH + ' HIGH</span> · ' : '') +
                (counts.MEDIUM ? '<span style="color:#e3b341;">⚠ ' + counts.MEDIUM + ' MEDIUM</span> · ' : '') +
                (counts.LOW ? '<span style="color:#8b949e;">· ' + counts.LOW + ' LOW</span> · ' : '') +
                '<span style="color:#3fb950;">' + counts.INFO + ' INFO</span>' +
                (unvCount ? ' · <span style="color:#e3b341;">⚠️ ' + unvCount + ' unverified</span>' : '');
        }
        var filterBar = bd.querySelector("#auditFilterBar");
        if (filterBar && !filterBar.dataset.built) {
            filterBar.dataset.built = "1";
            filterBar.dataset.currentFilter = "ALL";
            filterBar.innerHTML = ["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO", "RESOLVED"].map(function (s) {
                return '<button type="button" class="secondary-btn" data-audit-filter="' + s + '" style="font-size:12px;padding:4px 10px;">' + s + '</button>';
            }).join("") +
            '<button type="button" class="primary-btn" id="auditGenerateAllBtn" title="Generate fix untuk semua temuan aktif sesuai filter" style="font-size:12px;padding:4px 10px;margin-left:auto;">🔧 Generate Fix Semua</button>' +
            '<button type="button" class="danger-btn" id="auditStopGenAllBtn" style="display:none;font-size:12px;padding:4px 10px;">⏹ Stop Generate</button>' +
            '<button type="button" class="secondary-btn" id="auditFilterDownloadBtn" title="Download laporan sesuai filter aktif" style="font-size:12px;padding:4px 10px;">⬇</button>';
            filterBar.querySelectorAll("[data-audit-filter]").forEach(function (btn) {
                btn.addEventListener("click", function () {
                    filterBar.querySelectorAll("[data-audit-filter]").forEach(function (b) { b.style.borderColor = ""; });
                    btn.style.borderColor = "#8175ff";
                    filterBar.dataset.currentFilter = btn.dataset.auditFilter;
                    _renderFindings(bd, _state.findings, btn.dataset.auditFilter);
                });
            });
            var _genAll = filterBar.querySelector("#auditGenerateAllBtn");
            if (_genAll) _genAll.addEventListener("click", function () {
                _generateAllFixes(bd, _state.findings, filterBar.dataset.currentFilter || "ALL");
            });
            var _stopGen = filterBar.querySelector("#auditStopGenAllBtn");
            if (_stopGen) _stopGen.addEventListener("click", function () {
                _state.generateAllAbort = true;
            });
            var _fdl = filterBar.querySelector("#auditFilterDownloadBtn");
            if (_fdl) _fdl.addEventListener("click", function () {
                var curFilter = filterBar.dataset.currentFilter || "ALL";
                var all = _dedupeFindings(_state.findings);
                var subset = (curFilter === "ALL") ? all.filter(function (f) { return !f.resolved; })
                    : (curFilter === "RESOLVED" ? all.filter(function (f) { return f.resolved; })
                    : all.filter(function (f) { return !f.resolved && f.severity === curFilter; }));
                var md = exportMarkdown({ at: Date.now(), projectName: _state.currentProjectName, findings: subset });
                var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
                _downloadAuditText(md, "audit-" + curFilter.toLowerCase() + "-" + stamp + ".md");
                if (typeof uiToast === "function") uiToast("⬇ Download " + curFilter + " (" + subset.length + " temuan).", "success", 2400);
            });
        }
        var currentFilter = (filterBar && filterBar.dataset.currentFilter) || "ALL";
        _renderFindings(bd, findings, currentFilter);
    }

    async function _generateFixForFinding_OLD(bd, f, btn) {
        if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
            if (typeof uiToast === "function") uiToast("ChatAdvanced tidak tersedia.", "error", 2600);
            return;
        }
        if (!window.WorkspaceAgent || typeof WorkspaceAgent.parsePatchText !== "function" || typeof WorkspaceAgent.addToPatchQueue !== "function") {
            if (typeof uiToast === "function") uiToast("WorkspaceAgent / Patch Queue tidak tersedia.", "error", 2600);
            return;
        }
        if (_state.isRunning) {
            if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2200);
            return;
        }

        var oldText = btn ? btn.textContent : "";
        if (btn) {
            btn.disabled = true;
            btn.textContent = "⏳ Membuat fix...";
        }

        try {
            var file = null;
            if (f.fileId && WorkspaceDB && typeof WorkspaceDB.getFile === "function") {
                try { file = await WorkspaceDB.getFile(f.fileId); } catch (e) {}
            }
            if (!file && WorkspaceDB && typeof WorkspaceDB.getFilesByProject === "function") {
                var pid = _state.currentProjectId;
                if (pid) {
                    var files = await WorkspaceDB.getFilesByProject(pid);
                    var targetPath = String(f.file || "").toLowerCase();
                    var targetBase = targetPath.split("/").pop();
                    file = files.find(function (x) {
                        var p = String(x.path || "").toLowerCase();
                        return p === targetPath || p.split("/").pop() === targetBase;
                    });
                }
            }
            if (!file) {
                if (typeof uiToast === "function") uiToast("File tidak ditemukan di project.", "error", 3200);
                return;
            }

            var content = String(file.content || "");
            var shown = content;
            if (f.startLine && f.endLine && f.shardTotal > 1) {
                var allLinesFix = content.split("\n");
                var s0 = Math.max(0, f.startLine - 1 - 25);
                var e0 = Math.min(allLinesFix.length, f.endLine + 25);
                shown = "(Cuplikan baris " + (s0 + 1) + "–" + e0 + " dari " + allLinesFix.length + " — bagian " + f.shardIndex + "/" + f.shardTotal + ")\n" + allLinesFix.slice(s0, e0).join("\n");
            } else if (content.length > 20000) {
                shown = content.slice(0, 12000) + "\n\n... [konten tengah dipotong, total " + content.length + " karakter] ...\n\n" + content.slice(-6000);
            }

            var chain = [];
            if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") {
                try { chain = WorkspaceModels.resolveModelChain("coding", "", "auto"); } catch (e) {}
            }
            if (!chain || !chain.length) chain = [{ provider: "Gemini", modelId: "" }];
            var primary = chain[0];

            var metaCore = (window.WorkspaceMetaSkills && typeof WorkspaceMetaSkills.buildCorePrompt === "function")
                ? WorkspaceMetaSkills.buildCorePrompt() : "";

            var systemPrompt = [
                "Kamu Patch Fixer. Tugasmu membuat patch koreksi minimal dan aman untuk temuan audit pada file yang diberikan.",
                "Jawab HANYA dengan blok patch format WAJIB:",
                "FILE: " + (file.path || f.file),
                "--- FIND ---",
                "<potongan kode lama persis seperti di file, tanpa placeholder/elipsis>",
                "--- REPLACE ---",
                "<kode baru pengganti>",
                "Boleh lebih dari satu blok FILE/FIND/REPLACE jika perlu.",
                "JANGAN mengarang kode yang tidak ada di file. FIND harus potongan persis termasuk spasi/indentasi.",
                metaCore ? "\n## Aturan Kualitas (WAJIB)\n" + metaCore : ""
            ].filter(Boolean).join("\n");

            var findingText = String(f.summary || "");
            if (f.mergedSummaries && f.mergedSummaries.length > 1) {
                findingText = f.mergedSummaries.map(function (ms) {
                    return "[" + ms.role + " / " + ms.severity + " / " + ms.verdict + "]\n" + ms.summary;
                }).join("\n\n");
            }

            var userPrompt = [
                "File target: " + (file.path || f.file),
                "Bahasa: " + (file.language || "text"),
                "Peran auditor: " + (f.role || "?"),
                "Severity: " + (f.severity || "?"),
                "Verdict: " + (f.verdict || "?"),
                "",
                "## Temuan audit:",
                findingText,
                "",
                "## Konten file saat ini:",
                "```" + (file.language || ""),
                shown,
                "```",
                "",
                "Buat patch FILE / FIND / REPLACE minimal untuk memperbaiki temuan di atas. Pastikan FIND cocok persis dengan isi file."
            ].join("\n");

            var payload = {
                action: "chat",
                provider: primary.provider,
                modelId: primary.modelId || "",
                modelCandidates: chain.map(function (m) { return { provider: m.provider, modelId: m.modelId || "" }; }),
                systemPrompt: systemPrompt,
                messages: [{ role: "user", content: userPrompt }],
                projectId: _state.currentProjectId || null
            };

            var data = await ChatAdvanced.requestWithFallback(payload);
            var reply = String(data.reply || "").trim();
            if (window.WorkspaceCost && typeof WorkspaceCost.recordUsage === "function" && data.usage) {
                WorkspaceCost.recordUsage({
                    provider: data.usedProvider || primary.provider,
                    model: data.usedModelId || data.model || primary.modelId,
                    usage: data.usage,
                    chatId: null,
                    projectId: _state.currentProjectId || null,
                    fallbackUsed: !!data.fallbackUsed
                }).catch(function () {});
            }

            var blocks = WorkspaceAgent.parsePatchText(reply);
            if (!blocks || !blocks.length) {
                if (typeof uiToast === "function") uiToast("AI tidak menghasilkan blok patch valid.", "error", 3200);
                return;
            }

            blocks.forEach(function (b) {
                if (!b.file) b.file = file.path;
                else if (String(b.file).toLowerCase() !== String(file.path).toLowerCase()) {
                    var bBase = String(b.file).split("/").pop().toLowerCase();
                    if (bBase === String(file.path).split("/").pop().toLowerCase()) b.file = file.path;
                }
            });

            var normalized = blocks.map(function (b) {
                return "FILE: " + b.file + "\n--- FIND ---\n" + b.find + "\n--- REPLACE ---\n" + b.replace;
            }).join("\n\n");

            var label = "Audit Fix (" + (f.role || "?") + " — " + file.path + ", " + blocks.length + " blok)";
            var added = WorkspaceAgent.addToPatchQueue(normalized, label);
            if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();

            if (added) {
                if (typeof uiToast === "function") uiToast("✓ " + blocks.length + " blok patch masuk Antrean Patch (" + file.path + ").", "success", 3200);
            } else {
                if (typeof uiToast === "function") uiToast("Gagal menambahkan ke Antrean.", "error", 2600);
            }
        } catch (e) {
            console.error("[generateFix] error:", e);
            if (typeof uiToast === "function") uiToast("Gagal generate fix: " + (e && e.message ? e.message : String(e)), "error", 3600);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = oldText || "🔧 Generate Fix";
            }
        }
    }

    async function _generateFixCore(bd, primaryFinding) {
        if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
            throw new Error("ChatAdvanced tidak tersedia.");
        }
        if (!window.WorkspaceAgent || typeof WorkspaceAgent.parsePatchText !== "function") {
            throw new Error("WorkspaceAgent.parsePatchText tidak tersedia.");
        }
        var f = primaryFinding;
        var file = null;
        if (f.fileId && WorkspaceDB && typeof WorkspaceDB.getFile === "function") {
            try { file = await WorkspaceDB.getFile(f.fileId); } catch (e) {}
        }
        if (!file && WorkspaceDB && typeof WorkspaceDB.getFilesByProject === "function") {
            var pid = _state.currentProjectId;
            if (pid) {
                var files = await WorkspaceDB.getFilesByProject(pid);
                var targetPath = String(f.file || "").toLowerCase();
                var targetBase = targetPath.split("/").pop();
                file = files.find(function (x) {
                    var p = String(x.path || "").toLowerCase();
                    return p === targetPath || p.split("/").pop() === targetBase;
                });
            }
        }
        if (!file) throw new Error("File tidak ditemukan di project.");

        var content = String(file.content || "");
        var shown = content;
        if (f.startLine && f.endLine && f.shardTotal > 1) {
            var allLinesFix = content.split("\n");
            var s0 = Math.max(0, f.startLine - 1 - 25);
            var e0 = Math.min(allLinesFix.length, f.endLine + 25);
            shown = "(Cuplikan baris " + (s0 + 1) + "–" + e0 + " dari " + allLinesFix.length + " — bagian " + f.shardIndex + "/" + f.shardTotal + ")\n" + allLinesFix.slice(s0, e0).join("\n");
        } else if (content.length > 20000) {
            shown = content.slice(0, 12000) + "\n\n... [konten tengah dipotong, total " + content.length + " karakter] ...\n\n" + content.slice(-6000);
        }

        var chain = [];
        if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") {
            try { chain = WorkspaceModels.resolveModelChain("coding", "", "auto"); } catch (e) {}
        }
        if (!chain || !chain.length) chain = [{ provider: "Gemini", modelId: "" }];
        var primary = chain[0];

        var metaCore = (window.WorkspaceMetaSkills && typeof WorkspaceMetaSkills.buildCorePrompt === "function")
            ? WorkspaceMetaSkills.buildCorePrompt() : "";

        var systemPrompt = [
            "Kamu Patch Fixer. Tugasmu membuat patch koreksi minimal dan aman untuk temuan audit pada file yang diberikan.",
            "Jawab HANYA dengan blok patch format WAJIB:",
            "FILE: " + (file.path || f.file),
            "--- FIND ---",
            "<potongan kode lama persis seperti di file, tanpa placeholder/elipsis>",
            "--- REPLACE ---",
            "<kode baru pengganti>",
            "Boleh lebih dari satu blok FILE/FIND/REPLACE jika perlu.",
            "JANGAN mengarang kode yang tidak ada di file. FIND harus potongan persis termasuk spasi/indentasi.",
            metaCore ? "\n## Aturan Kualitas (WAJIB)\n" + metaCore : ""
        ].filter(Boolean).join("\n");

        var findingText = String(f.summary || "");
        if (f.mergedSummaries && f.mergedSummaries.length > 1) {
            findingText = f.mergedSummaries.map(function (ms) {
                return "[" + ms.role + " / " + ms.severity + " / " + ms.verdict + "]\n" + ms.summary;
            }).join("\n\n");
        }

        var userPrompt = [
            "File target: " + (file.path || f.file),
            "Bahasa: " + (file.language || "text"),
            "Peran auditor: " + (f.role || "?"),
            "Severity: " + (f.severity || "?"),
            "Verdict: " + (f.verdict || "?"),
            "",
            "## Temuan audit:",
            findingText,
            "",
            "## Konten file saat ini:",
            "```" + (file.language || ""),
            shown,
            "```",
            "",
            "Buat patch FILE / FIND / REPLACE minimal untuk memperbaiki temuan di atas. Pastikan FIND cocok persis dengan isi file."
        ].join("\n");

        var payload = {
            action: "chat",
            provider: primary.provider,
            modelId: primary.modelId || "",
            modelCandidates: chain.map(function (m) { return { provider: m.provider, modelId: m.modelId || "" }; }),
            systemPrompt: systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
            projectId: _state.currentProjectId || null
        };

        var data = await ChatAdvanced.requestWithFallback(payload);
        var reply = String(data.reply || "").trim();
        if (window.WorkspaceCost && typeof WorkspaceCost.recordUsage === "function" && data.usage) {
            WorkspaceCost.recordUsage({
                provider: data.usedProvider || primary.provider,
                model: data.usedModelId || data.model || primary.modelId,
                usage: data.usage,
                chatId: null,
                projectId: _state.currentProjectId || null,
                fallbackUsed: !!data.fallbackUsed
            }).catch(function () {});
        }

        var blocks = WorkspaceAgent.parsePatchText(reply);
        if (!blocks || !blocks.length) throw new Error("AI tidak menghasilkan blok patch valid.");

        blocks.forEach(function (b) {
            if (!b.file) b.file = file.path;
            else if (String(b.file).toLowerCase() !== String(file.path).toLowerCase()) {
                var bBase = String(b.file).split("/").pop().toLowerCase();
                if (bBase === String(file.path).split("/").pop().toLowerCase()) b.file = file.path;
            }
        });

        var normalized = blocks.map(function (b) {
            return "FILE: " + b.file + "\n--- FIND ---\n" + b.find + "\n--- REPLACE ---\n" + b.replace;
        }).join("\n\n");

        return {
            blocks: blocks,
            patchText: normalized,
            model: data.model || data.usedModelId || primary.modelId || "",
            provider: data.usedProvider || primary.provider,
            filePath: file.path || f.file
        };
    }

    async function _finalizeFixForTargets(targets, res, autoQueue) {
        var normalized = res.patchText;
        var added = null;
        if (autoQueue && window.WorkspaceAgent && typeof WorkspaceAgent.addToPatchQueue === "function") {
            if (!(WorkspaceAgent.isPatchQueued && WorkspaceAgent.isPatchQueued(normalized))) {
                added = WorkspaceAgent.addToPatchQueue(normalized, "Audit Fix (" + (targets[0].role || "?") + " — " + (targets[0].file || "") + ", " + res.blocks.length + " blok)");
            } else {
                added = { id: "already-queued" };
            }
        }
        var fixObj = {
            patchText: normalized,
            blocks: res.blocks,
            generatedAt: Date.now(),
            model: res.model || "",
            provider: res.provider || "",
            queued: !!added,
            queuedAt: added ? Date.now() : 0
        };
        targets.forEach(function (orig) {
            orig.fix = fixObj;
            orig.fixGeneratedAt = fixObj.generatedAt;
            orig.fixQueuedAt = fixObj.queuedAt;
            orig.status = added ? "fix_queued" : "fix_generated";
            if (orig.findingId) {
                _state.prevFindingsMap[orig.findingId] = orig;
            }
        });
        if (added && typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();
        await _saveSessionNow();
        return fixObj;
    }

    function _recheckNorm(s) {
        return String(s || "").toLowerCase().replace(/\s+/g, " ").replace(/[.,;:!?]+/g, " ").trim().slice(0, 120);
    }
    function _recheckFindingId(f) {
        if (!f) return "";
        if (f.findingId) return f.findingId;
        if (typeof _makeFindingId === "function") return _makeFindingId(f.file, f.roleId, f.summary);
        return _hashFile(String(f.file || "") + "::" + String(f.roleId || "") + "::" + _recheckNorm(f.summary));
    }
    function _originalsOf(f) {
        return (f && Array.isArray(f.originals) && f.originals.length) ? f.originals : [f];
    }
    async function _buildAuditCrossFileContext(req, currentFile, projectId, maxChars) {
        maxChars = maxChars || 30000;
        if (!req || !projectId) return "";
        var files = [];
        try { files = await WorkspaceDB.getFilesByProject(projectId); } catch (e) { return ""; }
        if (!files.length) return "";
        var norm = function (p) { return String(p || "").trim().replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase(); };
        var findFile = function (p) {
            var n = norm(p), base = n.split("/").pop();
            return files.find(function (f) { return norm(f.path) === n; }) || files.find(function (f) { return norm(f.path).split("/").pop() === base; });
        };
        var curPath = currentFile && currentFile.path ? norm(currentFile.path) : "";
        var parts = [], total = 0;
        (req.files || []).slice(0, 5).forEach(function (p) {
            var f = findFile(p);
            if (!f) { parts.push("### FILE DIMINTA: " + p + " — TIDAK DITEMUKAN"); return; }
            if (norm(f.path) === curPath) { parts.push("### FILE DIMINTA: " + f.path + " — ini file target (sudah di konteks utama)"); return; }
            var c = String(f.content || "");
            if (c.length > 15000) c = c.slice(0, 15000) + "\n... (dipotong)";
            var block = "### FILE DIMINTA: " + f.path + "\n```" + (f.language || "") + "\n" + c + "\n```";
            if (total + block.length > maxChars && parts.length) return;
            parts.push(block); total += block.length;
        });
        (req.symbols || []).slice(0, 8).forEach(function (sym) {
            if (!sym || !sym.file || !sym.name) return;
            var f = findFile(sym.file);
            if (!f) { parts.push("### SYMBOL DIMINTA: " + sym.file + " :: " + sym.name + " — FILE TIDAK DITEMUKAN"); return; }
            var lines = String(f.content || "").split(/\r?\n/);
            var esc = String(sym.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            var re = new RegExp("^\\s*(?:export\\s+)?(?:async\\s+)?(?:function\\s*\\*?\\s*" + esc + "\\s*\\(|(?:const|let|var)\\s+" + esc + "\\s*=|class\\s+" + esc + "\\b)");
            var sIdx = -1;
            for (var i = 0; i < lines.length; i++) { if (re.test(lines[i])) { sIdx = i; break; } }
            if (sIdx === -1) { parts.push("### SYMBOL DIMINTA: " + f.path + " :: " + sym.name + " — SYMBOL TIDAK DITEMUKAN"); return; }
            var code = lines.slice(sIdx, Math.min(lines.length, sIdx + 80)).join("\n");
            if (code.length > 8000) code = code.slice(0, 8000) + "\n... (dipotong)";
            var block = "### SYMBOL DIMINTA: " + f.path + " :: " + sym.name + " (baris " + (sIdx + 1) + "+)\n```" + (f.language || "") + "\n" + code + "\n```";
            if (total + block.length > maxChars && parts.length) return;
            parts.push(block); total += block.length;
        });
        if (!parts.length) return "";
        return "## KONTEKS LINTAS FILE (diminta AI via [REQUEST_READ])\n" + parts.join("\n\n");
    }

    async function _auditAskVerifier(provider, sys, user, projectId) {
        try {
            var data = await ChatAdvanced.requestWithFallback({ action: "chat", provider: provider, modelId: "", systemPrompt: sys, messages: [{ role: "user", content: user }], projectId: projectId || null });
            var reply = String(data.reply || "").trim();
            var m = reply.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
            if (!m) return null;
            return JSON.parse(m[0]);
        } catch (e) { return null; }
    }
    function _auditVoteLabel(lists) {
        var votes = [];
        (lists || []).forEach(function (x) {
            var it = Array.isArray(x) ? (x[0] || null) : x;
            if (it && it.label) {
                var raw = String(it.label).toUpperCase().replace(/[^A-Z_]/g, "");
                votes.push({ label: (raw === "VALID" || raw === "FALSE_POSITIVE" || raw === "UNCERTAIN") ? raw : "UNCERTAIN", reason: String(it.reason || "") });
            }
        });
        if (!votes.length) return { label: "UNCERTAIN", reason: "Semua model gagal.", votes: {} };
        var t = {};
        votes.forEach(function (v) { t[v.label] = (t[v.label] || 0) + 1; });
        var top = Object.keys(t).sort(function (a, b) { return t[b] - t[a]; })[0];
        if (votes.length >= 2 && t[top] >= 2) return { label: top, reason: (votes.find(function (v) { return v.label === top; }) || {}).reason || "", votes: t };
        if (votes.length === 1) return { label: top, reason: votes[0].reason, votes: t };
        return { label: "UNCERTAIN", reason: "Suara terpecah: " + Object.keys(t).map(function (k) { return k + "=" + t[k]; }).join(", "), votes: t };
    }

    async function _callRecheckAgent(f, file, contextText, projectId, isFull) {
        if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") throw new Error("ChatAdvanced tidak tersedia.");
        var chain = [];
        if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") { try { chain = WorkspaceModels.resolveModelChain("coding", "", "auto"); } catch (e) {} }
        if (!chain || !chain.length) chain = [{ provider: "Gemini", modelId: "" }];
        var primary = chain[0];
        var metaCore = (window.WorkspaceMetaSkills && typeof WorkspaceMetaSkills.buildCorePrompt === "function") ? WorkspaceMetaSkills.buildCorePrompt() : "";
        var fullNote = isFull ? "Kamu SUDAH menerima FILE PENUH. Beri VERDICT final." : "Jika perlu file/symbol lain, keluarkan SATU blok: [REQUEST_READ]{\"files\":[\"" + String(file.path || "") + "\"],\"symbols\":[]}[/REQUEST_READ]";
        var sys = [
            "Kamu Audit Re-checker. Kamu menerima KODE TERBARU dan TEMUAN AUDIT LAMA.",
            "Cek apakah temuan lama masih relevan. Format WAJIB (Bahasa Indonesia):",
            "VERDICT: RESOLVED | STILL_OPEN | CHANGED | UNCERTAIN",
            "SEVERITY: CRITICAL | HIGH | MEDIUM | LOW | INFO",
            "ALASAN: maks 3 kalimat",
            "- RESOLVED: masalah sudah tidak ada di kode terbaru (sudah diperbaiki).",
            "- STILL_OPEN: masalah masih ada, sama.",
            "- CHANGED: masih ada tapi berubah (severity baru / penjelasan baru).",
            "- UNCERTAIN: butuh konteks lain.",
            "Klaim hanya berdasarkan kode yang diberikan. Jika temuan lama ternyata false positive, tulis VERDICT: RESOLVED dengan ALASAN diawali 'FALSE_POSITIVE:'.",
            metaCore ? "\n## Aturan Kualitas (WAJIB)\n" + metaCore : "",
            fullNote
        ].filter(Boolean).join("\n");
        var oldText = "Temuan lama:\n- role: " + (f.role || "?") + "\n- severity: " + (f.severity || "?") + "\n- verdict: " + (f.verdict || "?") + "\n- summary: " + String(f.summary || "");
        var fixText = (f.fix && f.fix.patchText) ? "\n\n## Fix yang pernah diusulkan (belum tentu diterapkan):\n" + String(f.fix.patchText).slice(0, 3000) : "";
        var verText = f.verify ? "\n\n## Verifikasi sebelumnya: " + f.verify.label + " — " + String(f.verify.reason || "").slice(0, 400) : "";
        var user = ["File: " + (file.path || ""), "Bahasa: " + (file.language || "text"), "", "## KODE TERBARU", contextText, "", oldText + fixText + verText, "", "Jawab VERDICT / SEVERITY / ALASAN."].join("\n");
        var payload = { action: "chat", provider: primary.provider, modelId: primary.modelId || "", modelCandidates: chain.map(function (m) { return { provider: m.provider, modelId: m.modelId || "" }; }), systemPrompt: sys, messages: [{ role: "user", content: user }], projectId: projectId || null };
        var data = await ChatAdvanced.requestWithFallback(payload);
        var reply = String(data.reply || "").trim();
        var norm = reply.replace(/\*+/g, "").replace(/`+/g, "");
        var mv = norm.match(/VERDICT\s*[:\-–—]\s*\[?\(?\{?\s*(RESOLVED|STILL_OPEN|CHANGED|UNCERTAIN)\b/i);
        var ms = norm.match(/SEVERITY\s*[:\-–—]\s*\[?\(?\{?\s*(CRITICAL|HIGH|MEDIUM|LOW|INFO)\b/i);
        var readReq = null;
        if (!isFull) {
            var rm = reply.match(/\[REQUEST_READ\]([\s\S]*?)\[\/REQUEST_READ\]/i);
            if (rm) {
                try {
                    var p = JSON.parse(String(rm[1]).trim());
                    if (p && (Array.isArray(p.files) || Array.isArray(p.symbols))) readReq = { files: Array.isArray(p.files) ? p.files.map(String).filter(Boolean).slice(0, 5) : [], symbols: Array.isArray(p.symbols) ? p.symbols.filter(function (s) { return s && s.file && s.name; }).slice(0, 8) : [] };
                } catch (e) {}
            }
        }
        var hasReq = !!(readReq && (readReq.files.length || readReq.symbols.length));
        var summary = hasReq ? reply.replace(/\[REQUEST_READ\][\s\S]*?\[\/REQUEST_READ\]/gi, "").trim() : reply;
        if (window.WorkspaceCost && typeof WorkspaceCost.recordUsage === "function" && data.usage) {
            WorkspaceCost.recordUsage({ provider: data.usedProvider || primary.provider, model: data.usedModelId || data.model || primary.modelId, usage: data.usage, chatId: null, projectId: projectId || null, fallbackUsed: !!data.fallbackUsed }).catch(function () {});
        }
        return { verdict: mv ? mv[1].toUpperCase() : "UNCERTAIN", severity: ms ? ms[1].toUpperCase() : "", summary: summary || reply, needsFull: hasReq, readReq: readReq, model: data.model || data.usedModelId || primary.modelId || "", provider: data.usedProvider || primary.provider };
    }

    function _applyRecheckResult(f, res, hash) {
        var now = Date.now();
        _originalsOf(f).forEach(function (o) {
            o.prevSummary = o.summary;
            o.prevSeverity = o.severity;
            o.prevVerdict = o.verdict;
            o.recheckedAt = now;
            o.recheckModel = res.model || "";
            o.recheckProvider = res.provider || "";
            o.fileHashAtCheck = hash || "";
            if (res.verdict === "RESOLVED") {
                o.resolved = true; o.resolvedAt = now;
                o.status = (o.status === "fix_applied") ? "resolved_after_fix" : "resolved_after_recheck";
                o.recheckStatus = "resolved";
            } else if (res.verdict === "CHANGED") {
                o.resolved = false; o.recheckStatus = "changed"; o.status = "changed";
                if (res.severity) o.severity = res.severity;
                if (res.summary) o.summary = res.summary;
            } else if (res.verdict === "STILL_OPEN") {
                o.resolved = false; o.recheckStatus = "still_open"; o.status = "still_open";
            } else {
                o.recheckStatus = "uncertain";
            }
        });
    }

    async function _recheckFindingCore(f) {
        var originals = _originalsOf(f);
        var first = originals[0] || f;
        var file = null;
        if (first.fileId && WorkspaceDB && typeof WorkspaceDB.getFile === "function") { try { file = await WorkspaceDB.getFile(first.fileId); } catch (e) {} }
        var files = [];
        try { files = await WorkspaceDB.getFilesByProject(_state.currentProjectId); } catch (e) {}
        if (!file) {
            var tp = String(first.file || "").toLowerCase(), tb = tp.split("/").pop();
            file = files.find(function (x) { var p = String(x.path || "").toLowerCase(); return p === tp || p.split("/").pop() === tb; });
        }
        if (!file) {
            var now = Date.now();
            originals.forEach(function (o) { o.resolved = true; o.resolvedAt = now; o.recheckStatus = "file_removed"; o.status = "file_removed"; o.fileHashAtCheck = "!gone"; });
            return { ok: true, skipped: false, verdict: "RESOLVED", reason: "file_removed" };
        }
        var hash = _hashFile(String(file.content || ""));
        if (first.fileHashAtCheck && first.fileHashAtCheck === hash) return { ok: true, skipped: true, reason: "unchanged", hash: hash };
        var project = null; try { project = await WorkspaceDB.getProject(_state.currentProjectId); } catch (e) {}
        var allPaths = files.map(function (x) { return x.path || "(unknown)"; });
        var ctx = _buildFileContext(file, allPaths, project);
        var res = await _callRecheckAgent(first, file, ctx, _state.currentProjectId, false);
        if (res.needsFull) {
            var fullC = String(file.content || "");
            if (fullC.length > 60000) fullC = fullC.slice(0, 30000) + "\n\n... [tengah dipotong] ...\n\n" + fullC.slice(-30000);
            var cross = ""; try { cross = await _buildAuditCrossFileContext(res.readReq, file, _state.currentProjectId, 30000); } catch (e) {}
            res = await _callRecheckAgent(first, file, ctx + "\n\n## FILE TARGET PENUH\n" + fullC + (cross ? "\n\n" + cross : ""), _state.currentProjectId, true);
        }
        _applyRecheckResult(f, res, hash);
        return { ok: true, skipped: false, verdict: res.verdict, hash: hash };
    }

    async function _verifyFindingCore(f) {
        var originals = _originalsOf(f);
        var first = originals[0] || f;
        var file = null;
        if (first.fileId && WorkspaceDB && typeof WorkspaceDB.getFile === "function") { try { file = await WorkspaceDB.getFile(first.fileId); } catch (e) {} }
        if (!file) {
            var files = []; try { files = await WorkspaceDB.getFilesByProject(_state.currentProjectId); } catch (e) {}
            var tp = String(first.file || "").toLowerCase(), tb = tp.split("/").pop();
            file = files.find(function (x) { var p = String(x.path || "").toLowerCase(); return p === tp || p.split("/").pop() === tb; });
        }
        if (!file) return { ok: false, reason: "no-file" };
        var content = String(file.content || "");
        var hash = _hashFile(content);
        if (first.verify && first.verify.fileHash === hash && first.verify.label) return { ok: true, skipped: true, label: first.verify.label, hash: hash };
        var project = null; try { project = await WorkspaceDB.getProject(_state.currentProjectId); } catch (e) {}
        var kb = (project && project.knowledge) ? String(project.knowledge).trim() : "";
        if (kb.length > 20000) kb = kb.slice(0, 20000) + "\n... (dipotong)";
        var fullC = content;
        if (fullC.length > 60000) fullC = fullC.slice(0, 30000) + "\n\n... [tengah dipotong] ...\n\n" + fullC.slice(-30000);
        var sys = ["Kamu Diff Verifier. Nilai apakah TEMUAN AUDIT berikut benar (VALID), salah (FALSE_POSITIVE), atau perlu konteks (UNCERTAIN) berdasarkan FILE TERBARU.", "Klaim VALID harus ada bukti di file. Jika ragu, UNCERTAIN.", "Balas HANYA JSON array: [{\"index\":1,\"label\":\"VALID|FALSE_POSITIVE|UNCERTAIN\",\"reason\":\"1-2 kalimat\"}]", kb ? "\n## PROJECT KNOWLEDGE (acuan utama)\n" + kb : ""].filter(Boolean).join("\n");
        var fixText = (first.fix && first.fix.patchText) ? "\n\n## Fix yang pernah diusulkan:\n" + String(first.fix.patchText).slice(0, 2500) : "";
        var user = ["File: " + (file.path || ""), "", "## FILE PENUH", "```", fullC, "```", "", "## TEMUAN", "[#1] Role: " + (first.role || "?") + " | Severity: " + (first.severity || "?") + " | Verdict: " + (first.verdict || "?") + "\nSummary: " + String(first.summary || "").slice(0, 2000) + fixText, "", "Balas JSON array 1 item."].join("\n");
        var lists = await Promise.all(["Gemini", "Groq", "OpenRouter"].map(function (p) { return _auditAskVerifier(p, sys, user, _state.currentProjectId); }));
        var voted = _auditVoteLabel(lists);
        var now = Date.now();
        originals.forEach(function (o) { o.verify = { label: voted.label, reason: String(voted.reason || "").slice(0, 400), votes: voted.votes || null, at: now, fileHash: hash }; });
        return { ok: true, skipped: false, label: voted.label, reason: voted.reason, votes: voted.votes, hash: hash };
    }

    async function _recheckFinding(bd, f, btn) {
        if (_state.isRunning) { if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2200); return; }
        var oldText = btn ? btn.textContent : "";
        if (btn) { btn.disabled = true; btn.textContent = "⏳ Cek ulang..."; }
        try {
            var res = await _recheckFindingCore(f);
            if (res && res.skipped) {
                if (typeof uiToast === "function") uiToast("File tidak berubah — dilewati (hemat token).", "info", 2400);
            } else {
                await _saveSessionNow().catch(function () {});
                if (typeof uiToast === "function") uiToast("✓ Cek ulang: " + (res.verdict || "-") + ".", "success", 2600);
                if (bd) _showResults(bd, _state.findings);
            }
        } catch (e) {
            console.error("[recheck] error:", e);
            if (typeof uiToast === "function") uiToast("Gagal cek ulang: " + (e && e.message ? e.message : String(e)), "error", 3600);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = oldText || "🔄 Cek Ulang"; }
        }
    }

    async function _recheckAllFindings(bd, allFindings, filter) {
        if (_state.recheckAllRunning) { if (typeof uiToast === "function") uiToast("Cek Ulang Semua sedang berjalan.", "info", 2200); return; }
        if (_state.isRunning) { if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2200); return; }
        var deduped = _dedupeFindings(allFindings);
        var targets = deduped.filter(function (f) {
            if (filter === "RESOLVED") return !!f.resolved;
            if (filter === "ALL") return true;
            if (f.resolved) return false;
            return f.severity === filter;
        });
        if (!targets.length) { if (typeof uiToast === "function") uiToast("Tidak ada temuan untuk filter " + filter + ".", "info", 2400); return; }
        var files = []; try { files = await WorkspaceDB.getFilesByProject(_state.currentProjectId); } catch (e) {}
        var fileByPath = {};
        files.forEach(function (x) { var k = String(x.path || "").toLowerCase(); fileByPath[k] = x; var b = k.split("/").pop(); if (!fileByPath[b]) fileByPath[b] = x; });
        var byFile = {};
        targets.forEach(function (t) { var k = String(t.file || "").toLowerCase(); if (!byFile[k]) byFile[k] = []; byFile[k].push(t); });
        _state.recheckAllRunning = true; _state.recheckAllAbort = false;
        var pb = bd.querySelector("#auditProgressBar");
        var stopBtn = bd.querySelector("#auditStopBgBtn"); if (stopBtn) stopBtn.style.display = "";
        var stEl = bd.querySelector("#auditBgStatus");
        var done = 0, skipped = 0, failed = 0, total = targets.length;
        try {
            for (var k in byFile) {
                if (_state.recheckAllAbort) break;
                var list = byFile[k];
                var fo = fileByPath[k] || fileByPath[k.split("/").pop()];
                var hash = fo ? _hashFile(String(fo.content || "")) : "";
                var need = list.filter(function (t) { var o = _originalsOf(t)[0] || t; return hash ? (o.fileHashAtCheck !== hash) : true; });
                skipped += (list.length - need.length);
                for (var i = 0; i < need.length; i++) {
                    if (_state.recheckAllAbort) break;
                    var t = need[i];
                    if (pb) pb.textContent = "🔄 Cek Ulang " + (done + 1) + "/" + total + ": " + (t.file || "") + " — " + (t.role || "") + "...";
                    if (stEl) stEl.textContent = "selesai: " + done + " · dilewati: " + skipped + " · gagal: " + failed;
                    try { await _recheckFindingCore(t); done++; } catch (e) { failed++; console.warn("[recheckAll]", e); }
                    _showResults(bd, _state.findings);
                }
            }
        } finally {
            _state.recheckAllRunning = false;
            if (stopBtn) stopBtn.style.display = "none";
            await _saveSessionNow().catch(function () {});
            if (pb) pb.textContent = _state.recheckAllAbort ? "⏹ Cek Ulang dihentikan (" + done + " selesai, " + skipped + " dilewati)." : "✓ Cek Ulang selesai (" + done + " selesai, " + skipped + " dilewati" + (failed ? ", " + failed + " gagal" : "") + ").";
            if (typeof uiToast === "function") uiToast(_state.recheckAllAbort ? "Cek Ulang dihentikan." : "Cek Ulang selesai: " + done + " diperbarui.", "success", 3200);
            _showResults(bd, _state.findings);
        }
    }

    async function _verifyFinding(bd, f, btn) {
        if (_state.isRunning) { if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2200); return; }
        var oldText = btn ? btn.textContent : "";
        if (btn) { btn.disabled = true; btn.textContent = "⏳ Verifikasi..."; }
        try {
            var res = await _verifyFindingCore(f);
            if (!res.ok) { if (typeof uiToast === "function") uiToast("File tidak ditemukan.", "error", 3000); return; }
            if (res.skipped) { if (typeof uiToast === "function") uiToast("File tidak berubah — verifikasi lama dipakai.", "info", 2400); return; }
            await _saveSessionNow().catch(function () {});
            if (typeof uiToast === "function") uiToast("🔎 Validitas: " + res.label + ".", "success", 2800);
            if (bd) _showResults(bd, _state.findings);
        } catch (e) {
            console.error("[verify] error:", e);
            if (typeof uiToast === "function") uiToast("Gagal verifikasi: " + (e && e.message ? e.message : String(e)), "error", 3600);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = oldText || "🔎 Cek Validitas"; }
        }
    }

    async function _verifyAllFindings(bd, allFindings, filter) {
        if (_state.verifyAllRunning) { if (typeof uiToast === "function") uiToast("Cek Validitas Semua sedang berjalan.", "info", 2200); return; }
        if (_state.isRunning) { if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2200); return; }
        var deduped = _dedupeFindings(allFindings);
        var targets = deduped.filter(function (f) {
            if (filter === "RESOLVED") return !!f.resolved;
            if (filter === "ALL") return true;
            if (f.resolved) return false;
            return f.severity === filter;
        });
        if (!targets.length) { if (typeof uiToast === "function") uiToast("Tidak ada temuan untuk filter " + filter + ".", "info", 2400); return; }
        if (typeof uiConfirm === "function") {
            var ok = await uiConfirm("Cek validitas (3 AI voting) untuk " + targets.length + " temuan (filter " + filter + ")? Yang file-nya tidak berubah akan dilewati.", "Cek Validitas Semua");
            if (!ok) return;
        }
        _state.verifyAllRunning = true; _state.verifyAllAbort = false;
        var pb = bd.querySelector("#auditProgressBar");
        var stopBtn = bd.querySelector("#auditStopBgBtn"); if (stopBtn) stopBtn.style.display = "";
        var stEl = bd.querySelector("#auditBgStatus");
        var done = 0, skipped = 0, failed = 0, total = targets.length;
        try {
            for (var i = 0; i < targets.length; i++) {
                if (_state.verifyAllAbort) break;
                var t = targets[i];
                if (pb) pb.textContent = "🔎 Cek Validitas " + (i + 1) + "/" + total + ": " + (t.file || "") + " — " + (t.role || "") + "...";
                if (stEl) stEl.textContent = "selesai: " + done + " · dilewati: " + skipped + " · gagal: " + failed;
                try { var r = await _verifyFindingCore(t); if (r && r.skipped) skipped++; else if (r && r.ok) done++; else failed++; }
                catch (e) { failed++; console.warn("[verifyAll]", e); }
                _showResults(bd, _state.findings);
            }
        } finally {
            _state.verifyAllRunning = false;
            if (stopBtn) stopBtn.style.display = "none";
            await _saveSessionNow().catch(function () {});
            if (pb) pb.textContent = _state.verifyAllAbort ? "⏹ Cek Validitas dihentikan (" + done + " selesai, " + skipped + " dilewati)." : "✓ Cek Validitas selesai (" + done + " selesai, " + skipped + " dilewati" + (failed ? ", " + failed + " gagal" : "") + ").";
            if (typeof uiToast === "function") uiToast(_state.verifyAllAbort ? "Cek Validitas dihentikan." : "Cek Validitas selesai: " + done + " diperbarui.", "success", 3200);
            _showResults(bd, _state.findings);
        }
    }

    function _renderFindings(bd, findings, filter) {
        var listEl = bd.querySelector("#auditFindingsList");
        if (!listEl) return;
        findings = _dedupeFindings(findings);
        var filtered = findings.filter(function (f) {
            if (filter === "RESOLVED") return !!f.resolved;
            if (filter === "ALL") return true;
            if (f.resolved) return false;
            return f.severity === filter;
        });
        if (!filtered.length) {
            listEl.innerHTML = '<p class="muted-text">Tidak ada temuan untuk filter ' + filter + '.</p>';
            return;
        }
        var order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
        filtered.sort(function (a, b) {
            if (!!a.resolved !== !!b.resolved) return a.resolved ? 1 : -1;
            var oa = order[a.severity] != null ? order[a.severity] : 9;
            var ob = order[b.severity] != null ? order[b.severity] : 9;
            if (oa !== ob) return oa - ob;
            return String(a.file).localeCompare(String(b.file));
        });
        listEl.innerHTML = filtered.map(function (f, idx) {
            var isResolved = !!f.resolved;
            var color = isResolved ? "#3fb950" :
                ((f.severity === "CRITICAL" || f.severity === "HIGH") ? "#f85149" :
                f.severity === "MEDIUM" ? "#e3b341" :
                f.severity === "LOW" ? "#8b949e" : "#3fb950");
            var unvBadge = f.unverified
                ? ' <span class="badge" style="background:rgba(227,179,65,0.15);color:#e3b341;margin-left:4px;" title="AI menyatakan belum terverifikasi">⚠️ unverified</span>'
                : '';
            var mergedBadge = (f.mergedCount && f.mergedCount > 1)
                ? ' <span class="badge" style="background:rgba(56,139,253,0.2);color:#58a6ff;margin-left:4px;" title="Digabung dari ' + f.mergedCount + ' role berbeda">× ' + f.mergedCount + '</span>'
                : '';
            var resolvedBadge = isResolved
                ? ' <span class="badge" style="background:rgba(63,185,80,0.2);color:#3fb950;margin-left:4px;" title="Tidak ditemukan lagi di audit terbaru">✓ Resolved</span>'
                : '';
            var fix = f.fix || null;
            var fixBadge = "";
            if (fix && fix.patchText) {
                var queued = !!fix.queued;
                var stColor = queued ? "#e3b341" : "#3fb950";
                var stText = queued ? "⏳ Fix di antrean" : "✓ Fix siap";
                fixBadge = ' <span class="badge" style="background:' + stColor + '22;color:' + stColor + ';margin-left:4px;">' + stText + '</span>';
            }
            var summaryLabel = (f.mergedCount && f.mergedCount > 1)
                ? 'Lihat detail (' + _esc(f.verdict) + ', ' + f.mergedCount + ' role)'
                : 'Lihat detail (' + _esc(f.verdict) + ')';
            var detailBody;
            if (f.mergedSummaries && f.mergedSummaries.length > 1) {
                detailBody = f.mergedSummaries.map(function (ms) {
                    return '<div style="margin-top:6px;padding:6px;border-left:2px solid #30363d;">' +
                        '<strong style="font-size:12px;">' + _esc(ms.emoji || "•") + ' ' + _esc(ms.role) + ' [' + _esc(ms.severity) + ' / ' + _esc(ms.verdict) + ']</strong>' +
                        '<pre class="file-preview" style="margin-top:4px;white-space:pre-wrap;font-size:12px;">' + _esc(ms.summary) + '</pre>' +
                        '</div>';
                }).join("");
            } else {
                detailBody = '<pre class="file-preview" style="margin-top:6px;white-space:pre-wrap;font-size:12px;">' + _esc(f.summary) + '</pre>';
            }
            var fixBlock = "";
            if (fix && fix.patchText) {
                fixBlock = '<div style="margin-top:8px;padding:8px;border:1px solid #2f6f57;border-radius:8px;background:#0f1a16;">' +
                    '<div style="font-size:12px;color:#3fb950;margin-bottom:4px;">✓ Fix sudah digenerate ' + (fix.provider ? '(' + _esc(fix.provider) + ')' : '') + ' — ' + new Date(fix.generatedAt || 0).toLocaleString() + '</div>' +
                    '<pre class="file-preview" style="max-height:200px;white-space:pre-wrap;font-size:11px;">' + _esc(fix.patchText) + '</pre>' +
                    '</div>';
            }
            var actions = '';
            if (!isResolved) {
                actions += '<button type="button" class="secondary-btn" data-gen-fix="' + idx + '" style="font-size:12px;padding:4px 8px;">' + (fix ? '↻ Regenerate Fix' : '🔧 Generate Fix') + '</button>';
                if (fix && fix.patchText) {
                    actions += '<button type="button" class="secondary-btn" data-copy-fix="' + idx + '" style="font-size:12px;padding:4px 8px;">📋 Copy Fix</button>';
                    actions += '<button type="button" class="secondary-btn" data-queue-fix="' + idx + '" style="font-size:12px;padding:4px 8px;">➕ Antri ke Patch</button>';
                }
            }
            actions += '<button type="button" class="secondary-btn" data-recheck-fix="' + idx + '" style="font-size:12px;padding:4px 8px;">🔄 Cek Ulang</button>';
            actions += '<button type="button" class="secondary-btn" data-verify-fix="' + idx + '" style="font-size:12px;padding:4px 8px;">🔎 Cek Validitas</button>';
            return '<div class="project-card" style="margin-bottom:6px;border-left:3px solid ' + color + ';' + (isResolved ? 'opacity:0.85;' : '') + '">' +
                '<div class="project-card-header">' +
                '<h3 style="margin:0;font-size:14px;">' + _esc(f.emoji || "•") + ' ' + _esc(f.role) + ' · ' + _esc(f.file) + ((f.shardTotal && f.shardTotal > 1) ? ' <span class="muted-text" style="font-size:11px;">(bagian ' + f.shardIndex + '/' + f.shardTotal + ', baris ' + f.startLine + '–' + f.endLine + ')</span>' : '') + '</h3>' +
                '<span>' +
                '<span class="badge" style="background:' + color + '22;color:' + color + ';">' + _esc(isResolved ? 'RESOLVED' : f.severity) + '</span>' +
                mergedBadge + resolvedBadge + fixBadge +
                (function () {
                    var _o = _originalsOf(f)[0] || f;
                    var _rcs = f.recheckStatus || _o.recheckStatus;
                    if (_rcs === "resolved") return ' <span class="badge" style="background:rgba(63,185,80,0.2);color:#3fb950;margin-left:4px;">✓ Dicek: Resolved</span>';
                    if (_rcs === "changed") return ' <span class="badge" style="background:rgba(227,179,65,0.2);color:#e3b341;margin-left:4px;">⚠ Dicek: Berubah</span>';
                    if (_rcs === "still_open") return ' <span class="badge" style="background:rgba(227,179,65,0.2);color:#e3b341;margin-left:4px;">🔄 Dicek: Masih Ada</span>';
                    if (_rcs === "file_removed") return ' <span class="badge" style="background:rgba(139,148,158,0.2);color:#8b949e;margin-left:4px;">— File dihapus</span>';
                    if (_rcs === "uncertain") return ' <span class="badge" style="background:rgba(139,148,158,0.2);color:#8b949e;margin-left:4px;">? Dicek: Uncertain</span>';
                    return '';
                })() +
                (function () {
                    var _o = _originalsOf(f)[0] || f;
                    var _v = f.verify || _o.verify;
                    if (!_v || !_v.label) return '';
                    var _l = String(_v.label).toUpperCase();
                    var _c = _l === "VALID" ? "#f85149" : (_l === "FALSE_POSITIVE" ? "#3fb950" : "#e3b341");
                    return ' <span class="badge" style="background:' + _c + '22;color:' + _c + ';margin-left:4px;" title="' + _esc(_v.reason || "") + '">🔎 ' + _l + '</span>';
                })() +
                unvBadge +
                '</span>' +
                '</div>' +
                '<details><summary class="muted-text" style="cursor:pointer;">' + summaryLabel + '</summary>' +
                detailBody +
                fixBlock +
                (actions ? '<div class="button-row" style="margin-top:6px;flex-wrap:wrap;gap:6px;">' + actions + '</div>' : '') +
                '</details></div>';
        }).join("");

        listEl.querySelectorAll("[data-gen-fix]").forEach(function (btn) {
            btn.addEventListener("click", function (e) {
                e.preventDefault(); e.stopPropagation();
                var idx = Number(btn.dataset.genFix);
                var f = filtered[idx];
                if (f) _generateFixForFinding(bd, f, btn);
            });
        });
        listEl.querySelectorAll("[data-recheck-fix]").forEach(function (btn) {
            btn.addEventListener("click", function (e) {
                e.preventDefault(); e.stopPropagation();
                var f = filtered[Number(btn.dataset.recheckFix)];
                if (f) _recheckFinding(bd, f, btn);
            });
        });
        listEl.querySelectorAll("[data-verify-fix]").forEach(function (btn) {
            btn.addEventListener("click", function (e) {
                e.preventDefault(); e.stopPropagation();
                var f = filtered[Number(btn.dataset.verifyFix)];
                if (f) _verifyFinding(bd, f, btn);
            });
        });
        listEl.querySelectorAll("[data-copy-fix]").forEach(function (btn) {
            btn.addEventListener("click", function (e) {
                e.preventDefault(); e.stopPropagation();
                var idx = Number(btn.dataset.copyFix);
                var f = filtered[idx];
                if (f && f.fix && f.fix.patchText && navigator.clipboard) {
                    navigator.clipboard.writeText(f.fix.patchText).then(function () {
                        if (typeof uiToast === "function") uiToast("Fix disalin.", "success", 2000);
                    }).catch(function () {});
                }
            });
        });
        listEl.querySelectorAll("[data-queue-fix]").forEach(function (btn) {
            btn.addEventListener("click", function (e) {
                e.preventDefault(); e.stopPropagation();
                var idx = Number(btn.dataset.queueFix);
                var f = filtered[idx];
                if (f && f.fix && f.fix.patchText && window.WorkspaceAgent && typeof WorkspaceAgent.addToPatchQueue === "function") {
                    if (WorkspaceAgent.isPatchQueued && WorkspaceAgent.isPatchQueued(f.fix.patchText)) {
                        if (typeof uiToast === "function") uiToast("Fix sudah ada di antrean.", "info", 2200);
                        return;
                    }
                    WorkspaceAgent.addToPatchQueue(f.fix.patchText, "Audit Fix (" + f.role + " — " + f.file + ")");
                    f.fix.queued = true;
                    f.fix.queuedAt = Date.now();
                    (f.originals || [f]).forEach(function (orig) {
                        if (orig.fix) { orig.fix.queued = true; orig.fixQueuedAt = Date.now(); orig.status = "fix_queued"; }
                    });
                    _saveSessionNow().catch(function () {});
                    if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();
                    if (typeof uiToast === "function") uiToast("Fix masuk Antrean Patch.", "success", 2400);
                    _showResults(bd, _state.findings);
                }
            });
        });
    }

    function _saveReport(report) {
        try {
            var compact = {
                at: report.at, projectId: report.projectId, projectName: report.projectName,
                filesCount: report.filesCount, rolesCount: report.rolesCount,
                counts: report.counts,
                findings: report.findings.map(function (f) {
                    return {
                        findingId: f.findingId || "",
                        file: f.file, fileId: f.fileId || "", role: f.role, roleId: f.roleId, emoji: f.emoji,
                        severity: f.severity, verdict: f.verdict,
                        summary: String(f.summary || "").slice(0, 3000),
                        provider: f.provider || "",
                        unverified: !!f.unverified,
                        downgraded: !!f.downgraded,
                        shardIndex: f.shardIndex || 0,
                        shardTotal: f.shardTotal || 1,
                        startLine: f.startLine || 0,
                        endLine: f.endLine || 0,
                        mergedCount: f.mergedCount || 1,
                        status: f.status || "open",
                        resolved: !!f.resolved,
                        fixGeneratedAt: f.fixGeneratedAt || 0,
                        fixQueuedAt: f.fixQueuedAt || 0,
                        fixAppliedAt: f.fixAppliedAt || 0,
                        fix: f.fix ? {
                            patchText: String(f.fix.patchText || "").slice(0, 8000),
                            generatedAt: f.fix.generatedAt || 0,
                            model: f.fix.model || "",
                            provider: f.fix.provider || "",
                            queued: !!f.fix.queued,
                            queuedAt: f.fix.queuedAt || 0
                        } : null,
                        allRoles: f.allRoles || null,
                        mergedSummaries: f.mergedSummaries ? f.mergedSummaries.map(function (ms) {
                            return {
                                role: ms.role, emoji: ms.emoji,
                                severity: ms.severity, verdict: ms.verdict,
                                summary: String(ms.summary || "").slice(0, 500)
                            };
                        }) : null
                    };
                })
            };
            localStorage.setItem("aiworkspace_last_audit_v1", JSON.stringify(compact));
        } catch (e) {}
    }

    function loadLastReport() {
        try { return JSON.parse(localStorage.getItem("aiworkspace_last_audit_v1") || "null"); }
        catch (e) { return null; }
    }

    function _downloadAuditText(text, filename) {
        try {
            var blob = new Blob([String(text || "")], { type: "text/markdown;charset=utf-8" });
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = filename || ("audit-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".md");
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        } catch (e) {
            if (typeof uiToast === "function") uiToast("Gagal download: " + (e && e.message ? e.message : e), "error", 2400);
        }
    }

    function exportMarkdown(report) {
        var findings = report.findings || [];
        var counts = _computeCounts(findings);
        var lines = [];
        lines.push("# [Full Project Audit] " + (report.projectName || "Project"));
        lines.push("");
        lines.push("- Waktu: " + new Date(report.at || Date.now()).toLocaleString());
        lines.push("- Total temuan: " + findings.length);
        lines.push("- Ringkasan: CRITICAL=" + counts.CRITICAL + ", HIGH=" + counts.HIGH + ", MEDIUM=" + counts.MEDIUM + ", LOW=" + counts.LOW + ", INFO=" + counts.INFO);
        lines.push("");
        var order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
        var sorted = findings.slice().sort(function (a, b) {
            var oa = order[a.severity] != null ? order[a.severity] : 9;
            var ob = order[b.severity] != null ? order[b.severity] : 9;
            if (oa !== ob) return oa - ob;
            return String(a.file).localeCompare(String(b.file));
        });
        var byFile = {};
        sorted.forEach(function (f) {
            if (!byFile[f.file]) byFile[f.file] = [];
            byFile[f.file].push(f);
        });
        Object.keys(byFile).forEach(function (file) {
            lines.push("## " + file);
            byFile[file].forEach(function (f) {
                var unvTag = f.unverified ? " / unverified" : "";
                var resTag = f.resolved ? " / RESOLVED" : "";
                var fixTag = (f.fix && f.fix.patchText) ? " / FIX_SIAP" : "";
                var shardTag = (f.shardTotal && f.shardTotal > 1)
                    ? " (bagian " + f.shardIndex + "/" + f.shardTotal + ", baris " + f.startLine + "–" + f.endLine + ")"
                    : "";
                lines.push("### " + (f.emoji || "•") + " " + f.role + " [" + f.severity + " / " + f.verdict + unvTag + resTag + fixTag + "]" + shardTag);
                lines.push(f.summary || "(kosong)");
                if (f.fix && f.fix.patchText) {
                    lines.push("");
                    lines.push("```patch");
                    lines.push(f.fix.patchText);
                    lines.push("```");
                }
                lines.push("");
            });
        });
        lines.push("---");
        lines.push("Mohon bantu analisis temuan audit di atas: mana yang perlu diperbaiki, dampaknya, dan usulkan patch koreksi (FILE / FIND / REPLACE) bila perlu.");
        return lines.join("\n");
    }

    async function _generateFixForFinding(bd, f, btn) {
        if (_state.isRunning) {
            if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2200);
            return;
        }
        var targets = (f && Array.isArray(f.originals) && f.originals.length) ? f.originals : [f];
        var primaryFinding = targets[0];
        var oldText = btn ? btn.textContent : "";
        if (btn) {
            btn.disabled = true;
            btn.textContent = "⏳ Membuat fix...";
        }
        try {
            var res = await _generateFixCore(bd, primaryFinding);
            await _finalizeFixForTargets(targets, res, true);
            if (typeof uiToast === "function") uiToast("✓ " + res.blocks.length + " blok patch masuk Antrean Patch (" + primaryFinding.file + ").", "success", 3200);
            if (bd) _showResults(bd, _state.findings);
        } catch (e) {
            console.error("[generateFix] error:", e);
            if (typeof uiToast === "function") uiToast("Gagal generate fix: " + (e && e.message ? e.message : String(e)), "error", 3600);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = oldText || "🔧 Generate Fix";
            }
        }
    }

    async function _generateAllFixes(bd, allFindings, filter) {
        if (_state.generateAllRunning) {
            if (typeof uiToast === "function") uiToast("Generate All sedang berjalan.", "info", 2200);
            return;
        }
        if (_state.isRunning) {
            if (typeof uiToast === "function") uiToast("Tunggu audit selesai dulu.", "info", 2200);
            return;
        }
        var deduped = _dedupeFindings(allFindings);
        var targets = deduped.filter(function (f) {
            if (f.resolved) return false;
            if (filter === "ALL") return true;
            if (filter === "RESOLVED") return false;
            return f.severity === filter;
        }).filter(function (f) {
            var origs = (f.originals && f.originals.length) ? f.originals : [f];
            return origs.some(function (o) { return !o.fix; });
        });
        if (!targets.length) {
            if (typeof uiToast === "function") uiToast("Tidak ada temuan tanpa fix untuk filter " + filter + ".", "info", 2600);
            return;
        }
        if (typeof uiConfirm === "function") {
            var ok = await uiConfirm("Generate fix untuk " + targets.length + " temuan (filter " + filter + ")? Temuan yang sudah punya fix akan dilewati. Proses berurutan dan bisa dihentikan.", "Generate Fix Semua");
            if (!ok) return;
        }
        _state.generateAllRunning = true;
        _state.generateAllAbort = false;
        var pb = bd.querySelector("#auditProgressBar");
        var stopBtn = bd.querySelector("#auditStopGenAllBtn");
        if (stopBtn) stopBtn.style.display = "";
        var done = 0;
        try {
            for (var i = 0; i < targets.length; i++) {
                if (_state.generateAllAbort) break;
                var t = targets[i];
                var origs = (t.originals && t.originals.length) ? t.originals : [t];
                var need = origs.filter(function (o) { return !o.fix; });
                if (!need.length) continue;
                if (pb) pb.textContent = "🔧 Generate Fix Semua " + (i + 1) + "/" + targets.length + ": " + (need[0].file || t.file) + " — " + (need[0].role || t.role) + "...";
                try {
                    var res = await _generateFixCore(bd, need[0]);
                    await _finalizeFixForTargets(need, res, true);
                    done++;
                } catch (e) {
                    console.warn("[generateAll] fail:", e);
                }
                _showResults(bd, _state.findings);
            }
        } finally {
            _state.generateAllRunning = false;
            if (stopBtn) stopBtn.style.display = "none";
            if (pb) pb.textContent = _state.generateAllAbort ? "⏹ Generate Fix dihentikan (" + done + " selesai)." : "✓ Generate Fix selesai (" + done + "/" + targets.length + ").";
            if (typeof uiToast === "function") uiToast(_state.generateAllAbort ? "Generate All dihentikan." : "Generate All selesai: " + done + " fix.", "success", 3200);
            await _saveSessionNow().catch(function () {});
            _showResults(bd, _state.findings);
        }
    }

    async function open(projectId) {
        if (_state.isRunning && _state.backdrop && document.body.contains(_state.backdrop)) {
            _state.backdrop.style.display = "";
            requestAnimationFrame(function () { _state.backdrop.classList.add("open"); });
            _state.minimized = false;
            _hideBgMini();
            if (typeof uiToast === "function") uiToast("Melanjutkan audit yang sedang berjalan.", "info", 2400);
            return;
        }
        _state.currentProjectId = projectId || (typeof activeProjectId !== "undefined" ? activeProjectId : null);
        _state.findings = [];
        _state.abortRequested = false;
        _state.isRunning = false;
        _state.isPaused = false;
        _state.isPausedManual = false;
        _state.offlinePaused = false;
        _state.minimized = false;
        _state.selectedFileIds = [];
        _state.session = null;
        _state.tasks = [];
        _state.doneTaskIds = {};
        _state.processedTasks = 0;
        _state.totalTasks = 0;
        _state.prevSession = null;
        _state.prevFindingsMap = {};
        _state.prevMatchedIds = {};
        _state.prevResolved = [];
        _state.generateAllRunning = false;
        _state.generateAllAbort = false;
        _hookOfflineAutoPause();
        _markStaleAuditSessions().catch(function () {});
        var bd = _ensureBackdrop();
        _state.backdrop = bd;
        _bindEvents(bd);
        await _loadProjectsIntoSelect(bd);
        _loadFileList(bd);
        _loadFileChecklist(bd).catch(function () {});
        _refreshPrevSessionInfo(bd).catch(function () {});
        if (_state.currentProjectId) {
            try {
                var proj = await WorkspaceDB.getProject(_state.currentProjectId);
                _state.currentProjectName = proj ? (proj.name || _state.currentProjectId) : _state.currentProjectId;
            } catch (e) {}
        }
    }

    return {
        open: open,
        exportMarkdown: exportMarkdown,
        loadLastReport: loadLastReport,
        roles: AUDIT_ROLES,
        clearAuditCache: _clearAuditCache,
        exportAuditCache: _exportAuditCache,
        importAuditCache: _importAuditCache,
        buildProjectCollisionIndex: _buildProjectCollisionIndex
    };
})();
