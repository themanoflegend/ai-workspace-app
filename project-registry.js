var WorkspaceRegistry = (() => {
    const esc = v => String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
    let entriesCache = [];

    async function postBackend(payload) {
        if (window.WorkspaceSync && typeof WorkspaceSync.postBackend === "function") return WorkspaceSync.postBackend(payload);
        const url = (await WorkspaceDB.getSetting("backendUrl", "")).trim();
        if (!url) throw new Error("Backend URL belum diatur di Settings.");
        const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...payload, token }) });
        const text = await res.text(); let data;
        try { data = JSON.parse(text); } catch (e) { throw new Error("Respons backend bukan JSON."); }
        if (!res.ok || !data.ok) throw new Error(data.error || "Backend error");
        return data;
    }

    function parseRepo(input) {
        const cleaned = String(input || "").trim().replace(/\.git$/i, "");
        if (!cleaned) return null;
        let m = cleaned.match(/github\.com\/([^/]+)\/([^/]+)(?:\/tree\/([^/]+))?/i);
        if (m) return { owner: m[1], repo: m[2], branch: m[3] || "" };
        m = cleaned.match(/^([^/\s]+)\/([^/\s]+)$/);
        if (m) return { owner: m[1], repo: m[2], branch: "" };
        return null;
    }

    async function list() {
        const data = await postBackend({ action: "registryList" });
        entriesCache = data.entries || [];
        return entriesCache;
    }
    async function upsert(entry) {
        const data = await postBackend({ action: "registryUpsert", entry });
        entriesCache = data.entries || [];
        return entriesCache;
    }
    async function remove(key) {
        const data = await postBackend({ action: "registryRemove", key });
        entriesCache = data.entries || [];
        return entriesCache;
    }

    async function pullForEntry(entry) {
        if (!entry) throw new Error("Entry kosong.");
        const data = await postBackend({ action: "registryPull", key: entry.key });
        return { files: data.files || [], project: data.project || null, branch: data.branch || "" };
    }

    async function importEntry(key) {
        const entry = entriesCache.find(e => e.key === key);
        if (!entry) throw new Error("Entry registry tidak ditemukan.");
        const existing = (await WorkspaceDB.getAllProjects()).find(p => p.registryKey === entry.key);
        if (existing) {
            if (!(await uiConfirm(`Project "${entry.label || entry.key}" sudah di-import. Timpa file dari sumber?`, "Update dari Registry"))) return null;
        }

        let pulled = { files: [], project: null, branch: "" };
        try { pulled = await pullForEntry(entry); } catch (e) {
            uiToast("Pull gagal: " + e.message, "error", 3600);
            return null;
        }

        const now = Date.now();
        const meta = entry.projectMeta || {};
        const projData = pulled.project || {};
        const targetId = existing ? existing.id : ("proj-" + now + "-" + Math.random().toString(36).slice(2, 6));

        const projectRecord = {
            id: targetId,
            name: meta.name || projData.name || entry.label || entry.key,
            description: meta.description || projData.description || "",
            stack: meta.stack || projData.stack || "",
            repoUrl: entry.githubOwner && entry.githubRepo ? `https://github.com/${entry.githubOwner}/${entry.githubRepo}` : (projData.repoUrl || ""),
            status: meta.status || "active",
            context: meta.context || projData.context || "",
            scriptId: entry.scriptId || "",
            netlifyUrl: entry.netlifyUrl || "",
            registryKey: entry.key,
            linkedRegistryKeys: entry.linkedRegistryKeys || [],
            githubBranch: entry.githubBranch || pulled.branch || "main",
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now
        };
        await WorkspaceDB.saveProject(projectRecord);

        if (pulled.files.length) {
            if (existing) {
                const oldFiles = await WorkspaceDB.getFilesByProject(targetId);
                for (const f of oldFiles) await WorkspaceDB.removeFile(f.id).catch(() => {});
            }
            for (const f of pulled.files) {
                if (!f || !f.path) continue;
                await WorkspaceDB.saveFile({
                    id: "file-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    projectId: targetId, path: f.path, language: f.language || "text",
                    content: f.content || "", createdAt: now, updatedAt: now
                });
            }
            if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(targetId).catch(() => {});
        }

        uiToast(`Project "${projectRecord.name}" di-import (${pulled.files.length} file).`, "success", 2800);
        return targetId;
    }

    function ensureModal() {
        let bd = document.getElementById("regModalBackdrop");
        if (bd) bd.remove();
        bd = document.createElement("div");
        bd.id = "regModalBackdrop";
        bd.className = "ui-modal-backdrop";
        bd.innerHTML = `
            <div class="ui-modal reg-modal" role="dialog" aria-modal="true">
                <div class="reg-modal-header">
                    <h3 class="ui-modal-title" id="regModalTitle" style="margin-bottom:0;">Tambah Sumber</h3>
                    <button type="button" class="help-close-btn" id="regModalClose" title="Tutup">✕</button>
                </div>
                <div id="regModalBody" class="reg-modal-body"></div>
            </div>
        `;
        document.body.appendChild(bd);
        requestAnimationFrame(() => bd.classList.add("open"));
        bd.querySelector("#regModalClose").addEventListener("click", closeModal);
        bd.addEventListener("click", e => { if (e.target === bd) closeModal(); });
        return bd;
    }
    function closeModal() {
        const bd = document.getElementById("regModalBackdrop");
        if (!bd) return;
        bd.classList.remove("open"); setTimeout(() => bd.remove(), 180);
    }

    function openEditModal(existing) {
        const bd = ensureModal();
        bd.querySelector("#regModalTitle").textContent = existing ? "Edit Sumber" : "Tambah Sumber";
        const e = existing || {
            key: "", label: "", sourceType: "github",
            githubOwner: "", githubRepo: "", githubBranch: "main",
            scriptId: "", netlifyUrl: "",
            projectMeta: { name: "", description: "", stack: "", status: "active", context: "" },
            linkedRegistryKeys: []
        };

        const body = bd.querySelector("#regModalBody");
        body.innerHTML = `
            <div class="form-grid">
                <div class="form-field full">
                    <label for="regKey">Key Registry * (unik, contoh: p1-core)</label>
                    <input type="text" id="regKey" class="text-input" value="${esc(e.key)}" required>
                </div>
                <div class="form-field">
                    <label for="regLabel">Label</label>
                    <input type="text" id="regLabel" class="text-input" value="${esc(e.label || "")}" placeholder="p1 Core">
                </div>
                <div class="form-field">
                    <label for="regType">Sumber *</label>
                    <select id="regType" class="text-input">
                        <option value="github" ${e.sourceType === "github" ? "selected" : ""}>GitHub</option>
                        <option value="appscript" ${e.sourceType === "appscript" ? "selected" : ""}>Apps Script</option>
                        <option value="netlify" ${e.sourceType === "netlify" ? "selected" : ""}>Netlify (info saja)</option>
                        <option value="manual" ${e.sourceType === "manual" ? "selected" : ""}>Manual (tanpa pull)</option>
                    </select>
                </div>
                <div class="form-field full" data-type-field="github">
                    <label for="regGithub">Repo GitHub (URL atau owner/repo) *</label>
                    <input type="text" id="regGithub" class="text-input" value="${esc(e.githubOwner && e.githubRepo ? `${e.githubOwner}/${e.githubRepo}` : "")}" placeholder="user/repo">
                </div>
                <div class="form-field" data-type-field="github">
                    <label for="regBranch">Branch</label>
                    <input type="text" id="regBranch" class="text-input" value="${esc(e.githubBranch || "main")}">
                </div>
                <div class="form-field full" data-type-field="appscript">
                    <label for="regScriptId">Apps Script ID *</label>
                    <input type="text" id="regScriptId" class="text-input" value="${esc(e.scriptId || "")}" placeholder="AKfycb...">
                </div>
                <div class="form-field full">
                    <label for="regLinked">Link ke Registry lain (pisahkan koma, misal: p1-core)</label>
                    <input type="text" id="regLinked" class="text-input" value="${esc((e.linkedRegistryKeys || []).join(", "))}" placeholder="p1-core">
                </div>
                <div class="form-field full">
                    <label for="regNetlify">Netlify URL (opsional, untuk info)</label>
                    <input type="text" id="regNetlify" class="text-input" value="${esc(e.netlifyUrl || "")}" placeholder="https://xxx.netlify.app">
                </div>
            </div>

            <details class="reg-advanced">
                <summary>Metadata Project (opsional — bisa diisi/diubah nanti)</summary>
                <div class="form-grid" style="margin-top:10px;">
                    <div class="form-field full">
                        <label for="regName">Nama Project</label>
                        <input type="text" id="regName" class="text-input" value="${esc(e.projectMeta && e.projectMeta.name || "")}" placeholder="Kosongkan untuk pakai nama repo">
                    </div>
                    <div class="form-field full">
                        <label for="regDesc">Deskripsi</label>
                        <input type="text" id="regDesc" class="text-input" value="${esc(e.projectMeta && e.projectMeta.description || "")}">
                    </div>
                    <div class="form-field">
                        <label for="regStack">Stack</label>
                        <input type="text" id="regStack" class="text-input" value="${esc(e.projectMeta && e.projectMeta.stack || "")}">
                    </div>
                    <div class="form-field">
                        <label for="regStatus">Status</label>
                        <select id="regStatus" class="text-input">
                            ${["planning","active","paused","archived"].map(s => `<option value="${s}" ${(e.projectMeta && e.projectMeta.status) === s ? "selected" : ""}>${s}</option>`).join("")}
                        </select>
                    </div>
                    <div class="form-field full">
                        <label for="regContext">Project Context</label>
                        <textarea id="regContext" class="text-input textarea" rows="3">${esc(e.projectMeta && e.projectMeta.context || "")}</textarea>
                    </div>
                </div>
            </details>

            <div class="button-row">
                <button type="button" class="primary-btn" id="regSaveBtn">Simpan ke Registry</button>
            </div>
        `;

        const typeSel = body.querySelector("#regType");
        const toggleTypeFields = () => {
            body.querySelectorAll("[data-type-field]").forEach(el => {
                el.style.display = el.dataset.typeField === typeSel.value ? "" : "none";
            });
        };
        typeSel.addEventListener("change", toggleTypeFields);
        toggleTypeFields();

        body.querySelector("#regSaveBtn").addEventListener("click", async () => {
            const key = body.querySelector("#regKey").value.trim();
            if (!key) { uiToast("Key registry wajib diisi.", "error", 2400); return; }
            const type = typeSel.value;
            const entry = {
                key,
                label: body.querySelector("#regLabel").value.trim(),
                sourceType: type,
                githubOwner: "", githubRepo: "", githubBranch: "",
                scriptId: "", netlifyUrl: body.querySelector("#regNetlify").value.trim(),
                linkedRegistryKeys: body.querySelector("#regLinked").value.split(",").map(s => s.trim()).filter(Boolean),
                projectMeta: {
                    name: body.querySelector("#regName").value.trim(),
                    description: body.querySelector("#regDesc").value.trim(),
                    stack: body.querySelector("#regStack").value.trim(),
                    status: body.querySelector("#regStatus").value,
                    context: body.querySelector("#regContext").value.trim()
                },
                createdAt: existing ? existing.createdAt : Date.now(),
                updatedAt: Date.now()
            };
            if (type === "github") {
                const parsed = parseRepo(body.querySelector("#regGithub").value);
                if (!parsed) { uiToast("Repo GitHub tidak valid.", "error", 2400); return; }
                entry.githubOwner = parsed.owner;
                entry.githubRepo = parsed.repo;
                entry.githubBranch = body.querySelector("#regBranch").value.trim() || parsed.branch || "main";
            }
            if (type === "appscript") {
                entry.scriptId = body.querySelector("#regScriptId").value.trim();
                if (!entry.scriptId) { uiToast("Script ID wajib diisi.", "error", 2400); return; }
            }
            try {
                await upsert(entry);
                uiToast("Registry tersimpan.", "success", 2200);
                closeModal();
                await renderPanel();
            } catch (error) { uiToast("Gagal simpan: " + error.message, "error", 3200); }
        });
    }

    async function openAppscriptPullPush(project, mode) {
        if (!project.scriptId) { uiToast("Script ID belum diisi di project.", "error", 2600); return; }
        try {
            if (mode === "pull") {
                const data = await postBackend({ action: "appscriptPull", scriptId: project.scriptId });
                const files = data.files || [];
                if (!files.length) { uiToast("Tidak ada file dari Apps Script.", "info", 2400); return; }
                if (!(await uiConfirm(`Timpa semua file project ini dengan ${files.length} file dari Apps Script?`, "Pull Apps Script"))) return;
                const old = await WorkspaceDB.getFilesByProject(project.id);
                for (const f of old) await WorkspaceDB.removeFile(f.id).catch(() => {});
                const now = Date.now();
                for (const f of files) {
                    await WorkspaceDB.saveFile({
                        id: "file-" + now + "-" + Math.random().toString(36).slice(2, 6),
                        projectId: project.id, path: f.path, language: f.language || "text",
                        content: f.content || "", createdAt: now, updatedAt: now
                    });
                }
                if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(project.id).catch(() => {});
                uiToast(`Pull selesai: ${files.length} file.`, "success", 2600);
                await setupProjects();
            } else {
                const files = await WorkspaceDB.getFilesByProject(project.id);
                if (!files.length) { uiToast("Project belum punya file.", "info", 2400); return; }
                if (!(await uiConfirm(`Push ${files.length} file ke Apps Script project. SEMUA file di Apps Script akan diganti. Lanjut?`, "Push Apps Script"))) return;
                if (!(await uiConfirm("Konfirmasi kedua: lanjut push?", "Konfirmasi Terakhir"))) return;
                const data = await postBackend({ action: "appscriptPush", scriptId: project.scriptId, files: files.map(f => ({ path: f.path, content: f.content || "" })) });
                uiToast(`Push selesai: ${data.fileCount} file. Ingat deploy New Version di Apps Script agar live.`, "success", 3400);
            }
        } catch (error) { uiToast("Apps Script gagal: " + error.message, "error", 3600); }
    }

    async function renderPanel() {
        const container = document.getElementById("registryPanel");
        if (!container) return;
        let entries = [];
        try { entries = await list(); } catch (e) {
            container.innerHTML = `<p class="muted-text">Registry tidak bisa dimuat: ${esc(e.message)}</p>`;
            return;
        }

        if (!entries.length) {
            container.innerHTML = `<p class="muted-text">Belum ada sumber terdaftar di backend. Klik "+ Tambah Sumber".</p>`;
            return;
        }
        container.innerHTML = "";
        entries.forEach(e => {
            const item = document.createElement("div");
            item.className = "project-card";
            const head = document.createElement("div");
            head.className = "project-card-header";
            const titleWrap = document.createElement("div");
            const title = document.createElement("h3"); title.textContent = e.label || e.key;
            const badge = document.createElement("span"); badge.className = "badge status-active";
            badge.textContent = e.sourceType + " · " + e.key;
            titleWrap.append(title, badge);
            head.appendChild(titleWrap);

            const meta = document.createElement("p"); meta.className = "project-meta";
            const src = e.sourceType === "github" ? `${e.githubOwner}/${e.githubRepo}@${e.githubBranch || "main"}`
                : e.sourceType === "appscript" ? `scriptId: ${(e.scriptId || "").slice(0, 12)}…`
                : e.sourceType === "netlify" ? (e.netlifyUrl || "-") : "(manual)";
            meta.textContent = `Sumber: ${src}` + ((e.linkedRegistryKeys || []).length ? ` · Link: ${e.linkedRegistryKeys.join(", ")}` : "");
            item.append(head, meta);

            if (e.netlifyUrl) {
                const link = document.createElement("a");
                link.href = e.netlifyUrl; link.target = "_blank"; link.rel = "noopener";
                link.textContent = "Buka Netlify →";
                link.className = "link-btn"; link.style.display = "inline-block"; link.style.marginBottom = "8px";
                item.appendChild(link);
            }

            const actions = document.createElement("div"); actions.className = "project-actions";
            const impBtn = document.createElement("button"); impBtn.type = "button"; impBtn.className = "primary-btn"; impBtn.textContent = "Import";
            impBtn.addEventListener("click", async () => { try { await importEntry(e.key); await openPage("projects"); } catch (err) { uiToast(err.message, "error", 3000); } });
            const editBtn = document.createElement("button"); editBtn.type = "button"; editBtn.className = "secondary-btn"; editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => openEditModal(e));
            const delBtn = document.createElement("button"); delBtn.type = "button"; delBtn.className = "danger-btn"; delBtn.textContent = "Hapus";
            delBtn.addEventListener("click", async () => {
                if (!(await uiConfirm(`Hapus registry "${e.key}"? Project lokal tidak ikut terhapus.`, "Hapus Registry"))) return;
                try { await remove(e.key); await renderPanel(); } catch (err) { uiToast(err.message, "error", 3000); }
            });
            actions.append(impBtn, editBtn, delBtn);
            item.appendChild(actions);
            container.appendChild(item);
        });
    }

    async function setupPanel() {
        const addBtn = document.getElementById("registryAddBtn");
        if (addBtn) addBtn.addEventListener("click", () => openEditModal(null));
        await renderPanel();
    }

    return { list, upsert, remove, importEntry, setupPanel, openAppscriptPullPush };
})();
