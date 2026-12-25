var WorkspaceAgent = (() => {
    let currentPlan = null;
    let currentProjectId = null;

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
        const cleaned = String(text || "")
            .replace(/```json/gi, "```")
            .replace(/```/g, "")
            .trim();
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

        if (!instruction.trim()) {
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

            const fallback = (typeof AVAILABLE_MODELS !== "undefined" ? AVAILABLE_MODELS : ["Gemini", "OpenRouter", "Groq"])
                .filter(p => p !== selectedModel);

            const res = await fetch(backendUrl, {
                method: "POST",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({
                    action: "chat",
                    provider: selectedModel,
                    fallbackProviders: fallback,
                    systemPrompt,
                    messages: [{ role: "user", content: userPrompt }],
                    token
                })
            });

            const data = await res.json();
            if (!data.ok) throw new Error(data.error || "AI gagal merespons.");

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
        files.forEach(f => { fileByPath[f.path] = f; });

        for (const op of plan.operations) {
            const path = op.path;
            const existing = fileByPath[path];

            if (op.action === "delete") {
                if (existing) {
                    await WorkspaceDB.saveVersion({
                        id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                        fileId: existing.id,
                        projectId,
                        path,
                        content: existing.content || "",
                        reason: "Before delete by AI Agent",
                        model: selectedModel,
                        createdAt: Date.now()
                    });
                    await WorkspaceDB.removeFile(existing.id);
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
                    model: selectedModel,
                    createdAt: Date.now()
                });
                existing.content = newContent;
                existing.updatedAt = Date.now();
                await WorkspaceDB.saveFile(existing);
            } else {
                await WorkspaceDB.saveFile({
                    id: "file-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    projectId,
                    path,
                    language: WorkspaceIndexer.detectLanguage(path),
                    content: newContent,
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                });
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
            model: selectedModel,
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

    // === PATCH APPLIER ===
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
        if (/^```/.test(cleaned) && /```$/.test(cleaned)) {
            cleaned = cleaned.replace(/^```[\w-]*\n/, "").replace(/\n```$/, "");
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

        const pushBlock = () => {
            flushBuffer();
            if (current && current.file && typeof current.find === "string" && typeof current.replace === "string") {
                blocks.push({
                    file: current.file,
                    find: _trimTrailingBlankLines(current.find),
                    replace: _trimTrailingBlankLines(current.replace)
                });
            }
            current = null;
            mode = null;
        };

        for (const line of lines) {
            if (/^\s*FILE\s*:\s*/i.test(line)) {
                pushBlock();
                current = { file: line.replace(/^\s*FILE\s*:\s*/i, "").trim(), find: null, replace: null };
                mode = "header";
                continue;
            }
            if (current && /^\s*-{3,}\s*FIND\s*-{3,}\s*$/i.test(line)) {
                flushBuffer();
                mode = "find";
                continue;
            }
            if (current && /^\s*-{3,}\s*REPLACE\s*-{3,}\s*$/i.test(line)) {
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

    function openPatchModal(projectId, initialText) {
        let backdrop = document.getElementById("patchModalBackdrop");
        if (backdrop) backdrop.remove();

        backdrop = document.createElement("div");
        backdrop.id = "patchModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:920px;max-height:95vh;max-height:95dvh;overflow-y:auto;box-sizing:border-box;">
                <h3 class="ui-modal-title">📋 Patch Applier</h3>
                <div id="patchStep1">
                    <p class="muted-text" style="margin:0 0 8px;">Tempel patch format <code>FILE: ... / --- FIND --- / --- REPLACE ---</code>. Bisa banyak blok sekaligus.</p>
                    <div class="form-field">
                        <label for="patchProjectSelect">Project target</label>
                        <select id="patchProjectSelect" class="text-input"></select>
                    </div>
                    <div class="form-field">
                        <label for="patchTextInput">Patch text</label>
                        <textarea id="patchTextInput" class="text-input textarea code-textarea" rows="12" placeholder="FILE: app.js&#10;--- FIND ---&#10;...&#10;--- REPLACE ---&#10;..." spellcheck="false"></textarea>
                    </div>
                    <details style="margin-bottom:8px;">
                        <summary class="muted-text" style="cursor:pointer;">Contoh format</summary>
                        <pre class="file-preview" style="margin-top:6px;">FILE: app.js
