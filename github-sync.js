var WorkspaceGithubSync = (() => {
    const esc = v => String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");

    function parseRepoInput(input) {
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

    async function githubPing() { return postBackend({ action: "githubPing" }); }

    async function importRepo(owner, repo, branch, existingProjectId = null, onProgress = () => {}, options = {}) {
        const role = options.role || "";
        const registryKey = options.registryKey || "";
        onProgress("Mengambil file dari GitHub via backend...");
        const data = await postBackend({ action: "githubImportRepo", owner, repo, branch: branch || "" });
        if (!Array.isArray(data.files)) throw new Error("Respons tidak berisi daftar file.");

        const projectData = data.project || {
            name: repo,
            description: "",
            stack: "",
            repoUrl: `https://github.com/${owner}/${repo}`,
            status: "active",
            context: `Diimpor dari GitHub ${owner}/${repo}`
        };

        if (!existingProjectId && typeof findExistingProjectMatch === "function") {
            const allProjects = await WorkspaceDB.getAllProjects().catch(() => []);
            const match = findExistingProjectMatch({
                name: projectData.name || repo,
                repoUrl: projectData.repoUrl || `https://github.com/${owner}/${repo}`
            }, null, allProjects);
            if (match) {
                const doUse = await uiConfirm(
                    `Project "${match.name}" sudah ada dengan repo/nama yang sama.\n\nOK = lampirkan file GitHub ini ke project tersebut.\nBatal = buat project baru (duplikat).`,
                    "Project Sudah Ada"
                );
                if (doUse) existingProjectId = match.id;
            }
        }

        const sourceKey = "gh:" + owner + "/" + repo;
        const sourceRef = { owner: owner, repo: repo, branch: branch || (data.branch || "main") };
        const res = await WorkspaceProjectIO.importProjectBundle(
            { project: projectData, files: data.files },
            existingProjectId, "github", role, registryKey,
            { sourceKey: sourceKey, sourceRef: sourceRef, type: "github", label: owner + "/" + repo, registryKey: registryKey }
        );

        const targetId = existingProjectId || res.projectId;
        const p = await WorkspaceDB.getProject(targetId);
        if (p) {
            if (!p.repoUrl) p.repoUrl = projectData.repoUrl;
            p.githubBranch = data.branch || branch || p.githubBranch || "main";
            p.lastPullAt = Date.now();
            p.updatedAt = Date.now();
            await WorkspaceDB.saveProject(p);
        }
        return { ...res, fileCount: data.files.length, branch: data.branch || branch || "main" };
    }

    async function pushProject(projectId, branch, message, repoInput = "", options = {}) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const parsed = parseRepoInput(repoInput || project.repoUrl || "");
        const onlyKey = options.registryKey || "";
        if (!parsed && !onlyKey) throw new Error("Repo GitHub belum valid. Isi owner/repo atau URL GitHub.");

        const roleFilter = options.role || "";
        const targetSourceKey = options.sourceKey || (parsed ? "gh:" + parsed.owner + "/" + parsed.repo : "");
        const allFiles = await WorkspaceDB.getFilesByProject(projectId);
        const SECRET_PATH_RE = /(^|\/)(\.env(\.[^\/]+)?|\.env\.local|credentials\.json|secrets?\.json|id_rsa|id_ed25519|.*\.pem|.*\.p12|.*\.key|\.git\/|node_modules\/)/i;
        const files = allFiles.filter(f => {
            if (targetSourceKey && f.sourceKey) return f.sourceKey === targetSourceKey;
            if (effectiveSource(f, project) !== "github") return false;
            if (onlyKey) {
                if (f.registryKey === onlyKey) return true;
                if (!f.registryKey && (!roleFilter || roleFilter === "fullstack" || getFileRoleLocal(f, project) === roleFilter)) return true;
                return false;
            }
            return !roleFilter || roleFilter === "fullstack" || getFileRoleLocal(f, project) === roleFilter;
        }).filter(f => {
            const p = String(f.path || "");
            if (SECRET_PATH_RE.test(p) && !/\.env\.example$/i.test(p)) {
                console.warn("[pushProject] Skipped secret path:", p);
                return false;
            }
            return true;
        });
        if (!files.length) {
            throw new Error('Tidak ada file untuk di-push. Semua file yang cocok adalah file secret (.env/.pem/.key/dll). Buka file → Edit → pilih Sumber = GitHub, atau Pull/Import dulu.');
        }

        const data = await postBackend({
            action: "githubPushFiles",
            registryKey: onlyKey || undefined,
            owner: parsed ? parsed.owner : "",
            repo: parsed ? parsed.repo : "",
            branch: branch || project.githubBranch || (parsed && parsed.branch) || "main",
            message: message || "Update from AI Workspace",
            files: files.map(f => ({ path: f.path, content: f.content || "" }))
        });
        for (const f of files) {
            let changed = false;
            if (!f.source) { f.source = "github"; changed = true; }
            if (!f.registryKey && onlyKey) { f.registryKey = onlyKey; changed = true; }
            if (!f.role && roleFilter && roleFilter !== "fullstack") { f.role = roleFilter; changed = true; }
            if (!f.sourceKey && targetSourceKey) { f.sourceKey = targetSourceKey; changed = true; }
            if (!f.sourceRef && parsed) { f.sourceRef = { owner: parsed.owner, repo: parsed.repo, branch: branch || "main" }; changed = true; }
            if (changed) { f.updatedAt = Date.now(); await WorkspaceDB.saveFile(f).catch(() => {}); }
        }
        if (parsed) {
            project.repoUrl = `https://github.com/${parsed.owner}/${parsed.repo}`;
        } else if (data && data.owner && data.repo) {
            project.hasGithub = true;
        }
        project.githubBranch = data.branch || branch || "main";
        project.lastPushAt = Date.now();
        project.updatedAt = Date.now();
        await WorkspaceDB.saveProject(project);
        return data;
    }

    function ensureModal() {
        let backdrop = document.getElementById("ghModalBackdrop");
        if (backdrop) backdrop.remove();
        backdrop = document.createElement("div");
        backdrop.id = "ghModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true">
                <h3 class="ui-modal-title" id="ghModalTitle">GitHub Sync</h3>
                <div id="ghModalBody"></div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" id="ghModalClose">Tutup</button>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        backdrop.querySelector("#ghModalClose").addEventListener("click", closeModal);
        backdrop.addEventListener("click", e => { if (e.target === backdrop) closeModal(); });
        return backdrop;
    }
    function closeModal() {
        const el = document.getElementById("ghModalBackdrop");
        if (!el) return;
        el.classList.remove("open"); setTimeout(() => el.remove(), 180);
    }

    function openImportModal(existingProjectId = null, entry = null) {
        const modal = ensureModal();
        modal.querySelector("#ghModalTitle").textContent = existingProjectId
            ? (entry ? `Pull GitHub: ${entry.label || entry.key}` : "Pull / Import GitHub ke Project Ini")
            : "Import Repo GitHub (Publik / Private)";
        const body = modal.querySelector("#ghModalBody");
        const prefilledRepo = entry && entry.githubOwner && entry.githubRepo ? `${entry.githubOwner}/${entry.githubRepo}` : "";
        body.innerHTML = `
            <div class="form-field">
                <label for="ghImportRepo">Repo (owner/repo atau URL GitHub) *</label>
                <input type="text" id="ghImportRepo" class="text-input" value="${esc(prefilledRepo)}" placeholder="contoh: user/repo atau https://github.com/user/repo">
            </div>
            <div class="form-field">
                <label for="ghImportBranch">Branch (opsional)</label>
                <input type="text" id="ghImportBranch" class="text-input" value="${esc(entry && entry.githubBranch || "")}" placeholder="main">
            </div>
            <div class="form-field">
                <label for="ghImportRole">Peran File</label>
                <select id="ghImportRole" class="text-input">
                    <option value="frontend" ${(!entry || !entry.role || entry.role === "frontend" || entry.role === "fullstack") ? "selected" : ""}>Frontend</option>
                    <option value="backend" ${entry && entry.role === "backend" ? "selected" : ""}>Backend</option>
                    <option value="manual" ${entry && entry.role === "manual" ? "selected" : ""}>Manual</option>
                </select>
            </div>
            <p id="ghImportStatus" class="muted-text">Hanya file teks < 1MB. Butuh GITHUB_TOKEN untuk repo private.</p>
            <div class="button-row">
                <button type="button" class="primary-btn" id="ghImportRun">Import</button>
            </div>
        `;
        const statusEl = body.querySelector("#ghImportStatus");
        const runBtn = body.querySelector("#ghImportRun");
        runBtn.addEventListener("click", async () => {
            const repoVal = body.querySelector("#ghImportRepo").value.trim();
            const branchVal = body.querySelector("#ghImportBranch").value.trim();
            const roleVal = body.querySelector("#ghImportRole").value;
            const parsed = parseRepoInput(repoVal);
            if (!parsed) { uiToast("Format repo tidak valid.", "error", 2400); return; }
            runBtn.disabled = true; runBtn.textContent = "Mengambil...";
            try {
                const res = await importRepo(parsed.owner, parsed.repo, branchVal || parsed.branch, existingProjectId, msg => { statusEl.textContent = msg; }, { role: entry && entry.role ? entry.role : roleVal, registryKey: entry ? entry.key : "" });
                uiToast(`Import GitHub selesai: ${res.fileCount} file.`, "success", 3000);
                closeModal();
                if (existingProjectId) {
                    activeDetailProjectId = existingProjectId;
                    await openPage("projects", { keepDetail: true });
                } else {
                    await openPage("projects");
                }
            } catch (error) {
                statusEl.textContent = "Gagal: " + error.message;
                uiToast("Import GitHub gagal: " + error.message, "error", 3600);
                runBtn.disabled = false; runBtn.textContent = "Import";
            }
        });
    }

    function openPushModal(project, entry = null, options = {}) {
        const modal = ensureModal();
        const entryHasGh = !!(entry && (entry.hasGithub || (entry.githubOwner && entry.githubRepo)));
        modal.querySelector("#ghModalTitle").textContent = entry ? `Push GitHub: ${entry.label || entry.key}` : "Push Project ke GitHub";
        const parsed = parseRepoInput((entry && entry.githubOwner && entry.githubRepo ? `${entry.githubOwner}/${entry.githubRepo}` : (entryHasGh ? "" : project.repoUrl)) || "");
        const body = modal.querySelector("#ghModalBody");
        body.innerHTML = `
            <div class="form-field">
                <label for="ghPushRepo">Repo (owner/repo atau URL) ${entry && entry.key ? "(kosongkan = pakai backend)" : "*"}</label>
                <input type="text" id="ghPushRepo" class="text-input" value="${esc(entry && entry.githubOwner && entry.githubRepo ? `${entry.githubOwner}/${entry.githubRepo}` : (parsed ? `${parsed.owner}/${parsed.repo}` : (entryHasGh ? "" : (project.repoUrl || ""))))}" placeholder="${entry && entry.key ? "Terisi otomatis dari backend jika kosong" : "user/repo"}">
            </div>
            <div class="form-field">
                <label for="ghPushBranch">Branch *</label>
                <input type="text" id="ghPushBranch" class="text-input" value="${esc((entry && entry.githubBranch) || project.githubBranch || (parsed && parsed.branch) || "main")}">
            </div>
            <div class="form-field">
                <label for="ghPushMessage">Pesan Commit</label>
                <input type="text" id="ghPushMessage" class="text-input" value="Update from AI Workspace - ${esc(new Date().toLocaleString())}">
            </div>
            <p class="muted-text">
                ${entry ? `Hanya file dari sumber "${esc(entry.key)}" (role ${esc(entry.role || "auto")}) yang dikirim.` : "Hanya file bertanda Sumber = GitHub yang dikirim."}
            </p>
            ${options && options.conflict ? `<div class="info-banner error" style="margin-bottom:8px;">Peringatan: ada perubahan lokal yang belum di-push. Push akan mengunggah perubahan tersebut.</div>` : ""}
            <p id="ghPushStatus" class="muted-text">Siap push.</p>
            <div class="button-row">
                <button type="button" class="primary-btn" id="ghPushRun">Push ke GitHub</button>
            </div>
        `;
        const statusEl = body.querySelector("#ghPushStatus");
        const runBtn = body.querySelector("#ghPushRun");
        let finished = false;
        runBtn.addEventListener("click", async () => {
            if (finished) { closeModal(); return; }
            const repoInput = body.querySelector("#ghPushRepo").value.trim();
            const branch = body.querySelector("#ghPushBranch").value.trim() || "main";
            const message = body.querySelector("#ghPushMessage").value.trim();
            if (!parseRepoInput(repoInput) && !(entry && entry.key)) { uiToast("Repo tidak valid.", "error", 2400); return; }
            runBtn.disabled = true; runBtn.textContent = "Push...";
            statusEl.textContent = "Membuat commit di GitHub...";
            try {
                const res = await pushProject(project.id, branch, message, repoInput, { registryKey: entry ? entry.key : "", role: entry ? entry.role : "" });
                statusEl.innerHTML = `Berhasil: ${res.fileCount} file → ${esc(res.branch)} (${esc(String(res.commitSha || "").slice(0, 7))}) <a href="${esc(res.commitUrl)}" target="_blank" rel="noopener">Lihat commit</a>`;
                uiToast("Push GitHub berhasil. Klik link commit untuk melihat hasil.", "success", 3600);
                finished = true;
                runBtn.disabled = false;
                runBtn.textContent = "✓ Selesai";
                try { if (window.WorkspaceSyncNotice && typeof WorkspaceSyncNotice.refresh === "function") await WorkspaceSyncNotice.refresh(true); } catch (e) {}
            } catch (error) {
                statusEl.textContent = "Gagal: " + error.message;
                uiToast("Push GitHub gagal: " + error.message, "error", 3600);
                runBtn.disabled = false; runBtn.textContent = "Push ke GitHub";
            }
        });
    }

    function openPullModal(project, options = {}) {
        const modal = ensureModal();
        modal.querySelector("#ghModalTitle").textContent = "Pull GitHub";
        const parsed = parseRepoInput((project && project.repoUrl) || "");
        const owner = parsed ? parsed.owner : "";
        const repo = parsed ? parsed.repo : "";
        const branch = (project && project.githubBranch) || (parsed && parsed.branch) || "main";
        const body = modal.querySelector("#ghModalBody");
        if (!owner || !repo) {
            body.innerHTML = `<p class="muted-text">Repo GitHub project belum valid.</p>`;
            return;
        }
        body.innerHTML = `
            <div class="ui-modal-message" style="margin-bottom:10px;">
                Pull file dari <strong>${esc(owner)}/${esc(repo)}</strong> (branch <strong>${esc(branch)}</strong>) ke project <strong>${esc(project.name || "")}</strong>.<br>
                File dengan path sama akan diganti versi terbaru dari GitHub.
                ${options && options.conflict ? `<br><br><strong style="color:#e3b341;">Peringatan:</strong> ada perubahan lokal yang belum di-push. Pull bisa menimpa perubahan lokal.` : ""}
            </div>
            <p id="ghPullStatus" class="muted-text">Siap pull.</p>
            <div class="button-row">
                <button type="button" class="primary-btn" id="ghPullRun">Pull GitHub</button>
            </div>
        `;
        const statusEl = body.querySelector("#ghPullStatus");
        const runBtn = body.querySelector("#ghPullRun");
        let finished = false;
        runBtn.addEventListener("click", async () => {
            if (finished) { closeModal(); return; }
            runBtn.disabled = true; runBtn.textContent = "Mengambil...";
            statusEl.textContent = "Mengambil file dari GitHub...";
            try {
                const res = await importRepo(owner, repo, branch, project.id, function (msg) { statusEl.textContent = msg || "Mengambil..."; }, { role: "", registryKey: "" });
                const repoLink = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tree/${encodeURIComponent(res.branch || branch)}`;
                statusEl.innerHTML = `Berhasil: ${res.fileCount} file → ${esc(res.branch || branch)} <a href="${esc(repoLink)}" target="_blank" rel="noopener">Lihat repo</a>`;
                uiToast("Pull GitHub berhasil.", "success", 3000);
                finished = true;
                runBtn.disabled = false;
                runBtn.textContent = "✓ Selesai";
                try { if (window.WorkspaceSyncNotice && typeof WorkspaceSyncNotice.refresh === "function") await WorkspaceSyncNotice.refresh(true); } catch (e) {}
            } catch (error) {
                statusEl.textContent = "Gagal: " + error.message;
                uiToast("Pull GitHub gagal: " + error.message, "error", 3600);
                runBtn.disabled = false; runBtn.textContent = "Pull GitHub";
            }
        });
    }

    function attachProjectsToolbar() {
        const toolbar = document.querySelector(".module-toolbar-right");
        if (!toolbar || document.getElementById("ghImportTokenBtn")) return;
        const btn = document.createElement("button");
        btn.type = "button"; btn.className = "secondary-btn"; btn.id = "ghImportTokenBtn"; btn.textContent = "Import GitHub (Token)";
        toolbar.appendChild(btn);
        btn.addEventListener("click", () => openImportModal(null));
    }

    function attachDetailButtons(project) {
        const toolbar = document.querySelector(".module-toolbar-right");
        if (!toolbar) return;
        if (document.getElementById("ghPushBtn")) return;
        const hasRepo = !!(project && project.repoUrl);
        if (!hasRepo) return;
        const pushBtn = document.createElement("button");
        pushBtn.type = "button"; pushBtn.className = "secondary-btn"; pushBtn.id = "ghPushBtn"; pushBtn.textContent = "Push GitHub";
        const pullBtn = document.createElement("button");
        pullBtn.type = "button"; pullBtn.className = "secondary-btn"; pullBtn.id = "ghPullBtn"; pullBtn.textContent = "Pull GitHub";
        toolbar.prepend(pushBtn, pullBtn);
        pushBtn.addEventListener("click", () => openPushModal(project));
        pullBtn.addEventListener("click", () => openPullModal(project));
    }

    return { githubPing, importRepo, pushProject, attachProjectsToolbar, attachDetailButtons, openImportModal, openPushModal, openPullModal };
})();
