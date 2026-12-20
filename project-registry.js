var WorkspaceRegistry = (() => {
    const esc = v => String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
    let entriesCache = [];

    function inferLanguage(path) {
        const p = String(path || "").toLowerCase();
        if (p.endsWith(".gs")) return "gs";
        if (p.endsWith(".js")) return "javascript";
        if (p.endsWith(".html") || p.endsWith(".htm")) return "html";
        if (p.endsWith(".css")) return "css";
        if (p.endsWith(".json")) return "json";
        if (p.endsWith(".md")) return "markdown";
        if (p.endsWith(".svg")) return "svg";
        return "text";
    }

    function effectiveSource(file, project) {
        if (file && file.source) return file.source;
        if (project && project.scriptId && !project.repoUrl) return "appscript";
        if (project && project.repoUrl && !project.scriptId) return "github";
        return "manual";
    }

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

    function computeSourceType(e) {
        const hasGh = !!(e.githubOwner && e.githubRepo);
        const hasAs = !!e.scriptId;
        const hasNl = !!e.netlifyUrl;
        if (hasGh && hasAs) return "hybrid";
        if (hasGh) return "github";
        if (hasAs) return "appscript";
        if (hasNl) return "netlify";
        return "manual";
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
        return {
            files: data.files || [],
            project: data.project || null,
            branch: data.branch || "",
            warnings: data.warnings || []
        };
    }

    async function importEntry(key) {
        const entry = entriesCache.find(e => e.key === key);
        if (!entry) throw new Error("Entry registry tidak ditemukan.");
        const existing = (await WorkspaceDB.getAllProjects()).find(p => p.registryKey === entry.key);
        if (existing) {
            if (!(await uiConfirm(`Project "${entry.label || entry.key}" sudah di-import. Timpa file dari sumber?`, "Update dari Registry"))) {
                return { cancelled: true };
            }
        }

        const pulled = await pullForEntry(entry);
        if (!pulled.files.length) {
            throw new Error(pulled.warnings && pulled.warnings.length ? pulled.warnings.join(" | ") : "Sumber tidak mengembalikan file.");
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

        const pulledSources = new Set(pulled.files.map(f => f.source || "manual"));
        if (existing) {
            const oldFiles = await WorkspaceDB.getFilesByProject(targetId);
            for (const f of oldFiles) {
                const src = effectiveSource(f, existing);
                if (pulledSources.has(src)) await WorkspaceDB.removeFile(f.id).catch(() => {});
            }
        }

        let added = 0;
        for (const f of pulled.files) {
            if (!f || !f.path) continue;
            await WorkspaceDB.saveFile({
                id: "file-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                projectId: targetId,
                path: f.path,
                language: f.language && f.language !== "text" ? f.language : inferLanguage(f.path),
                content: f.content || "",
                source: f.source || "manual",
                createdAt: now,
                updatedAt: now
            });
            added++;
        }
        if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(targetId).catch(() => {});

        const bySource = {};
        pulled.files.forEach(f => { const s = f.source || "manual"; bySource[s] = (bySource[s] || 0) + 1; });
        await WorkspaceDB.setSetting("registryStatus:" + entry.key, {
            status: "success", time: Date.now(), files: added, bySource, warnings: pulled.warnings || []
        }).catch(() => {});

        return { targetId, added, bySource, warnings: pulled.warnings || [] };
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
            key: "", label: "", githubOwner: "", githubRepo: "", githubBranch: "main",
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
                <div class="form-field full">
                    <label for="regLabel">Label</label>
                    <input type="text" id="regLabel" class="text-input" value="${esc(e.label || "")}" placeholder="p1 Core">
                </div>
                <div class="form-field full">
                    <label for="regGithub">Repo GitHub (URL atau owner/repo) — opsional bila pakai Apps Script</label>
                    <input type="text" id="regGithub" class="text-input" value="${esc(e.githubOwner && e.githubRepo ? `${e.githubOwner}/${e.githubRepo}` : "")}" placeholder="user/repo atau https://github.com/user/repo">
                </div>
                <div class="form-field">
                    <label for="regBranch">Branch GitHub</label>
                    <input type="text" id="regBranch" class="text-input" value="${esc(e.githubBranch || "main")}">
                </div>
                <div class="form-field">
                    <label for="regScriptId">Apps Script ID — opsional bila pakai GitHub</label>
                    <input type="text" id="regScriptId" class="text-input" value="${esc(e.scriptId || "")}" placeholder="AKfycb...">
                </div>
                <div class="form-field full">
                    <label for="regNetlify">Netlify URL (opsional, untuk tombol Buka Netlify)</label>
                    <input type="text" id="regNetlify" class="text-input" value="${esc(e.netlifyUrl || "")}" placeholder="https://xxx.netlify.app">
                </div>
                <div class="form-field full">
                    <label for="regLinked">Link ke Registry lain (pisahkan koma, isi Key Registry)</label>
                    <input type="text" id="regLinked" class="text-input" value="${esc((e.linkedRegistryKeys || []).join(", "))}" placeholder="p1-core">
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

            <div id="regFormMsg" class="reg-form-msg"></div>

            <div class="button-row">
                <button type="button" class="primary-btn" id="regSaveBtn">Simpan ke Registry</button>
            </div>
        `;

        body.querySelector("#regSaveBtn").addEventListener("click", async () => {
            const msgEl = body.querySelector("#regFormMsg");
            const key = body.querySelector("#regKey").value.trim();
            if (!key) { msgEl.textContent = "Key Registry wajib diisi."; return; }

            const entry = {
                key,
                label: body.querySelector("#regLabel").value.trim(),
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

            const ghVal = body.querySelector("#regGithub").value.trim();
            if (ghVal) {
                const parsed = parseRepo(ghVal);
                if (!parsed) { msgEl.textContent = "Repo GitHub tidak valid. Gunakan owner/repo atau https://github.com/owner/repo"; return; }
                entry.githubOwner = parsed.owner;
                entry.githubRepo = parsed.repo;
                entry.githubBranch = body.querySelector("#regBranch").value.trim() || parsed.branch || "main";
            }
            entry.scriptId = body.querySelector("#regScriptId").value.trim();

            if (!entry.githubOwner && !entry.scriptId && !entry.netlifyUrl && !entry.projectMeta.name) {
                msgEl.textContent = "Isi minimal salah satu: Repo GitHub, Apps Script ID, Netlify URL, atau Nama Project.";
                return;
            }

            entry.sourceType = computeSourceType(entry);

            try {
                await upsert(entry);
                uiToast("Registry tersimpan.", "success", 2200);
                closeModal();
                await renderPanel();
            } catch (error) {
                msgEl.textContent = "Gagal simpan: " + error.message;
            }
        });
    }

    async function openAppscriptPullPush(project, mode) {
        if (!project.scriptId) { uiAlert("Script ID belum diisi di project.", "Apps Script"); return; }
        try {
            if (mode === "pull") {
                const data = await postBackend({ action: "appscriptPull", scriptId: project.scriptId });
                const files = data.files || [];
                if (!files.length) { uiAlert("Tidak ada file dari Apps Script.", "Pull Apps Script"); return; }
                if (!(await uiConfirm(`Ambil ${files.length} file dari Apps Script? File bertanda "appscript" di project ini akan diganti.`, "Pull Apps Script"))) return;
                const old = await WorkspaceDB.getFilesByProject(project.id);
                for (const f of old) if (effectiveSource(f, project) === "appscript") await WorkspaceDB.removeFile(f.id).catch(() => {});
                const now = Date.now();
                for (const f of files) {
                    await WorkspaceDB.saveFile({
                        id: "file-" + now + "-" + Math.random().toString(36).slice(2, 6),
                        projectId: project.id, path: f.path,
                        language: f.language && f.language !== "text" ? f.language : inferLanguage(f.path),
                        content: f.content || "", source: "appscript",
                        createdAt: now, updatedAt: now
                    });
                }
                if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(project.id).catch(() => {});
                uiAlert(`Pull Apps Script berhasil: ${files.length} file.`, "Pull Apps Script");
                await setupProjects();
            } else {
                const all = await WorkspaceDB.getFilesByProject(project.id);
                const files = all.filter(f => effectiveSource(f, project) === "appscript");
                if (!files.length) {
                    uiAlert('Tidak ada file bertanda "appscript" untuk di-push.\nBuka file → Edit → pilih Sumber = Apps Script.', "Push Apps Script");
                    return;
                }
                if (!(await uiConfirm(`Push ${files.length} file ke Apps Script project. SEMUA file di Apps Script akan diganti. Lanjut?`, "Push Apps Script"))) return;
                if (!(await uiConfirm("Konfirmasi kedua: lanjut push?", "Konfirmasi Terakhir"))) return;
                const data = await postBackend({ action: "appscriptPush", scriptId: project.scriptId, files: files.map(f => ({ path: f.path, content: f.content || "" })) });
                uiAlert(`Push Apps Script berhasil: ${data.fileCount} file.\nIngat: Deploy → New version di Apps Script agar Web App live memakai versi baru.`, "Push Apps Script");
            }
        } catch (error) {
            uiAlert("Apps Script gagal: " + error.message, "Apps Script Gagal");
        }
    }

    async function renderPanel() {
        const container = document.getElementById("registryPanel");
        if (!container) return;
        let entries = [];
        try { entries = await list(); } catch (e) {
            container.innerHTML = `<div class="info-banner error">Registry tidak bisa dimuat: ${esc(e.message)}</div>`;
            return;
        }

        if (!entries.length) {
            container.innerHTML = `<p class="muted-text">Belum ada sumber terdaftar di backend. Klik "+ Tambah Sumber".</p>`;
            return;
        }
        container.innerHTML = "";

        for (const e of entries) {
            const status = await WorkspaceDB.getSetting("registryStatus:" + e.key, null).catch(() => null);
            const item = document.createElement("div");
            item.className = "project-card";

            const head = document.createElement("div");
            head.className = "project-card-header";
            const titleWrap = document.createElement("div");
            const title = document.createElement("h3"); title.textContent = e.label || e.key;
            titleWrap.appendChild(title);
            head.appendChild(titleWrap);

            const badgeWrap = document.createElement("div");
            badgeWrap.className = "file-badges";
            if (e.githubOwner && e.githubRepo) {
                const b = document.createElement("span"); b.className = "badge status-active";
                b.textContent = `GitHub: ${e.githubOwner}/${e.githubRepo}@${e.githubBranch || "main"}`;
                badgeWrap.appendChild(b);
            }
            if (e.scriptId) {
                const b = document.createElement("span"); b.className = "badge status-active";
                b.textContent = `Apps Script: ${e.scriptId.slice(0, 10)}…`;
                badgeWrap.appendChild(b);
            }
            if (e.netlifyUrl) {
                const a = document.createElement("a");
                a.href = e.netlifyUrl; a.target = "_blank"; a.rel = "noopener";
                a.className = "badge"; a.textContent = "🌐 Netlify";
                badgeWrap.appendChild(a);
            }
            if (!badgeWrap.children.length) {
                const b = document.createElement("span"); b.className = "badge muted"; b.textContent = "manual";
                badgeWrap.appendChild(b);
            }
            head.appendChild(badgeWrap);

            const meta = document.createElement("p"); meta.className = "project-meta";
            const parts = [];
            parts.push("Key: " + e.key);
            if ((e.linkedRegistryKeys || []).length) parts.push("Link: " + e.linkedRegistryKeys.join(", "));
            if (status) {
                const ok = status.status === "success";
                parts.push(`${ok ? "✅ Import terakhir berhasil" : "❌ Import terakhir gagal"} (${formatDate(status.time)}${status.files ? ", " + status.files + " file" : ""})`);
            } else {
                parts.push("Belum pernah di-import");
            }
            meta.textContent = parts.join(" · ");

            item.append(head, meta);

            const actions = document.createElement("div"); actions.className = "project-actions";
            const canPull = !!(e.githubOwner && e.githubRepo) || !!e.scriptId;
            const impBtn = document.createElement("button");
            impBtn.type = "button";
            impBtn.className = "primary-btn";
            impBtn.textContent = "Import";
            if (!canPull) {
                impBtn.disabled = true;
                impBtn.title = "Tidak ada Repo GitHub / Apps Script ID untuk di-pull";
            }
            impBtn.addEventListener("click", async () => {
                const oldText = impBtn.textContent;
                impBtn.disabled = true;
                impBtn.textContent = "Mengimport...";
                try {
                    const res = await importEntry(e.key);
                    if (res && res.cancelled) { impBtn.disabled = false; impBtn.textContent = oldText; return; }
                    impBtn.textContent = "✓ Berhasil";
                    impBtn.classList.add("btn-success");
                    const summaryLines = Object.keys(res.bySource || {}).map(s => `${s}: ${res.bySource[s]} file`).join("\n");
                    const warn = (res.warnings && res.warnings.length) ? "\n\nPeringatan:\n" + res.warnings.join("\n") : "";
                    await uiAlert(`Import berhasil: ${res.added} file.\n${summaryLines}${warn}`, "Import Berhasil");
                    await openPage("projects");
                } catch (err) {
                    impBtn.textContent = "✗ Gagal";
                    impBtn.classList.add("btn-danger");
                    await WorkspaceDB.setSetting("registryStatus:" + e.key, { status: "fail", time: Date.now(), error: err.message }).catch(() => {});
                    await uiAlert("Import gagal: " + err.message, "Import Gagal");
                    await renderPanel();
                }
            });

            const editBtn = document.createElement("button");
            editBtn.type = "button"; editBtn.className = "secondary-btn"; editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => openEditModal(e));

            const delBtn = document.createElement("button");
            delBtn.type = "button"; delBtn.className = "danger-btn"; delBtn.textContent = "Hapus";
            delBtn.addEventListener("click", async () => {
                if (!(await uiConfirm(`Hapus registry "${e.key}"? Project lokal tidak ikut terhapus.`, "Hapus Registry"))) return;
                try { await remove(e.key); await renderPanel(); } catch (err) { uiAlert("Hapus gagal: " + err.message, "Hapus Registry"); }
            });

            actions.append(impBtn, editBtn, delBtn);
            item.appendChild(actions);
            container.appendChild(item);
        }
    }

    async function setupPanel() {
        const addBtn = document.getElementById("registryAddBtn");
        if (addBtn) addBtn.addEventListener("click", () => openEditModal(null));
        await renderPanel();
    }

    return { list, upsert, remove, importEntry, setupPanel, openAppscriptPullPush };
})();
