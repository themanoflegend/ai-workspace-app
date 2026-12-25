var WorkspaceMemory = (() => {
    const MEMORY_TYPES = [
        { value: "project-memory", label: "Project Memory" },
        { value: "conversation-memory", label: "Conversation Memory" },
        { value: "knowledge-memory", label: "Knowledge Memory" }
    ];
    let memoriesCache = [];
    let currentTypeFilter = "all";
    let currentProjectFilter = "";
    let currentSearch = "";
    let editingMemoryId = null;
    let formOpen = false;

    const isMemoryDoc = doc => doc && MEMORY_TYPES.some(t => t.value === doc.type);
    const typeLabel = v => (MEMORY_TYPES.find(t => t.value === v) || {}).label || "Memory";

    async function getAllMemories() {
        const docs = await WorkspaceDB.getAllDocuments().catch(() => []);
        memoriesCache = docs.filter(isMemoryDoc);
        return memoriesCache;
    }

    async function saveMemory(data) {
        const now = Date.now();
        const content = String(data.content || "").trim();
        const doc = {
            id: data.id || ("mem-" + now + "-" + Math.random().toString(36).slice(2, 6)),
            type: data.type || "knowledge-memory",
            title: String(data.title || "Memory").trim() || "Memory",
            projectId: data.type === "project-memory" ? String(data.projectId || "") : "",
            tags: Array.isArray(data.tags) ? data.tags : String(data.tags || "").split(",").map(t => t.trim()).filter(Boolean),
            summary: content.slice(0, 300),
            content,
            meta: { chars: content.length },
            createdAt: data.createdAt || now,
            updatedAt: now
        };
        await WorkspaceDB.saveDocument(doc);
        return doc;
    }

    async function removeMemory(id) { await WorkspaceDB.removeDocument(id); }

    function renderPageHtml() {
        return `
            <div class="welcome">
                <div class="welcome-label">MEMORY CENTER</div>
                <h1>Memory Center</h1>
                <p>Simpan fakta project, ringkasan percakapan, dan catatan pengetahuan agar dipakai lintas model AI.</p>
            </div>
            <div class="info-banner">Memory aktif otomatis disisipkan ke system prompt AI Chat.</div>
            <div class="module-toolbar">
                <div class="module-toolbar-left">
                    <input type="text" id="memorySearch" class="text-input" placeholder="Cari judul, isi, atau tag...">
                    <select id="memoryTypeFilter" class="text-input">
                        <option value="all">Semua Tipe</option>
                        ${MEMORY_TYPES.map(t => `<option value="${t.value}">${t.label}</option>`).join("")}
                    </select>
                    <select id="memoryProjectFilter" class="text-input"><option value="">Semua Project</option></select>
                </div>
                <div class="module-toolbar-right">
                    <button type="button" class="secondary-btn" id="summarizeActiveChatBtn">Ringkas Chat Aktif</button>
                    <button type="button" class="new-chat-btn" id="addMemoryBtn">+ Tambah Memory</button>
                </div>
            </div>
            <div id="memoryFormContainer"></div>
            <div id="memoryList" class="projects-list"></div>
        `;
    }

    function renderFormHtml(editing) {
        const value = editing || { type: "project-memory", title: "", projectId: activeProjectId || "", tags: [], content: "" };
        return `
            <form class="panel-form" id="memoryForm">
                <h3>${editing ? "Edit Memory" : "Tambah Memory Baru"}</h3>
                <div class="form-grid">
                    <div class="form-field">
                        <label for="memoryType">Tipe Memory *</label>
                        <select id="memoryType" class="text-input">
                            ${MEMORY_TYPES.map(t => `<option value="${t.value}" ${t.value === value.type ? "selected" : ""}>${t.label}</option>`).join("")}
                        </select>
                    </div>
                    <div class="form-field" id="memoryProjectField">
                        <label for="memoryProjectId">Project</label>
                        <select id="memoryProjectId" class="text-input">
                            <option value="">-- Tanpa Project --</option>
                            ${projectsCache.map(p => `<option value="${p.id}" ${p.id === value.projectId ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
                        </select>
                    </div>
                    <div class="form-field full">
                        <label for="memoryTitle">Judul *</label>
                        <input type="text" id="memoryTitle" class="text-input" required value="${escapeHtml(value.title || "")}">
                    </div>
                    <div class="form-field full">
                        <label for="memoryTags">Tag (koma)</label>
                        <input type="text" id="memoryTags" class="text-input" value="${escapeHtml((value.tags || []).join(", "))}">
                    </div>
                    <div class="form-field full">
                        <label for="memoryContent">Isi Memory *</label>
                        <textarea id="memoryContent" class="text-input textarea" rows="6" required>${escapeHtml(value.content || "")}</textarea>
                    </div>
                </div>
                <div class="form-actions">
                    <button type="submit" class="primary-btn">Simpan Memory</button>
                    <button type="button" class="secondary-btn" id="cancelMemoryForm">Batal</button>
                </div>
            </form>
        `;
    }

    async function setupPage() {
        await getAllMemories();
        await loadProjects();
        const searchEl = document.getElementById("memorySearch");
        const typeEl = document.getElementById("memoryTypeFilter");
        const projectEl = document.getElementById("memoryProjectFilter");
        const addBtn = document.getElementById("addMemoryBtn");
        const summarizeBtn = document.getElementById("summarizeActiveChatBtn");

        if (projectEl) {
            projectEl.innerHTML = `<option value="">Semua Project</option>` +
                projectsCache.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("");
        }
        if (searchEl) { searchEl.value = currentSearch; searchEl.addEventListener("input", () => { currentSearch = searchEl.value; renderList(); }); }
        if (typeEl) { typeEl.value = currentTypeFilter; typeEl.addEventListener("change", () => { currentTypeFilter = typeEl.value; renderList(); }); }
        if (projectEl) { projectEl.value = currentProjectFilter; projectEl.addEventListener("change", () => { currentProjectFilter = projectEl.value; renderList(); }); }
        if (addBtn) addBtn.addEventListener("click", () => { editingMemoryId = null; formOpen = true; renderForm(); });
        if (summarizeBtn) summarizeBtn.addEventListener("click", () => summarizeActiveChatToMemory());

        renderForm();
        renderList();
    }

    function renderForm() {
        const container = document.getElementById("memoryFormContainer");
        if (!container) return;
        if (!formOpen && !editingMemoryId) { container.innerHTML = ""; return; }
        const editing = editingMemoryId ? memoriesCache.find(m => m.id === editingMemoryId) : null;
        container.innerHTML = renderFormHtml(editing);
        const typeSelect = document.getElementById("memoryType");
        const projectField = document.getElementById("memoryProjectField");
        if (typeSelect && projectField) {
            const toggle = () => { projectField.style.display = typeSelect.value === "project-memory" ? "" : "none"; };
            typeSelect.addEventListener("change", toggle);
            toggle();
        }
        document.getElementById("cancelMemoryForm")?.addEventListener("click", () => { editingMemoryId = null; formOpen = false; renderForm(); });
        document.getElementById("memoryForm")?.addEventListener("submit", async e => {
            e.preventDefault();
            try {
                await saveMemory({
                    id: editingMemoryId || undefined,
                    type: document.getElementById("memoryType").value,
                    projectId: document.getElementById("memoryProjectId").value,
                    title: document.getElementById("memoryTitle").value,
                    tags: document.getElementById("memoryTags").value,
                    content: document.getElementById("memoryContent").value,
                    createdAt: editing ? editing.createdAt : undefined
                });
                editingMemoryId = null; formOpen = false;
                await setupPage();
                uiToast("Memory disimpan.", "success", 2200);
            } catch (error) { uiToast("Gagal simpan memory: " + error.message, "error", 3000); }
        });
    }

    function renderList() {
        const container = document.getElementById("memoryList");
        if (!container) return;
        const query = currentSearch.trim().toLowerCase();
        const filtered = memoriesCache.filter(m => {
            if (currentTypeFilter !== "all" && m.type !== currentTypeFilter) return false;
            if (currentProjectFilter && m.projectId !== currentProjectFilter) return false;
            if (!query) return true;
            return [m.title, m.content, (m.tags || []).join(" ")].some(v => String(v || "").toLowerCase().includes(query));
        });
        if (!filtered.length) {
            container.innerHTML = `<div class="chat-empty"><h2>Belum ada memory</h2><p>Klik "+ Tambah Memory" atau "Ringkas Chat Aktif".</p></div>`;
            return;
        }
        container.innerHTML = "";
        filtered.forEach(mem => {
            const card = document.createElement("div");
            card.className = "project-card";
            const header = document.createElement("div");
            header.className = "project-card-header";
            const titleWrap = document.createElement("div");
            const title = document.createElement("h3"); title.textContent = mem.title;
            const badge = document.createElement("span"); badge.className = "badge status-active"; badge.textContent = typeLabel(mem.type);
            titleWrap.append(title, badge); header.appendChild(titleWrap);
            const meta = document.createElement("p"); meta.className = "project-meta";
            const proj = mem.projectId ? projectsCache.find(p => p.id === mem.projectId) : null;
            const createdStr = mem.createdAt ? "Dibuat: " + formatDate(mem.createdAt) : "";
            const updatedStr = mem.updatedAt ? "Update: " + formatDate(mem.updatedAt) : "";
            meta.textContent = [proj ? "Project: " + proj.name : (mem.projectId ? "Project dihapus" : "Global"), (mem.tags || []).length ? "Tag: " + mem.tags.join(", ") : "", createdStr, updatedStr].filter(Boolean).join(" · ");
            const preview = document.createElement("p"); preview.className = "project-desc";
            preview.textContent = (mem.content || "").slice(0, 220) + ((mem.content || "").length > 220 ? "..." : "");
            const actions = document.createElement("div"); actions.className = "project-actions";
            const chatBtn = document.createElement("button"); chatBtn.type = "button"; chatBtn.className = "primary-btn"; chatBtn.textContent = "Kirim ke Chat";
            chatBtn.addEventListener("click", () => { if (typeof prefillChatPrompt === "function") prefillChatPrompt(`Gunakan Memory berikut sebagai acuan:\n\n[${typeLabel(mem.type)}] ${mem.title}\n${mem.content}`); });
            const editBtn = document.createElement("button"); editBtn.type = "button"; editBtn.className = "secondary-btn"; editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => { editingMemoryId = mem.id; formOpen = true; renderForm(); });
            const delBtn = document.createElement("button"); delBtn.type = "button"; delBtn.className = "danger-btn"; delBtn.textContent = "Hapus";
            delBtn.addEventListener("click", async () => { if (!(await uiConfirm(`Hapus memory "${mem.title}"?`, "Hapus Memory"))) return; await removeMemory(mem.id); await setupPage(); });
            actions.append(chatBtn, editBtn, delBtn);
            card.append(header, meta, preview, actions);
            container.appendChild(card);
        });
    }

    async function summarizeActiveChatToMemory() {
        try {
            let messages = Array.isArray(chatMessages) ? chatMessages : [];
            let chatTitle = "Current Chat";
            if (!messages.length) {
                const all = await WorkspaceDB.getAll().catch(() => []);
                if (all.length) { messages = all[0].messages || []; chatTitle = all[0].title || "Chat"; }
            }
            if (!messages.length) { uiToast("Belum ada percakapan untuk diringkas.", "info", 2200); return; }
            const lines = ["Ringkasan percakapan lokal:", "Judul: " + chatTitle, "Jumlah pesan: " + messages.length];
            messages.slice(-8).forEach(m => lines.push(`- [${m.role === "user" ? "USER" : "AI"}] ${String(m.content || "").replace(/\s+/g, " ").slice(0, 240)}`));
            const doc = await saveMemory({ type: "conversation-memory", title: "Ringkasan: " + chatTitle.slice(0, 50), tags: ["auto-summary", selectedModel || "AI"], content: lines.join("\n") });
            await setupPage();
            editingMemoryId = doc.id; formOpen = true; renderForm();
            uiToast("Draft ringkasan dibuat. Periksa lalu klik Simpan Memory.", "info", 3000);
        } catch (error) { uiToast("Gagal meringkas chat: " + error.message, "error", 3000); }
    }

    async function buildMemoryContext(projectId, query, maxChars = 3500) {
        const all = await getAllMemories();
        if (!all.length) return "";
        const tokens = String(query || "").toLowerCase().match(/[a-z0-9_]{3,}/g) || [];
        const tokenSet = new Set(tokens);
        const scored = all.map(mem => {
            let score = 0;
            if (projectId && mem.type === "project-memory" && mem.projectId === projectId) score += 12;
            if (mem.type === "knowledge-memory") score += 3;
            if (mem.type === "conversation-memory") score += 2;
            if (projectId && mem.type === "project-memory" && mem.projectId && mem.projectId !== projectId) score -= 4;
            const hay = (mem.title + " " + mem.content + " " + (mem.tags || []).join(" ")).toLowerCase();
            tokenSet.forEach(tok => { if (hay.includes(tok)) score += 4; });
            if (Date.now() - (mem.updatedAt || 0) < 7 * 24 * 3600 * 1000) score += 1;
            return { mem, score };
        }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
        if (!scored.length) return "";
        const parts = ["## MEMORY CONTEXT"];
        let used = 0;
        for (const item of scored) {
            const block = `### [${typeLabel(item.mem.type)}] ${item.mem.title}\n${item.mem.content}`;
            if (used + block.length > maxChars && parts.length > 1) break;
            parts.push(block); used += block.length;
        }
        return parts.join("\n\n");
    }

    return { getAllMemories, saveMemory, removeMemory, renderPageHtml, setupPage, summarizeActiveChatToMemory, buildMemoryContext, typeLabel };
})();
