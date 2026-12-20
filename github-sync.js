var WorkspaceGithubSync = (() => {
    const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

    async function postBackend(payload) {
        if (window.WorkspaceSync && typeof WorkspaceSync.postBackend === "function") return WorkspaceSync.postBackend(payload);
        const url = (await WorkspaceDB.getSetting("backendUrl", "")).trim();
        if (!url) throw new Error("Backend URL belum diatur di Settings.");
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) });
        const text = await res.text(); let data;
        try { data = JSON.parse(text); } catch (e) { throw new Error("Respons backend bukan JSON."); }
        if (!res.ok || !data.ok) throw new Error(data.error || "Backend error");
        return data;
    }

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

    async function githubPing() { return postBackend({ action: "githubPing" }); }

    async function importRepo(owner, repo, branch, existingProjectId = null, onProgress = () => {}) {
        onProgress("Mengambil file dari GitHub via backend...");
        const data = await postBackend({ action: "githubImportRepo", owner, repo, branch: branch || "" });
        if (!Array.isArray(data.files)) throw new Error("Respons tidak berisi daftar file.");
        const projectData = data.project || { name: repo, description: "", stack: "", repoUrl: `https://github.com/${owner}/${repo}`, status: "active", context: `Diimpor dari GitHub ${owner}/${repo}` };
        const res = await WorkspaceProjectIO.importProjectBundle({
            project: projectData,
            files: data.files
        }, existingProjectId, "github");
        const targetId = existingProjectId || res.projectId;
        const p = await WorkspaceDB.getProject(targetId);
        if (p) {
            if (!p.repoUrl) p.repoUrl = projectData.repoUrl;
            p.githubBranch = data.branch || branch || p.githubBranch || "main";
            p.updatedAt = Date.now();
            await WorkspaceDB.saveProject(p);
        }
        return { ...res, fileCount: data.files.length, branch: data.branch || branch || "main" };
    }

    async function pushProject(projectId, branch, message, repoInput = "") {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const parsed = parseRepoInput(repoInput || project.repoUrl || "");
        if (!parsed) throw new Error("Repo GitHub belum valid. Isi owner/repo atau URL GitHub.");
        const allFiles = await WorkspaceDB.getFilesByProject(projectId);
        const files = allFiles.filter(f => effectiveSource(f, project) === "github");
        if (!files.length) {
            throw new Error('Tidak ada file bertanda "github" untuk di-push. Buka file → Edit → pilih Sumber = GitHub, atau Pull/Import dulu.');
        }
        const data = await postBackend({
            action: "githubPushFiles", owner: parsed.owner, repo: parsed.repo,
            branch: branch || project.githubBranch || parsed.branch || "main",
            message: message || "Update from AI Workspace",
            files: files.map(f => ({ path: f.path, content: f.content || "" }))
        });
        for (const f of files) {
            if (!f.source) {
                f.source = "github";
                f.updatedAt = Date.now();
                await WorkspaceDB.saveFile(f).catch(() => {});
            }
        }
        project.repoUrl = `https://github.com/${parsed.owner}/${parsed.repo}`;
        project.githubBranch = data.branch || branch || "main";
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
        el.classList.remove("open");
        setTimeout(() => el.remove(), 180);
    }

    function openImportModal(existingProjectId = null) {
        const modal = ensureModal();
        modal.querySelector("#ghModalTitle").textContent = existingProjectId ? "Pull / Import GitHub ke Project Ini" : "Import Repo GitHub (Publik / Private)";
        const body = modal.querySelector("#ghModalBody");
        body.innerHTML = `
            <div class="form-field">
                <label for="ghImportRepo">Repo (owner/repo atau URL GitHub) *</label>
                <input type="text" id="ghImportRepo" class="text-input" placeholder="contoh: user/repo atau https://github.com/user/repo">
            </div>
            <div class="form-field">
                <label for="ghImportBranch">Branch (opsional; kosong = default repo)</label>
                <input type="text" id="ghImportBranch" class="text-input" placeholder="main">
            </div>
            <p id="ghImportStatus" class="muted-text">Mengambil maks 120 file teks < 150KB. Butuh GITHUB_TOKEN untuk repo private.</p>
            <div class="button-row"><button type="button" class="primary-btn" id="ghImportRun">Import</button></div>
        `;
        const statusEl = body.querySelector("#ghImportStatus");
        const runBtn = body.querySelector("#ghImportRun");
        runBtn.addEventListener("click", async () => {
            const parsed = parseRepoInput(body.querySelector("#ghImportRepo").value.trim());
            const branchVal = body.querySelector("#ghImportBranch").value.trim();
            if (!parsed) { uiToast("Format repo tidak valid.", "error", 2400); return; }
            runBtn.disabled = true; runBtn.textContent = "Mengambil...";
            try {
                const res = await importRepo(parsed.owner, parsed.repo, branchVal || parsed.branch, existingProjectId, msg => { statusEl.textContent = msg; });
                uiToast(`Import GitHub selesai: ${res.fileCount} file (branch ${res.branch}).`, "success", 3000);
                closeModal();
                if (existingProjectId) { activeDetailProjectId = existingProjectId; await openPage("projects", { keepDetail: true }); }
                else await openPage("projects");
            } catch (error) {
                statusEl.textContent = "Gagal: " + error.message;
                uiToast("Import GitHub gagal: " + error.message, "error", 3600);
                runBtn.disabled = false; runBtn.textContent = "Import";
            }
        });
    }

    function openPushModal(project) {
        const modal = ensureModal();
        modal.querySelector("#ghModalTitle").textContent = "Push Project ke GitHub";
        const parsed = parseRepoInput(project.repoUrl || "");
        const body = modal.querySelector("#ghModalBody");
        body.innerHTML = `
            <div class="form-field">
                <label for="ghPushRepo">Repo (owner/repo atau URL) *</label>
                <input type="text" id="ghPushRepo" class="text-input" value="${esc(parsed ? `${parsed.owner}/${parsed.repo}` : (project.repoUrl || ""))}" placeholder="user/repo">
            </div>
            <div class="form-field">
                <label for="ghPushBranch">Branch *</label>
                <input type="text" id="ghPushBranch" class="text-input" value="${esc(project.githubBranch || (parsed && parsed.branch) || "main")}">
            </div>
            <div class="form-field">
                <label for="ghPushMessage">Pesan Commit</label>
                <input type="text" id="ghPushMessage" class="text-input" value="Update from AI Workspace - ${esc(new Date().toLocaleString())}">
            </div>
            <p class="muted-text">Push membuat commit di branch tersebut. File dengan path sama ditimpa; file lain di repo tetap aman.</p>
            <p id="ghPushStatus" class="muted-text">Siap push.</p>
            <div class="button-row"><button type="button" class="primary-btn" id="ghPushRun">Push ke GitHub</button></div>
        `;
        const statusEl = body.querySelector("#ghPushStatus");
        const runBtn = body.querySelector("#ghPushRun");
        runBtn.addEventListener("click", async () => {
            const repoInput = body.querySelector("#ghPushRepo").value.trim();
            const branch = body.querySelector("#ghPushBranch").value.trim() || "main";
            const message = body.querySelector("#ghPushMessage").value.trim();
            if (!parseRepoInput(repoInput)) { uiToast("Repo tidak valid.", "error", 2400); return; }
            runBtn.disabled = true; runBtn.textContent = "Push...";
            statusEl.textContent = "Membuat commit di GitHub...";
            try {
                const res = await pushProject(project.id, branch, message, repoInput);
                statusEl.innerHTML = `Berhasil: ${res.fileCount} file → ${esc(res.branch)} (${esc(res.commitSha.slice(0, 7))}) <a href="${esc(res.commitUrl)}" target="_blank" rel="noopener">Lihat commit</a>`;
                uiToast("Push GitHub berhasil.", "success", 2800);
                runBtn.textContent = "Selesai";
            } catch (error) {
                statusEl.textContent = "Gagal: " + error.message;
                uiToast("Push GitHub gagal: " + error.message, "error", 3600);
                runBtn.disabled = false; runBtn.textContent = "Push ke GitHub";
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
        if (!toolbar || document.getElementById("ghPushBtn")) return;
        const pushBtn = document.createElement("button"); pushBtn.type = "button"; pushBtn.className = "secondary-btn"; pushBtn.id = "ghPushBtn"; pushBtn.textContent = "Push GitHub";
        const pullBtn = document.createElement("button"); pullBtn.type = "button"; pullBtn.className = "secondary-btn"; pullBtn.id = "ghPullBtn"; pullBtn.textContent = "Pull GitHub";
        toolbar.prepend(pushBtn, pullBtn);
        pushBtn.addEventListener("click", () => openPushModal(project));
        pullBtn.addEventListener("click", () => openImportModal(project.id));
    }

    return { githubPing, importRepo, pushProject, attachProjectsToolbar, attachDetailButtons };
})();
