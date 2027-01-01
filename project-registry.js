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
        if (p.endsWith(".svg")) return "svg";
        if (p.endsWith(".md")) return "markdown";
        return "text";
    }

    function slugifyKey(value) {
        return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "project";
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

    function effectiveSource(file, project) {
        if (file && file.source) return file.source;
        if (project && project.scriptId && !project.repoUrl) return "appscript";
        if (project && project.repoUrl && !project.scriptId) return "github";
        return "manual";
    }

    function getFileRoleLocal(file, project) {
        if (file && file.role) return file.role;
        const src = effectiveSource(file, project);
        if (src === "github") return "frontend";
        if (src === "appscript") return "backend";
        const p = String(file && file.path || "").toLowerCase();
        if (p.startsWith("frontend/")) return "frontend";
        if (p.startsWith("backend/")) return "backend";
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

    async function normalizeProjectKeys() {
        const list = await WorkspaceDB.getAllProjects().catch(() => []);
        const used = new Set(list.map(p => p.projectKey).filter(Boolean));
        for (const p of list) {
            if (p.projectKey) continue;
            let base = slugifyKey(p.registryKey || p.name || p.id);
            let key = base; let i = 2;
            while (used.has(key)) { key = base + "-" + i; i++; }
            p.projectKey = key; p.updatedAt = Date.now(); used.add(key);
            await WorkspaceDB.saveProject(p).catch(() => {});
        }
    }

    async function list() {
        const data = await postBackend({ action: "registryList" });
        entriesCache = data.entries || [];
        return entriesCache;
    }
    function getCache() { return entriesCache; }
    function findEntry(key) { return entriesCache.find(e => e.key === key) || null; }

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
        return { files: data.files || [], project: data.project || null, branch: data.branch || "", warnings: data.warnings || [] };
    }

    async function resolveTargetProject(entry) {
        const projects = await WorkspaceDB.getAllProjects().catch(() => []);
        let key = entry.targetProjectKey || "";
        let project = key ? projects.find(p => p.projectKey === key) : null;
        if (!project) project = projects.find(p => p.registryKey === entry.key);
        if (!project) project = projects.find(p => Array.isArray(p.linkedRegistryKeys) && p.linkedRegistryKeys.includes(entry.key));
        const meta = entry.projectMeta || {};
        if (!project && typeof findExistingProjectMatch === "function") {
            const found = findExistingProjectMatch({
                name: meta.name || entry.label || "",
                projectKey: key,
                repoUrl: entry.githubOwner && entry.githubRepo ? `https://github.com/${entry.githubOwner}/${entry.githubRepo}` : "",
                scriptId: entry.scriptId || "",
                registryKey: entry.key
            }, null, projects);
            if (found) {
                project = found;
                if (typeof uiToast === "function") uiToast(`Import dilampirkan ke project "${found.name}" (auto-detect).`, "info", 3200);
            }
        }
        if (!project) {
            key = key || slugifyKey(meta.name || entry.label || entry.key);
            const now = Date.now();
            project = {
                id: "proj-" + now + "-" + Math.random().toString(36).slice(2, 6),
                projectKey: key,
                name: meta.name || entry.label || entry.key,
                description: meta.description || "",
                stack: meta.stack || "",
                repoUrl: entry.githubOwner && entry.githubRepo ? `https://github.com/${entry.githubOwner}/${entry.githubRepo}` : "",
                scriptId: entry.scriptId || "",
                netlifyUrl: entry.webUrl || entry.netlifyUrl || "",
                status: meta.status || "active",
                context: meta.context || "",
                registryKey: entry.key,
                linkedRegistryKeys: entry.linkedRegistryKeys || [],
                githubBranch: entry.githubBranch || "main",
                createdAt: now, updatedAt: now
            };
            await WorkspaceDB.saveProject(project);
        } else {
            let changed = false;
            if (!project.projectKey) { project.projectKey = key || slugifyKey(project.name || entry.key); changed = true; }
            if (!project.scriptId && entry.scriptId) { project.scriptId = entry.scriptId; changed = true; }
            if (!project.repoUrl && entry.githubOwner && entry.githubRepo) { project.repoUrl = `https://github.com/${entry.githubOwner}/${entry.githubRepo}`; changed = true; }
            if (!project.netlifyUrl && (entry.webUrl || entry.netlifyUrl)) { project.netlifyUrl = entry.webUrl || entry.netlifyUrl; changed = true; }
            if (!project.githubBranch && entry.githubBranch) { project.githubBranch = entry.githubBranch; changed = true; }
            if (entry.linkedRegistryKeys && entry.linkedRegistryKeys.length) {
                const merged = Array.from(new Set([...(project.linkedRegistryKeys || []), ...entry.linkedRegistryKeys]));
                if (merged.length !== (project.linkedRegistryKeys || []).length) { project.linkedRegistryKeys = merged; changed = true; }
            }
            if (!project.registryKey && entry.key) { project.registryKey = entry.key; changed = true; }
            else if (project.registryKey && project.registryKey !== entry.key) {
                const cur = Array.isArray(project.linkedRegistryKeys) ? project.linkedRegistryKeys : [];
                if (!cur.includes(entry.key)) { project.linkedRegistryKeys = [...cur, entry.key]; changed = true; }
            }
            const curSources = Array.isArray(project.sources) ? project.sources.slice() : [];
            const seenSk = new Set(curSources.map(s => s && s.sourceKey).filter(Boolean));
            if (entry.githubOwner && entry.githubRepo) {
                const ghSk = "gh:" + entry.githubOwner + "/" + entry.githubRepo;
                if (!seenSk.has(ghSk)) {
                    curSources.push({ sourceKey: ghSk, type: "github", label: entry.githubOwner + "/" + entry.githubRepo, ref: { owner: entry.githubOwner, repo: entry.githubRepo, branch: entry.githubBranch || "main" }, registryKey: entry.key });
                    seenSk.add(ghSk); changed = true;
                }
            }
            if (entry.scriptId) {
                const asSk = "as:" + entry.scriptId;
                if (!seenSk.has(asSk)) {
                    curSources.push({ sourceKey: asSk, type: "appscript", label: "Apps Script " + String(entry.scriptId).slice(0, 12), ref: { scriptId: entry.scriptId }, registryKey: entry.key });
                    seenSk.add(asSk); changed = true;
                }
            }
            if (curSources.length) project.sources = curSources;
            if (changed) { project.updatedAt = Date.now(); await WorkspaceDB.saveProject(project); }
        }
        return project;
    }

    const _normPathNoRole = p => String(p || "").replace(/\\/g, "/").replace(/^\/+/, "").replace(/^(frontend|backend|manual)\//i, "").toLowerCase();
    const _legacySkOf = (src) => (src === "manual" ? "manual" : ((src || "manual") + "::unknown"));

    async function importEntry(key) {
        const entry = findEntry(key) || entriesCache.find(e => e.key === key);
        if (!entry) throw new Error("Entry registry tidak ditemukan.");
        const project = await resolveTargetProject(entry);
        const pulled = await pullForEntry(entry);
        if (!pulled.files.length) {
            throw new Error(pulled.warnings && pulled.warnings.length ? pulled.warnings.join(" | ") : "Sumber tidak mengembalikan file.");
        }

        const now = Date.now();

        const seenPulled = new Set();
        const uniquePulled = [];
        for (const f of pulled.files) {
            if (!f || !f.path) continue;
            const key = String(f.path).toLowerCase();
            if (seenPulled.has(key)) continue;
            seenPulled.add(key);
            uniquePulled.push(f);
        }
        pulled.files = uniquePulled;

        const oldFiles = await WorkspaceDB.getFilesByProject(project.id);
        const oldByKey = {};
        for (const f of oldFiles) {
            const src = effectiveSource(f, project);
            const sk = f.sourceKey || _legacySkOf(src);
            const k = _normPathNoRole(f.path) + "::" + sk;
            if (!oldByKey[k]) oldByKey[k] = [];
            oldByKey[k].push(f);
            const lk = _normPathNoRole(f.path) + "::" + _legacySkOf(src);
            if (lk !== k) {
                if (!oldByKey[lk]) oldByKey[lk] = [];
                if (oldByKey[lk].indexOf(f) === -1) oldByKey[lk].push(f);
            }
        }

        let addedNew = 0, updatedCount = 0, removedCount = 0;
        const usedOldIds = new Set();
        const bySource = {}, byRole = {};
        const pulledKeys = new Set();

        for (const f of pulled.files) {
            if (!f || !f.path) continue;
            const source = f.source || "manual";
            const sk = f.sourceKey || _legacySkOf(source);
            const p = _normPathNoRole(f.path);
            const k = p + "::" + sk;
            pulledKeys.add(k);
            const language = f.language && f.language !== "text" ? f.language : inferLanguage(f.path);
            let role = entry.role || "";
            if (!role || role === "fullstack") role = getFileRoleLocal({ source, path: f.path, role: "" }, null);
            let list = oldByKey[k] || [];
            if (!list.length) {
                const _lk = p + "::" + _legacySkOf(source);
                if (_lk !== k) list = oldByKey[_lk] || [];
            }
            const match = list.find(m => !usedOldIds.has(m.id));
            if (match) {
                usedOldIds.add(match.id);
                for (const extra of list) {
                    if (extra.id !== match.id && !usedOldIds.has(extra.id)) {
                        usedOldIds.add(extra.id);
                        await WorkspaceDB.removeFile(extra.id).catch(() => {});
                        removedCount++;
                    }
                }
                const newContentR = f.content || "";
                if ((match.content || "") !== newContentR) {
                    try {
                        await WorkspaceDB.saveVersion({
                            id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                            fileId: match.id,
                            projectId: project.id,
                            path: match.path,
                            content: match.content || "",
                            reason: "Before registry pull (" + entry.key + ")",
                            model: "registry-pull",
                            createdAt: Date.now()
                        });
                    } catch (e) {}
                }
                match.language = language;
                match.content = newContentR;
                match.role = role;
                if (!match.registryKey) match.registryKey = entry.key;
                match.sourceKey = sk;
                if (f.sourceRef) match.sourceRef = f.sourceRef;
                match.updatedAt = now;
                await WorkspaceDB.saveFile(match);
                updatedCount++;
            } else {
                await WorkspaceDB.saveFile({
                    id: "file-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    projectId: project.id,
                    path: f.path,
                    language,
                    content: f.content || "",
                    source,
                    sourceKey: sk,
                    sourceRef: f.sourceRef || null,
                    role,
                    registryKey: entry.key,
                    createdAt: now, updatedAt: now
                });
                addedNew++;
            }
            bySource[source] = (bySource[source] || 0) + 1;
            byRole[role] = (byRole[role] || 0) + 1;
        }

        const pulledSourceKeys = new Set(pulled.files.map(x => x.sourceKey || _legacySkOf(x.source || "manual")).filter(Boolean));
        for (const f of oldFiles) {
            if (usedOldIds.has(f.id)) continue;
            const srcEff = effectiveSource(f, project);
            const fSk = f.sourceKey || _legacySkOf(srcEff);
            const sameEntryOrSourceKey = f.registryKey === entry.key || pulledSourceKeys.has(fSk);
            if (!sameEntryOrSourceKey) continue;
            await WorkspaceDB.removeFile(f.id).catch(() => {});
            removedCount++;
        }

        if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(project.id).catch(() => {});
        await WorkspaceDB.setSetting("registryStatus:" + entry.key, {
            status: "success", time: now, files: addedNew + updatedCount,
            bySource, byRole, warnings: pulled.warnings || [],
            added: addedNew, updated: updatedCount, removed: removedCount
        }).catch(() => {});
        return {
            targetId: project.id, projectKey: project.projectKey,
            added: addedNew + updatedCount,
            addedNew, updated: updatedCount, removed: removedCount,
            bySource, byRole, warnings: pulled.warnings || []
        };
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

    async function openEditModal(existing) {
        await normalizeProjectKeys();
        const projects = await WorkspaceDB.getAllProjects().catch(() => []);
        const bd = ensureModal();
        bd.querySelector("#regModalTitle").textContent = existing ? "Edit Sumber" : "Tambah Sumber";

        const e = existing || {
            key: "", label: "", role: "", targetProjectKey: "",
            githubOwner: "", githubRepo: "", githubBranch: "main",
            scriptId: "", webUrl: "", netlifyUrl: "",
            projectMeta: { name: "", description: "", stack: "", status: "active", context: "" },
            linkedRegistryKeys: []
        };

        const oldTargetProject = e.targetProjectKey || (e.key ? (projects.find(p => p.registryKey === e.key)?.projectKey || "") : "");
        let defaultTarget = oldTargetProject;
        if (!defaultTarget && !existing && typeof activeDetailProjectId !== "undefined" && activeDetailProjectId) {
            const activeP = projects.find(p => p.id === activeDetailProjectId);
            if (activeP && activeP.projectKey) defaultTarget = activeP.projectKey;
        }
        const selectedTarget = defaultTarget || "__new__";
        const projectOptions = projects.map(p => {
            const key = p.projectKey || p.registryKey || slugifyKey(p.name || p.id);
            return `<option value="${esc(key)}" ${key === selectedTarget ? "selected" : ""}>${esc(p.name)} (${esc(key)})</option>`;
        }).join("");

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
                    <label for="regRole">Peran</label>
                    <select id="regRole" class="text-input">
                        <option value="" ${(!e.role) ? "selected" : ""}>Auto (dari sumber)</option>
                        <option value="frontend" ${e.role === "frontend" ? "selected" : ""}>Frontend</option>
                        <option value="backend" ${e.role === "backend" ? "selected" : ""}>Backend</option>
                        <option value="fullstack" ${e.role === "fullstack" ? "selected" : ""}>Fullstack (auto per file)</option>
                    </select>
                </div>
                <div class="form-field full">
                    <label for="regTargetProject">Masuk ke Project Utama *</label>
                    <select id="regTargetProject" class="text-input">
                        <option value="__new__" ${selectedTarget === "__new__" ? "selected" : ""}>➕ Buat Project Utama Baru...</option>
                        ${projectOptions}
                    </select>
                </div>
                <div class="form-field full" id="regNewProjectField">
                    <label for="regNewProjectName">Nama Project Utama Baru</label>
                    <input type="text" id="regNewProjectName" class="text-input" value="${esc(e.projectMeta && e.projectMeta.name || e.label || e.key || "")}" placeholder="contoh: Rekap Kuliner">
                </div>
                <div class="form-field full">
                    <label>Status Koneksi (disimpan di Backend)</label>
                    <div class="identity-chips">
                        <span class="badge ${e.hasGithub ? "status-active" : "muted"}">${e.hasGithub ? "GitHub: Terhubung" : "GitHub: Belum"}</span>
                        <span class="badge ${e.hasScript ? "status-active" : "muted"}">${e.hasScript ? "Apps Script: Terhubung" : "Apps Script: Belum"}</span>
                    </div>
                    <small class="muted-text">ID/Repo tidak ditampilkan lagi. Isi di bawah hanya jika ingin mengganti.</small>
                </div>
                <details class="reg-advanced" style="margin-bottom:10px;">
                    <summary>Ubah Kredensial (opsional)</summary>
                    <div class="form-grid" style="margin-top:10px;">
                        <div class="form-field full">
                            <label for="regGithub">Repo GitHub (owner/repo atau URL) — opsional</label>
                            <input type="text" id="regGithub" class="text-input" value="" placeholder="user/repo atau URL (kosongkan = tetap)">
                        </div>
                        <div class="form-field">
                            <label for="regBranch">Branch GitHub</label>
                            <input type="text" id="regBranch" class="text-input" value="${esc(e.githubBranch || "main")}">
                        </div>
                        <div class="form-field">
                            <label for="regScriptId">Apps Script ID — opsional</label>
                            <input type="text" id="regScriptId" class="text-input" value="" placeholder="AKfycb... (kosongkan = tetap)">
                        </div>
                    </div>
                </details>
                <div class="form-field full">
                    <label for="regNetlify">URL Web (Netlify / Vercel / GitHub Pages)</label>
                    <input type="text" id="regNetlify" class="text-input" value="${esc(e.webUrl || e.netlifyUrl || "")}" placeholder="https://xxx.netlify.app">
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
                        <label for="regName">Nama Project (metadata)</label>
                        <input type="text" id="regName" class="text-input" value="${esc(e.projectMeta && e.projectMeta.name || "")}">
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

        const targetSel = body.querySelector("#regTargetProject");
        const newField = body.querySelector("#regNewProjectField");
        const toggleNew = () => { newField.style.display = targetSel.value === "__new__" ? "" : "none"; };
        targetSel.addEventListener("change", toggleNew);
        toggleNew();

        body.querySelector("#regSaveBtn").addEventListener("click", async () => {
            const msgEl = body.querySelector("#regFormMsg");
            const key = body.querySelector("#regKey").value.trim();
            if (!key) { msgEl.textContent = "Key Registry wajib diisi."; return; }

            const entry = {
                key,
                label: body.querySelector("#regLabel").value.trim(),
                role: body.querySelector("#regRole").value,
                targetProjectKey: "",
                githubOwner: "", githubRepo: "", githubBranch: "",
                scriptId: "", webUrl: body.querySelector("#regNetlify").value.trim(),
                netlifyUrl: body.querySelector("#regNetlify").value.trim(),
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
            const scriptVal = body.querySelector("#regScriptId").value.trim();
            if (scriptVal) entry.scriptId = scriptVal;
            const hasGhFinal = !!(entry.githubOwner && entry.githubRepo) || (existing && existing.hasGithub);
            const hasAsFinal = !!entry.scriptId || (existing && existing.hasScript);
            if (!hasGhFinal && !hasAsFinal && !entry.webUrl && !entry.projectMeta.name) {
                msgEl.textContent = "Isi minimal salah satu: Repo GitHub, Apps Script ID, URL Web, atau Nama Project.";
                return;
            }

            try {
                const projectsAll = await WorkspaceDB.getAllProjects();
                const targetVal = targetSel.value;
                let targetProjectKey = "";                if (targetVal === "__new__") {
                    const newName = body.querySelector("#regNewProjectName").value.trim() || entry.projectMeta.name || entry.label || entry.key;
                    const base = slugifyKey(newName);
                    let pKey = base, i = 2;
                    const used = new Set(projectsAll.map(p => p.projectKey).filter(Boolean));
                    while (used.has(pKey)) { pKey = base + "-" + i; i++; }

                    const repoUrlForMatch = entry.githubOwner && entry.githubRepo ? `https://github.com/${entry.githubOwner}/${entry.githubRepo}` : "";
                    const existingMatch = (typeof findExistingProjectMatch === "function")
                        ? findExistingProjectMatch({ name: newName, projectKey: pKey, repoUrl: repoUrlForMatch, scriptId: entry.scriptId || "" }, null, projectsAll)
                        : null;

                    let handledByExisting = false;
                    if (existingMatch) {
                        const doUse = await uiConfirm(
                            "Project \"" + existingMatch.name + "\" sudah ada dengan nama/repo/scriptId yang sama.\n\nOK = lampirkan sumber ini ke project tersebut.\nBatal = tetap buat project baru (duplikat).",
                            "Project Sudah Ada"
                        );
                        if (doUse) {
                            let changed = false;
                            if (!existingMatch.scriptId && entry.scriptId) { existingMatch.scriptId = entry.scriptId; changed = true; }
                            if (!existingMatch.repoUrl && entry.githubOwner && entry.githubRepo) { existingMatch.repoUrl = `https://github.com/${entry.githubOwner}/${entry.githubRepo}`; changed = true; }
                            if (!existingMatch.netlifyUrl && entry.webUrl) { existingMatch.netlifyUrl = entry.webUrl; changed = true; }
                            if (changed) { existingMatch.updatedAt = Date.now(); await WorkspaceDB.saveProject(existingMatch); }
                            targetProjectKey = existingMatch.projectKey || pKey;
                            handledByExisting = true;
                        }
                    }

                    if (!handledByExisting) {
                        const now = Date.now();
                        const newProject = {
                            id: "proj-" + now + "-" + Math.random().toString(36).slice(2, 6),
                            projectKey: pKey,
                            name: newName,
                            description: entry.projectMeta.description || "",
                            stack: entry.projectMeta.stack || "",
                            repoUrl: entry.githubOwner && entry.githubRepo ? `https://github.com/${entry.githubOwner}/${entry.githubRepo}` : "",
                            scriptId: entry.scriptId || "",
                            netlifyUrl: entry.webUrl || "",
                            status: entry.projectMeta.status || "active",
                            context: entry.projectMeta.context || "",
                            linkedRegistryKeys: entry.linkedRegistryKeys || [],
                            githubBranch: entry.githubBranch || "main",
                            createdAt: now, updatedAt: now
                        };
                        await WorkspaceDB.saveProject(newProject);
                        targetProjectKey = pKey;
                    }
                } else {
                    targetProjectKey = targetVal;
                    const target = projectsAll.find(p => p.projectKey === targetVal || p.registryKey === targetVal);
                    if (target) {
                        let changed = false;
                        if (!target.projectKey) { target.projectKey = targetVal; changed = true; }
                        if (!target.scriptId && entry.scriptId) { target.scriptId = entry.scriptId; changed = true; }
                        if (!target.repoUrl && entry.githubOwner && entry.githubRepo) { target.repoUrl = `https://github.com/${entry.githubOwner}/${entry.githubRepo}`; changed = true; }
                        if (!target.netlifyUrl && entry.webUrl) { target.netlifyUrl = entry.webUrl; changed = true; }
                        if (changed) { target.updatedAt = Date.now(); await WorkspaceDB.saveProject(target); }
                    }
                }
                entry.targetProjectKey = targetProjectKey;

                await upsert(entry);
                uiToast("Registry tersimpan.", "success", 2200);
                closeModal();
                await renderPanel();
            } catch (error) {
                msgEl.textContent = "Gagal simpan: " + error.message;
            }
        });
    }

    async function openAppscriptPullPush(project, mode, entry = null) {
        const scriptId = (entry && (entry.scriptId || (entry.ref && entry.ref.scriptId))) || project.scriptId;
        const roleFilter = entry ? entry.role : "";
        const registryKey = entry ? (entry.key || entry.registryKey || "") : "";
        if (!scriptId && !registryKey) { uiAlert("Script ID belum diisi di project/entry.", "Apps Script"); return; }
        try {
            if (mode === "pull") {
                const data = await postBackend({ action: "appscriptPull", scriptId: scriptId || undefined, registryKey: registryKey || undefined });
                const files = data.files || [];
                if (!files.length) { uiAlert("Tidak ada file dari Apps Script.", "Pull Apps Script"); return; }
                const effectiveScriptId = scriptId || data.scriptId || "";
                const targetAsSourceKey = data.sourceKey || (effectiveScriptId ? ("as:" + effectiveScriptId) : "");
                if (!(await uiConfirm(`Ambil ${files.length} file dari Apps Script? File bertanda "appscript" sumber ini akan diganti.`, "Pull Apps Script"))) return;
                const old = await WorkspaceDB.getFilesByProject(project.id);
                const candidates = old.filter(f => {
                    if (targetAsSourceKey && f.sourceKey === targetAsSourceKey) return true;
                    if (registryKey && f.registryKey === registryKey) return true;
                    if (f.sourceKey && f.sourceKey.indexOf("as:") === 0) return false;
                    if (effectiveSource(f, project) === "appscript" && (!roleFilter || roleFilter === "fullstack" || getFileRoleLocal(f, project) === roleFilter)) return true;
                    return false;
                });
                const oldByCanon = {};
                const candidatesByCanon = {};
                candidates.forEach(f => {
                    const ck = _normPathNoRole(f.path);
                    if (!candidatesByCanon[ck]) candidatesByCanon[ck] = [];
                    candidatesByCanon[ck].push(f);
                });
                const hasBackendPrefix = candidates.some(f => /^backend\//i.test(String(f.path || "")));
                const usedIds = new Set();
                const now = Date.now();
                for (const f of files) {
                    let role = roleFilter && roleFilter !== "fullstack" ? roleFilter : getFileRoleLocal({ source: "appscript", path: f.path, role: "" }, null);
                    if (!role) role = "backend";
                    const canonKey = _normPathNoRole(f.path);
                    const list = candidatesByCanon[canonKey] || [];
                    const existing = list.find(x => !usedIds.has(x.id));
                    const newContent = f.content || "";
                    const language = f.language && f.language !== "text" ? f.language : inferLanguage(f.path);
                    if (existing && !usedIds.has(existing.id)) {
                        usedIds.add(existing.id);
                        for (const extra of list) {
                            if (extra.id !== existing.id && !usedIds.has(extra.id)) {
                                usedIds.add(extra.id);
                                await WorkspaceDB.removeFile(extra.id).catch(() => {});
                            }
                        }
                        if ((existing.content || "") !== newContent) {
                            try {
                                await WorkspaceDB.saveVersion({
                                    id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                                    fileId: existing.id,
                                    projectId: project.id,
                                    path: existing.path,
                                    content: existing.content || "",
                                    reason: "Before Apps Script pull" + (registryKey ? " (" + registryKey + ")" : ""),
                                    model: "appscript-pull",
                                    createdAt: Date.now()
                                });
                            } catch (e) {}
                        }
                        existing.language = language;
                        existing.content = newContent;
                        existing.role = role;
                        if (!existing.registryKey && registryKey) existing.registryKey = registryKey;
                        if (targetAsSourceKey) existing.sourceKey = targetAsSourceKey;
                        if (effectiveScriptId && !existing.sourceRef) existing.sourceRef = { scriptId: effectiveScriptId };
                        existing.updatedAt = now;
                        await WorkspaceDB.saveFile(existing);
                    } else {
                        const newPath = (hasBackendPrefix && !/^backend\//i.test(String(f.path || ""))) ? ("backend/" + String(f.path || "").replace(/^\/+/, "")) : f.path;
                        await WorkspaceDB.saveFile({
                            id: "file-" + now + "-" + Math.random().toString(36).slice(2, 6),
                            projectId: project.id, path: newPath,
                            language,
                            content: newContent,
                            source: "appscript", role, registryKey,
                            sourceKey: targetAsSourceKey || "",
                            sourceRef: effectiveScriptId ? { scriptId: effectiveScriptId } : null,
                            createdAt: now, updatedAt: now
                        });
                    }
                }
                for (const f of candidates) {
                    if (!usedIds.has(f.id)) await WorkspaceDB.removeFile(f.id).catch(() => {});
                }
                if (targetAsSourceKey) {
                    try {
                        const freshP = await WorkspaceDB.getProject(project.id).catch(() => null);
                        if (freshP) {
                            const srcs = Array.isArray(freshP.sources) ? freshP.sources.slice() : [];
                            const existingSrc = srcs.find(s => s && s.sourceKey === targetAsSourceKey);
                            if (existingSrc) {
                                existingSrc.ref = Object.assign({}, existingSrc.ref || {}, { scriptId: effectiveScriptId || existingSrc.ref && existingSrc.ref.scriptId || "" });
                                existingSrc.registryKey = existingSrc.registryKey || registryKey || "";
                                freshP.sources = srcs;
                                freshP.updatedAt = Date.now();
                                await WorkspaceDB.saveProject(freshP).catch(() => {});
                            } else {
                                srcs.push({
                                    sourceKey: targetAsSourceKey,
                                    type: "appscript",
                                    label: "Apps Script " + String(effectiveScriptId || "").slice(0, 12),
                                    ref: { scriptId: effectiveScriptId || "" },
                                    registryKey: registryKey || ""
                                });
                                freshP.sources = srcs;
                                freshP.updatedAt = Date.now();
                                await WorkspaceDB.saveProject(freshP).catch(() => {});
                            }
                        }
                    } catch (e) {}
                }
                if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(project.id).catch(() => {});
                uiAlert(`Pull Apps Script berhasil: ${files.length} file.`, "Pull Apps Script");
                if (typeof rerenderProjectDetail === "function") await rerenderProjectDetail();
            } else {
                const targetAsSourceKeyPush = scriptId ? ("as:" + scriptId) : "";
                const all = await WorkspaceDB.getFilesByProject(project.id);
                const files = all.filter(f => {
                    if (targetAsSourceKeyPush && f.sourceKey === targetAsSourceKeyPush) return true;
                    if (f.sourceKey && f.sourceKey.indexOf("as:") === 0) return false;
                    if (registryKey && f.registryKey === registryKey) return true;
                    if (effectiveSource(f, project) !== "appscript") return false;
                    return !roleFilter || roleFilter === "fullstack" || getFileRoleLocal(f, project) === roleFilter;
                });
                if (!files.length) {
                    uiAlert('Tidak ada file bertanda "appscript" untuk di-push. Buka file → Edit → pilih Sumber = Apps Script.', "Push Apps Script");
                    return;
                }
                if (!(await uiConfirm(`Push ${files.length} file ke Apps Script project. SEMUA file di Apps Script akan diganti. Lanjut?`, "Push Apps Script"))) return;
                if (!(await uiConfirm("Konfirmasi kedua: lanjut push?", "Konfirmasi Terakhir"))) return;
                const data = await postBackend({ action: "appscriptPush", scriptId: scriptId || undefined, registryKey: registryKey || undefined, files: files.map(f => ({ path: f.path, content: f.content || "" })) });
                for (const f of files) {
                    let _changed = false;
                    if (!f.registryKey && registryKey) { f.registryKey = registryKey; _changed = true; }
                    if (targetAsSourceKeyPush && f.sourceKey !== targetAsSourceKeyPush) { f.sourceKey = targetAsSourceKeyPush; _changed = true; }
                    if (scriptId && !f.sourceRef) { f.sourceRef = { scriptId: scriptId }; _changed = true; }
                    if (_changed) { f.updatedAt = Date.now(); await WorkspaceDB.saveFile(f).catch(() => {}); }
                }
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
        let projects = [];
        try {
            entries = await list();
            projects = await WorkspaceDB.getAllProjects().catch(() => []);
        } catch (e) {
            container.innerHTML = `<div class="info-banner error">Registry tidak bisa dimuat: ${esc(e.message)}</div>`;
            return;
        }
        if (!entries.length) {
            container.innerHTML = `<p class="muted-text">Belum ada sumber terdaftar di backend. Klik "+ Tambah Sumber".</p>`;
            return;
        }
        const projectMap = {};
        projects.forEach(p => { if (p.projectKey) projectMap[p.projectKey] = p; });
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
            if (e.role) {
                const b = document.createElement("span"); b.className = "badge role-badge";
                b.textContent = e.role === "frontend" ? "Frontend" : e.role === "backend" ? "Backend" : e.role === "fullstack" ? "Fullstack" : e.role;
                badgeWrap.appendChild(b);
            } else {
                const b = document.createElement("span"); b.className = "badge muted"; b.textContent = "Auto";
                badgeWrap.appendChild(b);
            }
            if (e.hasGithub || (e.githubOwner && e.githubRepo)) {
                const b = document.createElement("span"); b.className = "badge status-active";
                b.textContent = `GitHub: Terhubung${e.githubBranch ? " (" + e.githubBranch + ")" : ""}`;
                badgeWrap.appendChild(b);
            }
            if (e.hasScript || e.scriptId) {
                const b = document.createElement("span"); b.className = "badge status-active";
                b.textContent = "Apps Script: Terhubung";
                badgeWrap.appendChild(b);
            }
            const webUrl = e.webUrl || e.netlifyUrl || "";
            if (webUrl) {
                const a = document.createElement("a");
                a.href = webUrl; a.target = "_blank"; a.rel = "noopener";
                a.className = "badge"; a.textContent = "🌐 URL Web";
                badgeWrap.appendChild(a);
            }
            head.appendChild(badgeWrap);

            const targetProject = e.targetProjectKey ? projectMap[e.targetProjectKey] : null;
            const targetLabel = e.targetProjectKey ? (targetProject ? targetProject.name : e.targetProjectKey) : "Belum ditautkan";
            const meta = document.createElement("p"); meta.className = "project-meta";
            const parts = ["Key: " + e.key, "Target: " + targetLabel];
            if ((e.linkedRegistryKeys || []).length) parts.push("Link: " + e.linkedRegistryKeys.join(", "));
            if (status) {
                const ok = status.status === "success";
                parts.push(`${ok ? "✅ Import terakhir berhasil" : "❌ Import terakhir gagal"} (${formatDate(status.time)}${status.files ? ", " + status.files + " file" : ""})`);
            } else parts.push("Belum pernah di-import");
            meta.textContent = parts.join(" · ");
            item.append(head, meta);

            const actions = document.createElement("div"); actions.className = "project-actions";
            const canPull = !!(e.hasGithub || (e.githubOwner && e.githubRepo) || e.hasScript || e.scriptId);
            const impBtn = document.createElement("button");
            impBtn.type = "button"; impBtn.className = "primary-btn"; impBtn.textContent = "Import";
            if (!canPull) { impBtn.disabled = true; impBtn.title = "Tidak ada Repo GitHub / Apps Script ID untuk di-pull"; }
            impBtn.addEventListener("click", async () => {
                const oldText = impBtn.textContent;
                impBtn.disabled = true; impBtn.textContent = "Mengimport...";
                try {
                    const res = await importEntry(e.key);
                    impBtn.textContent = "✓ Berhasil"; impBtn.classList.add("btn-success");
                    const summaryLines = Object.keys(res.byRole || {}).map(r => `${r}: ${res.byRole[r]} file`).join("\n");
                    const warn = (res.warnings && res.warnings.length) ? "\n\nPeringatan:\n" + res.warnings.join("\n") : "";
                    await uiAlert(`Import berhasil ke Project Utama "${targetProject ? targetProject.name : res.projectKey}".\nTotal: ${res.added} file\n${summaryLines}${warn}`, "Import Berhasil");
                    await openPage("projects");
                } catch (err) {
                    impBtn.textContent = "✗ Gagal"; impBtn.classList.add("btn-danger");
                    await WorkspaceDB.setSetting("registryStatus:" + e.key, { status: "fail", time: Date.now(), error: err.message }).catch(() => {});
                    await uiAlert("Import gagal: " + err.message, "Import Gagal");
                    await renderPanel();
                }
            });
            const editBtn = document.createElement("button"); editBtn.type = "button"; editBtn.className = "secondary-btn"; editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => openEditModal(e));
            const delBtn = document.createElement("button"); delBtn.type = "button"; delBtn.className = "danger-btn"; delBtn.textContent = "Hapus";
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

    return { list, getCache, findEntry, upsert, remove, importEntry, setupPanel, openEditModal, openAppscriptPullPush };
})();
