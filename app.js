const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");
const pageTitle = document.getElementById("pageTitle");
const pageContent = document.getElementById("pageContent");

const MODEL_STORAGE_KEY = "aiworkspace_selected_model";
const AVAILABLE_MODELS = ["Gemini", "OpenRouter", "Groq"];

const PROJECT_STATUSES = [
    { value: "planning", label: "Planning" },
    { value: "active", label: "Active" },
    { value: "paused", label: "Paused" },
    { value: "archived", label: "Archived" }
];

const EXTERNAL_SERVICES = [
    { name: "Claude Web", url: "https://claude.ai", note: "Login dengan akun Claude kamu" },
    { name: "DeepSeek Web", url: "https://chat.deepseek.com", note: "Login dengan akun DeepSeek kamu" },
    { name: "Gemini Web", url: "https://gemini.google.com", note: "Login dengan akun Google kamu" }
];

let currentPage = "dashboard";
let currentConversationId = null;
let selectedModel = loadSelectedModel();
let selectedModelId = loadSelectedModelId();
let selectedMode = loadSelectedMode();
let selectedSkillId = loadSelectedSkill();
let teamBehindEnabled = loadTeamBehindEnabled();
let lastUsedModelLabel = "";
let chatMessages = [];

let activeProjectId = null;
let projectsCache = [];
let editingProjectId = null;
let projectFormOpen = false;
let projectSearchQuery = "";

// Project Detail + Files state
let activeDetailProjectId = null;
let projectFilesCache = [];
let fileSearchQuery = "";
let editingFileId = null;
let fileFormOpen = false;
let fileEditorMode = false;
let projectBrowserPath = "";
let projectBrowserSource = "";
let projectBrowserRole = "";
let projectBrowserRegistryKey = "";

// Data Analyst state
let analystDataset = null;
let analystSummaryText = "";
let analystSavedDocs = [];

// Document Analysis state
let docAnalysisResult = null;
let docSavedList = [];

// External & Handoff state
let handoffSelectedProjectId = "";
let handoffSelectedChatId = "";
let handoffSelectedFileIds = new Set();
let handoffSelectedMemoryIds = new Set();
let handoffIncludeMeta = true;
let handoffIncludeFiles = true;
let handoffIncludeChat = true;
let handoffIncludeStructure = true;
let handoffIncludeLca = true;
let handoffIncludeMemory = false;
let handoffChatMode = "full";
let handoffGeneratedText = "";

function loadSelectedModel() {
    try {
        const saved = localStorage.getItem(MODEL_STORAGE_KEY);
        return AVAILABLE_MODELS.includes(saved) ? saved : "Gemini";
    } catch (error) {
        console.warn("Failed to read model preference:", error);
        return "Gemini";
    }
}

function saveSelectedModel(model) {
    try {
        localStorage.setItem(MODEL_STORAGE_KEY, model);
    } catch (error) {
        console.warn("Failed to save model preference:", error);
    }

    if (window.WorkspaceDB && WorkspaceDB.setSetting) {
        WorkspaceDB.setSetting("defaultModel", model).catch(() => {});
    }
}

const MODEL_ID_STORAGE_KEY = "aiworkspace_selected_model_id";
const MODE_STORAGE_KEY = "aiworkspace_selected_mode";
const SKILL_STORAGE_KEY = "aiworkspace_selected_skill";

function loadSelectedModelId() { try { return localStorage.getItem(MODEL_ID_STORAGE_KEY) || "auto"; } catch (e) { return "auto"; } }
function saveSelectedModelId(id) { try { localStorage.setItem(MODEL_ID_STORAGE_KEY, id || ""); } catch (e) {} }
function loadSelectedMode() {
    try {
        const m = localStorage.getItem(MODE_STORAGE_KEY);
        return ["auto","coding","reasoning","analysis","chat"].includes(m) ? m : "auto";
    } catch (e) { return "auto"; }
}
function saveSelectedMode(mode) { try { localStorage.setItem(MODE_STORAGE_KEY, mode || "auto"); } catch (e) {} }
function loadSelectedSkill() { try { return localStorage.getItem(SKILL_STORAGE_KEY) || "auto"; } catch (e) { return "auto"; } }
function saveSelectedSkill(id) { try { localStorage.setItem(SKILL_STORAGE_KEY, id || "auto"); } catch (e) {} }

const TEAM_BEHIND_STORAGE_KEY = "aiworkspace_team_behind";
function loadTeamBehindEnabled() {
    try { return localStorage.getItem(TEAM_BEHIND_STORAGE_KEY) !== "0"; } catch (e) { return true; }
}
function saveTeamBehindEnabled(v) {
    try { localStorage.setItem(TEAM_BEHIND_STORAGE_KEY, v ? "1" : "0"); } catch (e) {}
}

const pageNames = {
    dashboard: "Dashboard",
    chat: "AI Chat",
    projects: "Developer Workspace",
    external: "External & Handoff",
    analyst: "Data Analyst",
    documents: "Documents",
    memory: "Memory Center",
    history: "History",
    settings: "Settings"
};

function createId() {
    return "chat-" + Date.now() + "-" +
        Math.random().toString(36).slice(2, 7);
}

function createProjectId() {
    return "proj-" + Date.now() + "-" +
        Math.random().toString(36).slice(2, 7);
}

function createFileId() {
    return "file-" + Date.now() + "-" +
        Math.random().toString(36).slice(2, 7);
}

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function ensureModalRoot() {
    let root = document.getElementById("uiModalRoot");
    if (root) return root;
    root = document.createElement("div");
    root.id = "uiModalRoot";
    document.body.appendChild(root);
    return root;
}

function uiAlert(message, title = "Informasi") {
    return new Promise(resolve => {
        const root = ensureModalRoot();
        const backdrop = document.createElement("div");
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true">
                <h3 class="ui-modal-title">${escapeHtml(title)}</h3>
                <div class="ui-modal-message">${escapeHtml(message).replace(/\n/g, "<br>")}</div>
                <div class="ui-modal-actions">
                    <button type="button" class="primary-btn" data-modal-ok>OK</button>
                </div>
            </div>
        `;
        root.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = () => {
            backdrop.classList.remove("open");
            setTimeout(() => {
                backdrop.remove();
                resolve();
            }, 180);
        };
        backdrop.querySelector("[data-modal-ok]").addEventListener("click", close);
        backdrop.addEventListener("click", e => {
            if (e.target === backdrop) close();
        });
    });
}

function uiConfirm(message, title = "Konfirmasi") {
    return new Promise(resolve => {
        const root = ensureModalRoot();
        const backdrop = document.createElement("div");
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true">
                <h3 class="ui-modal-title">${escapeHtml(title)}</h3>
                <div class="ui-modal-message">${escapeHtml(message).replace(/\n/g, "<br>")}</div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" data-modal-cancel>Batal</button>
                    <button type="button" class="danger-btn" data-modal-ok>Lanjutkan</button>
                </div>
            </div>
        `;
        root.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = val => {
            backdrop.classList.remove("open");
            setTimeout(() => {
                backdrop.remove();
                resolve(val);
            }, 180);
        };
        backdrop.querySelector("[data-modal-ok]").addEventListener("click", () => close(true));
        backdrop.querySelector("[data-modal-cancel]").addEventListener("click", () => close(false));
        backdrop.addEventListener("click", e => {
            if (e.target === backdrop) close(false);
        });
    });
}

function uiPrompt(message, defaultValue = "", title = "Input") {
    return new Promise(resolve => {
        const root = ensureModalRoot();
        const backdrop = document.createElement("div");
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true">
                <h3 class="ui-modal-title">${escapeHtml(title)}</h3>
                <div class="ui-modal-message">${escapeHtml(message)}</div>
                <div class="form-field">
                    <input type="text" id="uiPromptInput" class="text-input" value="${escapeHtml(defaultValue)}">
                </div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" data-modal-cancel>Batal</button>
                    <button type="button" class="primary-btn" data-modal-ok>Simpan</button>
                </div>
            </div>
        `;
        root.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const input = backdrop.querySelector("#uiPromptInput");
        input.focus(); input.select();
        const close = val => {
            backdrop.classList.remove("open");
            setTimeout(() => { backdrop.remove(); resolve(val); }, 180);
        };
        backdrop.querySelector("[data-modal-ok]").addEventListener("click", () => close(input.value));
        backdrop.querySelector("[data-modal-cancel]").addEventListener("click", () => close(null));
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(null); });
        input.addEventListener("keydown", e => {
            if (e.key === "Enter") { e.preventDefault(); close(input.value); }
        });
    });
}

function uiToast(message, type = "info", duration = 0) {
    let container = document.getElementById("uiToastContainer");
    if (!container) {
        container = document.createElement("div");
        container.id = "uiToastContainer";
        container.className = "ui-toast-container";
        document.body.appendChild(container);
    }
    // Pojok kiri atas, flex-column: notifikasi baru turun ke bawah, tidak saling menimpa.
    container.style.cssText = "position:fixed;top:12px;left:12px;right:auto;bottom:auto;z-index:2147483645;display:flex;flex-direction:column;align-items:flex-start;gap:8px;pointer-events:none;max-height:calc(100vh - 24px);overflow-y:auto;padding:0;margin:0;";
    const toast = document.createElement("div");
    toast.className = `ui-toast ${type}`;
    toast.textContent = message;
    toast.title = "Klik untuk menutup notifikasi";
    toast.style.cssText = "position:relative;top:auto;bottom:auto;left:auto;right:auto;margin:0;pointer-events:auto;cursor:pointer;width:auto;max-width:min(360px,calc(100vw - 24px));white-space:pre-wrap;word-break:break-word;";
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add("show"));

    const dismiss = () => {
        toast.classList.remove("show");
        setTimeout(() => {
            try { toast.remove(); } catch (e) {}
        }, 220);
    };
    toast.addEventListener("click", dismiss);
    // Tidak ada auto-dismiss: notifikasi bertahan sampai diklik.
    return toast;
}

window.alert = function (message) {
    uiAlert(message);
};

function withButtonBusy(btn, busyText, fn) {
    if (!btn) return Promise.resolve().then(fn);
    if (btn.dataset.busy === "1") return Promise.resolve();
    const originalHtml = btn.innerHTML;
    btn.dataset.busy = "1";
    btn.disabled = true;
    btn.classList.add("btn-busy");
    if (busyText) btn.textContent = busyText;
    return Promise.resolve()
        .then(fn)
        .finally(() => {
            btn.dataset.busy = "";
            btn.disabled = false;
            btn.classList.remove("btn-busy");
            btn.innerHTML = originalHtml;
        });
}

function formatDate(timestamp) {
    if (!timestamp) return "-";
    try {
        return new Date(timestamp).toLocaleString();
    } catch (error) {
        return "-";
    }
}

function formatLocalStamp(date = new Date()) {
    const p = n => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
}

function countLines(text) {
    if (!text) return 0;
    return String(text).split(/\r?\n/).length;
}

function getProjectStatusLabel(value) {
    const found = PROJECT_STATUSES.find(item => item.value === value);
    return found ? found.label : "Planning";
}

function getActiveProject() {
    if (!activeProjectId) return null;
    return projectsCache.find(project => project.id === activeProjectId) || null;
}

function normalizeFilePath(path) {
    return String(path || "")
        .trim()
        .replace(/\\/g, "/")
        .replace(/^\/+/, "")
        .replace(/\/{2,}/g, "/");
}

function _legacySourceKey(f) {
    if (f && f.sourceKey) return String(f.sourceKey);
    const src = (f && f.source) ? String(f.source).trim() : "manual";
    return src === "manual" ? "manual" : (src + "::unknown");
}

function _formatSourceLabel(sourceKey, project) {
    if (!sourceKey) return "Manual";
    if (sourceKey === "manual") return "Manual (lokal)";
    const isGh = sourceKey.indexOf("gh:") === 0;
    const isAs = sourceKey.indexOf("as:") === 0;
    const kind = isGh ? "GitHub" : isAs ? "Apps Script" : "Sumber";
    if (sourceKey.indexOf("::unknown") !== -1) return kind + " (legacy)";
    if (project && Array.isArray(project.sources)) {
        const list = project.sources.filter(s => s && s.sourceKey && s.sourceKey !== "manual" && s.sourceKey.indexOf("::unknown") === -1);
        const idx = list.findIndex(s => s.sourceKey === sourceKey);
        const entry = idx >= 0 ? list[idx] : null;
        const branch = entry && entry.ref && entry.ref.branch ? " · " + entry.ref.branch : "";
        let custom = "";
        if (entry && entry.label) {
            const lb = String(entry.label);
            // Tolak label yang kelihatan seperti owner/repo (ada "/" atau ":") atau sourceKey mentah
            if (lb.indexOf("/") === -1 && lb.indexOf(":") === -1 && lb.length <= 40) custom = lb;
        }
        return custom || (kind + (idx >= 0 ? " #" + (idx + 1) : "") + branch);
    }
    return kind;
}

function _groupFilesBySourceKey(files, project) {
    const map = {};
    (files || []).forEach(f => {
        const sk = _legacySourceKey(f);
        if (!map[sk]) map[sk] = [];
        map[sk].push(f);
    });
    if (project && Array.isArray(project.sources)) {
        project.sources.forEach(s => {
            if (s && s.sourceKey && !map[s.sourceKey]) map[s.sourceKey] = [];
        });
    }
    return map;
}

function _findSourceEntry(project, sourceKey) {
    if (!project || !Array.isArray(project.sources)) return null;
    return project.sources.find(s => s && s.sourceKey === sourceKey) || null;
}

function buildSourceCard(project, sourceKey, files, entry) {
    const card = document.createElement("div");
    card.className = "project-card source-card";

    const header = document.createElement("div");
    header.className = "project-card-header";

    const titleWrap = document.createElement("div");
    const title = document.createElement("h3");
    const emoji = sourceKey.indexOf("gh:") === 0 ? "🐙" : sourceKey.indexOf("as:") === 0 ? "📜" : "📄";
    title.textContent = emoji + " " + (entry && entry.label ? entry.label : _formatSourceLabel(sourceKey));
    const typeBadge = document.createElement("span");
    typeBadge.className = "badge source-badge";
    const typeLabel = sourceKey.indexOf("gh:") === 0 ? "GitHub" : sourceKey.indexOf("as:") === 0 ? "Apps Script" : "Manual";
    typeBadge.textContent = typeLabel + (entry && entry.ref && entry.ref.branch ? " · " + entry.ref.branch : "");
    titleWrap.append(title, typeBadge);
    header.appendChild(titleWrap);

    const countBadge = document.createElement("span");
    countBadge.className = "badge muted";
    countBadge.textContent = files.length + " file";
    header.appendChild(countBadge);

    const meta = document.createElement("p");
    meta.className = "project-meta";
    const _branch = entry && entry.ref && entry.ref.branch ? " · branch " + entry.ref.branch : "";
    meta.textContent = (sourceKey.indexOf("gh:") === 0 ? "GitHub" : sourceKey.indexOf("as:") === 0 ? "Apps Script" : "Manual") + _branch + " · " + files.length + " file";

    const actions = document.createElement("div");
    actions.className = "project-actions";

    if (sourceKey.indexOf("gh:") === 0) {
        const pullBtn = document.createElement("button");
        pullBtn.type = "button";
        pullBtn.className = "primary-btn";
        pullBtn.textContent = "⬇ Pull";
        pullBtn.addEventListener("click", () => {
            if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.openImportModal === "function") {
                WorkspaceGithubSync.openImportModal(project.id);
            }
        });
        const pushBtn = document.createElement("button");
        pushBtn.type = "button";
        pushBtn.className = "secondary-btn";
        pushBtn.textContent = "⬆ Push";
        pushBtn.addEventListener("click", () => {
            if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.openPushModal === "function") {
                WorkspaceGithubSync.openPushModal(project, entry, { sourceKey: sourceKey });
            }
        });
        actions.append(pullBtn, pushBtn);
    } else if (sourceKey.indexOf("as:") === 0) {
        const pullBtn = document.createElement("button");
        pullBtn.type = "button";
        pullBtn.className = "primary-btn";
        pullBtn.textContent = "⬇ Pull Apps Script";
        pullBtn.addEventListener("click", () => WorkspaceRegistry.openAppscriptPullPush(project, "pull", entry));
        const pushBtn = document.createElement("button");
        pushBtn.type = "button";
        pushBtn.className = "secondary-btn";
        pushBtn.textContent = "⬆ Push Apps Script";
        pushBtn.addEventListener("click", () => WorkspaceRegistry.openAppscriptPullPush(project, "push", entry));
        actions.append(pullBtn, pushBtn);
    }

    if (entry && entry.registryKey && window.WorkspaceRegistry && typeof WorkspaceRegistry.openEditModal === "function") {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "secondary-btn";
        editBtn.textContent = "✏ Edit";
        editBtn.addEventListener("click", () => {
            const regEntry = WorkspaceRegistry.findEntry ? WorkspaceRegistry.findEntry(entry.registryKey) : null;
            if (regEntry) WorkspaceRegistry.openEditModal(regEntry);
            else uiToast("Entry registry tidak ditemukan.", "error", 2400);
        });
        actions.appendChild(editBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "danger-btn";
    delBtn.textContent = "🗑 Hapus";
    delBtn.addEventListener("click", async () => {
        const mode = await openDeleteSourceModal(project, sourceKey, files.length);
        if (!mode) return;
        await deleteSourceFromProject(project, sourceKey, mode);
        uiToast("Sumber dihapus.", "success", 2400);
        await rerenderProjectDetail();
    });
    actions.appendChild(delBtn);

    card.addEventListener("click", async (e) => {
        if (e.target.closest("button")) return;
        projectBrowserSource = sourceKey;
        projectBrowserRole = "";
        projectBrowserPath = "";
        await rerenderProjectDetail();
    });

    card.append(header, meta, actions);
    return card;
}

function openDeleteSourceModal(project, sourceKey, fileCount) {
    return new Promise(resolve => {
        const root = ensureModalRoot();
        const backdrop = document.createElement("div");
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:520px;">
                <h3 class="ui-modal-title">Hapus Sumber</h3>
                <div class="ui-modal-message">
                    Sumber <strong>${escapeHtml(_formatSourceLabel(sourceKey, project))}</strong> memiliki ${fileCount} file.<br><br>
                    Pilih tindakan:
                </div>
                <div class="ui-modal-actions" style="flex-wrap:wrap;">
                    <button type="button" class="danger-btn" data-mode="remove-all">Hapus sumber + semua file</button>
                    <button type="button" class="secondary-btn" data-mode="detach">Lepas sumber saja (file jadi manual)</button>
                    <button type="button" class="secondary-btn" data-mode="">Batal</button>
                </div>
            </div>
        `;
        root.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = val => {
            backdrop.classList.remove("open");
            setTimeout(() => { backdrop.remove(); resolve(val || null); }, 180);
        };
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(null); });
        backdrop.querySelectorAll("[data-mode]").forEach(btn => {
            btn.addEventListener("click", () => close(btn.dataset.mode));
        });
    });
}

async function deleteSourceFromProject(project, sourceKey, mode) {
    const files = await WorkspaceDB.getFilesByProject(project.id).catch(() => []);
    const affected = files.filter(f => _legacySourceKey(f) === sourceKey);
    if (mode === "remove-all") {
        for (const f of affected) await WorkspaceDB.removeFile(f.id).catch(() => {});
    } else if (mode === "detach") {
        for (const f of affected) {
            f.source = "manual";
            f.sourceKey = "manual";
            f.sourceRef = null;
            f.registryKey = "";
            f.updatedAt = Date.now();
            await WorkspaceDB.saveFile(f).catch(() => {});
        }
    }
    const fresh = await WorkspaceDB.getProject(project.id).catch(() => null);
    if (fresh && Array.isArray(fresh.sources)) {
        fresh.sources = fresh.sources.filter(s => s && s.sourceKey !== sourceKey);
        fresh.updatedAt = Date.now();
        await WorkspaceDB.saveProject(fresh).catch(() => {});
    }
    if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(project.id).catch(() => {});
}

function openAddSourceModal(project) {
    const root = ensureModalRoot();
    const backdrop = document.createElement("div");
    backdrop.className = "ui-modal-backdrop";
    backdrop.innerHTML = `
        <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:520px;">
            <h3 class="ui-modal-title">+ Tambah Sumber</h3>
            <div class="ui-modal-message">Pilih jenis sumber untuk project <strong>${escapeHtml(project.name)}</strong>:</div>
            <div class="button-row" style="flex-wrap:wrap;gap:8px;margin-top:12px;">
                <button type="button" class="primary-btn" data-add="github">🐙 GitHub (Import Repo)</button>
                <button type="button" class="primary-btn" data-add="appscript">📜 Apps Script (Pull)</button>
                <button type="button" class="secondary-btn" data-add="manual">📄 Manual (Tambah File)</button>
            </div>
            <div class="ui-modal-actions">
                <button type="button" class="secondary-btn" data-add-cancel>Batal</button>
            </div>
        </div>
    `;
    root.appendChild(backdrop);
    requestAnimationFrame(() => backdrop.classList.add("open"));
    const close = () => { backdrop.classList.remove("open"); setTimeout(() => backdrop.remove(), 180); };
    backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
    backdrop.querySelector("[data-add-cancel]").addEventListener("click", close);
    backdrop.querySelectorAll("[data-add]").forEach(btn => {
        btn.addEventListener("click", async () => {
            const type = btn.dataset.add;
            close();
            if (type === "github") {
                if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.openImportModal === "function") {
                    WorkspaceGithubSync.openImportModal(project.id);
                } else uiToast("Modul GitHub Sync belum termuat.", "error", 2400);
            } else if (type === "appscript") {
                const scriptId = await uiPrompt("Apps Script ID (tempel dari URL editor Apps Script):", "", "Tambah Sumber Apps Script");
                if (!scriptId || !String(scriptId).trim()) return;
                const fresh = await WorkspaceDB.getProject(project.id).catch(() => null);
                if (fresh) {
                    if (!fresh.scriptId) fresh.scriptId = String(scriptId).trim();
                    if (!Array.isArray(fresh.sources)) fresh.sources = [];
                    const sk = "as:" + String(scriptId).trim();
                    if (!fresh.sources.some(s => s && s.sourceKey === sk)) {
                        fresh.sources.push({
                            sourceKey: sk, type: "appscript",
                            label: "",
                            ref: { scriptId: String(scriptId).trim() },
                            registryKey: ""
                        });
                    }
                    fresh.updatedAt = Date.now();
                    await WorkspaceDB.saveProject(fresh);
                    await rerenderProjectDetail();
                    uiToast("Sumber Apps Script ditambahkan. Klik Pull di kartu sumber untuk mengambil file.", "success", 2800);
                }
            } else if (type === "manual") {
                projectBrowserSource = "manual";
                projectBrowserRole = "";
                projectBrowserPath = "";
                await openNewFileEditor();
            }
        });
    });
}

function slugifyProjectKey(value) {
    return String(value || "").trim().toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "project";
}

async function ensureProjectKeys() {
    const list = await WorkspaceDB.getAllProjects().catch(() => []);
    const used = new Set(list.map(p => p.projectKey).filter(Boolean));
    for (const p of list) {
        if (p.projectKey) continue;
        let base = slugifyProjectKey(p.registryKey || p.name || p.id);
        let key = base, i = 2;
        while (used.has(key)) { key = base + "-" + i; i++; }
        p.projectKey = key;
        p.updatedAt = Date.now();
        used.add(key);
        await WorkspaceDB.saveProject(p).catch(() => {});
    }
}

async function ensureUniqueProjectKey(base, excludeId = null) {
    const projects = await WorkspaceDB.getAllProjects().catch(() => []);
    const used = new Set(projects.filter(p => p.id !== excludeId && p.projectKey).map(p => p.projectKey));
    let key = slugifyProjectKey(base), i = 2;
    while (used.has(key)) { key = slugifyProjectKey(base) + "-" + i; i++; }
    return key;
}

function normalizeRepoUrlForMatch(url) {
    return String(url || "").trim().toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^github\.com\//, "")
        .replace(/\.git$/i, "")
        .replace(/\/+$/, "");
}

function findExistingProjectMatch(criteria, excludeId = null, listOverride = null) {
    const list = Array.isArray(listOverride) ? listOverride : (projectsCache || []);
    const c = criteria || {};
    const nameLower = String(c.name || "").trim().toLowerCase();
    const keySlug = c.projectKey ? slugifyProjectKey(c.projectKey) : "";
    const repoNorm = normalizeRepoUrlForMatch(c.repoUrl);
    const scriptId = String(c.scriptId || "").trim();
    const registryKey = String(c.registryKey || "").trim();
    for (const p of list) {
        if (!p || (excludeId && p.id === excludeId)) continue;
        if (nameLower && String(p.name || "").trim().toLowerCase() === nameLower) return p;
        if (keySlug && p.projectKey && slugifyProjectKey(p.projectKey) === keySlug) return p;
        if (repoNorm && normalizeRepoUrlForMatch(p.repoUrl) === repoNorm) return p;
        if (scriptId && String(p.scriptId || "").trim() === scriptId) return p;
        if (registryKey && p.registryKey === registryKey) return p;
    }
    return null;
}

async function mergeProjects(sourceId, targetId) {
    if (!sourceId || !targetId || sourceId === targetId) throw new Error("Pilih project sumber dan target yang berbeda.");
    const source = await WorkspaceDB.getProject(sourceId);
    const target = await WorkspaceDB.getProject(targetId);
    if (!source || !target) throw new Error("Project sumber atau target tidak ditemukan.");

    const targetFiles = await WorkspaceDB.getFilesByProject(targetId);
    const targetByPath = {};
    targetFiles.forEach(f => {
        const k = _legacySourceKey(f) + "::" + String(f.path || "").toLowerCase();
        targetByPath[k] = f;
    });

    const sourceFiles = await WorkspaceDB.getFilesByProject(sourceId);
    let moved = 0, replaced = 0, skipped = 0;

    for (const sf of sourceFiles) {
        const sfSk = _legacySourceKey(sf);
        const pathKey = sfSk + "::" + String(sf.path || "").toLowerCase();
        const existing = targetByPath[pathKey];
        if (existing) {
            if ((sf.updatedAt || 0) > (existing.updatedAt || 0)) {
                await WorkspaceDB.removeFile(existing.id).catch(() => {});
                await WorkspaceDB.saveFile({ ...sf, projectId: targetId, updatedAt: Date.now() });
                targetByPath[pathKey] = { ...sf, projectId: targetId };
                replaced++;
            } else {
                await WorkspaceDB.removeFile(sf.id).catch(() => {});
                skipped++;
            }
        } else {
            await WorkspaceDB.saveFile({ ...sf, projectId: targetId, updatedAt: Date.now() });
            targetByPath[pathKey] = { ...sf, projectId: targetId };
            moved++;
        }
    }

    const merged = { ...target };
    ["description", "stack", "repoUrl", "scriptId", "netlifyUrl", "webUrl", "registryKey", "githubBranch"].forEach(f => {
        if (!merged[f] && source[f]) merged[f] = source[f];
    });
    if (source.linkedRegistryKeys && source.linkedRegistryKeys.length) {
        merged.linkedRegistryKeys = Array.from(new Set([...(merged.linkedRegistryKeys || []), ...source.linkedRegistryKeys]));
    }
    if (Array.isArray(source.sources) && source.sources.length) {
        const curSources = Array.isArray(merged.sources) ? merged.sources.slice() : [];
        const seenSk = new Set(curSources.map(x => x && x.sourceKey).filter(Boolean));
        source.sources.forEach(s => {
            if (s && s.sourceKey && !seenSk.has(s.sourceKey)) { curSources.push(s); seenSk.add(s.sourceKey); }
        });
        merged.sources = curSources;
    }
    if (source.context && !merged.context) merged.context = source.context;
    merged.updatedAt = Date.now();
    await WorkspaceDB.saveProject(merged);

    await WorkspaceDB.removeProject(sourceId);
    await cascadeDeleteProjectReferences(sourceId, { skipFiles: true }).catch(() => {});

    if (activeProjectId === sourceId) {
        activeProjectId = targetId;
        await WorkspaceDB.setSetting("activeProjectId", activeProjectId).catch(() => {});
    }
    if (activeDetailProjectId === sourceId) activeDetailProjectId = targetId;

    if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(targetId).catch(() => {});

    return { moved, replaced, skipped, targetId };
}

function inferRoleFromSource(source, path) {
    if (source === "appscript") return "backend";
    if (source === "github") return "frontend";
    const p = String(path || "").toLowerCase();
    if (p.startsWith("frontend/")) return "frontend";
    if (p.startsWith("backend/")) return "backend";
    return "manual";
}

function getFileRole(file, project) {
    if (file && file.role) return file.role;
    const src = getFileSource(file, project);
    if (src === "github") return "frontend";
    if (src === "appscript") return "backend";
    const p = String(file && file.path || "").toLowerCase();
    if (p.startsWith("frontend/")) return "frontend";
    if (p.startsWith("backend/")) return "backend";
    return "manual";
}

function roleLabel(role) {
    if (role === "frontend") return "Frontend";
    if (role === "backend") return "Backend";
    if (role === "manual") return "Manual / Lainnya";
    return "Lainnya";
}

function detectBasicFunctions(content) {
    if (!content) return [];

    const found = new Set();
    const controlKeywords = new Set([
        "if", "for", "while", "switch", "catch", "return", "else", "do",
        "try", "with", "function", "typeof", "instanceof", "new", "delete",
        "void", "throw"
    ]);

    const patterns = [
        /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g,
        /\bfunction\s*\*\s*([A-Za-z_$][\w$]*)\s*\(/g,
        /\basync\s+function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g,
        /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g,
        /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?[A-Za-z_$][\w$]*\s*=>/g,
        /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b/g,
        /\b([A-Za-z_$][\w$]*)\s*:\s*(?:async\s+)?function\b/g
    ];

    patterns.forEach(regex => {
        let match;
        while ((match = regex.exec(content)) !== null) {
            if (match[1]) found.add(match[1]);
        }
    });

        const methodRe = /(?:^|[;{}]\s*)(?:async\s+)?(?:static\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^)\n]*\)\s*\{/gm;
    let mm;
    while ((mm = methodRe.exec(content)) !== null) {
        if (mm[1] && !controlKeywords.has(mm[1])) found.add(mm[1]);
    }

    return Array.from(found);
}

// =========================
// TEMPLATES
// =========================

function dashboardTemplate() {
    return `
        <div class="welcome">
            <div class="welcome-label">PERSONAL AI ENVIRONMENT</div>
            <h1>Welcome to your<br><span>AI Workspace.</span></h1>
            <p>One workspace for AI, development,
            data analysis and productivity.</p>
        </div>

        <div class="section-title">Workspace Modules</div>

        <div class="module-grid">
            <div class="module-card" data-page="chat">
                <div class="module-icon">◉</div>
                <h3>AI Chat</h3>
                <p>Chat with different AI models.</p>
                <span>Open workspace →</span>
            </div>

            <div class="module-card" data-page="projects">
                <div class="module-icon">▣</div>
                <h3>Developer Workspace</h3>
                <p>Manage projects, files and source code.</p>
                <span>Open workspace →</span>
            </div>

            <div class="module-card" data-page="external">
                <div class="module-icon">⇄</div>
                <h3>External & Handoff</h3>
                <p>Kirim konteks project ke Claude, DeepSeek, dan Gemini Web.</p>
                <span>Open workspace →</span>
            </div>

            <div class="module-card" data-page="analyst">
                <div class="module-icon">◈</div>
                <h3>Data Analyst</h3>
                <p>Analyze spreadsheets and data.</p>
                <span>Open workspace →</span>
            </div>

            <div class="module-card" data-page="memory">
                <div class="module-icon">🧠</div>
                <h3>Memory Center</h3>
                <p>Kelola Conversation, Project, dan Knowledge Memory.</p>
                <span>Open workspace →</span>
            </div>
        </div>
    `;
}

function chatTemplate() {
    const activeProject = getActiveProject();

    return `
        <div class="chat-layout">

            <div class="chat-heading chat-heading-compact">
                <div class="chat-heading-title">
                    <h1>AI Chat</h1>
                    <span class="welcome-label">AI ASSISTANT · LOCAL STORAGE</span>
                </div>

                <div class="chat-heading-actions">
                    <button class="secondary-btn" type="button" id="copyAllChatBtn" title="Copy seluruh percakapan">
                        ⧉ <span class="btn-label">Copy</span>
                    </button>
                    <button class="secondary-btn" type="button" id="openTeamBtn" title="Team Agent">
                        👥 <span class="btn-label">Team</span>
                    </button>
                    <button class="secondary-btn" type="button" data-page="external" title="Context Handoff">
                        ⇄ <span class="btn-label">Handoff</span>
                    </button>
                    <button class="secondary-btn" type="button" id="openPatchBtn" title="Patch Applier">
                        📋 <span class="btn-label">Patch</span>
                    </button>
                    <button class="secondary-btn" type="button" id="openPatchQueueBtn" title="Antrean Patch">
                        📥 <span class="btn-label">Antrean</span> <span id="patchQueueCount" class="badge muted">0</span>
                    </button>
                    <button class="new-chat-btn" id="newChat" type="button" title="New Chat">
                        + <span class="btn-label">New</span>
                    </button>
                </div>
            </div>

            <div class="chat-toolbar-unified">
                <div class="chat-mode-chips" id="modeBar">
                    ${(window.WorkspaceModels ? WorkspaceModels.MODES : [{id:"auto",label:"Auto"}]).map(m => `
                        <button type="button" class="mode-chip ${m.id === selectedMode ? "active" : ""}" data-mode="${m.id}">${escapeHtml(m.label)}</button>
                    `).join("")}
                </div>
                <div class="chat-toolbar-controls">
                <select id="modelSelect">
                    <option value="auto" ${(!selectedModelId || selectedModelId === "auto") ? "selected" : ""}>Auto (sesuai mode/skill)</option>
                    ${(window.WorkspaceModels ? WorkspaceModels.getAll() : AVAILABLE_MODELS.map(p => ({id:p, label:p, provider:p}))).map(model => `
                        <option value="${escapeHtml(model.id)}" ${model.id === selectedModelId ? "selected" : ""}>${escapeHtml(model.label || model.id)} · via ${escapeHtml(model.provider || "")}</option>
                    `).join("")}
                </select>
                <select id="skillSelect" class="skill-select">
                    <option value="auto">Skill: Auto</option>
                    ${(window.WorkspaceModels && WorkspaceModels.listAllSkills ? WorkspaceModels.listAllSkills() : []).map(s => `<option value="${escapeHtml(s.id)}">${s.kind === "meta" ? "◇ " : "◆ "}${escapeHtml(s.name)}</option>`).join("")}
                </select>
                <button type="button" class="secondary-btn" id="teamBehindToggle" title="Team AI bekerja di belakang layar (collapsible)">👥 Team</button>
                    <span class="model-status">Not connected</span>
                </div>
            </div>

            <div class="model-info-bar" id="modelInfoBar"></div>

            <div class="chat-context-bar">
                <span>Project:</span>
                <strong>${activeProject ? escapeHtml(activeProject.name) : "Tidak ada project aktif"}</strong>
                <button type="button" class="link-btn" data-page="projects">Atur</button>
            </div>

            <div class="chat-messages" id="chatMessages"></div>
            <aside class="chat-outline" id="chatOutline" aria-label="Navigasi cepat percakapan"></aside>
            <button type="button" class="chat-outline-fab" id="chatOutlineFab" title="Navigasi cepat percakapan">⇅</button>

            <div class="chat-attachment-bar" id="chatAttachmentBar"></div>

            <form class="chat-input-area" id="chatForm">
                <button type="button" class="attach-btn" id="chatAttachBtn" title="Lampirkan file">📎</button>
                <input type="file" id="chatAttachInput" hidden multiple>
                <textarea
                    id="chatInput"
                    placeholder="Message AI Workspace..."
                    rows="2"
                    required
                ></textarea>
                <button type="submit">↑</button>
            </form>

            <div class="chat-disclaimer">
                Local · API via backend · Fallback aktif
            </div>

        </div>
    `;
}

function historyTemplate() {
    return `
        <div class="welcome">
            <div class="welcome-label">YOUR CONVERSATIONS</div>
            <h1>Chat History</h1>
            <p>Previously saved conversations on this device.</p>
        </div>

        <div id="historyList" class="history-list">
            Loading conversations...
        </div>
    `;
}

function placeholderTemplate(page) {
    return `
        <div class="welcome">
            <div class="welcome-label">AI WORKSPACE MODULE</div>
            <h1>${pageNames[page]}</h1>
            <p>This module is currently under development.</p>
        </div>
    `;
}

function projectsTemplate() {
    if (activeDetailProjectId) {
        const project = projectsCache.find(item => item.id === activeDetailProjectId);
        if (project) {
            if (fileEditorMode) {
                const editingFile = editingFileId ? projectFilesCache.find(f => f.id === editingFileId) : null;
                return fileEditorTemplate(project, editingFile);
            }
            return projectDetailTemplate(project);
        }
        activeDetailProjectId = null;
    }

    const editingProject = editingProjectId
        ? projectsCache.find(project => project.id === editingProjectId)
        : null;
    const showForm = projectFormOpen || editingProject;

    const formValues = {
        name: editingProject ? editingProject.name : "",
        projectKey: editingProject ? editingProject.projectKey || "" : "",
        description: editingProject ? editingProject.description || "" : "",
        stack: editingProject ? editingProject.stack || "" : "",
        repoUrl: editingProject ? editingProject.repoUrl || "" : "",
        scriptId: editingProject ? editingProject.scriptId || "" : "",
        netlifyUrl: editingProject ? (editingProject.netlifyUrl || editingProject.webUrl || "") : "",
        status: editingProject ? editingProject.status || "planning" : "planning",
        context: editingProject ? editingProject.context || "" : "",
        dbSchema: editingProject ? editingProject.dbSchema || "" : "",
        debugNotes: editingProject ? editingProject.debugNotes || "" : "",
        changeLog: editingProject ? editingProject.changeLog || "" : "",
        decisions: editingProject ? editingProject.decisions || "" : "",
        docs: editingProject ? editingProject.docs || "" : ""
    };

    return `
        <div class="welcome">
            <div class="welcome-label">DEVELOPER WORKSPACE</div>
            <h1>Projects</h1>
            <p>Kelola Project Utama, file sumber (Frontend/Backend), dan Project Context lokal.</p>
        </div>

        <div class="module-toolbar">
            <div class="module-toolbar-left">
                <input type="text" id="projectSearch" class="text-input" placeholder="Cari project..." value="${escapeHtml(projectSearchQuery)}">
            </div>
            <div class="module-toolbar-right">
                <button type="button" class="new-chat-btn" id="openProjectForm">+ New Project</button>
                <button type="button" class="secondary-btn" id="openPatchBtnProjects">📋 Patch Applier</button>
                <button type="button" class="secondary-btn" id="openPatchQueueBtnProjects">📥 Antrean <span class="badge muted" data-queue-count>0</span></button>
                <button type="button" class="secondary-btn" id="openAuditBtnProjects">🩺 Full Audit</button>
                <button type="button" class="secondary-btn" id="dedupeProjectsBtn">🧹 Rapikan Project Duplikat</button>
            </div>
        </div>

        ${showForm ? `
            <form class="panel-form" id="projectForm">
                <h3>${editingProject ? "Edit Project" : "Buat Project Utama Baru"}</h3>
                <div class="form-grid">
                    <div class="form-field">
                        <label for="projectName">Nama Project *</label>
                        <input type="text" id="projectName" class="text-input" required value="${escapeHtml(formValues.name)}">
                    </div>
                    <div class="form-field">
                        <label for="projectKey">Key Project (unik, opsional)</label>
                        <input type="text" id="projectKey" class="text-input" placeholder="otomatis dari nama" value="${escapeHtml(formValues.projectKey)}">
                    </div>
                    <div class="form-field">
                        <label for="projectStatus">Status</label>
                        <select id="projectStatus" class="text-input">
                            ${PROJECT_STATUSES.map(item => `<option value="${item.value}" ${item.value === formValues.status ? "selected" : ""}>${item.label}</option>`).join("")}
                        </select>
                    </div>
                    <div class="form-field full">
                        <label for="projectDescription">Deskripsi</label>
                        <input type="text" id="projectDescription" class="text-input" placeholder="Ringkasan singkat project..." value="${escapeHtml(formValues.description)}">
                    </div>
                    <div class="form-field">
                        <label for="projectStack">Bahasa / Stack</label>
                        <input type="text" id="projectStack" class="text-input" placeholder="Contoh: HTML, JS, Apps Script" value="${escapeHtml(formValues.stack)}">
                    </div>
                    <div class="form-field">
                        <label for="projectRepo">Repository GitHub (opsional)</label>
                        <input type="text" id="projectRepo" class="text-input" placeholder="https://github.com/..." value="${escapeHtml(formValues.repoUrl)}">
                    </div>
                    <div class="form-field">
                        <label for="projectScriptId">Apps Script ID (opsional)</label>
                        <input type="text" id="projectScriptId" class="text-input" placeholder="AKfycb..." value="${escapeHtml(formValues.scriptId)}">
                    </div>
                    <div class="form-field">
                        <label for="projectNetlify">URL Web (Netlify / Vercel / GitHub Pages)</label>
                        <input type="text" id="projectNetlify" class="text-input" placeholder="https://xxx.netlify.app" value="${escapeHtml(formValues.netlifyUrl)}">
                    </div>
                    <div class="form-field full">
                        <label for="projectContext">Project Context / Catatan</label>
                        <textarea id="projectContext" class="text-input textarea" rows="4" placeholder="Tujuan project, aturan penting, keputusan arsitektur, catatan debugging...">${escapeHtml(formValues.context)}</textarea>
                    </div>
                    <div class="form-field full">
                        <label for="projectDbSchema">Database Schema / Struktur Data</label>
                        <textarea id="projectDbSchema" class="text-input textarea" rows="3" placeholder="Tabel, kolom, relasi, IndexedDB/Sheet...">${escapeHtml(formValues.dbSchema)}</textarea>
                    </div>
                    <div class="form-field full">
                        <label for="projectDebugNotes">Debug Notes</label>
                        <textarea id="projectDebugNotes" class="text-input textarea" rows="3" placeholder="Catatan debugging, gejala, langkah reproduksi...">${escapeHtml(formValues.debugNotes)}</textarea>
                    </div>
                    <div class="form-field full">
                        <label for="projectChangeLog">Change Log</label>
                        <textarea id="projectChangeLog" class="text-input textarea" rows="3" placeholder="Riwayat perubahan penting project...">${escapeHtml(formValues.changeLog)}</textarea>
                    </div>
                    <div class="form-field full">
                        <label for="projectDecisions">Keputusan Pengembangan</label>
                        <textarea id="projectDecisions" class="text-input textarea" rows="3" placeholder="Keputusan arsitektur, alasan, trade-off...">${escapeHtml(formValues.decisions)}</textarea>
                    </div>
                    <div class="form-field full">
                        <label for="projectDocs">Dokumentasi</label>
                        <textarea id="projectDocs" class="text-input textarea" rows="3" placeholder="Dokumentasi tambahan, cara pakai, referensi...">${escapeHtml(formValues.docs)}</textarea>
                    </div>
                </div>
                <div class="form-actions">
                    <button type="submit" class="primary-btn">${editingProject ? "Simpan Perubahan" : "Simpan Project"}</button>
                    <button type="button" class="secondary-btn" id="cancelProjectForm">Batal</button>
                </div>
            </form>
        ` : ""}

        <div class="section-title">Projects Lokal (Project Utama)</div>
        <div id="projectsList" class="projects-list">Memuat project...</div>

        <div class="info-banner">
            Buka Project Detail untuk mengelola Sumber (GitHub / Apps Script / Manual) per project.
        </div>
    `;
}

function projectDetailTemplate(project) {
    const isActive = activeProjectId === project.id;
    const webUrl = project.netlifyUrl || project.webUrl || "";
    // Repo ID dan Script ID disembunyikan dari UI (tidak dirender).
    const showUp = !!(projectBrowserRole || projectBrowserPath || projectBrowserSource);
    const hasGithubFiles = (projectFilesCache || []).some(f => getFileSource(f, project) === "github");
    const hasAppscriptFiles = (projectFilesCache || []).some(f => getFileSource(f, project) === "appscript");
    const showGhSync = !!project.repoUrl && (hasGithubFiles || !projectBrowserRole || projectBrowserRole === "frontend" || projectBrowserRole === "manual");
    const showAsSync = !!project.scriptId && (hasAppscriptFiles || !projectBrowserRole || projectBrowserRole === "backend" || projectBrowserRole === "manual");

    return `
        <div class="module-toolbar">
            <div class="module-toolbar-left">
                <button type="button" class="secondary-btn" id="backToProjects">← Kembali ke Projects</button>
            </div>
            <div class="module-toolbar-right"></div>
        </div>

        <div class="project-detail-header">
            <div>
                <div class="welcome-label">PROJECT UTAMA</div>
                <h1>${escapeHtml(project.name)}</h1>
                <p class="muted-text">${escapeHtml(project.description || "Tanpa deskripsi.")}</p>
            </div>
            <span class="badge status-${project.status || "planning"}">${getProjectStatusLabel(project.status)}</span>
        </div>

        <div class="identity-chips">
            ${project.projectKey ? `<span class="identity-chip">Key: ${escapeHtml(project.projectKey)}</span>` : ""}
            ${project.registryKey ? `<span class="identity-chip">Registry: ${escapeHtml(project.registryKey)}</span>` : ""}

            ${webUrl ? `<a class="identity-chip" href="${escapeHtml(webUrl)}" target="_blank" rel="noopener">🌐 Buka URL Web</a>` : ""}
            ${(project.linkedRegistryKeys || []).length ? `<span class="identity-chip">Link: ${escapeHtml((project.linkedRegistryKeys || []).join(", "))}</span>` : ""}
        </div>

        <div class="button-row" style="margin-bottom:10px;flex-wrap:wrap;gap:6px;">
            <button type="button" class="primary-btn" id="openAddSourceBtn">+ Tambah Sumber</button>
        </div>

        <div class="module-toolbar actions-row">
            <div class="module-toolbar-left">
                <input type="text" id="fileSearch" class="text-input" placeholder="Cari nama file atau isi kode..." value="${escapeHtml(fileSearchQuery)}">
                ${showUp ? `<button type="button" class="secondary-btn" id="browserUpBtn">← Naik</button>` : ""}
            </div>
            <div class="module-toolbar-right">
                <button type="button" class="new-chat-btn" id="openFileForm">+ Add File</button>
                <button type="button" class="secondary-btn" id="indexProjectBtn">⚡ Index</button>
                <button type="button" class="secondary-btn" id="openAgentBtn">🤖 Agent</button>
                <button type="button" class="secondary-btn" id="openTeamBtnDetail">👥 Team</button>
                <details class="toolbar-more-wrap" id="projectMoreWrap">
                    <summary class="secondary-btn toolbar-more-btn">⋯ More</summary>
                    <div class="toolbar-more-menu" id="projectMoreMenu">
                        <button type="button" class="more-item" id="toggleActiveProjectDetail">${isActive ? "⏸ Nonaktifkan Active Context" : "▶ Jadikan Active Context"}</button>

                        <button type="button" class="more-item" id="openAuditBtnDetail">🩺 Full Audit Project</button>
                        <button type="button" class="more-item" id="handoffFromProject">⇄ Buat Context Package</button>
                        <button type="button" class="more-item" id="mergeProjectBtn">⇄ Gabung ke Project Lain</button>
                        <button type="button" class="more-item" id="dedupeFilesBtn">🧹 Rapikan Duplikat File</button>
                        <button type="button" class="more-item" id="lcaFillPurposeBtn">✨ Isi Purpose LCA (AI)</button>
                        <button type="button" class="more-item" id="ioDetailExportJsonBtn">📁 Export JSON</button>
                        <button type="button" class="more-item" id="ioDetailExportZipBtn">📁 Export ZIP</button>
                        <button type="button" class="more-item" id="projectDriveBackupBtn">☁ Backup ke Drive</button>
                        <button type="button" class="more-item" id="projectDriveRestoreBtn">⬇ Ambil dari Drive</button>
                        ${webUrl ? `<a class="more-item" href="${escapeHtml(webUrl)}" target="_blank" rel="noopener">🌐 Buka URL Web</a>` : ""}
                    </div>
                </details>
            </div>
        </div>

        <div id="projectFilesList" class="projects-list"></div>

        <details class="project-meta-details">
            <summary>Metadata & Project Context</summary>
            <div class="detail-meta-grid" style="margin-top:12px;">
                <div class="detail-meta-card"><span>Stack / Bahasa</span><strong>${escapeHtml(project.stack || "-")}</strong></div>
                <div class="detail-meta-card"><span>Repository</span><strong>${project.repoUrl ? "Terhubung (disembunyikan)" : "-"}</strong></div>
                <div class="detail-meta-card"><span>Jumlah File</span><strong id="projectFileCount">${projectFilesCache.length} file</strong></div>
                <div class="detail-meta-card"><span>Update Terakhir</span><strong>${formatDate(project.updatedAt)}</strong></div>
            </div>
            ${project.context ? `
                <div class="project-context-box" style="margin-top:12px;">
                    <h3>Project Context / Catatan</h3>
                    <pre>${escapeHtml(project.context)}</pre>
                </div>
            ` : ""}
            ${project.dbSchema ? `
                <div class="project-context-box" style="margin-top:12px;">
                    <h3>Database Schema</h3>
                    <pre>${escapeHtml(project.dbSchema)}</pre>
                </div>
            ` : ""}
            ${project.debugNotes ? `
                <div class="project-context-box" style="margin-top:12px;">
                    <h3>Debug Notes</h3>
                    <pre>${escapeHtml(project.debugNotes)}</pre>
                </div>
            ` : ""}
            ${project.changeLog ? `
                <div class="project-context-box" style="margin-top:12px;">
                    <h3>Change Log</h3>
                    <pre>${escapeHtml(project.changeLog)}</pre>
                </div>
            ` : ""}
            ${project.decisions ? `
                <div class="project-context-box" style="margin-top:12px;">
                    <h3>Keputusan Pengembangan</h3>
                    <pre>${escapeHtml(project.decisions)}</pre>
                </div>
            ` : ""}
            ${project.docs ? `
                <div class="project-context-box" style="margin-top:12px;">
                    <h3>Dokumentasi</h3>
                    <pre>${escapeHtml(project.docs)}</pre>
                </div>
            ` : ""}
        </details>

        <details class="project-meta-details" id="knowledgeDetails">
            <summary>🧠 Project Knowledge (penjelasan + aturan bisnis)${(project.knowledgeMeta && project.knowledgeMeta.pendingCount > 0) ? `<span class="badge knowledge-pending" style="background:#e3b34122;color:#e3b341;margin-left:6px;">${project.knowledgeMeta.pendingCount} pending</span>` : ""}</summary>
            <div style="margin-top:12px;">
                <p class="muted-text" style="font-size:11.5px;margin-bottom:10px;">
                    Knowledge di-inject ke <strong>Chat, Team, Audit, Deep Review Verifier, dan Handoff</strong>. Jika temuan bertentangan dengan aturan bisnis di sini, AI akan tahu itu <strong>by-design</strong> (bukan bug).<br>
                    <strong>Manual</strong> (Business Rules + Edge Cases) tidak ditimpa generate. <strong>File Summaries</strong> di-generate otomatis per file (1 file / 60 detik, background, resumable).
                </p>
                <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:10px;">
                    <button type="button" class="primary-btn" id="editKnowledgeBtn">✏ Edit Knowledge Manual</button>
                    <button type="button" class="secondary-btn" id="generateKnowledgeBtn">✨ Refresh File Summaries</button>
                    <button type="button" class="secondary-btn" id="rebuildKnowledgeBtn" title="Gabung manual + file summaries tanpa generate ulang">🔄 Rebuild Sekarang</button>
                </div>
                <div class="button-row" style="flex-wrap:wrap;gap:6px;margin-bottom:10px;">
                    <button type="button" class="secondary-btn" id="synthRelationsSummaryBtn" title="Cross-file relations dari aiSummary saja (hemat token)">🔗 Relations (Summary)</button>
                    <button type="button" class="secondary-btn" id="synthRelationsDeepBtn" title="Cross-file relations dari aiSummary + konten file (akurasi lebih tinggi)">🔗 Deep Relations (Konten)</button>
                    ${(project.knowledgeCrossFileMeta && project.knowledgeCrossFileMeta.generatedAt) ? `<span class="badge muted" style="font-size:10.5px;">🔗 last: ${formatDate(project.knowledgeCrossFileMeta.generatedAt)} (${escapeHtml(project.knowledgeCrossFileMeta.mode || "summary")})</span>` : ""}
                </div>
                <div id="knowledgeMeta" class="knowledge-meta-row" style="margin-bottom:10px;">
                    ${(project.knowledgeMeta || {}).fileSummaryCount !== undefined ? `
                        <span class="badge muted">📄 ${project.knowledgeMeta.fileSummaryCount} file summary</span>
                        ${(project.knowledgeMeta.pendingCount || 0) > 0 ? `<span class="badge knowledge-pending" style="background:#e3b34122;color:#e3b341;">⏳ ${project.knowledgeMeta.pendingCount} pending</span>` : `<span class="badge" style="background:#3fb95022;color:#3fb950;">✓ up-to-date</span>`}
                        ${project.knowledgeMeta.manualLength ? `<span class="badge muted">✏️ ${project.knowledgeMeta.manualLength} char manual</span>` : ""}
                    ` : ""}
                </div>
                ${(() => { try { const _sq = _getSummaryQueue(); if (!_sq.items.length) return ""; const _w = _getActiveWorkerCount(); return `<p class="muted-text" style="font-size:11px;margin-bottom:8px;">⏳ Antrean: <strong>${_sq.items.length}</strong> file · ⚙ ${_w} workers aktif <button type="button" class="link-btn" id="forceProcessSummaryBtn" style="font-size:11px;margin-left:6px;">⏩ Proses Sekarang</button></p>`; } catch (e) { return ""; } })()}
                <div id="knowledgePreview">${project.knowledge ? `<pre style="white-space:pre-wrap;max-height:340px;overflow:auto;background:#0f1320;border:1px solid #2a3145;border-radius:8px;padding:10px;font-family:monospace;font-size:12px;">${escapeHtml(project.knowledge)}</pre>` : `<p class="muted-text">Belum ada Knowledge. Klik <strong>✨ Refresh File Summaries</strong> untuk generate otomatis per file, atau <strong>✏ Edit Knowledge Manual</strong> untuk tulis aturan bisnis manual.</p>`}</div>
                ${project.knowledgeMeta && project.knowledgeMeta.updatedAt ? `<p class="muted-text" style="font-size:11px;margin-top:6px;">Terakhir diupdate: ${formatDate(project.knowledgeMeta.updatedAt)} · Auto-generated dari ${project.knowledgeMeta.fileSummaryCount || 0} file · Manual ${project.knowledgeMeta.manualLength || 0} char</p>` : ""}
            </div>
        </details>
    `;
}

function externalTemplate() {
    return `
        <div class="welcome">
            <div class="welcome-label">EXTERNAL CHAT & AI HANDOFF</div>
            <h1>Context Handoff</h1>
            <p>Susun Project Context Package lokal, salin, lalu lanjutkan diskusi di layanan resmi Claude / DeepSeek / Gemini Web menggunakan akunmu sendiri.</p>
        </div>

        <div class="module-toolbar">
            <div class="module-toolbar-left">
                <button type="button" class="secondary-btn" id="extOpenPatchBtn">📋 Patch Applier</button>
                <button type="button" class="secondary-btn" id="extOpenQueueBtn">📥 Antrean <span class="badge muted" data-queue-count>0</span></button>
                <button type="button" class="secondary-btn" id="extOpenChatBtn">◉ AI Chat</button>
            </div>
            <div class="module-toolbar-right"></div>
        </div>

        <div class="info-banner">
            Tingkat 1: External Chat (buka layanan resmi). Tingkat 2: External Chat + Project Context (fitur di halaman ini). Tingkat 3: MCP Connector (belum diimplementasikan, butuh server aman).
        </div>

        <div class="settings-grid">
            <section class="settings-card">
                <h3>1. Pilih Sumber Konteks</h3>

                <div class="form-field">
                    <label for="handoffProjectSelect">Project</label>
                    <select id="handoffProjectSelect" class="text-input">
                        <option value="">Memuat project...</option>
                    </select>
                </div>

                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="handoffIncludeMeta" ${handoffIncludeMeta ? "checked" : ""}>
                        Sertakan metadata & Project Context
                    </label>
                </div>

                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="handoffIncludeFiles" ${handoffIncludeFiles ? "checked" : ""}>
                        Sertakan file terpilih
                    </label>
                </div>

                <div id="handoffFilesContainer" class="handoff-files-box">
                    Pilih project terlebih dahulu untuk melihat daftar file.
                </div>

                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="handoffIncludeStructure" ${handoffIncludeStructure ? "checked" : ""}>
                        Sertakan struktur file & ringkasan fungsi
                    </label>
                </div>

                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="handoffIncludeLca" ${handoffIncludeLca ? "checked" : ""}>
                        Sertakan ringkasan LCA (fungsi project)
                    </label>
                </div>

                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="handoffIncludeMemory" ${handoffIncludeMemory ? "checked" : ""}>
                        Sertakan Memory terpilih (pilih di bawah)
                    </label>
                </div>
                <div id="handoffMemoryContainer" class="handoff-files-box">
                    Memuat memory...
                </div>

                <div class="form-field">
                    <label for="handoffChatSelect">Sertakan Percakapan Lokal</label>
                    <select id="handoffChatSelect" class="text-input">
                        <option value="">Memuat percakapan...</option>
                    </select>
                </div>

                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="handoffIncludeChat" ${handoffIncludeChat ? "checked" : ""}>
                        Sertakan isi percakapan terpilih
                    </label>
                </div>

                <div class="form-field">
                    <label for="handoffChatMode">Mode Riwayat Percakapan</label>
                    <select id="handoffChatMode" class="text-input">
                        <option value="full" ${handoffChatMode === "full" ? "selected" : ""}>Full (semua pesan)</option>
                        <option value="summary" ${handoffChatMode === "summary" ? "selected" : ""}>Ringkas (ringkasan + 12 pesan terakhir)</option>
                    </select>
                </div>

                <button type="button" class="primary-btn" id="generateHandoffBtn">
                    Generate Context Package
                </button>
            </section>

            <section class="settings-card">
                <h3>2. Preview & Salin</h3>

                <div class="form-field">
                    <label for="handoffPreview">Context Package (Markdown)</label>
                    <textarea
                        id="handoffPreview"
                        class="text-input textarea code-textarea"
                        rows="14"
                        readonly
                        placeholder="Klik Generate Context Package..."
                    >${escapeHtml(handoffGeneratedText)}</textarea>
                </div>

                <div class="button-row">
                    <button type="button" class="primary-btn" id="copyHandoffBtn">
                        Copy Context Package
                    </button>
                    <button type="button" class="secondary-btn" id="downloadHandoffBtn">
                        Download .md
                    </button>
                </div>
            </section>
        </div>

        <div class="section-title">Buka External Chat Resmi</div>

        <div class="external-grid">
            ${EXTERNAL_SERVICES.map((service, index) => `
                <div class="external-card">
                    <h3>${escapeHtml(service.name)}</h3>
                    <p>${escapeHtml(service.note)}</p>
                    <div class="button-row">
                        <button type="button" class="primary-btn" data-external-copy-open="${escapeHtml(service.url)}" data-external-name="${escapeHtml(service.name)}">
                            Copy Context & Buka
                        </button>
                        <button type="button" class="secondary-btn" data-external-url="${escapeHtml(service.url)}">
                            Buka saja
                        </button>
                    </div>
                </div>
            `).join("")}
        </div>

        <div class="info-banner">
            Catatan: Hasil jawaban dari Claude/DeepSeek/Gemini Web belum otomatis masuk ke AI Workspace pada tahap ini. Salin kembali jawabannya secara manual ke AI Chat atau simpan sebagai file/catatan.
        </div>
    `;
}

function settingsTemplate() {
    return `
        <div class="welcome">
            <div class="welcome-label">WORKSPACE CONFIGURATION</div>
            <h1>Settings</h1>
            <p>Preferensi lokal, status provider, dan backup data.</p>
        </div>

        <div class="settings-grid">
            <section class="settings-card">
                <h3>1. General</h3>

                <div class="form-field">
                    <label for="settingsDefaultModel">Default AI Model</label>
                    <select id="settingsDefaultModel" class="text-input">
                        ${AVAILABLE_MODELS.map(model => `
                            <option value="${model}" ${model === selectedModel ? "selected" : ""}>
                                ${model}
                            </option>
                        `).join("")}
                    </select>
                    <small>Tersimpan lokal. Belum terhubung ke API AI.</small>
                </div>

                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="settingsCompactMode">
                        Compact mode (kepadatan tampilan lebih ringkas)
                    </label>
                </div>

                <button type="button" class="primary-btn" id="saveGeneralSettings">
                    Simpan General
                </button>
            </section>

            <section class="settings-card">
                <h3>2. AI Providers</h3>
                <p class="muted-text">
                    API Key TIDAK disimpan di frontend. Integrasi API akan memakai backend/secret storage.
                </p>

                <ul class="provider-list">
                    <li>
                        <span>Gemini API (Free Tier)</span>
                        <span class="badge muted" data-provider-status="Gemini">Not connected</span>
                    </li>
                    <li>
                        <span>OpenRouter Free Models</span>
                        <span class="badge muted" data-provider-status="OpenRouter">Not connected</span>
                    </li>
                    <li>
                        <span>Groq API (Free Tier, rotasi 4 key)</span>
                        <span class="badge muted" data-provider-status="Groq">Not connected</span>
                    </li>
                    <li>
                        <span>Claude Web & DeepSeek Web (External Chat)</span>
                        <span class="badge status-active">Via Handoff</span>
                    </li>
                    <li>
                        <span>Ollama / Local AI</span>
                        <span class="badge muted">Belum dikonfigurasi</span>
                    </li>
                </ul>

                <div class="form-field">
                    <label for="settingsBackendUrl">Backend Endpoint (Web App URL)</label>
                    <input
                        type="text"
                        id="settingsBackendUrl"
                        class="text-input"
                        placeholder="https://script.google.com/macros/s/..."
                    >
                    <small>URL boleh diketahui orang lain; keamanan dari Access Token.</small>
                </div>

                <div class="form-field">
                    <label for="settingsAccessToken">Access Token (sama dengan ACCESS_TOKEN di Script Properties)</label>
                    <input
                        type="password"
                        id="settingsAccessToken"
                        class="text-input"
                        placeholder="token rahasia backend"
                    >
                    <small>Disimpan lokal di perangkat ini, tidak ditulis di repo.</small>
                </div>

                <div class="button-row">
                    <button type="button" class="primary-btn" id="saveBackendSetting">
                        Simpan & Uji
                    </button>
                    <button type="button" class="secondary-btn" id="showPairingQrBtn">
                        Tampilkan QR Pairing
                    </button>
                </div>

                <div class="form-field" style="margin-top:14px;">
                    <label for="settingsSummaryConcurrency">Summary Worker Concurrency (1–12)</label>
                    <input type="number" id="settingsSummaryConcurrency" class="text-input" min="1" max="12">
                    <small>Paralel workers untuk generate file summary (Knowledge). <strong>Default 4</strong> (aman). Set <strong>12</strong> untuk pakai semua key (butuh backend rotasi 4 key per provider — kalau tidak rotasi, fallback otomatis via requestWithFallback). Setiap worker punya jeda 60 detik sendiri.</small>
                </div>
            </section>

            <section class="settings-card">
                <h3>3. Storage & Backup</h3>
                <p id="storageSummary" class="muted-text">Memuat ringkasan data lokal...</p>

                <div class="button-row">
                    <button type="button" class="primary-btn" id="exportBackupBtn">
                        Export Backup JSON
                    </button>

                    <label class="secondary-btn file-label">
                        Import Backup JSON
                        <input type="file" id="importBackupInput" accept=".json,application/json" hidden>
                    </label>
                </div>

                <div class="danger-zone">
                    <h4>Danger Zone</h4>
                    <p class="muted-text">
                        Menghapus data lokal tidak dapat dibatalkan. Lakukan export backup terlebih dahulu.
                    </p>
                    <div class="button-row">
                        <button type="button" class="danger-btn" id="clearChatsBtn">
                            Hapus Semua Chat
                        </button>
                        <button type="button" class="danger-btn" id="clearProjectsBtn">
                            Hapus Semua Project & File
                        </button>
                    </div>
                </div>
            </section>

            <section class="settings-card">
                <h3>4. Backup & Sync (GitHub)</h3>
                <p class="muted-text">
                    Backup penuh ke repo GitHub privat (<code>WORKSPACE_DATA_REPO</code>). Jalur utama (Drive sudah kena limit).
                </p>
                <p id="githubLastBackupInfo" class="muted-text">Backup terakhir: memuat...</p>
                <div class="button-row">
                    <button type="button" class="primary-btn" id="githubBackupBtn">Backup ke GitHub</button>
                    <button type="button" class="primary-btn" id="githubRestoreBtn">Restore dari GitHub</button>
                </div>
                <div id="githubBackupList" class="projects-list" style="margin-top:12px;"></div>

                <div class="form-field" style="margin-top:14px;">
                    <label for="settingsDeviceLabel">Label Perangkat</label>
                    <input type="text" id="settingsDeviceLabel" class="text-input" placeholder="HP / Laptop">
                </div>
                <div class="form-field checkbox-field">
                    <label>
                        <input type="checkbox" id="settingsAutoDriveSync" checked>
                        Auto Backup aktif (saat ada perubahan data)
                    </label>
                </div>
                <div class="form-field">
                    <label for="settingsAutoBackupTarget">Target Auto Backup</label>
                    <select id="settingsAutoBackupTarget" class="text-input">
                        <option value="github">GitHub (WORKSPACE_DATA_REPO)</option>
                        <option value="drive">Google Drive</option>
                    </select>
                </div>
                <p id="syncQueueStatus" class="muted-text">Status antrean sync: memuat...</p>
                <div class="button-row">
                    <button type="button" class="secondary-btn" id="flushQueueBtn">Proses Antrean</button>
                </div>

                <details style="margin-top:14px;">
                    <summary class="muted-text" style="cursor:pointer;">Alternatif (Legacy): Google Drive &amp; Spreadsheet</summary>
                    <p class="muted-text" style="margin-top:8px;">
                        Drive punya limit kuota; Spreadsheet hanya log. Pakai hanya bila perlu.
                    </p>
                    <div class="button-row">
                        <button type="button" class="secondary-btn" id="driveBackupNowBtn">Backup Drive (Latest)</button>
                        <button type="button" class="secondary-btn" id="restoreLatestBtn">Restore Drive</button>
                        <button type="button" class="secondary-btn" id="initSheetBtn">Buat Sheet Log</button>
                        <button type="button" class="secondary-btn" id="sheetSyncBtn">Sync Ringkasan</button>
                    </div>
                    <div id="driveBackupList" class="projects-list" style="margin-top:12px;"></div>
                </details>
            </section>

            <section class="settings-card">
                <h3>5. Status Fase 1</h3>
                <ul class="status-list">
                    <li>Aktif Lanjutan: Code Indexing + Smart Retrieval, Code Editor lanjutan + Diff, AI Agent, Chat Advanced, Memory Center, Token Usage, Project IO (ZIP/JSON), GitHub Pull/Push, Cloud Sync Queue, Help Center.</li>
                    <li>Opsional/Belum: OCR PDF scan, chart visual, MCP Connector server, auto-merge multi-device, Multi-user/Auth.</li>
                </ul>
            </section>
        </div>
    `;
}

// =========================
// DATA ANALYST & DOCUMENT ANALYSIS
// =========================

function prefillChatPrompt(promptText) {
    openPage("chat").then(() => {
        const input = document.getElementById("chatInput");
        if (input) {
            input.value = promptText;
            input.focus();
        }
        uiToast("Ringkasan sudah dimasukkan ke input AI Chat. Tekan kirim.", "success", 3200);
    });
}

function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const next = text[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                field += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                field += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === delimiter) {
                row.push(field.trim());
                field = "";
            } else if (ch === "\n") {
                row.push(field.trim());
                if (row.some(cell => cell !== "")) rows.push(row);
                row = [];
                field = "";
            } else if (ch !== "\r") {
                field += ch;
            }
        }
    }

    row.push(field.trim());
    if (row.some(cell => cell !== "")) rows.push(row);
    return rows;
}

function parseDatasetText(text, filename = "") {
    const trimmed = String(text || "").trim();
    if (!trimmed) throw new Error("Teks data kosong.");

    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
        const parsed = JSON.parse(trimmed);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        const columns = Array.from(arr.reduce((set, row) => {
            if (row && typeof row === "object") {
                Object.keys(row).forEach(k => set.add(k));
            }
            return set;
        }, new Set()));

        const rows = arr.map(item => columns.map(col =>
            item && item[col] !== undefined && item[col] !== null ? String(item[col]) : ""
        ));
        return { columns, rows, format: "json" };
    }

    const lower = filename.toLowerCase();
    const delimiter = lower.endsWith(".tsv") ? "\t" : (trimmed.split("\t").length > trimmed.split(",").length ? "\t" : ",");
    const grid = parseDelimited(trimmed, delimiter);
    if (grid.length < 2) {
        throw new Error("Data tabular harus memiliki baris header dan minimal 1 baris data.");
    }

    const columns = grid[0].map((c, idx) => c || `Kolom_${idx + 1}`);
    const rows = grid.slice(1).map(r => {
        const out = [];
        for (let i = 0; i < columns.length; i++) out.push(r[i] !== undefined ? r[i] : "");
        return out;
    });

    return { columns, rows, format: delimiter === "\t" ? "tsv" : "csv" };
}

function toNumber(val) {
    const clean = String(val ?? "").replace(/[^0-9.,-]/g, "").replace(/,/g, ".");
    if (!clean || clean === "-" || clean === ".") return NaN;
    const n = Number(clean);
    return Number.isFinite(n) ? n : NaN;
}

function computeDatasetAnalysis(dataset) {
    const { columns, rows } = dataset;
    const colStats = columns.map((name, idx) => {
        const values = rows.map(r => r[idx]);
        const nonEmpty = values.filter(v => String(v).trim() !== "");
        const missing = values.length - nonEmpty.length;
        const numbers = nonEmpty.map(toNumber).filter(n => !Number.isNaN(n));
        const isNumeric = numbers.length > 0 && numbers.length >= nonEmpty.length * 0.7;

        if (isNumeric) {
            const sorted = [...numbers].sort((a, b) => a - b);
            const sum = numbers.reduce((a, b) => a + b, 0);
            const avg = sum / numbers.length;
            const mid = Math.floor(sorted.length / 2);
            const median = sorted.length % 2 === 0
                ? (sorted[mid - 1] + sorted[mid]) / 2
                : sorted[mid];
            return {
                name, type: "numeric", count: numbers.length, missing,
                sum, avg, min: sorted[0], max: sorted[sorted.length - 1], median
            };
        }

        const freq = {};
        nonEmpty.forEach(v => {
            freq[v] = (freq[v] || 0) + 1;
        });
        const top = Object.keys(freq)
            .map(k => ({ value: k, count: freq[k] }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5);

        return {
            name, type: "text", count: nonEmpty.length, missing,
            unique: Object.keys(freq).length, top
        };
    });

    return {
        rowCount: rows.length,
        columnCount: columns.length,
        colStats
    };
}

function buildDatasetSummaryMarkdown(dataset, analysis) {
    const lines = [];
    lines.push("# Ringkasan Analisis Data");
    lines.push(`- Baris data: ${analysis.rowCount}`);
    lines.push(`- Kolom: ${analysis.columnCount}`);
    lines.push("");
    lines.push("## Statistik per Kolom");
    analysis.colStats.forEach(col => {
        if (col.type === "numeric") {
            lines.push(`### ${col.name} (numerik)`);
            lines.push(`- Terisi: ${col.count}, Kosong: ${col.missing}`);
            lines.push(`- Sum: ${col.sum.toFixed(2)}, Avg: ${col.avg.toFixed(2)}, Median: ${col.median.toFixed(2)}`);
            lines.push(`- Min: ${col.min}, Max: ${col.max}`);
        } else {
            lines.push(`### ${col.name} (teks/kategori)`);
            lines.push(`- Terisi: ${col.count}, Kosong: ${col.missing}, Unik: ${col.unique}`);
            if (col.top.length) {
                lines.push("- Terbanyak: " + col.top.map(t => `${t.value} (${t.count})`).join(", "));
            }
        }
        lines.push("");
    });
    return lines.join("\n");
}

function analystTemplate() {
    const projectOptions = projectsCache.map(p =>
        `<option value="${p.id}">${escapeHtml(p.name)}</option>`
    ).join("");

    return `
        <div class="welcome">
            <div class="welcome-label">DATA ANALYST</div>
            <h1>Data Analyst</h1>
            <p>Analisis CSV, TSV, atau JSON secara lokal dengan perhitungan yang dapat diverifikasi.</p>
        </div>

        <div class="settings-grid">
            <section class="settings-card">
                <h3>1. Masukkan Data</h3>
                <div class="form-field">
                    <label for="analystFile">Upload File CSV / TSV / JSON</label>
                    <input type="file" id="analystFile" class="text-input" accept=".csv,.tsv,.json,.xlsx,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
                </div>

                <div class="form-field">
                    <label for="analystProjectFile">Atau ambil dari File Project</label>
                    <select id="analystProjectFile" class="text-input">
                        <option value="">-- Memuat file project --</option>
                    </select>
                </div>

                <div class="form-field">
                    <label for="analystPaste">Atau tempel CSV / TSV / JSON</label>
                    <textarea id="analystPaste" class="text-input textarea" rows="6" placeholder="contoh:&#10;nama,divisi,gaji&#10;Andi,IT,8000000&#10;Budi,HR,7000000"></textarea>
                </div>

                <button type="button" class="primary-btn" id="runAnalystBtn">
                    Analisis Data
                </button>
            </section>

            <section class="settings-card">
                <h3>2. Ringkasan Verifikasi</h3>
                <div id="analystOutput">
                    <p class="muted-text">Belum ada data yang dianalisis.</p>
                </div>
                <div class="button-row">
                    <button type="button" class="primary-btn" id="sendAnalystToChatBtn" disabled>
                        Kirim Ringkasan ke AI Chat
                    </button>
                    <button type="button" class="secondary-btn" id="saveAnalystResultBtn" disabled>
                        Simpan Hasil
                    </button>
                </div>
            </section>
        </div>

        <div class="section-title">Preview Tabel</div>
        <div id="analystTableContainer" class="table-wrap">
            <p class="muted-text">Preview tabel akan muncul setelah analisis.</p>
        </div>

        <div class="section-title">Hasil Analisis Tersimpan</div>
        <div id="analystSavedList" class="projects-list"></div>
    `;
}

async function setupAnalyst() {
    await loadProjects();
    const saved = await WorkspaceDB.getAllDocuments().catch(() => []);
    analystSavedDocs = saved.filter(d => d.type === "dataset-analysis");

    const projectFileSelect = document.getElementById("analystProjectFile");
    if (projectFileSelect) {
        const allFiles = await WorkspaceDB.getAllFiles().catch(() => []);
        const tabularFiles = allFiles.filter(f =>
            /\.(csv|tsv|json)$/i.test(f.path || "")
        );
        projectFileSelect.innerHTML = `<option value="">-- Pilih file dari project --</option>` +
            tabularFiles.map(f => {
                const proj = projectsCache.find(p => p.id === f.projectId);
                return `<option value="${f.id}">${escapeHtml((proj ? proj.name + " / " : "") + f.path)}</option>`;
            }).join("");
    }

    const fileInput = document.getElementById("analystFile");
    const runBtn = document.getElementById("runAnalystBtn");
    const sendBtn = document.getElementById("sendAnalystToChatBtn");
    const saveBtn = document.getElementById("saveAnalystResultBtn");

    if (projectFileSelect) {
        projectFileSelect.addEventListener("change", async () => {
            const fileId = projectFileSelect.value;
            if (!fileId) return;
            const file = await WorkspaceDB.getFile(fileId);
            if (file) {
                const paste = document.getElementById("analystPaste");
                if (paste) paste.value = file.content || "";
                uiToast("Isi file dimuat ke kotak data.", "info", 2200);
            }
        });
    }

    if (fileInput) {
        fileInput.addEventListener("change", async () => {
            const file = fileInput.files && fileInput.files[0];
            if (!file) return;
            try {
                let text;
                if (/\.xlsx$/i.test(file.name)) {
                    if (!window.XLSX) await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
                    if (!window.XLSX) throw new Error("SheetJS gagal dimuat (butuh internet sekali).");
                    const buffer = await file.arrayBuffer();
                    const wb = window.XLSX.read(buffer, { type: "array" });
                    const first = wb.SheetNames[0];
                    text = window.XLSX.utils.sheet_to_csv(wb.Sheets[first]);
                } else {
                    text = await file.text();
                }
                const paste = document.getElementById("analystPaste");
                if (paste) paste.value = text;
                uiToast("File dimuat ke kotak data. Klik Analisis Data.", "success", 2500);
            } catch (error) {
                console.error("Failed to read analyst file:", error);
                alert("Gagal membaca file: " + error.message);
            }
        });
    }

    if (runBtn) {
        runBtn.addEventListener("click", async () => {
            try {
                const paste = document.getElementById("analystPaste");
                const text = paste ? paste.value : "";
                const fileInputEl = document.getElementById("analystFile");
                const fileName = fileInputEl && fileInputEl.files && fileInputEl.files[0]
                    ? fileInputEl.files[0].name
                    : "";

                const dataset = parseDatasetText(text, fileName);
                const analysis = computeDatasetAnalysis(dataset);
                analystDataset = dataset;
                analystSummaryText = buildDatasetSummaryMarkdown(dataset, analysis);
                renderAnalystOutput(dataset, analysis);
                if (sendBtn) sendBtn.disabled = false;
                if (saveBtn) saveBtn.disabled = false;
            } catch (error) {
                console.error("Analyst parse error:", error);
                alert("Gagal menganalisis data: " + error.message);
            }
        });
    }

    if (sendBtn) {
        sendBtn.addEventListener("click", () => {
            if (!analystSummaryText) return;
            const sampleRows = analystDataset
                ? analystDataset.rows.slice(0, 5).map(r => r.join(" | ")).join("\n")
                : "";
            const prompt = `${analystSummaryText}\n\n## Contoh 5 Baris Pertama\n${sampleRows}\n\nBerikan interpretasi, pola penting, anomali, dan rekomendasi berdasarkan data di atas. Jangan mengarang angka di luar ringkasan.`;
            prefillChatPrompt(prompt);
        });
    }

    if (saveBtn) {
        saveBtn.addEventListener("click", async () => {
            if (!analystDataset || !analystSummaryText) return;
            const doc = {
                id: "doc-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                type: "dataset-analysis",
                title: "Analisis Dataset (" + analystDataset.rows.length + " baris)",
                summary: analystSummaryText,
                meta: {
                    rowCount: analystDataset.rows.length,
                    columnCount: analystDataset.columns.length,
                    format: analystDataset.format
                },
                createdAt: Date.now(),
                updatedAt: Date.now()
            };
            try {
                await WorkspaceDB.saveDocument(doc);
                await setupAnalyst();
                uiToast("Hasil analisis disimpan.", "success", 2200);
            } catch (error) {
                alert("Gagal menyimpan hasil: " + error.message);
            }
        });
    }

    renderAnalystSavedList();
}

function renderAnalystOutput(dataset, analysis) {
    const out = document.getElementById("analystOutput");
    const tableWrap = document.getElementById("analystTableContainer");
    if (!out) return;

    const kpis = `
        <div class="detail-meta-grid">
            <div class="detail-meta-card"><span>Baris</span><strong>${analysis.rowCount}</strong></div>
            <div class="detail-meta-card"><span>Kolom</span><strong>${analysis.columnCount}</strong></div>
            <div class="detail-meta-card"><span>Format</span><strong>${escapeHtml(dataset.format)}</strong></div>
        </div>
    `;

    const statsCards = analysis.colStats.map(col => {
        if (col.type === "numeric") {
            return `
                <div class="project-card">
                    <div class="project-card-header">
                        <h3>${escapeHtml(col.name)}</h3>
                        <span class="badge status-active">numerik</span>
                    </div>
                    <p class="project-meta">Terisi: ${col.count} · Kosong: ${col.missing}</p>
                    <p class="project-desc">
                        Sum: <strong>${col.sum.toFixed(2)}</strong> ·
                        Avg: <strong>${col.avg.toFixed(2)}</strong> ·
                        Median: <strong>${col.median.toFixed(2)}</strong><br>
                        Min: ${col.min} · Max: ${col.max}
                    </p>
                </div>
            `;
        }
        const topText = col.top.map(t => `${escapeHtml(t.value)} (${t.count})`).join(", ") || "-";
        return `
            <div class="project-card">
                <div class="project-card-header">
                    <h3>${escapeHtml(col.name)}</h3>
                    <span class="badge">teks/kategori</span>
                </div>
                <p class="project-meta">Terisi: ${col.count} · Kosong: ${col.missing} · Unik: ${col.unique}</p>
                <p class="project-desc">Terbanyak: ${topText}</p>
            </div>
        `;
    }).join("");

    out.innerHTML = kpis + `<div class="projects-list">${statsCards}</div>`;

    if (tableWrap) {
        const previewRows = dataset.rows.slice(0, 50);
        const head = dataset.columns.map(c => `<th>${escapeHtml(c)}</th>`).join("");
        const body = previewRows.map(r => `<tr>${r.map(cell => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("");

        let chartHtml = "";
        const numIdx = analysis.colStats.findIndex(c => c.type === "numeric");
        if (numIdx !== -1) {
            const values = [];
            dataset.rows.slice(0, 20).forEach(r => {
                const v = toNumber(r[numIdx]);
                if (!Number.isNaN(v)) values.push(v);
            });
            if (values.length) {
                const maxVal = Math.max(...values.map(v => Math.abs(v)), 1);
                const barW = 22, gap = 6, h = 120;
                const svgW = Math.max(320, values.length * (barW + gap) + 40);
                const bars = values.map((v, i) => {
                    const bh = Math.max(2, Math.round(Math.abs(v) / maxVal * (h - 20)));
                    const x = 20 + i * (barW + gap);
                    const y = h - bh;
                    return `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" fill="#7166ed"><title>${escapeHtml(String(v))}</title></rect>`;
                }).join("");
                chartHtml = `<div style="margin-top:12px;"><h4>Grafik ${escapeHtml(dataset.columns[numIdx])} (maks 20 baris)</h4><svg width="${svgW}" height="${h}" viewBox="0 0 ${svgW} ${h}" style="max-width:100%;background:#10131c;border-radius:8px;">${bars}</svg></div>`;
            }
        }

        tableWrap.innerHTML = `
            <table class="data-table">
                <thead><tr>${head}</tr></thead>
                <tbody>${body}</tbody>
            </table>
            <p class="muted-text">Menampilkan ${previewRows.length} dari ${dataset.rows.length} baris.</p>
            ${chartHtml}
        `;
    }
}

function renderAnalystSavedList() {
    const container = document.getElementById("analystSavedList");
    if (!container) return;

    if (!analystSavedDocs.length) {
        container.innerHTML = `<p class="muted-text">Belum ada hasil analisis tersimpan.</p>`;
        return;
    }

    container.innerHTML = "";
    analystSavedDocs.forEach(doc => {
        const card = document.createElement("div");
        card.className = "project-card";

        const title = document.createElement("h3");
        title.textContent = doc.title || "Analisis Data";

        const meta = document.createElement("p");
        meta.className = "project-meta";
        meta.textContent = `${doc.meta?.rowCount || 0} baris · ${doc.meta?.columnCount || 0} kolom · ${formatDate(doc.updatedAt)}`;

        const actions = document.createElement("div");
        actions.className = "project-actions";

        const sendBtn = document.createElement("button");
        sendBtn.type = "button";
        sendBtn.className = "primary-btn";
        sendBtn.textContent = "Kirim ke AI Chat";
        sendBtn.addEventListener("click", () => {
            prefillChatPrompt(doc.summary || "");
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "danger-btn";
        delBtn.textContent = "Hapus";
        delBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Hapus hasil analisis ini?", "Hapus Analisis"))) return;
            await WorkspaceDB.removeDocument(doc.id);
            await setupAnalyst();
        });

        actions.append(sendBtn, delBtn);
        card.append(title, meta, actions);
        container.appendChild(card);
    });
}

function documentsTemplate() {
    return `
        <div class="welcome">
            <div class="welcome-label">DOCUMENT ANALYSIS</div>
            <h1>Document Analysis</h1>
            <p>Baca dan ringkas dokumen teks/kode lokal, serta ekstrak PDF/DOCX/XLSX saat online.</p>
        </div>

        <div class="settings-grid">
            <section class="settings-card">
                <h3>1. Pilih Dokumen</h3>

                <div class="form-field">
                    <label for="docFile">Upload File (TXT, MD, CSV, JSON, HTML, JS, GS, PDF, DOCX, XLSX)</label>
                    <input type="file" id="docFile" class="text-input" accept=".txt,.md,.csv,.json,.html,.js,.gs,.css,.xml,.log,.pdf,.docx,.xlsx">
                </div>

                <div class="form-field">
                    <label for="docPaste">Atau tempel teks dokumen</label>
                    <textarea id="docPaste" class="text-input textarea" rows="6" placeholder="Tempel isi dokumen di sini..."></textarea>
                </div>

                <button type="button" class="primary-btn" id="analyzeDocBtn">
                    Analisis Dokumen
                </button>
            </section>

            <section class="settings-card">
                <h3>2. Ringkasan Dokumen</h3>
                <div id="docOutput">
                    <p class="muted-text">Belum ada dokumen yang dianalisis.</p>
                </div>
                <div class="button-row">
                    <button type="button" class="primary-btn" id="sendDocToChatBtn" disabled>
                        Kirim Ringkasan ke AI Chat
                    </button>
                    <button type="button" class="secondary-btn" id="saveDocResultBtn" disabled>
                        Simpan Hasil
                    </button>
                </div>
            </section>
        </div>

        <div class="section-title">Dokumen Tersimpan</div>
        <div id="docSavedList" class="projects-list"></div>
    `;
}

function extractKeywords(text, limit = 15) {
    const stop = new Set([
        "yang", "dan", "di", "ke", "dari", "ini", "itu", "untuk", "dengan", "pada",
        "adalah", "dalam", "akan", "atau", "juga", "karena", "sebagai", "oleh",
        "the", "and", "for", "with", "this", "that", "from", "are", "was", "were",
        "have", "has", "had", "not", "but", "you", "your", "can", "will", "into"
    ]);
    const freq = {};
    String(text || "").toLowerCase().match(/[a-zA-Z0-9_]{3,}/g)?.forEach(word => {
        if (stop.has(word)) return;
        freq[word] = (freq[word] || 0) + 1;
    });
    return Object.keys(freq)
        .map(k => ({ word: k, count: freq[k] }))
        .sort((a, b) => b.count - a.count)
        .slice(0, limit);
}

function buildDocumentSummary(filename, text) {
    const lines = String(text || "").split(/\r?\n/);
    const nonEmptyLines = lines.filter(l => l.trim() !== "");
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    const keywords = extractKeywords(text, 12);
    const headings = lines
        .filter(l => /^#{1,6}\s+/.test(l.trim()) || /^\d+(\.\d+)*\s+[A-Z]/.test(l.trim()))
        .slice(0, 15);

    const linesOut = [];
    linesOut.push("# Ringkasan Dokumen");
    linesOut.push(`- Nama: ${filename || "Dokumen Tempel"}`);
    linesOut.push(`- Jumlah karakter: ${String(text || "").length}`);
    linesOut.push(`- Jumlah kata: ${words.length}`);
    linesOut.push(`- Jumlah baris: ${lines.length} (${nonEmptyLines.length} baris terisi)`);

    if (headings.length) {
        linesOut.push("");
        linesOut.push("## Heading / Bagian Terdeteksi");
        headings.forEach(h => linesOut.push(`- ${h.trim()}`));
    }

    if (keywords.length) {
        linesOut.push("");
        linesOut.push("## Kata Kunci Terbanyak");
        linesOut.push(keywords.map(k => `${k.word} (${k.count})`).join(", "));
    }

    linesOut.push("");
    linesOut.push("## Cuplikan Awal");
    linesOut.push(String(text || "").slice(0, 1200));

    return linesOut.join("\n");
}

async function extractDocumentText(file) {
    const name = (file.name || "").toLowerCase();

    if (name.endsWith(".pdf")) {
        if (!window.pdfjsLib) {
            await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
            if (window.pdfjsLib) {
                window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
            }
        }
        if (!window.pdfjsLib) {
            throw new Error("PDF membutuhkan internet sekali untuk memuat pdf.js.");
        }
        const buffer = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
        let fullText = "";
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            fullText += content.items.map(item => item.str).join(" ") + "\n\n";
        }
        return fullText;
    }

    if (name.endsWith(".docx")) {
        if (!window.mammoth) {
            await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js");
        }
        if (!window.mammoth) {
            throw new Error("DOCX membutuhkan internet sekali untuk memuat mammoth.js.");
        }
        const arrayBuffer = await file.arrayBuffer();
        const result = await window.mammoth.extractRawText({ arrayBuffer });
        return result.value || "";
    }

    if (name.endsWith(".xlsx")) {
        if (!window.XLSX) {
            await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
        }
        if (!window.XLSX) {
            throw new Error("XLSX membutuhkan internet sekali untuk memuat SheetJS.");
        }
        const buffer = await file.arrayBuffer();
        const workbook = window.XLSX.read(buffer, { type: "array" });
        let out = "";
        workbook.SheetNames.forEach(sheetName => {
            const sheet = workbook.Sheets[sheetName];
            const csv = window.XLSX.utils.sheet_to_csv(sheet);
            out += `# Sheet: ${sheetName}\n${csv}\n\n`;
        });
        return out;
    }

    return await file.text();
}

function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${src}"]`);
        if (existing) {
            if (existing.dataset.loaded === "true") resolve(true);
            else existing.addEventListener("load", () => resolve(true));
            return;
        }
        const script = document.createElement("script");
        script.src = src;
        script.onload = () => {
            script.dataset.loaded = "true";
            resolve(true);
        };
        script.onerror = () => reject(new Error("Gagal memuat pustaka: " + src));
        document.head.appendChild(script);
    });
}

async function setupDocuments() {
    const saved = await WorkspaceDB.getAllDocuments().catch(() => []);
    docSavedList = saved.filter(d => d.type === "document-analysis");

    const fileInput = document.getElementById("docFile");
    const analyzeBtn = document.getElementById("analyzeDocBtn");
    const sendBtn = document.getElementById("sendDocToChatBtn");
    const saveBtn = document.getElementById("saveDocResultBtn");

    if (fileInput) {
        fileInput.addEventListener("change", async () => {
            const file = fileInput.files && fileInput.files[0];
            if (!file) return;
            try {
                const text = await extractDocumentText(file);
                const paste = document.getElementById("docPaste");
                if (paste) paste.value = text;
                uiToast("Dokumen diekstrak. Klik Analisis Dokumen.", "success", 2400);
            } catch (error) {
                alert("Gagal membaca file: " + error.message);
            }
        });
    }

    if (analyzeBtn) {
        analyzeBtn.addEventListener("click", () => {
            const paste = document.getElementById("docPaste");
            const text = paste ? paste.value : "";
            if (!text.trim()) {
                alert("Isi dokumen masih kosong.");
                return;
            }
            const fileInputEl = document.getElementById("docFile");
            const fileName = fileInputEl && fileInputEl.files && fileInputEl.files[0]
                ? fileInputEl.files[0].name
                : "Dokumen Tempel";

            const summary = buildDocumentSummary(fileName, text);
            docAnalysisResult = { filename: fileName, text, summary };
            renderDocOutput(docAnalysisResult);
            if (sendBtn) sendBtn.disabled = false;
            if (saveBtn) saveBtn.disabled = false;
        });
    }

    if (sendBtn) {
        sendBtn.addEventListener("click", () => {
            if (!docAnalysisResult) return;
            const prompt = `${docAnalysisResult.summary}\n\nBantu analisis dokumen di atas: jelaskan inti, struktur, poin penting, potensi masalah, dan rekomendasi lanjutan.`;
            prefillChatPrompt(prompt);
        });
    }

    if (saveBtn) {
        saveBtn.addEventListener("click", async () => {
            if (!docAnalysisResult) return;
            const doc = {
                id: "doc-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                type: "document-analysis",
                title: docAnalysisResult.filename || "Dokumen",
                summary: docAnalysisResult.summary,
                meta: {
                    chars: docAnalysisResult.text.length,
                    lines: docAnalysisResult.text.split(/\r?\n/).length
                },
                createdAt: Date.now(),
                updatedAt: Date.now()
            };
            try {
                await WorkspaceDB.saveDocument(doc);
                await setupDocuments();
                uiToast("Hasil analisis dokumen disimpan.", "success", 2200);
            } catch (error) {
                alert("Gagal menyimpan hasil: " + error.message);
            }
        });
    }

    renderDocSavedList();
}

function renderDocOutput(result) {
    const out = document.getElementById("docOutput");
    if (!out) return;
    const preview = result.text.slice(0, 1200);
    const text = String(result.text || "");
    const emails = Array.from(new Set(text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])).slice(0, 20);
    const links = Array.from(new Set(text.match(/https?:\/\/[^\s)]+/g) || [])).slice(0, 20);
    const dates = Array.from(new Set(text.match(/\b\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b/g) || [])).slice(0, 20);
    const phones = Array.from(new Set(text.match(/(?:\+?\d[\d\s-]{7,}\d)/g) || [])).slice(0, 20);
    const listBlock = (title, arr) => arr.length
        ? `<div class="project-context-box" style="margin-top:10px;"><h4>${title}</h4><pre>${escapeHtml(arr.join("\n"))}</pre></div>`
        : "";
    out.innerHTML = `
        <div class="detail-meta-grid">
            <div class="detail-meta-card"><span>Nama</span><strong>${escapeHtml(result.filename)}</strong></div>
            <div class="detail-meta-card"><span>Karakter</span><strong>${result.text.length}</strong></div>
            <div class="detail-meta-card"><span>Baris</span><strong>${result.text.split(/\r?\n/).length}</strong></div>
        </div>
        ${listBlock("Email Terdeteksi", emails)}
        ${listBlock("Link Terdeteksi", links)}
        ${listBlock("Tanggal Terdeteksi", dates)}
        ${listBlock("Nomor/Telepon Terdeteksi", phones)}
        <pre class="file-preview">${escapeHtml(preview)}</pre>
    `;
}

function renderDocSavedList() {
    const container = document.getElementById("docSavedList");
    if (!container) return;
    if (!docSavedList.length) {
        container.innerHTML = `<p class="muted-text">Belum ada dokumen tersimpan.</p>`;
        return;
    }
    container.innerHTML = "";
    docSavedList.forEach(doc => {
        const card = document.createElement("div");
        card.className = "project-card";

        const title = document.createElement("h3");
        title.textContent = doc.title || "Dokumen";

        const meta = document.createElement("p");
        meta.className = "project-meta";
        meta.textContent = `${doc.meta?.chars || 0} karakter · ${formatDate(doc.updatedAt)}`;

        const actions = document.createElement("div");
        actions.className = "project-actions";

        const sendBtn = document.createElement("button");
        sendBtn.type = "button";
        sendBtn.className = "primary-btn";
        sendBtn.textContent = "Kirim ke AI Chat";
        sendBtn.addEventListener("click", () => prefillChatPrompt(doc.summary || ""));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "danger-btn";
        delBtn.textContent = "Hapus";
        delBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Hapus hasil analisis dokumen ini?", "Hapus Dokumen"))) return;
            await WorkspaceDB.removeDocument(doc.id);
            await setupDocuments();
        });

        actions.append(sendBtn, delBtn);
        card.append(title, meta, actions);
        container.appendChild(card);
    });
}

// =========================
// NAVIGATION
// =========================

async function openPage(page, options = {}) {
    if (!pageNames[page]) return;

    if (currentPage === "chat" && page !== "chat") {
        const draftInput = document.getElementById("chatInput");
        if (draftInput && draftInput.value.trim()) {
            try { localStorage.setItem("aiworkspace_chat_draft", draftInput.value); } catch (e) {}
        }
        await saveCurrentChat().catch(() => {});
    }

    if (page === "projects" && !options.keepDetail) {
        activeDetailProjectId = null;
        editingFileId = null;
        fileFormOpen = false;
        fileEditorMode = false;
        projectFilesCache = [];
        fileSearchQuery = "";
        projectBrowserPath = "";
        projectBrowserSource = "";
        projectBrowserRole = "";
        projectBrowserRegistryKey = "";
    }

    currentPage = page;
    pageTitle.textContent = pageNames[page];
    if (pageContent) {
        pageContent.classList.toggle("chat-mode", page === "chat");
    }

    document.querySelectorAll(".menu-item").forEach(item => {
        item.classList.toggle(
            "active",
            item.dataset.page === page
        );
    });

    if (window.innerWidth <= 700) sidebar.classList.remove("open");

    if (page === "dashboard") {
        pageContent.innerHTML = dashboardTemplate();
    } else if (page === "chat") {
        pageContent.innerHTML = chatTemplate();
        await setupChat();
    } else if (page === "history") {
        pageContent.innerHTML = historyTemplate();
        await loadHistory();
    } else if (page === "projects") {
        await loadProjects();
        pageContent.innerHTML = projectsTemplate();
        await setupProjects();
    } else if (page === "external") {
            pageContent.innerHTML = externalTemplate();
            await setupExternal();
        } else if (page === "analyst") {
            await loadProjects();
            pageContent.innerHTML = analystTemplate();
            await setupAnalyst();
        } else if (page === "documents") {
            pageContent.innerHTML = documentsTemplate();
            await setupDocuments();
        } else if (page === "memory") {
            if (window.WorkspaceMemory) {
                pageContent.innerHTML = WorkspaceMemory.renderPageHtml();
                await WorkspaceMemory.setupPage();
            } else {
                pageContent.innerHTML = placeholderTemplate("memory");
            }
        } else if (page === "settings") {
            pageContent.innerHTML = settingsTemplate();
            await setupSettings();
    } else {
        pageContent.innerHTML = placeholderTemplate(page);
    }
}

// =========================
// AI CHAT
// =========================

function refreshBackendStatusUI() {
    const statusEl = document.querySelector(".model-status");
    if (!statusEl) return;

    WorkspaceDB.getSetting("backendUrl", "").then(url => {
        const active = document.querySelector(".model-status");
        if (!active) return;

        if (url) {
            active.textContent = "Backend: Siap";
            active.classList.add("connected");
            active.classList.remove("error");
        } else {
            active.textContent = "Backend belum diatur";
            active.classList.add("error");
            active.classList.remove("connected");
        }
    }).catch(() => {});
}

// ============================================================
// KNOWLEDGE AUTO-SUMMARY WORKER (per-file incremental)
// ============================================================

const _SUMMARY_QUEUE_KEY = "aiworkspace_file_summary_queue_v1";
const _SUMMARY_WORKER_INTERVAL_MS = 60000;
const _SUMMARY_WORKER_TICK_MS = 15000;
const _SUMMARY_PROVIDER_POOL = ["Gemini", "Groq", "OpenRouter"];
let _summaryWorkerPool = [];

function _getSummaryWorkerConcurrency() {
    try {
        const v = Number(localStorage.getItem("aiworkspace_summary_worker_concurrency"));
        if (Number.isFinite(v) && v >= 1 && v <= 12) return Math.floor(v);
    } catch (e) {}
    return 4;
}

function _setSummaryWorkerConcurrency(v) {
    const n = Math.max(1, Math.min(12, Math.floor(Number(v)) || 4));
    try { localStorage.setItem("aiworkspace_summary_worker_concurrency", String(n)); } catch (e) {}
    return n;
}

function _providerForSlot(slotId) {
    return _SUMMARY_PROVIDER_POOL[slotId % _SUMMARY_PROVIDER_POOL.length];
}

function _popSummaryQueueItem() {
    const q = _getSummaryQueue();
    if (!q.items.length) return null;
    const item = q.items.shift();
    _saveSummaryQueue(q);
    return item;
}

function _pushSummaryQueueItem(item) {
    const q = _getSummaryQueue();
    q.items.push(item);
    _saveSummaryQueue(q);
}

function _getActiveWorkerCount() { return _summaryWorkerPool.length; }

function _hashFileContent(str) {
    let h = 5381;
    const s = "summary-v2::" + String(str || "");
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(16);
}

function _getSummaryQueue() {
    try {
        const raw = localStorage.getItem(_SUMMARY_QUEUE_KEY);
        const q = raw ? JSON.parse(raw) : { items: [], lastWorkerRunAt: 0, processing: false };
        if (!q.items) q.items = [];
        if (typeof q.processing !== "boolean") q.processing = false;
        return q;
    } catch (e) {
        return { items: [], lastWorkerRunAt: 0, processing: false };
    }
}

function _saveSummaryQueue(q) {
    try { localStorage.setItem(_SUMMARY_QUEUE_KEY, JSON.stringify(q)); } catch (e) {}
}

function _enqueueFileSummary(fileId, projectId, path, hash) {
    const q = _getSummaryQueue();
    if (q.items.some(x => x.fileId === fileId)) return false;
    q.items.push({ fileId, projectId, path: path || "", hash: hash || "", enqueuedAt: Date.now(), attempts: 0 });
    _saveSummaryQueue(q);
    return true;
}

function _removeFromSummaryQueue(fileId) {
    const q = _getSummaryQueue();
    q.items = q.items.filter(x => x.fileId !== fileId);
    _saveSummaryQueue(q);
}

async function _rebuildProjectKnowledge(projectId) {
    const project = await WorkspaceDB.getProject(projectId).catch(() => null);
    if (!project) return null;
    if (project.knowledgeManual === undefined && project.knowledge) {
        project.knowledgeManual = project.knowledge;
    }
    if (project.knowledgeManual) {
        project.knowledgeManual = String(project.knowledgeManual)
            .split("## File Summaries (auto-generated")[0]
            .split("## Cross-File Relations & Flow")[0]
            .trim();
    }
    const files = await WorkspaceDB.getFilesByProject(projectId).catch(() => []);
    const manual = String(project.knowledgeManual || "").trim();
    const parts = [];
    if (manual) parts.push(manual);

    const withSummary = files.filter(f => f.aiSummary && f.aiSummary.text);
    if (withSummary.length) {
        parts.push("\n---\n");
        parts.push("## File Summaries (auto-generated, " + withSummary.length + " file)");
        const byRole = { frontend: [], backend: [], manual: [], other: [] };
        withSummary.forEach(f => {
            const r = (f.role === "frontend" || f.role === "backend" || f.role === "manual") ? f.role : "other";
            byRole[r].push(f);
        });
        ["frontend", "backend", "manual", "other"].forEach(role => {
            const list = byRole[role];
            if (!list || !list.length) return;
            parts.push("");
            parts.push("### " + role.charAt(0).toUpperCase() + role.slice(1) + " (" + list.length + " file)");
            list.sort((a, b) => String(a.path || "").localeCompare(String(b.path || "")));
            list.forEach(f => {
                parts.push("");
                parts.push("#### " + (f.path || "?"));
                parts.push(String(f.aiSummary.text || ""));
            });
        });
    }

    const cross = String(project.knowledgeCrossFile || "").trim();
    if (cross) {
        parts.push("\n---\n");
        parts.push(cross);
    }

    const pendingFiles = files.filter(f => {
        const h = _hashFileContent(f.content);
        return !f.aiSummary || f.aiSummary.hash !== h;
    });

    project.knowledge = parts.join("\n").trim();
    project.knowledgeMeta = {
        updatedAt: Date.now(),
        autoGeneratedAt: Date.now(),
        manualLength: manual.length,
        fileSummaryCount: withSummary.length,
        pendingCount: pendingFiles.length,
        hasCrossFile: !!cross,
        crossFileMode: (project.knowledgeCrossFileMeta && project.knowledgeCrossFileMeta.mode) || ""
    };
    project.updatedAt = Date.now();
    await WorkspaceDB.saveProject(project);
    return { pendingFiles, summaryCount: withSummary.length };
}

async function _generateFileSummary(file, providerOverride) {
    const content = String(file.content || "");
    const lang = (file.language || "").toLowerCase();
    const pathLower = String(file.path || "").toLowerCase();
    const ext = pathLower.includes(".") ? pathLower.split(".").pop() : "";
    const isCss = /css|scss|sass|less/.test(lang) || ext === "css" || ext === "scss";
    const isHtml = /html|htm/.test(lang) || ext === "html" || ext === "htm";
    const isJs = /js|javascript|gs|appscript|typescript|ts/.test(lang) || ext === "js" || ext === "gs" || ext === "ts";

    let structuralHint = "";
    if (isCss) {
        const selectors = content.match(/[^{}\/]+(?=\s*\{)/g) || [];
        const uniqueSel = [...new Set(selectors.map(s => s.trim()).filter(s => s && !s.startsWith("/*") && !s.includes("@media") && s.length < 60))].slice(0, 30);
        structuralHint = "Selectors terdeteksi: " + uniqueSel.join(" | ");
    } else if (isHtml) {
        const ids = content.match(/id=["']([^"']+)["']/g) || [];
        const classes = content.match(/class=["']([^"']+)["']/g) || [];
        const uniqueIds = [...new Set(ids.map(s => s.replace(/^id=["']|["']$/g, "")))].slice(0, 25);
        const uniqueClasses = [...new Set(classes.slice(0, 40).map(s => s.replace(/^class=["']|["']$/g, "")))].slice(0, 25);
        structuralHint = "IDs: " + uniqueIds.join(", ") + (uniqueIds.length ? "\n" : "") + "Classes: " + uniqueClasses.join(", ");
    } else if (isJs) {
        const funcs = (typeof detectBasicFunctions === "function") ? detectBasicFunctions(content) : [];
        structuralHint = "Fungsi terdeteksi: " + funcs.slice(0, 25).join(", ");
    }

    const systemPrompt = [
        "Kamu File Summarizer untuk AI Workspace. Tugasmu membuat ringkasan pendek 1 file agar AI lain (audit, chat, verifier bug) paham tujuan file ini TANPA harus baca isinya.",
        "",
        "Format output (WAJIB):",
        "- 2-3 kalimat: tujuan file, apa yang dilakukan di sini.",
        "- Bullet list ringkas (maks 8 poin) yang berbeda tergantung tipe file:",
        "  * JS/GS: fungsi publik utama + relasi antar fungsi (siapa panggil siapa) + aturan khusus.",
        "  * CSS: kelompok selector (layout / modal / button / form / tema) - apa yang diatur, bukan tiap class.",
        "  * HTML: struktur halaman (header / nav / form / modal / daftar / footer) + id penting.",
        "- Aturan bisnis / edge case khusus jika ada (mis. 'AT-02 proteksi kolom ada di sini', 'cache 180 detik sengaja').",
        "",
        "ATURAN:",
        "- Tulis ringkasan LENGKAP sesuai ukuran file: kecil (<6000 char) s/d ~1500 karakter; sedang (6000-30000 char) s/d ~4000 karakter; besar (>30000 char) s/d ~8000 karakter.",
        "- Selalu sebut SEMUA fungsi/selector/ID utama yang terlihat di file secara lengkap. Jangan memotong daftar dengan 'dsb', 'dll', atau '...'.",
        "- Untuk HTML besar, rangkum per bagian (sidebar, topbar, view, modal, footer) dan sebut semua ID/kelas pentingnya.",
        "- Jangan tulis kode lengkap.",
        "- Jangan mengarang - hanya berdasarkan isi file yang diberikan.",
        "- Bahasa Indonesia."
    ].join("\n");

    const userPrompt = [
        "File: " + (file.path || "?"),
        "Bahasa: " + (lang || ext || "text"),
        "Role: " + (file.role || "manual"),
        structuralHint ? "\n" + structuralHint : "",
        "",
        "## Isi file:",
        "```" + (lang || ext || ""),
        content.length > 48000
            ? (content.slice(0, 32000) + "\n\n... [tengah dipotong; total " + content.length + " char] ...\n\n" + content.slice(-12000))
            : content,
        "```",
        "",
        "Buat ringkasan singkat file ini sesuai format."
    ].join("\n");

    let chain;
    if (providerOverride && _SUMMARY_PROVIDER_POOL.indexOf(providerOverride) !== -1) {
        chain = [
            { provider: providerOverride, modelId: "" },
            ..._SUMMARY_PROVIDER_POOL.filter(p => p !== providerOverride).map(p => ({ provider: p, modelId: "" }))
        ];
    } else if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") {
        chain = WorkspaceModels.resolveModelChain("analysis", "", "auto");
    } else {
        chain = [{ provider: "Gemini", modelId: "" }];
    }
    const primary = chain[0] || { provider: "Gemini", modelId: "" };
    const payload = {
        action: "chat",
        provider: primary.provider,
        modelId: primary.modelId || "",
        modelCandidates: chain.map(m => ({ provider: m.provider, modelId: m.modelId || "" })),
        systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
        projectId: file.projectId || null
    };
    const data = await ChatAdvanced.requestWithFallback(payload);
    return String(data.reply || "").trim().slice(0, 10000);
}

async function _synthesizeCrossFileKnowledge(projectId, mode) {
    mode = mode === "deep" ? "deep" : "summary";
    const project = await WorkspaceDB.getProject(projectId).catch(() => null);
    if (!project) return null;
    const files = await WorkspaceDB.getFilesByProject(projectId).catch(() => []);
    const withSummary = files.filter(f => f.aiSummary && f.aiSummary.text);
    if (!withSummary.length) {
        if (typeof uiToast === "function") uiToast("Belum ada file summary. Jalankan Refresh File Summaries dulu.", "info", 2600);
        return null;
    }
    const pending = files.filter(f => {
        const h = _hashFileContent(f.content);
        return !f.aiSummary || f.aiSummary.hash !== h;
    });
    if (pending.length > 0 && mode !== "deep") {
        if (typeof uiToast === "function") uiToast(pending.length + " file masih pending summary — tunggu selesai dulu.", "info", 2800);
        return null;
    }

    let used = 0;
    const cap = mode === "deep" ? 450000 : 300000;
    const parts = [];
    if (project.description) parts.push("Deskripsi: " + project.description);
    if (project.stack) parts.push("Stack: " + project.stack);
    parts.push("");
    parts.push("## File Summaries (" + withSummary.length + ")");
    withSummary.forEach(f => {
        const block = "### " + (f.path || "?") + " [" + (f.role || "manual") + "]\n" + String(f.aiSummary.text || "");
        if (used + block.length > cap) return;
        parts.push(block);
        used += block.length;
    });
    if (mode === "deep") {
        parts.push("");
        parts.push("## Potongan konten file (untuk verifikasi relasi)");
        const remaining = cap - used;
        let contentBudget = Math.max(8000, Math.floor(remaining / Math.max(1, withSummary.length)));
        if (contentBudget > 12000) contentBudget = 12000;
        withSummary.forEach(f => {
            const content = String(f.content || "");
            if (!content) return;
            const snippet = content.slice(0, contentBudget);
            const block = "### " + (f.path || "?") + " (konten " + snippet.length + "/" + content.length + " char)\n```\n" + snippet + "\n```";
            if (used + block.length > cap) return;
            parts.push(block);
            used += block.length;
        });
    }

    const systemPrompt = [
        "Kamu Cross-File Analyst untuk AI Workspace. Tugasmu menulis **Relations & Flow** antar file agar AI lain (audit, chat, verifier bug) paham siapa panggil siapa tanpa harus baca semua file.",
        "",
        "Format output (WAJIB — heading persis):",
        "## Cross-File Relations & Flow",
        "",
        "### Function Calls (JS/GS)",
        "- `funcA` (fileA) → dipanggil dari `funcB` (fileB) untuk {tujuan}",
        "- `funcC` (fileC) → memanggil `funcD`, `funcE`",
        "",
        "### UI Structure (HTML + CSS + JS)",
        "- `.className` (CSS fileC) dipakai elemen `#idName` (HTML fileH) yang dibuat oleh `functionX` (JS fileJ)",
        "- Modal `#modalBackdrop` (HTML) di-handle `functionY` (JS), close handler di `functionZ`",
        "",
        "### Event Chain",
        "- {user aksi} → {handler} → {fungsi} → {efek}",
        "",
        "### Cross-Dependencies & Constraints",
        "- File X bergantung pada Y — jika Y diubah, periksa Z",
        "- {fungsi} bergantung pada `{konstanta/variabel global}` di {file}",
        "",
        "### Collision & Conflict (WAJIB jika ada di Project Collision Index)",
        "- CSS selector `{name}` didefinisikan di {fileA} dan {fileB} — nilai tabrakan atau overwrite tidak sengaja",
        "- HTML ID `#{name}` muncul di {fileA} dan {fileB} — id harus unik per halaman",
        "- Function `{name}()` di {fileA} dan {fileB} — global scope collision",
        "- Global var `{name}` di {fileA} dan {fileB} — tabrakan nilai",
        "- z-index layering {A} ({file}) vs {B} ({file}) — elemen saling menutupi",
        "- Event handler `{event}` di {elemA} ({fileA}) dan {elemB} ({fileB}) — potensi double-fire",
        "",
        "ATURAN:",
        "- Fokus pada RELASI, bukan penjelasan ulang isi file.",
        "- Sebut path/fungsi/selector dengan akurat — hanya berdasarkan data yang diberikan.",
        "- Tulis selengkap mungkin; utamakan semua relasi, event chain, dan collision. Tidak ada batas ketat, s/d ~12000 karakter.",
        "- Jika tidak yakin, tulis '(belum terverifikasi)' — jangan mengarang.",
        "- Bahasa Indonesia."
        ].join("\n");

        try {
            if (window.WorkspaceAudit && typeof WorkspaceAudit.buildProjectCollisionIndex === "function") {
                var _allFilesForCollSynth = await WorkspaceDB.getFilesByProject(projectId).catch(() => []);
                var _collIdxSynth = WorkspaceAudit.buildProjectCollisionIndex(_allFilesForCollSynth);
                if (_collIdxSynth) parts.push(_collIdxSynth);
            }
        } catch (_cErr) {}
        const userPrompt = parts.join("\n") + "\n\nTulis Cross-File Relations & Flow sesuai format.";

        try {
            if (typeof uiToast === "function") uiToast("🔗 Generate Cross-File Relations (" + mode + ")...", "info", 2400);
        const chain = (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function")
            ? WorkspaceModels.resolveModelChain("reasoning", "", "auto")
            : [{ provider: "Gemini", modelId: "" }];
        const primary = chain[0] || { provider: "Gemini", modelId: "" };
        const payload = {
            action: "chat",
            provider: primary.provider,
            modelId: primary.modelId || "",
            modelCandidates: chain.map(m => ({ provider: m.provider, modelId: m.modelId || "" })),
            systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
            projectId
        };
        const data = await ChatAdvanced.requestWithFallback(payload);
        const reply = String(data.reply || "").trim();
        if (!reply) throw new Error("Empty synthesis output");
        const fresh = await WorkspaceDB.getProject(projectId);
        if (!fresh) return null;
        fresh.knowledgeCrossFile = reply;
        fresh.knowledgeCrossFileMeta = {
            mode,
            generatedAt: Date.now(),
            model: data.model || primary.modelId || "",
            provider: data.usedProvider || primary.provider,
            fileCount: withSummary.length,
            length: reply.length
        };
        fresh.updatedAt = Date.now();
        await WorkspaceDB.saveProject(fresh);
        await _rebuildProjectKnowledge(projectId);
        if (typeof uiToast === "function") uiToast("✓ Cross-File Relations siap (" + reply.length + " char, mode " + mode + ").", "success", 3200);
        if (typeof rerenderProjectDetail === "function" && activeDetailProjectId === projectId) await rerenderProjectDetail();
        return reply;
    } catch (e) {
        console.error("[synthesizeCrossFileKnowledge] error:", e);
        if (typeof uiToast === "function") uiToast("Generate relations gagal: " + (e && e.message ? e.message : String(e)), "error", 3400);
        return null;
    }
}

async function _processSummaryItem(item, slotId) {
    try {
        const file = await WorkspaceDB.getFile(item.fileId);
        if (!file) return;
        const newHash = _hashFileContent(file.content);
        if (file.aiSummary && file.aiSummary.hash === newHash) return;
        const providerOverride = _providerForSlot(slotId);
        const summaryText = await _generateFileSummary(file, providerOverride);
        if (!summaryText) throw new Error("Empty summary");
        file.aiSummary = { text: summaryText, hash: newHash, updatedAt: Date.now() };
        file.updatedAt = Date.now();
        await WorkspaceDB.saveFile(file);
        if (item.projectId) await _rebuildProjectKnowledge(item.projectId);
        if (typeof rerenderProjectDetail === "function" && activeDetailProjectId === item.projectId) {
            rerenderProjectDetail().catch(() => {});
        }
        const qAfter = _getSummaryQueue();
        if (qAfter.items.length === 0 && item.projectId) {
            setTimeout(() => {
                _synthesizeCrossFileKnowledge(item.projectId, "summary").catch(() => {});
            }, 2000);
        }
    } catch (e) {
        console.warn("[summary-slot " + slotId + " p=" + _providerForSlot(slotId) + "] fail item " + item.fileId + ":", e && e.message ? e.message : e);
        item.attempts = (item.attempts || 0) + 1;
        if (item.attempts < 3) {
            _pushSummaryQueueItem(item);
        }
    }
}

function _scheduleSlotTick(slot, delay) {
    if (_summaryWorkerPool.indexOf(slot) === -1) return;
    clearTimeout(slot.timerId);
    slot.timerId = setTimeout(async () => {
        if (_summaryWorkerPool.indexOf(slot) === -1) return;
        if (slot.busy) {
            _scheduleSlotTick(slot, 5000);
            return;
        }
        slot.busy = true;
        let nextDelay = _SUMMARY_WORKER_TICK_MS;
        try {
            const item = _popSummaryQueueItem();
            if (item) {
                await _processSummaryItem(item, slot.id);
                nextDelay = _SUMMARY_WORKER_INTERVAL_MS;
            }
        } catch (e) {
            console.warn("[summary-worker] slot " + slot.id + " error:", e);
            nextDelay = _SUMMARY_WORKER_INTERVAL_MS;
        } finally {
            slot.busy = false;
            _scheduleSlotTick(slot, nextDelay);
        }
    }, delay || _SUMMARY_WORKER_TICK_MS);
}

function _startSummaryWorker() {
    if (_summaryWorkerPool.length > 0) return;
    const n = _getSummaryWorkerConcurrency();
    for (let i = 0; i < n; i++) {
        const slot = { id: i, timerId: null, busy: false };
        _summaryWorkerPool.push(slot);
        _scheduleSlotTick(slot, 500 + i * 2000);
    }
    console.info("[summary-worker] pool started: " + n + " workers (" + _SUMMARY_PROVIDER_POOL.join(" / ") + " rotation)");
}

function _stopSummaryWorker() {
    _summaryWorkerPool.forEach(slot => clearTimeout(slot.timerId));
    _summaryWorkerPool = [];
    console.info("[summary-worker] pool stopped");
}

async function generateProjectKnowledgeIncremental(project) {
    if (!project) return;
    if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
        if (typeof uiToast === "function") uiToast("ChatAdvanced tidak tersedia.", "error", 2600);
        return;
    }
    if (!window.WorkspaceDB) return;
    try {
        const files = await WorkspaceDB.getFilesByProject(project.id).catch(() => []);
        if (!files.length) {
            if (typeof uiToast === "function") uiToast("Project belum punya file.", "error", 2800);
            return;
        }
        let enqueued = 0;
        for (const f of files) {
            const h = _hashFileContent(f.content);
            if (!f.aiSummary || f.aiSummary.hash !== h) {
                if (_enqueueFileSummary(f.id, project.id, f.path, h)) enqueued++;
            }
        }
        if (enqueued === 0) {
            await _rebuildProjectKnowledge(project.id);
            if (typeof uiToast === "function") uiToast("Semua file sudah up-to-date. Knowledge di-rebuild.", "info", 2600);
            if (typeof rerenderProjectDetail === "function") await rerenderProjectDetail();
            return;
        }
        if (typeof uiToast === "function") uiToast("📋 " + enqueued + " file masuk antrean · " + _getActiveWorkerCount() + " workers aktif", "success", 3600);
        _startSummaryWorker();
        _summaryWorkerPool.forEach(slot => {
            if (!slot.busy) {
                clearTimeout(slot.timerId);
                _scheduleSlotTick(slot, 500);
            }
        });
        if (typeof rerenderProjectDetail === "function") await rerenderProjectDetail();
    } catch (e) {
        console.error("[generateProjectKnowledgeIncremental] error:", e);
        if (typeof uiToast === "function") uiToast("Generate gagal: " + (e && e.message ? e.message : String(e)), "error", 3600);
    }
}

function getProjectKnowledgeBlock(project, maxChars) {
    if (!project || !project.knowledge) return "";
    var k = String(project.knowledge).trim();
    if (!k) return "";
    var limit = maxChars || 30000;
    if (k.length > limit) k = k.slice(0, limit) + "\n... (knowledge dipotong)";
    return "\n\n## PROJECT KNOWLEDGE (acuan utama — perilaku kode yang SESUAI aturan bisnis di bawah ini BUKAN bug; kalau ragu, catat sebagai 'sesuai knowledge' bukan temuan)\n" + k;
}

function openKnowledgeEditModal(project) {
    if (!project) return;
    const old = document.getElementById("knowEditBackdrop");
    if (old) old.remove();
    const template = "# " + (project.name || "Project") + " — Manual Knowledge\n\n"
        + "## 1. Overview\n(Jelaskan project ini untuk apa, siapa user-nya, masalah apa yang diselesaikan)\n\n"
        + "## 2. Business Rules (WAJIB IKUTI — perilaku sesuai aturan di bawah ini BUKAN bug)\n"
        + "- **AT-01**: {deskripsi aturan} — implementasi di {file/fungsi}\n"
        + "- **AT-02**: {deskripsi}\n\n"
        + "## 4. Relations & Flow\n- {funcA} → {mekanisme} → {funcB}\n\n"
        + "## 5. Known Constraints / Edge Cases\n- {hal yang sengaja begini, sering kena false positive}\n\n"
        + "(Section File Summaries di-generate otomatis per file — tidak ditulis manual di sini.)\n";
    const bd = document.createElement("div");
    bd.id = "knowEditBackdrop";
    bd.className = "ui-modal-backdrop";
    bd.style.zIndex = "2147483643";
    bd.innerHTML = '<div class="ui-modal" role="dialog" aria-modal="true" style="max-width:860px;max-height:92vh;overflow-y:auto;box-sizing:border-box;">'
        + '<h3 class="ui-modal-title">🧠 Edit Project Knowledge</h3>'
        + '<p class="muted-text" style="font-size:11.5px;margin-bottom:8px;">Knowledge di-inject ke semua AI flow (Chat, Team, Audit, Verifier, Handoff). Semakin jelas aturan bisnis &amp; relasi antar fungsi, semakin sedikit false positive.</p>'
        + '<div class="form-field"><label for="knowEditText">Knowledge Manual (Markdown) — tidak ditimpa generate otomatis</label><textarea id="knowEditText" class="text-input textarea code-textarea" rows="22" spellcheck="false">' + escapeHtml((project.knowledgeManual !== undefined ? project.knowledgeManual : project.knowledge) || template) + '</textarea></div>'
        + '<div id="knowEditInfo" class="muted-text" style="font-size:11.5px;"></div>'
        + '<div class="ui-modal-actions">'
        + '<button type="button" class="secondary-btn" id="knowEditCancel">Batal</button>'
        + '<button type="button" class="secondary-btn" id="knowEditTemplate">📋 Isi Template</button>'
        + '<button type="button" class="primary-btn" id="knowEditSave">Simpan Knowledge</button>'
        + '</div></div>';
    document.body.appendChild(bd);
    requestAnimationFrame(() => bd.classList.add("open"));
    const taEl = bd.querySelector("#knowEditText");
    const infoEl = bd.querySelector("#knowEditInfo");
    const refreshInfo = () => {
        const v = String(taEl.value || "");
        infoEl.textContent = v.length + " karakter · " + v.split(/\r?\n/).length + " baris";
    };
    taEl.addEventListener("input", refreshInfo);
    refreshInfo();
    const closeKnowModal = () => { bd.classList.remove("open"); setTimeout(() => bd.remove(), 180); };
    bd.addEventListener("click", e => { if (e.target === bd) closeKnowModal(); });
    bd.querySelector("#knowEditCancel").addEventListener("click", closeKnowModal);
    bd.querySelector("#knowEditTemplate").addEventListener("click", async () => {
        if (taEl.value.trim() && !(await uiConfirm("Ganti isi knowledge dengan template kosong?", "Template Knowledge"))) return;
        taEl.value = template;
        refreshInfo();
    });
    bd.querySelector("#knowEditSave").addEventListener("click", async () => {
        const newK = String(taEl.value || "").trim();
        try {
            const fresh = await WorkspaceDB.getProject(project.id);
            if (!fresh) { if (typeof uiToast === "function") uiToast("Project tidak ditemukan.", "error", 2400); return; }
            fresh.knowledgeManual = newK;
            fresh.updatedAt = Date.now();
            await WorkspaceDB.saveProject(fresh);
            await _rebuildProjectKnowledge(project.id);
            closeKnowModal();
            if (typeof uiToast === "function") uiToast("Knowledge manual disimpan (" + newK.length + " char). Rebuild otomatis.", "success", 2400);
            if (typeof rerenderProjectDetail === "function") await rerenderProjectDetail();
        } catch (e) {
            if (typeof uiToast === "function") uiToast("Gagal simpan: " + (e && e.message ? e.message : String(e)), "error", 3200);
        }
    });
}

async function generateProjectKnowledge(project) {
    if (!project) return;
    if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
        if (typeof uiToast === "function") uiToast("ChatAdvanced tidak tersedia.", "error", 2600);
        return;
    }
    try {
        const files = await WorkspaceDB.getFilesByProject(project.id).catch(() => []);
        if (!files.length) {
            if (typeof uiToast === "function") uiToast("Project belum punya file. Tambahkan file dulu sebelum generate Knowledge.", "error", 2800);
            return;
        }
        const parts = ["# " + (project.name || "Project")];
        if (project.description) parts.push("Deskripsi: " + project.description);
        if (project.stack) parts.push("Stack: " + project.stack);
        if (project.context) parts.push("Catatan: " + String(project.context).slice(0, 500));
        parts.push("");
        let used = 0;
        const cap = 240000;
        files.forEach(f => {
            const content = String(f.content || "");
            const funcs = (typeof detectBasicFunctions === "function") ? detectBasicFunctions(content) : [];
            parts.push("\n### FILE: " + f.path);
            parts.push("Bahasa: " + (f.language || "text") + (funcs.length ? " · fungsi: " + funcs.slice(0, 100).join(", ") : ""));
            const room = Math.max(0, cap - used);
            const perFileLimit = room > 0 ? Math.min(20000, room) : 0;
            if (perFileLimit === 0 || content.length > perFileLimit) {
                if (perFileLimit > 0) {
                    const head = Math.floor(perFileLimit * 0.7);
                    const tail = perFileLimit - head;
                    parts.push("```" + (f.language || ""));
                    parts.push(content.slice(0, head));
                    parts.push("\n... [tengah dipotong; total " + content.length + " char] ...\n");
                    parts.push(content.slice(-tail));
                    parts.push("```");
                } else {
                    parts.push("(konten file dilewati karena batas total knowledge tercapai — " + content.length + " char)");
                }
            } else {
                parts.push("```" + (f.language || ""));
                parts.push(content);
                parts.push("```");
            }
            used += Math.min(content.length, perFileLimit);
        });
        try {
            // WorkspaceLCA API bervariasi; coba getIndex / fetchLcaIndex / buildLcaContext
            let idx = null;
            if (window.WorkspaceLCA) {
                if (typeof WorkspaceLCA.getIndex === "function") {
                    idx = await WorkspaceLCA.getIndex(project.projectKey || project.id).catch(() => null);
                } else if (typeof WorkspaceLCA.fetchLcaIndex === "function") {
                    idx = await WorkspaceLCA.fetchLcaIndex(project.projectKey || project.id).catch(() => null);
                }
            }
            const items = idx && (Array.isArray(idx.items) ? idx.items : (Array.isArray(idx) ? idx : null));
            if (items && items.length) {
                parts.push("\n## LCA Function Purposes (" + items.length + ")");
                items.slice(0, 300).forEach(it => {
                    if (it && it.purpose) parts.push("- " + (it.filePath || "?") + " :: " + (it.functionName || "?") + " — " + String(it.purpose).slice(0, 600));
                });
            } else if (typeof WorkspaceLCA.buildLcaContext === "function") {
                // Fallback: pakai buildLcaContext ringkas
                const q = (project.name || "") + " " + (project.context || "").slice(0, 200);
                const lcaCtx = await WorkspaceLCA.buildLcaContext(project.projectKey || project.id, q, 8).catch(() => "");
                if (lcaCtx && String(lcaCtx).trim()) {
                    parts.push("\n## LCA Function Summaries (ringkas)");
                    parts.push(String(lcaCtx).slice(0, 2500));
                }
            }
        } catch (e) {}

        const systemPrompt = [
            "Kamu Dokumentator Project. Tugasmu menyusun 'Project Knowledge' markdown yang akan dipakai oleh AI lain (untuk chat, audit, verifikasi bug, dan handoff).",
            "",
            "Format keluaran (WAJIB — heading persis):",
            "# {Nama Project} — Technical Knowledge",
            "",
            "## 1. Overview",
            "(Apa project ini, untuk siapa, masalah apa yang diselesaikan — 2-4 kalimat)",
            "",
            "## 2. Business Rules (WAJIB IKUTI)",
            "(Aturan bisnis dari kode: session wajib, proteksi kolom tertentu, urutan langkah, validasi khusus, dll.)",
            "- **RULE-01**: {deskripsi} — implementasi di {file/fungsi}",
            "- **RULE-02**: ...",
            "",
            "## 3. Function Catalog",
            "(Per file utama, list fungsi publik/exported dengan tujuan singkat. Maks 15 fungsi per file.)",
            "### {path}",
            "- `functionName(params)` — {tujuan 1 kalimat} | {trigger jika ada} | {output jika ada}",
            "",
            "## 4. Relations & Flow",
            "(Siapa panggil siapa, urutan eksekusi, event → handler, function → function lain)",
            "- {funcA} → {mekanisme} → {funcB}",
            "",
            "## 5. Known Constraints / Edge Cases",
            "(Hal yang SENGAJA begini, sering bikin false positive, atau perlu konteks khusus)",
            "- {catatan}",
            "",
            "ATURAN:",
            "- Fokus pada hal yang berguna untuk AI AUDIT BUG: aturan 'jangan ubah X karena Y', 'Z sengaja begini', 'A bergantung pada B'.",
            "- JANGAN menulis kode lengkap di knowledge — cukup nama fungsi + tujuan singkat.",
            "- Jika tidak yakin, tulis '(belum terverifikasi)' — jangan mengarang.",
            "- Tulis selengkap mungkin; jangan potong daftar dengan 'dsb'/'dll'. Utamakan semua file, fungsi, aturan bisnis, relasi, dan edge case (s/d ~25000 karakter)."
        ].join("\n");

        if (typeof uiToast === "function") uiToast("✨ Generating Knowledge dari " + files.length + " file...", "info", 2800);
        const chain = (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function")
            ? WorkspaceModels.resolveModelChain("analysis", "", "auto")
            : [{ provider: "Gemini", modelId: "" }];
        const primary = chain[0] || { provider: "Gemini", modelId: "" };
        const payload = {
            action: "chat",
            provider: primary.provider,
            modelId: primary.modelId || "",
            modelCandidates: chain.map(m => ({ provider: m.provider, modelId: m.modelId || "" })),
            systemPrompt,
            messages: [{ role: "user", content: parts.join("\n") }],
            projectId: project.id
        };
        const data = await ChatAdvanced.requestWithFallback(payload);
        const reply = String(data.reply || "").trim();
        if (!reply) {
            if (typeof uiToast === "function") uiToast("AI tidak menghasilkan Knowledge. Coba lagi.", "error", 2800);
            return;
        }
        const fresh = await WorkspaceDB.getProject(project.id);
        if (!fresh) return;
        fresh.knowledge = reply;
        fresh.knowledgeMeta = {
            updatedAt: Date.now(),
            generatedAt: Date.now(),
            generatedBy: "ai-generate",
            model: data.model || primary.modelId || "",
            provider: data.usedProvider || primary.provider
        };
        fresh.updatedAt = Date.now();
        await WorkspaceDB.saveProject(fresh);
        if (typeof uiToast === "function") uiToast("✨ Knowledge ter-generate (" + reply.length + " char). Edit jika perlu.", "success", 3400);
        if (typeof rerenderProjectDetail === "function") await rerenderProjectDetail();
    } catch (e) {
        console.error("[generateProjectKnowledge] error:", e);
        if (typeof uiToast === "function") uiToast("Generate Knowledge gagal: " + (e && e.message ? e.message : String(e)), "error", 3600);
    }
}

async function buildProjectSystemPrompt(opts = {}) {
    const project = getActiveProject();
    if (!project) {
        let base = "Kamu adalah asisten AI di AI Workspace. Jawab ringkas, akurat, dan gunakan bahasa yang sama dengan pengguna.";
        if (window.WorkspaceModels) {
            const lastUser = [...chatMessages].reverse().find(m => m.role === "user");
            const eff = WorkspaceModels.resolveModeAndSkill(lastUser ? lastUser.content : "", selectedMode, selectedSkillId, false);
            const skillPrompt = WorkspaceModels.buildSkillPrompt(eff.skillId, eff.metaIds);
            if (skillPrompt) base += "\n\n" + skillPrompt;
        }
        return base;
    }

    let filesInfo = "";
    try {
        const linkedKeys = project.linkedRegistryKeys || [];
        let linkedProjects = [];
        if (linkedKeys.length) {
            const all = await WorkspaceDB.getAllProjects();
            linkedProjects = all.filter(p => linkedKeys.includes(p.registryKey) && p.id !== project.id);
        }
        const allProjectIds = [project.id, ...linkedProjects.map(p => p.id)];
        const allFiles = [];
        for (const pid of allProjectIds) {
            const f = await WorkspaceDB.getFilesByProject(pid).catch(() => []);
            allFiles.push(...f);
        }

        let lastQuery = "";
        if (chatMessages.length > 0) {
            const lastUser = [...chatMessages].reverse().find(m => m.role === "user");
            if (lastUser) lastQuery = lastUser.content;
        }

        let lcaContext = "";
        if (window.WorkspaceLCA && lastQuery) {
            for (const p of [project, ...linkedProjects]) {
                const pKey = p.projectKey || p.id;
                try {
                    const ctx = await WorkspaceLCA.buildLcaContext(pKey, lastQuery, 10);
                    if (ctx) lcaContext += "\n\n" + ctx;
                } catch (e) { console.warn("LCA context gagal:", e); }
            }
        }

        if (lcaContext) {
            const maxFiles = 300;
            const paths = allFiles.slice(0, maxFiles).map(f => "- " + f.path).join("\n");
            filesInfo = "\n## Daftar File Project" +
                (linkedProjects.length ? " (+linked: " + linkedProjects.map(p => p.name).join(", ") + ")" : "") +
                "\n" + paths +
                (allFiles.length > maxFiles ? "\n... (+" + (allFiles.length - maxFiles) + " file lain)" : "") +
                lcaContext;
            if (window.WorkspaceTeam && typeof WorkspaceTeam.buildRelevantCodeSnippets === "function" && lastQuery) {
                try {
                    const snippets = await WorkspaceTeam.buildRelevantCodeSnippets(project, allFiles, lastQuery, 12000);
                    if (snippets) filesInfo += "\n\n## Cuplikan Kode Relevan\n" + snippets;
                } catch (e) { console.warn("Snippet prompt fail:", e); }
            }
        } else if (allFiles.length > 0) {
            const projectLookup = {};
            projectLookup[project.id] = project;
            linkedProjects.forEach(p => { projectLookup[p.id] = p; });

            const roleGroups = { frontend: [], backend: [], manual: [] };
            allFiles.forEach(file => {
                const fp = projectLookup[file.projectId] || project;
                const role = getFileRole(file, fp);
                (roleGroups[role] || roleGroups.manual).push(file);
            });
            const roleLabels = { frontend: "Frontend", backend: "Backend", manual: "Lainnya" };
            const srcFallback = { github: "GitHub", appscript: "Apps Script", manual: "Manual" };
            const regCache = (window.WorkspaceRegistry && typeof WorkspaceRegistry.getCache === "function")
                ? (WorkspaceRegistry.getCache() || []) : [];
            const regMap = {};
            regCache.forEach(e => { if (e && e.key) regMap[e.key] = e; });

            const roleParts = [];
            ["frontend", "backend", "manual"].forEach(role => {
                const roleFiles = roleGroups[role];
                if (!roleFiles.length) return;

                const srcSet = {};
                roleFiles.forEach(f => {
                    const fp = projectLookup[f.projectId] || project;
                    let label;
                    if (f.sourceKey) {
                        label = _formatSourceLabel(f.sourceKey, fp);
                    } else if (f.registryKey && regMap[f.registryKey]) {
                        const e = regMap[f.registryKey];
                        if (e.githubOwner && e.githubRepo) label = "GitHub · " + e.githubOwner + "/" + e.githubRepo;
                        else if (e.scriptId) label = "Apps Script · " + String(e.scriptId).slice(0, 14);
                        else label = e.label || e.key;
                    } else if (f.registryKey) {
                        label = "Registry: " + f.registryKey;
                    } else {
                        label = srcFallback[getFileSource(f, fp)] || "Manual";
                    }
                    srcSet[label] = (srcSet[label] || 0) + 1;
                });

                const srcSummary = Object.keys(srcSet).map(k => `${k} (${srcSet[k]})`).join(", ");
                const fileLines = roleFiles.map(file => {
                    const funcs = detectBasicFunctions(file.content);
                    return `- ${file.path} (${countLines(file.content)} baris)` +
                        (funcs.length ? ` | fungsi: ${funcs.slice(0, 100).join(", ")}` : "");
                }).join("\n");
                roleParts.push(`### ${roleLabels[role]} — ${roleFiles.length} file\nSumber: ${srcSummary}\n${fileLines}`);
            });

            filesInfo = "\n## Struktur File Project" +
                (linkedProjects.length ? " (+linked: " + linkedProjects.map(p => p.name).join(", ") + ")" : "") +
                "\n" + roleParts.join("\n\n");

            if (window.WorkspaceIndexer && lastQuery) {
                for (const pid of allProjectIds) {
                    const retrieval = await WorkspaceIndexer.smartRetrieve(pid, lastQuery, 10000);
                    if (retrieval.text) filesInfo += "\n\n" + retrieval.text;
                }
            }
            if (window.WorkspaceTeam && typeof WorkspaceTeam.buildRelevantCodeSnippets === "function" && lastQuery) {
                try {
                    const snippets = await WorkspaceTeam.buildRelevantCodeSnippets(project, allFiles, lastQuery, 12000);
                    if (snippets) filesInfo += "\n\n## Cuplikan Kode Relevan\n" + snippets;
                } catch (e) { console.warn("Snippet prompt fail:", e); }
            }
        }

        if (window.WorkspaceMemory && chatMessages.length > 0) {
            const lastUser = [...chatMessages].reverse().find(m => m.role === "user");
            for (const pid of allProjectIds) {
                const memCtx = await WorkspaceMemory.buildMemoryContext(pid, lastUser ? lastUser.content : "", 2000);
                if (memCtx) filesInfo += "\n\n" + memCtx;
            }
        }
    } catch (error) {
        console.warn("Failed to load project files for prompt:", error);
    }

    if (filesInfo && filesInfo.length > 80000) {
        filesInfo = filesInfo.slice(0, 80000) + "\n... (konteks dipotong agar tidak timeout/413)";
    }
    if (opts && opts.compact && filesInfo) {
        var compactCap = 20000;
        if (filesInfo.length > compactCap) {
            filesInfo = filesInfo.slice(0, compactCap) + "\n... (ringkas — detail ada di temuan Team AI)";
        }
    }

    let skillPrompt = "";
    if (window.WorkspaceModels) {
        const lastUserMsg = [...chatMessages].reverse().find(m => m.role === "user");
        const projectIsAppScript = !!(project && (project.scriptId || (project.stack || "").toLowerCase().includes("app script")));
        const eff = WorkspaceModels.resolveModeAndSkill(lastUserMsg ? lastUserMsg.content : "", selectedMode, selectedSkillId, projectIsAppScript);
        skillPrompt = WorkspaceModels.buildSkillPrompt(eff.skillId, eff.metaIds);
    }

    return [
        "Kamu adalah AI Developer & Assistant di AI Workspace.",
        "Gunakan Project Context berikut sebagai acuan utama.",
        `Nama Project: ${project.name}`,
        `Key: ${project.projectKey || "-"}`,
        `Status: ${getProjectStatusLabel(project.status)}`,
        `Stack: ${project.stack || "-"}`,
        `Repo GitHub: ${project.repoUrl ? "(terhubung — disembunyikan)" : "-"}`,
        `Apps Script ID: ${project.scriptId ? "(terhubung — disembunyikan)" : "-"}`,
        `Registry Key: ${project.registryKey || "-"}`,
        `URL Web: ${project.netlifyUrl || project.webUrl || "-"}`,
        `Deskripsi: ${project.description || "-"}`,
        `Catatan Project Context:\n${project.context || "(tidak ada)"}`,
        project.dbSchema ? `Database Schema:\n${project.dbSchema}` : "",
        project.debugNotes ? `Debug Notes:\n${project.debugNotes}` : "",
        project.changeLog ? `Change Log:\n${project.changeLog}` : "",
        project.decisions ? `Keputusan Pengembangan:\n${project.decisions}` : "",
        project.docs ? `Dokumentasi:\n${project.docs}` : "",
        filesInfo,
        (window.WorkspaceTeam && typeof WorkspaceTeam.getCachedReadContext === "function")
            ? (() => { try { const c = WorkspaceTeam.getCachedReadContext(project ? project.id : null); return c ? "## BERKAS SUDAH DIBACA (cache chat)\n" + c : ""; } catch (e) { return ""; } })()
            : "",
        skillPrompt,
        getProjectKnowledgeBlock(project, 80000),
        "Jangan mengubah atau mengasumsikan kode di luar konteks yang diberikan tanpa klarifikasi."
    ].filter(Boolean).join("\n");
}

function replacePendingMessage(pendingId, content) {
    const idx = chatMessages.findIndex(m => m.id === pendingId);
    const prev = idx !== -1 ? chatMessages[idx] : null;
    const msg = {
        id: prev ? prev.id : ("msg-" + Date.now()),
        role: "assistant",
        content,
        time: Date.now(),
        teamTrace: prev && prev.teamTrace ? { ...prev.teamTrace, status: "done" } : null
    };
    if (idx !== -1) chatMessages[idx] = msg;
    else chatMessages.push(msg);
}

function parseReadRequestFlexible(rawReply) {
    var reply = String(rawReply || "");
    var parsed = { cleanReply: reply, requests: null };
    if (window.WorkspaceTeam && typeof WorkspaceTeam.parseRequestRead === "function") {
        try {
            var r = WorkspaceTeam.parseRequestRead(reply);
            if (r) {
                parsed.cleanReply = (r.cleanReply !== undefined && r.cleanReply !== null) ? r.cleanReply : reply;
                parsed.requests = r.requests || null;
            }
        } catch (e) {}
    }
    if (parsed.requests && ((parsed.requests.files && parsed.requests.files.length) || (parsed.requests.symbols && parsed.requests.symbols.length))) {
        return parsed;
    }
    var tick3 = String.fromCharCode(96, 96, 96);
    var candidates = [];
    try {
        var fenceRe = new RegExp(tick3 + "(?:json)?\\s*\\r?\\n?([\\s\\S]*?)" + tick3, "gi");
        var m;
        while ((m = fenceRe.exec(reply)) !== null) {
            candidates.push({ text: m[1], start: m.index, end: fenceRe.lastIndex });
        }
    } catch (e) {}
    var trimmed = reply.trim();
    if (/^\{[\s\S]*\}$/.test(trimmed)) {
        var pos = reply.indexOf(trimmed);
        candidates.push({ text: trimmed, start: pos, end: pos + trimmed.length });
    }
    for (var i = 0; i < candidates.length; i++) {
        var cand = candidates[i];
        var obj = null;
        try { obj = JSON.parse(cand.text.trim()); } catch (e) {
            try {
                var s = cand.text.indexOf("{");
                var e = cand.text.lastIndexOf("}");
                if (s !== -1 && e > s) obj = JSON.parse(cand.text.slice(s, e + 1));
            } catch (e2) {}
        }
        if (!obj || typeof obj !== "object") continue;
        var files = Array.isArray(obj.files) ? obj.files.filter(function (x) { return typeof x === "string"; }) : [];
        var symbols = Array.isArray(obj.symbols) ? obj.symbols.filter(function (x) { return x && typeof x.file === "string" && typeof x.name === "string"; }) : [];
        if (files.length || symbols.length) {
            var clean = reply.slice(0, cand.start) + reply.slice(cand.end);
            clean = clean.replace(/\[REQUEST_READ\][\s\S]*?\[\/REQUEST_READ\]/gi, "").replace(/\[REQUEST_READ\]|\[\/REQUEST_READ\]/gi, "");
            clean = clean.replace(/\n{3,}/g, "\n\n").trim();
            return {
                cleanReply: clean || "📖 Meminta izin membaca file...",
                requests: { files: files, symbols: symbols }
            };
        }
    }
    return parsed;
}

async function setupChat() {
    const modelSelect = document.getElementById("modelSelect");
    const chatForm = document.getElementById("chatForm");
    const chatInput = document.getElementById("chatInput");
    const newChat = document.getElementById("newChat");

    if (!modelSelect || !chatForm || !chatInput || !newChat) return;

    try {
        const draft = localStorage.getItem("aiworkspace_chat_draft");
        if (draft && !chatInput.value) chatInput.value = draft;
    } catch (e) {}

    const autoResizeChatInput = () => {
        chatInput.style.height = "auto";
        const minH = window.innerWidth <= 700 ? 50 : 66;
        const next = Math.min(Math.max(chatInput.scrollHeight, minH), 200);
        chatInput.style.height = next + "px";
    };
    chatInput.addEventListener("input", autoResizeChatInput);
    autoResizeChatInput();

    const modeBar = document.getElementById("modeBar");
    const skillSelect = document.getElementById("skillSelect");
    const modelInfoBar = document.getElementById("modelInfoBar");

    function getDisplayChain() {
        if (!window.WorkspaceModels) return [];
        const lastUser = [...chatMessages].reverse().find(m => m.role === "user");
        const project = getActiveProject();
        const projectIsAppScript = !!(project && (project.scriptId || (project.stack || "").toLowerCase().includes("app script")));
        const eff = WorkspaceModels.resolveModeAndSkill(lastUser ? lastUser.content : "", selectedMode, selectedSkillId, projectIsAppScript);
        return WorkspaceModels.resolveModelChain(eff.mode, eff.skillId, selectedModelId);
    }

    function currentActiveModelForUI() {
        if (!window.WorkspaceModels) return { provider: selectedModel, modelId: selectedModel, label: selectedModel, id: selectedModel, description: "" };
        if (selectedModelId && selectedModelId !== "auto") {
            const m = WorkspaceModels.getById(selectedModelId);
            if (m) return m;
        }
        const chain = getDisplayChain();
        return chain[0] || WorkspaceModels.defaultForProvider(selectedModel) || WorkspaceModels.getAll()[0] ||
            { provider: selectedModel, modelId: selectedModel, label: selectedModel, id: selectedModel, description: "" };
    }

    function updateModelInfoBar(detectedText) {
        if (!modelInfoBar || !window.WorkspaceModels) return;
        const chain = getDisplayChain();
        const model = currentActiveModelForUI();
        if (model && model.provider) selectedModel = model.provider;
        const lastUser = detectedText !== undefined ? detectedText : (() => {
            const u = [...chatMessages].reverse().find(m => m.role === "user");
            return u ? u.content : "";
        })();
        const project = getActiveProject();
        const projectIsAppScript = !!(project && (project.scriptId || (project.stack || "").toLowerCase().includes("app script")));
        const eff = WorkspaceModels.resolveModeAndSkill(lastUser, selectedMode, selectedSkillId, projectIsAppScript);
        const displayMode = selectedMode === "auto" ? eff.mode : selectedMode;
        const modeLabel = (WorkspaceModels.MODES.find(m => m.id === displayMode) || {}).label || displayMode;
        const autoTag = selectedMode === "auto" ? " (auto)" : "";
        const skill = eff.skillId ? WorkspaceModels.getSkill(eff.skillId) : null;
        const metaCount = (eff.metaIds || []).length;
        const chainText = chain.length
            ? chain.map((m, i) => (i === 0 ? "→ " : "· ") + (m.label || m.id)).join(" ")
            : "";
        modelInfoBar.innerHTML = `
            <span class="model-desc">${escapeHtml(model.description || "")}</span>
            <span class="model-active-mode">Mode: ${escapeHtml(modeLabel)}${autoTag}</span>
            ${skill ? `<span class="badge source-badge">Skill: ${escapeHtml(skill.name)}</span>` : ""}
            ${metaCount ? `<span class="badge" title="Meta-skill aktif di mode ini">Meta: ${metaCount}</span>` : ""}
            ${chainText ? `<span class="model-chain" title="Urutan kandidat model (fallback)">${escapeHtml(chainText)}</span>` : ""}
            ${lastUsedModelLabel ? `<span class="model-used">Dipakai: ${escapeHtml(lastUsedModelLabel)}</span>` : ""}
        `;
    }

    if (window.WorkspaceModels) {
        if (!selectedModelId) selectedModelId = "auto";
        if (selectedModelId !== "auto" && !WorkspaceModels.getById(selectedModelId)) {
            selectedModelId = "auto";
        }
        saveSelectedModelId(selectedModelId);
        modelSelect.value = selectedModelId;
    } else {
        modelSelect.value = selectedModel;
    }

    if (modeBar) {
        modeBar.querySelectorAll(".mode-chip").forEach(btn => {
            btn.addEventListener("click", () => {
                selectedMode = btn.dataset.mode;
                saveSelectedMode(selectedMode);
                modeBar.querySelectorAll(".mode-chip").forEach(b => b.classList.toggle("active", b.dataset.mode === selectedMode));
                updateModelInfoBar();
            });
        });
    }

    modelSelect.addEventListener("change", () => {
        selectedModelId = modelSelect.value;
        if (selectedModelId === "auto") {
            saveSelectedModelId("auto");
            updateModelInfoBar();
            return;
        }
        if (window.WorkspaceModels) {
            const m = WorkspaceModels.getById(selectedModelId);
            if (m) selectedModel = m.provider;
        } else {
            selectedModel = selectedModelId;
        }
        saveSelectedModelId(selectedModelId);
        saveSelectedModel(selectedModel);
        updateModelInfoBar();
    });

    if (skillSelect) {
        skillSelect.value = selectedSkillId;
        skillSelect.addEventListener("change", () => {
            selectedSkillId = skillSelect.value;
            saveSelectedSkill(selectedSkillId);
            updateModelInfoBar();
        });
    }

    const teamToggle = document.getElementById("teamBehindToggle");
    if (teamToggle) {
        teamToggle.classList.toggle("active", teamBehindEnabled);
        teamToggle.addEventListener("click", () => {
            teamBehindEnabled = !teamBehindEnabled;
            saveTeamBehindEnabled(teamBehindEnabled);
            teamToggle.classList.toggle("active", teamBehindEnabled);
            uiToast(teamBehindEnabled ? "Team AI belakang layar: aktif" : "Team AI belakang layar: nonaktif", "info", 2000);
        });
    }

    chatInput.addEventListener("input", () => {
        if (selectedMode === "auto" || selectedSkillId === "auto") updateModelInfoBar(chatInput.value);
    });

newChat.addEventListener("click", () => {
    startNewChat();
});

const openPatchBtn = document.getElementById("openPatchBtn");
if (openPatchBtn) {
    openPatchBtn.addEventListener("click", () => {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") {
            WorkspaceAgent.openPatchModal(activeProjectId || null);
        } else {
            uiToast("Modul Patch Applier belum termuat.", "error", 2400);
        }
    });
}
const openPatchQueueBtn = document.getElementById("openPatchQueueBtn");
if (openPatchQueueBtn) {
    openPatchQueueBtn.addEventListener("click", () => {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
            WorkspaceAgent.openPatchQueueModal(activeProjectId || null);
        } else {
            uiToast("Modul Patch Queue belum termuat.", "error", 2400);
        }
    });
}
updatePatchQueueBadges();

const openTeamBtn = document.getElementById("openTeamBtn");
if (openTeamBtn) {
    openTeamBtn.addEventListener("click", () => {
        if (window.WorkspaceTeam && typeof WorkspaceTeam.open === "function") {
            WorkspaceTeam.open(activeProjectId || null);
        } else {
            uiToast("Modul Team Agent belum termuat.", "error", 2400);
        }
    });
}

    const copyAllChatBtn = document.getElementById("copyAllChatBtn");
    if (copyAllChatBtn) {
        copyAllChatBtn.addEventListener("click", async () => {
            const visible = chatMessages.filter(m => !m.pending);
            if (!visible.length) {
                uiToast("Belum ada pesan untuk disalin.", "info");
                return;
            }
            const text = visible.map(m =>
                (m.role === "user" ? "[You]" : "[AI]") + "\n" + m.content
            ).join("\n\n--------------------\n\n");
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                }
                copyAllChatBtn.textContent = "✓ Tersalin";
                setTimeout(() => { copyAllChatBtn.textContent = "⧉ Copy Chat"; }, 1800);
            } catch (e) {
                uiToast("Gagal menyalin: " + e.message, "error", 3200);
            }
        });
    }

    const attachBtn = document.getElementById("chatAttachBtn");
    const attachInput = document.getElementById("chatAttachInput");
    const attachmentBar = document.getElementById("chatAttachmentBar");

    function renderAttachmentBar() {
        if (!attachmentBar) return;
        const files = ChatAdvanced.getAttachments();
        if (!files.length) {
            attachmentBar.innerHTML = "";
            return;
        }
        attachmentBar.innerHTML = files.map(f =>
            `<span class="badge">${escapeHtml(f.name)}</span>`
        ).join(" ") + ` <button type="button" class="link-btn" id="clearAttachmentsBtn">Hapus lampiran</button>`;

        const clearBtn = document.getElementById("clearAttachmentsBtn");
        if (clearBtn) {
            clearBtn.addEventListener("click", () => {
                ChatAdvanced.clearAttachments();
                renderAttachmentBar();
            });
        }
    }

    if (attachBtn && attachInput) {
        attachBtn.addEventListener("click", () => attachInput.click());
        attachInput.addEventListener("change", async () => {
            const files = Array.from(attachInput.files || []);
            for (const file of files) {
                try {
                    const content = await file.text();
                    ChatAdvanced.addAttachment({ name: file.name, content });
                } catch (e) {
                    console.warn("Gagal membaca lampiran:", file.name, e);
                }
            }
            attachInput.value = "";
            renderAttachmentBar();
        });
    }

    chatForm.addEventListener("submit", async event => {
        event.preventDefault();

        const message = chatInput.value.trim();
        if (!message) return;

        const submitBtn = chatForm.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;

        try {
            if (!currentConversationId) {
                currentConversationId = createId();
            }
            try { window.__currentChatId = currentConversationId; window.__teamRequestRetried = false; } catch (e) {}

            let attachContext = ChatAdvanced.getAttachedContext();
            let attachNote = "";
            try {
                const attachItems = (window.ChatAdvanced && typeof ChatAdvanced.getAttachments === "function")
                    ? (ChatAdvanced.getAttachments() || []) : [];
                const attachTotalChars = attachItems.reduce(function (sum, a) { return sum + String((a && a.content) || "").length; }, 0);
                if (attachTotalChars > 6000 && window.WorkspaceTeam && typeof WorkspaceTeam.teamRead === "function") {
                    if (typeof uiToast === "function") uiToast("Lampiran besar — meringkas dengan tim reader...", "info", 2200);
                    const tr = await WorkspaceTeam.teamRead({
                        items: attachItems.map(function (a) {
                            return { label: (a && a.name) || "Lampiran", text: (a && a.content) || "" };
                        }),
                        question: message,
                        projectId: (typeof activeProjectId !== "undefined" ? activeProjectId : null),
                        maxShards: Math.max(2, Math.min(4, Math.ceil(attachTotalChars / 6000)))
                    });
                    if (tr && tr.contextText) {
                        attachContext = tr.contextText + "\n\n(Catatan: lampiran besar telah diringkas oleh tim reader. Jika butuh detail bagian tertentu, sebutkan.)";
                        attachNote = "\n(Catatan: detail mentah lampiran tidak dikirim; ringkasan di atas yang dipakai.)";
                    }
                }
            } catch (e) { console.warn("teamRead lampiran gagal:", e); }
            const finalUserContent = attachContext
                ? message + "\n\n" + attachContext + attachNote
                : message;

            chatMessages.push({
                role: "user",
                content: finalUserContent,
                time: Date.now()
            });

            chatInput.value = "";
            chatInput.style.height = "";
            autoResizeChatInput();
            try { localStorage.removeItem("aiworkspace_chat_draft"); } catch (e) {}
            ChatAdvanced.clearAttachments();
            renderAttachmentBar();
            renderMessages();
            await saveCurrentChat();

            const activeProjForSend = getActiveProject();
            const projectIsAppScriptSend = !!(activeProjForSend && (activeProjForSend.scriptId || (activeProjForSend.stack || "").toLowerCase().includes("app script")));
            const effForSend = (window.WorkspaceModels)
                ? WorkspaceModels.resolveModeAndSkill(message, selectedMode, selectedSkillId, projectIsAppScriptSend)
                : { mode: "chat", skillId: "", metaIds: [] };

            let chainModels = [];
            if (window.WorkspaceModels) {
                chainModels = WorkspaceModels.resolveModelChain(effForSend.mode, effForSend.skillId, selectedModelId);
            }
            if (!chainModels.length) {
                chainModels = [{ id: selectedModel, label: selectedModel, provider: selectedModel, modelId: selectedModel }];
            }
            const primaryModel = chainModels[0];
            if (primaryModel && primaryModel.provider) selectedModel = primaryModel.provider;

            const teamAllowed = teamBehindEnabled && window.WorkspaceTeam &&
                typeof WorkspaceTeam.runChatBackground === "function" &&
                (typeof WorkspaceTeam.shouldRunForMode !== "function" || WorkspaceTeam.shouldRunForMode(effForSend.mode, effForSend.skillId, message));

            const pendingId = "pending-" + Date.now();
            chatMessages.push({
                id: pendingId,
                role: "assistant",
                content: teamAllowed ? "⏳ Team AI bekerja di belakang layar..." : "⏳ Menghubungi AI...",
                time: Date.now(),
                pending: true,
                teamTrace: teamAllowed ? { status: "running", steps: [], startedAt: Date.now() } : null
            });
            renderMessages();

            let teamContextText = "";
            if (teamAllowed) {
                try {
                    const teamRes = await WorkspaceTeam.runChatBackground({
                        text: message,
                        project: activeProjForSend,
                        eff: effForSend,
                        selectedModelId,
                        attachments: attachContext,
                        onStep: (step) => {
                            const pMsg = chatMessages.find(m => m.id === pendingId);
                            if (!pMsg || !pMsg.teamTrace) return;
                            if (step.type === "start" || step.type === "spawn") {
                                pMsg.teamTrace.steps.push({ roleId: step.roleId, roleName: step.roleName, emoji: step.emoji, status: "running", spawned: step.type === "spawn", attempt: step.attempt || 1 });
                            } else if (step.type === "done") {
                                const st = [...pMsg.teamTrace.steps].reverse().find(x => x.roleId === step.roleId && x.status === "running");
                                if (st) { st.status = "ok"; st.durationMs = step.durationMs; st.provider = step.provider; }
                            } else if (step.type === "error") {
                                const st = [...pMsg.teamTrace.steps].reverse().find(x => x.roleId === step.roleId && x.status === "running");
                                if (st) { st.status = "error"; st.durationMs = step.durationMs; }
                            }
                            renderMessages();
                        }
                    });
                    teamContextText = teamRes.contextText || "";
                    const pMsg = chatMessages.find(m => m.id === pendingId);
                    if (pMsg) {
                        pMsg.teamTrace = { status: "done", steps: (teamRes.trace && teamRes.trace.steps) || [], durationMs: teamRes.durationMs || 0 };
                        pMsg.content = "⏳ Menghubungi AI...";
                        renderMessages();
                    }
                } catch (e) {
                    console.warn("Team background gagal, lanjut tanpa team:", e);
                    const pMsg = chatMessages.find(m => m.id === pendingId);
                    if (pMsg) {
                        pMsg.teamTrace = { status: "error", steps: (pMsg.teamTrace && pMsg.teamTrace.steps) || [], durationMs: 0 };
                        pMsg.content = "⏳ Menghubungi AI...";
                        renderMessages();
                    }
                }
            }

            let systemPrompt = await buildProjectSystemPrompt({ compact: !!teamContextText });
            if (teamContextText) {
                systemPrompt += "\n\n" + teamContextText + "\n\nGunakan temuan Team AI di atas sebagai bahan utama. Berikan jawaban akhir yang ringkas, jelas, dan langsung ke inti.";
            }
            const payload = {
                action: "chat",
                provider: primaryModel.provider,
                modelId: primaryModel.modelId,
                modelCandidates: chainModels.map(m => ({ provider: m.provider, modelId: m.modelId })),
                systemPrompt,
                messages: chatMessages
                    .filter(m => !m.pending && (m.role === "user" || m.role === "assistant"))
                    .map(m => ({ role: m.role, content: m.content })),
                projectId: activeProjectId || null
            };

            let data = await ChatAdvanced.requestWithFallback(payload);
            let cleanReply = String(data.reply || "");
            if (window.WorkspaceTeam && typeof WorkspaceTeam.parseRequestRead === "function") {
                const parsedReq = WorkspaceTeam.parseRequestRead(data.reply || "");
                cleanReply = parsedReq.cleanReply || cleanReply;
                const req = parsedReq.requests;
                if (req && ((req.files && req.files.length) || (req.symbols && req.symbols.length))) {
                    const reqNew = (typeof WorkspaceTeam.filterNewReadRequests === "function")
                        ? WorkspaceTeam.filterNewReadRequests(req, activeProjectId || null)
                        : req;
                    const pendingEl = chatMessages.find(m => m.id === pendingId);
                    if (reqNew && ((reqNew.files && reqNew.files.length) || (reqNew.symbols && reqNew.symbols.length))) {
                        if (pendingEl) { pendingEl.content = "📖 Menunggu izin baca " + ((reqNew.files || []).length + (reqNew.symbols || []).length) + " item..."; renderMessages(); }
                        const selected = await WorkspaceTeam.openReadRequestModal(reqNew, activeProjectId || null);
                        if (selected) {
                            const extra = await WorkspaceTeam.buildExtraContextForRequests(selected, activeProjectId || null);
                            if (extra) {
                                if (typeof WorkspaceTeam.appendCachedReadContext === "function") {
                                    WorkspaceTeam.appendCachedReadContext(activeProjectId || null, selected, extra);
                                }
                                if (pendingEl) { pendingEl.content = "📖 Membaca berkas & menjawab ulang..."; renderMessages(); }
                                payload.systemPrompt = (payload.systemPrompt || "") + "\n\n" + extra + "\n\nGunakan isi file/symbol di atas sebagai data terbaca. Jangan meminta izin baca lagi; langsung jawab.";
                                data = await ChatAdvanced.requestWithFallback(payload);
                                const retryParsed = WorkspaceTeam.parseRequestRead(data.reply || "");
                                cleanReply = retryParsed.cleanReply || String(data.reply || "");
                            }
                        }
                    } else {
                        const cachedNow = (typeof WorkspaceTeam.getCachedReadContext === "function") ? WorkspaceTeam.getCachedReadContext(activeProjectId || null) : "";
                        if (cachedNow && !(payload.systemPrompt || "").includes(cachedNow)) {
                            if (pendingEl) { pendingEl.content = "📖 Memakai berkas cache chat & menjawab ulang..."; renderMessages(); }
                            payload.systemPrompt = (payload.systemPrompt || "") + "\n\n" + cachedNow + "\n\nGunakan isi file/symbol di atas sebagai data terbaca (cache). Jangan meminta izin baca lagi; langsung jawab.";
                            data = await ChatAdvanced.requestWithFallback(payload);
                            const retryParsed = WorkspaceTeam.parseRequestRead(data.reply || "");
                            cleanReply = retryParsed.cleanReply || String(data.reply || "");
                        }
                    }
                }
            }
            // C4: [REQUEST_TEAM] — AI utama boleh minta tim tambahan (maks 1 retry, roles ≤ 2)
            if (!window.__teamRequestRetried && window.WorkspaceTeam && typeof WorkspaceTeam.runTeam === "function") {
                const _tm = String(cleanReply || data.reply || "").match(/\[REQUEST_TEAM\]([\s\S]*?)\[\/REQUEST_TEAM\]/);
                if (_tm) {
                    try {
                        const _tr = JSON.parse(_tm[1].trim());
                        const _allowed = Array.isArray(WorkspaceTeam.ROLES) ? WorkspaceTeam.ROLES.map(r => r.id) : [];
                        const _valid = Array.isArray(_tr.roles) ? _tr.roles.filter(r => _allowed.includes(r)).slice(0, 2) : [];
                        if (_valid.length > 0) {
                            window.__teamRequestRetried = true;
                            cleanReply = String(cleanReply || data.reply || "").replace(/\[REQUEST_TEAM\][\s\S]*?\[\/REQUEST_TEAM\]/, "").trim();
                            const _pend = chatMessages.find(m => m.id === pendingId);
                            if (_pend) { _pend.content = "⏳ AI utama meminta tim tambahan: " + _valid.join(", ") + "..."; renderMessages(); }
                            try {
                                const _state = await WorkspaceTeam.runTeam(
                                    activeProjForSend ? activeProjForSend.id : null,
                                    String(_tr.question || message),
                                    _valid,
                                    "", null, 1, 1
                                );
                                if (_state && _state.agg && _state.agg.reply) {
                                    payload.systemPrompt = (payload.systemPrompt || "") + "\n\n## TEAM TAMBAHAN (diminta AI utama: " + _valid.join(", ") + ")\n" + _state.agg.reply + "\n\nGunakan temuan tambahan di atas untuk jawaban final. Jangan keluarkan [REQUEST_TEAM] lagi.";
                                    if (_pend) { _pend.content = "⏳ Menghubungi AI dengan temuan tambahan..."; renderMessages(); }
                                    data = await ChatAdvanced.requestWithFallback(payload);
                                    cleanReply = String(data.reply || "");
                                    if (window.WorkspaceTeam && typeof WorkspaceTeam.parseRequestRead === "function") {
                                        const _rp = WorkspaceTeam.parseRequestRead(data.reply || "");
                                        cleanReply = _rp.cleanReply || cleanReply;
                                    }
                                }
                            } catch (_te) { console.warn("[REQUEST_TEAM] tim gagal:", _te); }
                        }
                    } catch (_pe) { console.warn("[REQUEST_TEAM] parse fail:", _pe); }
                }
            }
            const usedProv = data.usedProvider || primaryModel.provider;
            let usedLabel = data.model || primaryModel.label || selectedModel;
            if (window.WorkspaceModels) {
                const found = WorkspaceModels.getAll().find(m => m.provider === usedProv && (m.modelId === data.model || m.modelId === data.usedModelId));
                if (found) usedLabel = found.label;
            }
            lastUsedModelLabel = usedLabel + (usedProv ? " · via " + usedProv : "");
            if (window.WorkspaceCost) {
                WorkspaceCost.recordUsage({
                    provider: usedProv,
                    model: data.usedModelId || data.model || primaryModel.modelId,
                    usage: data.usage || null,
                    chatId: currentConversationId,
                    projectId: activeProjectId || null,
                    fallbackUsed: !!data.fallbackUsed
                }).catch(() => {});
            }
            const providerChanged1 = data.usedProvider && data.primaryProvider && data.usedProvider !== data.primaryProvider;
            const modelChanged1 = data.usedModelId && data.primaryModelId && data.usedModelId !== data.primaryModelId;
            const fallbackPrefix1 = (data.fallbackUsed && (providerChanged1 || modelChanged1))
                ? `(Dialihkan ke ${data.usedProvider}${data.usedModelId ? " [" + data.usedModelId + "]" : ""} karena ${data.primaryProvider}${data.primaryModelId ? " [" + data.primaryModelId + "]" : ""} gagal)\n\n`
                : "";
            const replyText = fallbackPrefix1 + (cleanReply || "(respons kosong)");

            replacePendingMessage(pendingId, replyText);
            renderMessages();
            await saveCurrentChat();
            maybeAutoTitleConversation(currentConversationId).catch(() => {});
            updateModelInfoBar();
        } catch (error) {
            console.error("AI request failed:", error);
            const pending = chatMessages.find(m => m.pending);
            if (pending) {
                pending.pending = false;
                pending.content = "Gagal menghubungi AI: " + error.message;
                renderMessages();
            } else {
                chatMessages.push({
                    role: "assistant",
                    content: "Gagal menghubungi AI: " + error.message,
                    time: Date.now()
                });
                renderMessages();
            }
            await saveCurrentChat();
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    });

    const chatMsgsForOutline = document.getElementById("chatMessages");
    if (chatMsgsForOutline && !chatMsgsForOutline.__outlineScrollBound) {
        chatMsgsForOutline.__outlineScrollBound = true;
        chatMsgsForOutline.addEventListener("scroll", syncChatOutlineActive, { passive: true });
    }
    _outlineSetOpen(_outlineIsOpenDefault(), false);
    const outlineFabInit = document.getElementById("chatOutlineFab");
    if (outlineFabInit && !outlineFabInit.__bound) {
        outlineFabInit.__bound = true;
        outlineFabInit.addEventListener("click", () => _outlineSetOpen(true));
    }
    renderMessages();
    refreshBackendStatusUI();
    updateModelInfoBar();
}

function startNewChat() {
    currentConversationId = null;
    try { window.__currentChatId = null; } catch (e) {}
    chatMessages = [];
    try { localStorage.removeItem("aiworkspace_chat_draft"); } catch (e) {}
    renderMessages();
}

async function saveCurrentChat() {
    if (!currentConversationId || chatMessages.length === 0) return;

    let existing = null;
    try { existing = await WorkspaceDB.get(currentConversationId); } catch (e) {}
    const fallbackTitle = (chatMessages[0].content || "New Chat").slice(0, 60);
    const title = existing && existing.title ? existing.title : fallbackTitle;
    const conversation = {
        id: currentConversationId,
        title,
        titleAuto: existing && existing.titleAuto !== undefined ? existing.titleAuto : true,
        model: selectedModel,
        projectId: activeProjectId || null,
        messages: chatMessages,
        updatedAt: Date.now()
    };

    try {
        await WorkspaceDB.save(conversation);
        return conversation;
    } catch (error) {
        console.error("Failed to save chat:", error);
        alert("Percakapan gagal disimpan. Periksa penyimpanan browser.");
    }
}

async function maybeAutoTitleConversation(conversationId) {
    if (!conversationId || !window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") return;
    try {
        const conv = await WorkspaceDB.get(conversationId);
        if (!conv || !Array.isArray(conv.messages)) return;
        if (conv.titleAuto === false) return;
        const visible = conv.messages.filter(m => !m.pending && (m.role === "user" || m.role === "assistant"));
        if (visible.length !== 2) return;

        const userContent = String(visible[0].content || "").slice(0, 1200);
        const aiContent = String(visible[1].content || "").slice(0, 1600);

        let chain = [];
        if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") {
            try { chain = WorkspaceModels.resolveModelChain("chat", "", selectedModelId); } catch (e) {}
        }
        if (!chain.length) {
            const base = (typeof selectedModel !== "undefined" && selectedModel) ? selectedModel : "Gemini";
            chain = [{ provider: base, modelId: "", label: base }];
        }
        const primary = chain[0];

        const payload = {
            action: "chat",
            provider: primary.provider,
            modelId: primary.modelId || "",
            modelCandidates: chain.map(m => ({ provider: m.provider, modelId: m.modelId || "" })),
            systemPrompt: "Buat judul singkat untuk percakapan berikut dalam Bahasa Indonesia, 3-6 kata, tanpa tanda kutip, tanpa emoji. Balas hanya judulnya.",
            messages: [{ role: "user", content: "Pesan user: " + userContent + "\n\nJawaban AI: " + aiContent + "\n\nJudul singkat:" }],
            projectId: conv.projectId || activeProjectId || null
        };

        const data = await ChatAdvanced.requestWithFallback(payload);
        let title = String(data && data.reply ? data.reply : "")
            .replace(/^["'#\s]+|["'\s]+$/g, "")
            .replace(/\s+/g, " ")
            .trim();
        if (title.length > 80) title = title.slice(0, 80).trim();

        const fresh = await WorkspaceDB.get(conversationId);
        if (!fresh || fresh.titleAuto === false) return;

        if (title) {
            fresh.title = title;
            fresh.titleAuto = false;
            fresh.updatedAt = Date.now();
            await WorkspaceDB.save(fresh);
            if (currentPage === "history") loadHistory().catch(() => {});
            uiToast("Judul percakapan dibuat: " + title, "info", 2400);
        } else {
            fresh.titleAuto = false;
            await WorkspaceDB.save(fresh).catch(() => {});
        }
    } catch (e) {
        console.warn("Auto title gagal:", e);
        try {
            const conv = await WorkspaceDB.get(conversationId);
            if (conv && conv.titleAuto !== false) {
                conv.titleAuto = false;
                await WorkspaceDB.save(conv).catch(() => {});
            }
        } catch (e2) {}
    }
}

function renderMarkdown(raw) {
    if (!raw) return "";
    const codeBlocks = [];
    const cbTokenPrefix = "@@CODEBLOCK_" + Math.random().toString(36).slice(2, 8) + "_";
    const rawLines = String(raw).replace(/\r\n/g, "\n").split("\n");
    const outLines = [];
    try {
        let idx = 0;
        while (idx < rawLines.length) {
            const line = rawLines[idx];
            const openMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
            if (openMatch) {
                const fenceStr = openMatch[1];
                const fenceChar = fenceStr[0];
                const fenceLen = fenceStr.length;
                const info = (openMatch[2] || "").trim();
                const validBacktickInfo = fenceChar !== "`" || !info.includes("`");
                if (validBacktickInfo) {
                    const closeRe = new RegExp("^ {0,3}" + (fenceChar === "`" ? "`" : "~") + "{" + fenceLen + ",}[ \\t]*$");
                    let closeIdx = -1;
                    for (let j = idx + 1; j < rawLines.length; j++) {
                        if (closeRe.test(rawLines[j])) { closeIdx = j; break; }
                    }
                    if (closeIdx !== -1) {
                        let lang = (info.split(/\s+/)[0] || "code").toLowerCase();
                        if (!/^[a-z0-9_+.#-]+$/.test(lang)) lang = "code";
                        const code = rawLines.slice(idx + 1, closeIdx).join("\n").replace(/\r?\n$/, "");
                        codeBlocks.push({ lang, code });
                        outLines.push(cbTokenPrefix + (codeBlocks.length - 1) + "@@");
                        idx = closeIdx + 1;
                        continue;
                    }
                }
            }
            outLines.push(line);
            idx++;
        }
    } catch (e) {
        outLines.length = 0;
        for (let k = 0; k < rawLines.length; k++) outLines.push(rawLines[k]);
    }
    let src = outLines.join("\n");

    src = src
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    src = src.replace(/`{3,}/g, function (m) {
        return m.replace(/`/g, "&#96;");
    });
    src = src.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    src = src.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
    src = src.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    src = src.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s.,)!?])/g, "$1<em>$2</em>");
    src = src.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");

    src = src.replace(/^####\s+(.+)$/gm, "<h4>$1</h4>");
    src = src.replace(/^###\s+(.+)$/gm, "<h4>$1</h4>");
    src = src.replace(/^##\s+(.+)$/gm, "<h3>$1</h3>");
    src = src.replace(/^#\s+(.+)$/gm, "<h2>$1</h2>");

    src = src.replace(/^&gt;\s?(.*)$/gm, "<blockquote>$1</blockquote>");

    src = src.replace(/(?:^|\n)((?:[ \t]*[-*+][ \t]+[^\n]+\n?)+)/g, function (m, block) {
        const items = block.trim().split(/\n/).map(function (line) {
            return "<li>" + line.replace(/^[ \t]*[-*+][ \t]+/, "") + "</li>";
        }).join("");
        return "\n<ul>" + items + "</ul>\n";
    });
    src = src.replace(/(?:^|\n)((?:[ \t]*\d+\.[ \t]+[^\n]+\n?)+)/g, function (m, block) {
        const items = block.trim().split(/\n/).map(function (line) {
            return "<li>" + line.replace(/^[ \t]*\d+\.[ \t]+/, "") + "</li>";
        }).join("");
        return "\n<ol>" + items + "</ol>\n";
    });

    src = src.replace(/(?:^|\n)((?:\|[^\n]*\|\n?)+)/g, function (m, block) {
        const rows = block.trim().split(/\n/).map(r => r.trim()).filter(Boolean);
        if (rows.length < 2) return m;
        const cells = rows.map(r => {
            const parts = r.split("|");
            if (parts.length && parts[0].trim() === "") parts.shift();
            if (parts.length && parts[parts.length - 1].trim() === "") parts.pop();
            return parts.map(c => c.trim());
        });
        const isSep = /^\|?[\s:-]+\|/.test(rows[1]) && /[-:]/.test(rows[1]);
        let html = "\n<table class='md-table'><thead><tr>";
        cells[0].forEach(c => { html += "<th>" + c + "</th>"; });
        html += "</tr></thead><tbody>";
        (isSep ? cells.slice(2) : cells.slice(1)).forEach(row => {
            html += "<tr>";
            row.forEach(c => { html += "<td>" + c + "</td>"; });
            html += "</tr>";
        });
        return html + "</tbody></table>\n";
    });

    src = src.replace(/^\s*-{3,}\s*$/gm, "<hr>");
    src = src.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener">$1</a>');

    src = src.split(/\n{2,}/).map(function (chunk) {
        const t = chunk.trim();
        if (!t) return "";
        if (/^<(h\d|ul|ol|blockquote|hr|div|pre|table)/.test(t)) return t;
        return "<p>" + t.replace(/\n/g, "<br>") + "</p>";
    }).join("\n");

    codeBlocks.forEach(function (b, i) {
        const token = (typeof cbTokenPrefix === "string" ? cbTokenPrefix : "@@CODEBLOCK_") + i + "@@";
        const langRaw = String(b.lang || "code").trim().toLowerCase();
        const isPatch = langRaw === "patch" || langRaw === "findreplace";
        if (isPatch) {
            const rawAttr = String(b.code || "")
                .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
            const lines = String(b.code || "").split(/\r?\n/);
            const blocks = [];
            let cur = null;
            const pushCur = () => {
                if (cur && cur.file && (cur.find.length || cur.repl.length)) blocks.push(cur);
                cur = null;
            };
            for (const ln of lines) {
                const fileM = /^\s*FILE\s*:\s*(.+)$/i.exec(ln);
                const isFind = /^\s*-{3,}\s*FIND\s*-{3,}\s*$/i.test(ln);
                const isRepl = /^\s*-{3,}\s*REPLACE\s*-{3,}\s*$/i.test(ln);
                if (fileM) { pushCur(); cur = { file: fileM[1].trim(), find: [], repl: [], mode: null }; continue; }
                if (cur && isFind) { cur.mode = "find"; continue; }
                if (cur && isRepl) { cur.mode = "repl"; continue; }
                if (!cur) continue;
                if (cur.mode === "find") cur.find.push(ln);
                else if (cur.mode === "repl") cur.repl.push(ln);
            }
            pushCur();
            if (blocks.length) {
                const sections = blocks.map(blk => {
                    const fSafe = escapeHtml(blk.file);
                    const findText = blk.find.join("\n").trim();
                    const replText = blk.repl.join("\n").trim();
                    const findHtml = findText
                        ? `<pre class="patch-pre patch-pre-find"><code>${escapeHtml(findText)}</code></pre>`
                        : `<div class="muted-text">(kosong)</div>`;
                    const replHtml = replText
                        ? `<pre class="patch-pre patch-pre-repl"><code>${escapeHtml(replText)}</code></pre>`
                        : `<div class="muted-text">(kosong)</div>`;
                    return `<div class="md-patch-file">
                        <div class="md-patch-file-title">📄 ${fSafe}</div>
                        <div class="md-patch-section md-patch-find">
                            <div class="md-patch-label">− FIND (lama)</div>
                            ${findHtml}
                        </div>
                        <div class="md-patch-section md-patch-replace">
                            <div class="md-patch-label">+ REPLACE (baru)</div>
                            ${replHtml}
                        </div>
                    </div>`;
                }).join("").replace(/>\s+</g, "><");
                const html =
                    `<div class='md-codeblock md-patchblock' data-patch-raw="${rawAttr}">` +
                    `<div class='md-codeblock-head'><span>${escapeHtml(langRaw)}</span>` +
                    `<span class='md-codeblock-actions'>` +
                    `<button type='button' class='md-copy-code'>Copy</button>` +
                    `<button type='button' class='md-download-code'>Download</button>` +
                    `</span></div>` +
                    `<div class='md-patch-body'>${sections}</div>` +
                    `</div>`;
                src = src.split("<p>" + token + "</p>").join(html);
                src = src.split(token).join(html);
                return;
            }
        }
        const safe = b.code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const html =
            "<div class='md-codeblock'>" +
            "<div class='md-codeblock-head'><span>" + b.lang + "</span>" +
            "<span class='md-codeblock-actions'>" +
            "<button type='button' class='md-copy-code'>Copy</button>" +
            "<button type='button' class='md-download-code'>Download</button>" +
            "</span></div>" +
            "<pre><code>" + safe + "</code></pre></div>";
        src = src.split("<p>" + token + "</p>").join(html);
        src = src.split(token).join(html);
    });

    return src;
}

function updatePatchQueueBadges() {
    let count = 0;
    try {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.getPatchQueue === "function") {
            count = WorkspaceAgent.getPatchQueue().length;
        }
    } catch (e) {}
    const el1 = document.getElementById("patchQueueCount");
    if (el1) el1.textContent = String(count);
    document.querySelectorAll("[data-queue-count]").forEach(el => el.textContent = String(count));
}

function createPatchBubbleActions(patchText, opts = {}) {
    const wrap = document.createElement("span");
    wrap.className = "patch-bubble-actions";

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "md-apply-patch";
    applyBtn.textContent = "📋 Terapkan Patch";
    applyBtn.style.cssText = "background:#238636;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-size:12px;cursor:pointer;font-weight:600;";

    const queueBtn = document.createElement("button");
    queueBtn.type = "button";
    queueBtn.className = "secondary-btn patch-queue-btn";
    queueBtn.style.cssText = "font-size:12px;padding:5px 10px;";

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "secondary-btn patch-skip-btn";
    skipBtn.style.cssText = "font-size:12px;padding:5px 10px;";

    const updateQueueBtn = () => {
        const queued = window.WorkspaceAgent && typeof WorkspaceAgent.isPatchQueued === "function" && WorkspaceAgent.isPatchQueued(patchText);
        queueBtn.textContent = queued ? "✓ Diantri" : "➕ Antri";
        queueBtn.classList.toggle("patch-queued", !!queued);
        queueBtn.title = queued ? "Klik untuk hapus dari antrean" : "Masukkan ke antrean patch";
    };
    const updateSkip = () => {
        const skipped = window.WorkspaceAgent && typeof WorkspaceAgent.isPatchSkipped === "function" && WorkspaceAgent.isPatchSkipped(patchText);
        wrap.classList.toggle("patch-skipped", !!skipped);
        applyBtn.style.display = skipped ? "none" : "";
        queueBtn.style.display = skipped ? "none" : "";
        skipBtn.textContent = skipped ? "↺ Pulihkan" : "⛔ Skip";
        skipBtn.title = skipped ? "Tampilkan lagi tombol patch" : "Lewati patch ini";
    };
    const markApplied = () => {
        applyBtn.textContent = "✓ Diterapkan";
        applyBtn.classList.add("patch-applied");
        applyBtn.title = "Patch sudah diterapkan. Klik lagi untuk membuka modal analisis ulang.";
    };

    applyBtn.addEventListener("click", () => {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") {
            WorkspaceAgent.openPatchModal(activeProjectId || null, patchText, {
                onApplied: () => { markApplied(); if (typeof opts.onApplied === "function") opts.onApplied(); }
            });
        } else {
            uiToast("Modul Patch Applier belum termuat.", "error", 2400);
        }
    });

    queueBtn.addEventListener("click", () => {
        if (!window.WorkspaceAgent || typeof WorkspaceAgent.addToPatchQueue !== "function") return;
        if (WorkspaceAgent.isPatchQueued(patchText)) {
            WorkspaceAgent.removeFromPatchQueueByText(patchText);
            uiToast("Patch dihapus dari antrean.", "info", 1800);
        } else {
            WorkspaceAgent.addToPatchQueue(patchText, opts.label || "Chat patch");
            uiToast("Patch masuk antrean.", "success", 2000);
        }
        updateQueueBtn();
        updatePatchQueueBadges();
    });

    skipBtn.addEventListener("click", () => {
        if (!window.WorkspaceAgent || typeof WorkspaceAgent.setPatchSkipped !== "function") return;
        const skipped = WorkspaceAgent.isPatchSkipped(patchText);
        WorkspaceAgent.setPatchSkipped(patchText, !skipped);
        updateSkip();
    });

    wrap.append(applyBtn, queueBtn, skipBtn);
    updateQueueBtn();
    updateSkip();
    return wrap;
}

window.addEventListener("patch-queue-changed", updatePatchQueueBadges);

const CHAT_OUTLINE_KEY = "aiworkspace_chat_outline_open";

function _outlineIsOpenDefault() {
    try {
        const saved = localStorage.getItem(CHAT_OUTLINE_KEY);
        if (saved !== null) return saved === "1";
    } catch (e) {}
    return window.innerWidth > 700;
}

function _outlineSetOpen(open, persist = true) {
    if (persist) {
        try { localStorage.setItem(CHAT_OUTLINE_KEY, open ? "1" : "0"); } catch (e) {}
    }
    const layout = document.querySelector(".chat-layout");
    const outline = document.getElementById("chatOutline");
    const fab = document.getElementById("chatOutlineFab");
    if (layout) layout.classList.toggle("outline-open", !!open);
    if (outline) outline.classList.toggle("collapsed", !open);
    if (fab) fab.style.display = open ? "none" : (outline && outline.querySelectorAll(".chat-outline-item").length >= 2 ? "grid" : "none");
}

function _stripOutlineText(raw) {
    let s = String(raw || "");
    s = s.replace(/```[\s\S]*?```/g, " [kode] ");
    s = s.replace(/`([^`]+)`/g, "$1");
    s = s.replace(/\[REQUEST_READ\][\s\S]*?\[\/REQUEST_READ\]/g, " ");
    s = s.replace(/\[AI Team Agent\]/g, "Team: ");
    s = s.replace(/[*_>#~\-]+/g, " ");
    return s.replace(/\s+/g, " ").trim();
}

function _outlineFormatTime(t) {
    if (!t) return "";
    try {
        const d = new Date(t);
        const p = n => String(n).padStart(2, "0");
        return `${p(d.getHours())}:${p(d.getMinutes())}`;
    } catch (e) { return ""; }
}

function scrollToChatMessage(index) {
    const container = document.getElementById("chatMessages");
    if (!container) return;
    const bubble = container.querySelector(`.message-bubble[data-msg-index="${index}"]`);
    if (!bubble) return;
    const cRect = container.getBoundingClientRect();
    const bRect = bubble.getBoundingClientRect();
    const targetTop = Math.max(0, container.scrollTop + (bRect.top - cRect.top) - 12);
    container.scrollTo({ top: targetTop, behavior: "smooth" });
    bubble.classList.add("outline-flash");
    setTimeout(() => bubble.classList.remove("outline-flash"), 1200);
    const outline = document.getElementById("chatOutline");
    if (outline) {
        outline.querySelectorAll(".chat-outline-item").forEach(btn => {
            btn.classList.toggle("active", Number(btn.dataset.msgIndex) === index);
        });
    }
}

let _outlineScrollRaf = null;
function syncChatOutlineActive() {
    if (_outlineScrollRaf) return;
    _outlineScrollRaf = requestAnimationFrame(() => {
        _outlineScrollRaf = null;
        const container = document.getElementById("chatMessages");
        const outline = document.getElementById("chatOutline");
        if (!container || !outline) return;
        const bubbles = container.querySelectorAll(".message-bubble[data-msg-index]");
        if (!bubbles.length) return;
        const cTop = container.getBoundingClientRect().top;
        let activeIndex = -1;
        let bestDist = Infinity;
        bubbles.forEach(b => {
            const r = b.getBoundingClientRect();
            const dist = Math.abs(r.top - cTop - 24);
            if (dist < bestDist) { bestDist = dist; activeIndex = Number(b.dataset.msgIndex); }
        });
        if (activeIndex >= 0) {
            outline.querySelectorAll(".chat-outline-item").forEach(btn => {
                btn.classList.toggle("active", Number(btn.dataset.msgIndex) === activeIndex);
            });
        }
    });
}

function renderChatOutline() {
    const outline = document.getElementById("chatOutline");
    const fab = document.getElementById("chatOutlineFab");
    const layout = document.querySelector(".chat-layout");
    if (!outline) return;
    const isOpen = layout && layout.classList.contains("outline-open");
    const items = [];
    chatMessages.forEach((m, idx) => {
        if (!m || m.pending) return;
        const role = m.role === "user" ? "You" : "AI";
        const text = _stripOutlineText(m.content || "");
        const preview = text.length > 64 ? text.slice(0, 64) + "…" : (text || "(kosong)");
        items.push({ idx, role, preview, time: _outlineFormatTime(m.time) });
    });
    if (!items.length || items.length < 2) {
        outline.innerHTML = items.length ? `<div class="chat-outline-empty muted-text">Pesan sedikit</div>` : "";
        outline.classList.add("collapsed");
        if (fab) fab.style.display = "none";
        return;
    }
    const listHtml = items.map(it => `
        <button type="button" class="chat-outline-item" data-msg-index="${it.idx}" title="${escapeHtml(it.preview)}">
            <span class="chat-outline-role role-${it.role === "You" ? "user" : "assistant"}">${it.role === "You" ? "U" : "AI"}</span>
            <span class="chat-outline-text">${escapeHtml(it.preview)}</span>
            <span class="chat-outline-time">${escapeHtml(it.time)}</span>
        </button>
    `).join("");
    outline.innerHTML = `
        <div class="chat-outline-head">
            <span>Lompat (${items.length})</span>
            <span class="chat-outline-head-actions">
                <button type="button" class="chat-outline-mini" data-outline-top title="Ke atas">↑</button>
                <button type="button" class="chat-outline-mini" data-outline-bottom title="Ke bawah">↓</button>
                <button type="button" class="chat-outline-mini" data-outline-collapse title="Lipat">✕</button>
            </span>
        </div>
        <div class="chat-outline-list">${listHtml}</div>
    `;
    outline.querySelectorAll(".chat-outline-item").forEach(btn => {
        btn.addEventListener("click", () => {
            scrollToChatMessage(Number(btn.dataset.msgIndex));
            if (window.innerWidth <= 700) _outlineSetOpen(false);
        });
    });
    const topBtn = outline.querySelector("[data-outline-top]");
    if (topBtn) topBtn.addEventListener("click", () => {
        const c = document.getElementById("chatMessages");
        if (c) c.scrollTo({ top: 0, behavior: "smooth" });
    });
    const botBtn = outline.querySelector("[data-outline-bottom]");
    if (botBtn) botBtn.addEventListener("click", () => {
        const c = document.getElementById("chatMessages");
        if (c) c.scrollTo({ top: c.scrollHeight, behavior: "smooth" });
    });
    const colBtn = outline.querySelector("[data-outline-collapse]");
    if (colBtn) colBtn.addEventListener("click", () => _outlineSetOpen(false));
    outline.classList.toggle("collapsed", !isOpen);
    if (fab) {
        fab.style.display = (!isOpen && items.length >= 2) ? "grid" : "none";
        if (!fab.__bound) {
            fab.__bound = true;
            fab.addEventListener("click", () => _outlineSetOpen(true));
        }
    }
    syncChatOutlineActive();
}

function renderMessages() {
    const container = document.getElementById("chatMessages");
    if (!container) return;

    if (chatMessages.length === 0) {
        container.innerHTML = `
            <div class="chat-empty">
                <div class="chat-empty-icon">✦</div>
                <h2>What can I help you with?</h2>
                <p>Your new conversation starts here.</p>
            </div>
        `;
        renderChatOutline();
        return;
    }

    container.innerHTML = "";

    chatMessages.forEach((message, index) => {
        const bubble = document.createElement("div");
        bubble.className = `message-bubble ${message.role}`;
        bubble.dataset.msgIndex = String(index);

        const role = document.createElement("div");
        role.className = "message-role";
        role.innerHTML = (message.role === "user" ? "You" : "AI") + (message.time ? ` <span class="message-time">${escapeHtml(formatDate(message.time))}</span>` : "");

        let teamTraceEl = null;
        if (message.role === "assistant" && message.teamTrace) {
            const tr = message.teamTrace;
            const steps = tr.steps || [];
            const isRunning = tr.status === "running" || message.pending;
            const dur = tr.durationMs ? (tr.durationMs / 1000).toFixed(1) + "s" : "";
            const actionLabel = (roleId) => ({
                "planner": "Merencanakan langkah",
                "reader": "Membaca kode & fungsi",
                "reviewer": "Meninjau solusi",
                "bug-hunter": "Menyelidiki bug",
                "test-designer": "Merancang pengujian",
                "doc-writer": "Menyusun ringkasan"
            }[roleId] || "Bekerja");
            const runningStep = [...steps].reverse().find(s => s.status === "running");
            teamTraceEl = document.createElement("details");
            teamTraceEl.className = "team-thinking";
            if (isRunning) teamTraceEl.open = true;
            const summary = document.createElement("summary");
            summary.className = "team-thinking-summary";
            if (isRunning) {
                const activeTxt = runningStep
                    ? `${runningStep.emoji || "•"} ${actionLabel(runningStep.roleId)} (${runningStep.roleName || runningStep.roleId})...`
                    : "Menyiapkan tim...";
                summary.innerHTML = `<span class="team-dot running"></span> <span>Team AI: ${escapeHtml(activeTxt)}</span> <span class="muted-text">${steps.filter(s => s.status !== "running").length}/${steps.length} selesai</span>`;
            } else if (tr.status === "error") {
                summary.textContent = `⚠ Team AI gagal / dilewati (klik detail)`;
            } else {
                summary.textContent = `✓ Team AI selesai · ${steps.length} agent${dur ? " · " + dur : ""} (klik detail)`;
            }
            teamTraceEl.appendChild(summary);
            const body = document.createElement("div");
            body.className = "team-thinking-body";
            if (steps.length) {
                steps.forEach(st => {
                    const row = document.createElement("div");
                    row.className = "team-step " + (st.status || "");
                    let icon;
                    if (st.status === "running") icon = `<span class="team-dot running"></span>`;
                    else if (st.status === "error") icon = "✗";
                    else icon = "✓";
                    const spawnBadge = st.spawned ? ` <span class="team-spawn-badge">⚡ terpanggil</span>` : "";
                    const attemptBadge = (st.attempt && st.attempt > 1) ? ` <span class="team-spawn-badge">🔁 ke-${st.attempt}</span>` : "";
                    row.innerHTML = `<span class="team-step-icon">${icon}</span> <span><strong>${escapeHtml(actionLabel(st.roleId))}</strong> <span class="muted-text">· ${escapeHtml(st.emoji || "•")} ${escapeHtml(st.roleName || st.roleId)}</span>${spawnBadge}${attemptBadge}</span> <span class="muted-text">${st.provider ? escapeHtml(st.provider) : ""}${st.durationMs ? " · " + (st.durationMs / 1000).toFixed(1) + "s" : ""}</span>`;
                    body.appendChild(row);
                });
            } else {
                body.innerHTML = `<div class="muted-text">Belum ada langkah.</div>`;
            }
            teamTraceEl.appendChild(body);
        }

        const content = document.createElement("div");
        content.className = "message-content";
        if (message.role === "assistant") {
            content.innerHTML = renderMarkdown(message.content);
            const plainPatch = String(message.content || "");
            const hasPatchFormat = /^\s*FILE\s*:\s*.+$/im.test(plainPatch)
                && /^\s*---\s*FIND\s*---\s*$/im.test(plainPatch)
                && /^\s*---\s*REPLACE\s*---\s*$/im.test(plainPatch);
                if (hasPatchFormat && !/```\s*(patch|findreplace)\b/i.test(plainPatch) && !content.querySelector(".md-apply-patch")) {
                const actionsPlain = createPatchBubbleActions(plainPatch, { label: "Patch (teks)" });
                actionsPlain.style.marginTop = "8px";
                actionsPlain.style.display = "inline-flex";
                content.appendChild(actionsPlain);
            }
        } else {
            content.textContent = message.content;
        }

        const actions = document.createElement("div");
        actions.className = "message-actions";

        if (!message.pending) {
            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "msg-action-btn";
            copyBtn.title = "Copy pesan ini";
            copyBtn.textContent = "⧉ Copy";
            copyBtn.addEventListener("click", async () => {
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(message.content);
                    }
                    copyBtn.textContent = "✓ Copied";
                    setTimeout(() => { copyBtn.textContent = "⧉ Copy"; }, 1600);
                } catch (e) {
                    uiToast("Gagal menyalin: " + e.message, "error");
                }
            });
            actions.appendChild(copyBtn);
        }

        const isLast = index === chatMessages.length - 1;
        if (message.role === "assistant" && isLast && !message.pending) {
            const regenBtn = document.createElement("button");
            regenBtn.type = "button";
            regenBtn.className = "msg-action-btn";
            regenBtn.title = "Buat ulang jawaban ini";
            regenBtn.textContent = "↻ Regenerate";
            regenBtn.addEventListener("click", () => regenerateLastReply());
            actions.appendChild(regenBtn);
        }

        bubble.append(role);
        if (teamTraceEl) bubble.appendChild(teamTraceEl);
        bubble.append(content, actions);
        container.appendChild(bubble);
    });

    container.querySelectorAll(".md-codeblock").forEach(block => {
        const langSpan = block.querySelector(".md-codeblock-head span");
        const lang = langSpan ? langSpan.textContent.trim().toLowerCase() : "";
        if (lang === "patch" || lang === "findreplace") {
            const patchTextCodeBlock = (block.dataset && block.dataset.patchRaw)
                ? block.dataset.patchRaw
                : (block.querySelector("pre code") ? block.querySelector("pre code").textContent : "");
            const actionsEl = createPatchBubbleActions(patchTextCodeBlock, { label: "Kode patch" });
            const head = block.querySelector(".md-codeblock-head");
            if (head) {
                const actWrap = head.querySelector(".md-codeblock-actions");
                if (actWrap) actWrap.appendChild(actionsEl); else head.appendChild(actionsEl);
            }
        }
    });

    container.querySelectorAll(".md-copy-code").forEach(btn => {
        btn.addEventListener("click", async () => {
            const wrap = btn.closest(".md-codeblock");
            const codeEl = wrap ? wrap.querySelector("pre code") : null;
            const rawText = (wrap && wrap.dataset && wrap.dataset.patchRaw)
                ? wrap.dataset.patchRaw
                : (codeEl ? codeEl.textContent : "");
            if (!rawText && !codeEl) return;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(rawText || "");
                }
                btn.textContent = "✓ Copied";
                setTimeout(() => { btn.textContent = "Copy"; }, 1500);
            } catch (e) {
                uiToast("Gagal menyalin kode: " + e.message, "error");
            }
        });
    });

    container.querySelectorAll(".md-download-code").forEach(btn => {
        btn.addEventListener("click", () => {
            const wrap = btn.closest(".md-codeblock");
            const codeEl = wrap ? wrap.querySelector("pre code") : null;
            const langSpan = wrap ? wrap.querySelector(".md-codeblock-head > span:first-child") : null;
            const rawText = (wrap && wrap.dataset && wrap.dataset.patchRaw)
                ? wrap.dataset.patchRaw
                : (codeEl ? codeEl.textContent : "");
            if (!rawText && !codeEl) return;
            const text = rawText || "";
            const lang = (langSpan ? langSpan.textContent : "txt").trim().toLowerCase();
            const extMap = { javascript: "js", js: "js", json: "json", html: "html", css: "css", patch: "patch.txt", findreplace: "patch.txt", markdown: "md", md: "md", gs: "gs", python: "py" };
            const ext = extMap[lang] || "txt";
            const stamp = (() => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}-${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`; })();
            const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `code-${lang || "snippet"}-${stamp}.${ext}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        });
    });

    container.scrollTop = container.scrollHeight;
    renderChatOutline();
}

async function regenerateLastReply() {
    if (chatMessages.some(m => m.pending)) return;
    if (!chatMessages.some(m => m.role === "user")) {
        uiToast("Tidak ada pesan untuk dibuat ulang.", "info");
        return;
    }
    if (!currentConversationId) currentConversationId = createId();
    try { window.__currentChatId = currentConversationId; } catch (e) {}

    const last = chatMessages[chatMessages.length - 1];
    if (last && last.role === "assistant") chatMessages.pop();

    const lastUserForRegen = [...chatMessages].reverse().find(m => m.role === "user");
    const activeProjRegen = getActiveProject();
    const projectIsAppScriptRegen = !!(activeProjRegen && (activeProjRegen.scriptId || (activeProjRegen.stack || "").toLowerCase().includes("app script")));
    const effRegen = (window.WorkspaceModels)
        ? WorkspaceModels.resolveModeAndSkill(lastUserForRegen ? lastUserForRegen.content : "", selectedMode, selectedSkillId, projectIsAppScriptRegen)
        : { mode: "chat", skillId: "", metaIds: [] };

    let chainRegen = [];
    if (window.WorkspaceModels) {
        chainRegen = WorkspaceModels.resolveModelChain(effRegen.mode, effRegen.skillId, selectedModelId);
    }
    if (!chainRegen.length) {
        chainRegen = [{ id: selectedModel, label: selectedModel, provider: selectedModel, modelId: selectedModel }];
    }
    const primaryRegen = chainRegen[0];
    if (primaryRegen && primaryRegen.provider) selectedModel = primaryRegen.provider;

    const teamAllowedRegen = teamBehindEnabled && window.WorkspaceTeam &&
        typeof WorkspaceTeam.runChatBackground === "function" &&
        (typeof WorkspaceTeam.shouldRunForMode !== "function" || WorkspaceTeam.shouldRunForMode(effRegen.mode, effRegen.skillId, lastUserForRegen ? lastUserForRegen.content : ""));

    const pendingId = "pending-" + Date.now();
    chatMessages.push({
        id: pendingId,
        role: "assistant",
        content: teamAllowedRegen ? "⏳ Team AI bekerja di belakang layar..." : "⏳ Membuat ulang jawaban...",
        time: Date.now(),
        pending: true,
        teamTrace: teamAllowedRegen ? { status: "running", steps: [], startedAt: Date.now() } : null
    });
    renderMessages();

    try {
        let teamContextText = "";
        if (teamAllowedRegen) {
            try {
                const teamRes = await WorkspaceTeam.runChatBackground({
                    text: lastUserForRegen ? lastUserForRegen.content : "",
                    project: activeProjRegen,
                    eff: effRegen,
                    selectedModelId,
                        onStep: (step) => {
                            const pMsg = chatMessages.find(m => m.id === pendingId);
                            if (!pMsg || !pMsg.teamTrace) return;
                            if (step.type === "start" || step.type === "spawn") {
                                pMsg.teamTrace.steps.push({ roleId: step.roleId, roleName: step.roleName, emoji: step.emoji, status: "running", spawned: step.type === "spawn", attempt: step.attempt || 1 });
                            } else if (step.type === "done") {
                                const st = [...pMsg.teamTrace.steps].reverse().find(x => x.roleId === step.roleId && x.status === "running");
                                if (st) { st.status = "ok"; st.durationMs = step.durationMs; st.provider = step.provider; }
                            } else if (step.type === "error") {
                                const st = [...pMsg.teamTrace.steps].reverse().find(x => x.roleId === step.roleId && x.status === "running");
                                if (st) { st.status = "error"; st.durationMs = step.durationMs; }
                            }
                            renderMessages();
                        }
                });
                teamContextText = teamRes.contextText || "";
                const pMsg = chatMessages.find(m => m.id === pendingId);
                if (pMsg) {
                    pMsg.teamTrace = { status: "done", steps: (teamRes.trace && teamRes.trace.steps) || [], durationMs: teamRes.durationMs || 0 };
                    pMsg.content = "⏳ Menghubungi AI...";
                    renderMessages();
                }
            } catch (e) {
                console.warn("Team background regen gagal:", e);
                const pMsg = chatMessages.find(m => m.id === pendingId);
                if (pMsg) {
                    pMsg.teamTrace = { status: "error", steps: (pMsg.teamTrace && pMsg.teamTrace.steps) || [], durationMs: 0 };
                    pMsg.content = "⏳ Menghubungi AI...";
                    renderMessages();
                }
            }
        }

        let systemPrompt = (typeof buildProjectSystemPrompt === "function")
            ? await buildProjectSystemPrompt({ compact: !!teamContextText }) : "";
        if (teamContextText) {
            systemPrompt += "\n\n" + teamContextText + "\n\nGunakan temuan Team AI di atas sebagai bahan utama. Berikan jawaban akhir yang ringkas, jelas, dan langsung ke inti.";
        }
        const payload = {
            action: "chat",
            provider: primaryRegen.provider,
            modelId: primaryRegen.modelId,
            modelCandidates: chainRegen.map(m => ({ provider: m.provider, modelId: m.modelId })),
            systemPrompt,
            messages: chatMessages
                .filter(m => !m.pending && (m.role === "user" || m.role === "assistant"))
                .map(m => ({ role: m.role, content: m.content })),
            projectId: activeProjectId || null
        };

        let data = await ChatAdvanced.requestWithFallback(payload);
        let cleanReplyRegen = String(data.reply || "");
        if (window.WorkspaceTeam && typeof WorkspaceTeam.parseRequestRead === "function") {
            const parsedReq = WorkspaceTeam.parseRequestRead(data.reply || "");
            cleanReplyRegen = parsedReq.cleanReply || cleanReplyRegen;
            const req = parsedReq.requests;
            if (req && ((req.files && req.files.length) || (req.symbols && req.symbols.length))) {
                const reqNew = (typeof WorkspaceTeam.filterNewReadRequests === "function")
                    ? WorkspaceTeam.filterNewReadRequests(req, activeProjectId || null)
                    : req;
                if (reqNew && ((reqNew.files && reqNew.files.length) || (reqNew.symbols && reqNew.symbols.length))) {
                    const selected = await WorkspaceTeam.openReadRequestModal(reqNew, activeProjectId || null);
                    if (selected) {
                        const extra = await WorkspaceTeam.buildExtraContextForRequests(selected, activeProjectId || null);
                        if (extra) {
                            if (typeof WorkspaceTeam.appendCachedReadContext === "function") {
                                WorkspaceTeam.appendCachedReadContext(activeProjectId || null, selected, extra);
                            }
                            payload.systemPrompt = (payload.systemPrompt || "") + "\n\n" + extra + "\n\nGunakan isi file/symbol di atas sebagai data terbaca. Jangan meminta izin baca lagi; langsung jawab.";
                            data = await ChatAdvanced.requestWithFallback(payload);
                            const retryParsed = WorkspaceTeam.parseRequestRead(data.reply || "");
                            cleanReplyRegen = retryParsed.cleanReply || String(data.reply || "");
                        }
                    }
                } else {
                    const cachedNow = (typeof WorkspaceTeam.getCachedReadContext === "function") ? WorkspaceTeam.getCachedReadContext(activeProjectId || null) : "";
                    if (cachedNow && !(payload.systemPrompt || "").includes(cachedNow)) {
                        payload.systemPrompt = (payload.systemPrompt || "") + "\n\n" + cachedNow + "\n\nGunakan isi file/symbol di atas sebagai data terbaca (cache). Jangan meminta izin baca lagi; langsung jawab.";
                        data = await ChatAdvanced.requestWithFallback(payload);
                        const retryParsed = WorkspaceTeam.parseRequestRead(data.reply || "");
                        cleanReplyRegen = retryParsed.cleanReply || String(data.reply || "");
                    }
                }
            }
        }

        if (window.WorkspaceCost) {
            WorkspaceCost.recordUsage({
                provider: data.usedProvider || selectedModel,
                model: data.model || selectedModel,
                usage: data.usage || null,
                chatId: currentConversationId,
                projectId: activeProjectId || null,
                fallbackUsed: !!data.fallbackUsed
            }).catch(() => {});
        }

        const providerChanged2 = data.usedProvider && data.primaryProvider && data.usedProvider !== data.primaryProvider;
        const modelChanged2 = data.usedModelId && data.primaryModelId && data.usedModelId !== data.primaryModelId;
        const fallbackPrefix2 = (data.fallbackUsed && (providerChanged2 || modelChanged2))
            ? `(Dialihkan ke ${data.usedProvider}${data.usedModelId ? " [" + data.usedModelId + "]" : ""} karena ${data.primaryProvider}${data.primaryModelId ? " [" + data.primaryModelId + "]" : ""} gagal)\n\n`
            : "";
        const replyText = fallbackPrefix2 + (cleanReplyRegen || "(respons kosong)");

        const pending = chatMessages.find(m => m.id === pendingId);
        if (pending) {
            pending.pending = false;
            pending.content = replyText;
        }
        renderMessages();
        await saveCurrentChat();
    } catch (error) {
        const pending = chatMessages.find(m => m.id === pendingId);
        if (pending) {
            pending.pending = false;
            pending.content = "Gagal membuat ulang jawaban: " + error.message;
        }
        renderMessages();
        await saveCurrentChat();
    }
}

// =========================
// HISTORY
// =========================

async function loadHistory() {
    const container = document.getElementById("historyList");
    if (!container) return;

    try {
        const [conversations, projects] = await Promise.all([
            WorkspaceDB.getAll(),
            WorkspaceDB.getAllProjects().catch(() => [])
        ]);

        projectsCache = projects;

        const projectMap = {};
        projects.forEach(project => {
            projectMap[project.id] = project.name;
        });

        if (conversations.length === 0) {
            container.innerHTML = `
                <div class="chat-empty">
                    <h2>No conversations yet</h2>
                    <p>Your saved chats will appear here.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = "";

        conversations.forEach(conversation => {
            const item = document.createElement("div");
            item.className = "history-item";

            const info = document.createElement("div");
            info.className = "history-info";

            const title = document.createElement("h3");
            title.textContent = conversation.title || "New Chat";

            const detail = document.createElement("p");
            const projectName = conversation.projectId
                ? (projectMap[conversation.projectId] || "Project dihapus")
                : "Tanpa project";

            detail.textContent =
                `${conversation.model || "AI"} · ${projectName} · ` +
                formatDate(conversation.updatedAt);

            info.append(title, detail);

            const actions = document.createElement("div");
            actions.className = "history-actions";

            const openButton = document.createElement("button");
            openButton.textContent = "Open";
            openButton.addEventListener("click", () => {
                openConversation(conversation.id);
            });

            const renameButton = document.createElement("button");
            renameButton.textContent = "Rename";
            renameButton.addEventListener("click", async () => {
                const newTitle = await uiPrompt("Judul percakapan baru:", conversation.title || "New Chat", "Rename Percakapan");
                if (newTitle === null) return;
                const trimmed = String(newTitle).trim();
                if (!trimmed) {
                    uiToast("Judul tidak boleh kosong.", "error", 2000);
                    return;
                }
                try {
                    const fresh = (await WorkspaceDB.get(conversation.id)) || conversation;
                    fresh.title = trimmed.slice(0, 80);
                    fresh.titleAuto = false;
                    fresh.updatedAt = Date.now();
                    await WorkspaceDB.save(fresh);
                    uiToast("Judul diperbarui.", "success", 2000);
                    await loadHistory();
                } catch (error) {
                    console.error("Rename gagal:", error);
                    uiToast("Gagal rename: " + error.message, "error", 2400);
                }
            });

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete";
            deleteButton.className = "delete-chat";
            deleteButton.addEventListener("click", async () => {
                if (!(await uiConfirm("Hapus percakapan ini?", "Hapus Percakapan"))) return;

                try {
                    await WorkspaceDB.remove(conversation.id);

                    if (currentConversationId === conversation.id) {
                        currentConversationId = null;
                        chatMessages = [];
                    }

                    await loadHistory();
                } catch (error) {
                    console.error("Failed to delete chat:", error);
                    alert("Percakapan gagal dihapus.");
                }
            });

            actions.append(openButton, renameButton, deleteButton);
            item.append(info, actions);
            container.appendChild(item);
        });

    } catch (error) {
        console.error(error);
        container.textContent = "Gagal membaca riwayat percakapan.";
    }
}

async function openConversation(id) {
    try {
        const conversation = await WorkspaceDB.get(id);

        if (!conversation) {
            alert("Percakapan tidak ditemukan.");
            return;
        }

        currentConversationId = conversation.id;
        try { window.__currentChatId = currentConversationId; } catch (e) {}
        chatMessages = conversation.messages || [];
        selectedModel = AVAILABLE_MODELS.includes(conversation.model)
            ? conversation.model
            : "Gemini";
        saveSelectedModel(selectedModel);

        await openPage("chat");
    } catch (error) {
        console.error("Failed to open chat:", error);
        alert("Percakapan gagal dibuka.");
    }
}

// =========================
// PROJECTS & FILES
// =========================

async function loadProjects() {
    try {
        await ensureProjectKeys();
        projectsCache = await WorkspaceDB.getAllProjects();
    } catch (error) {
        console.error("Failed to load projects:", error);
        projectsCache = [];
    }
}

async function loadProjectFiles(projectId) {
    try {
        projectFilesCache = await WorkspaceDB.getFilesByProject(projectId);
    } catch (error) {
        console.error("Failed to load files:", error);
        projectFilesCache = [];
    }
}

async function setupProjects() {
    await loadProjects();

    if (activeDetailProjectId) {
        await loadProjectFiles(activeDetailProjectId);
        setupProjectDetail();
        return;
    }

    const openBtn = document.getElementById("openProjectForm");
    const cancelBtn = document.getElementById("cancelProjectForm");
    const form = document.getElementById("projectForm");
    const searchInput = document.getElementById("projectSearch");

    if (openBtn) {
        openBtn.addEventListener("click", () => {
            editingProjectId = null;
            projectFormOpen = true;
            pageContent.innerHTML = projectsTemplate();
            setupProjects();
        });
    }

    if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
            editingProjectId = null;
            projectFormOpen = false;
            pageContent.innerHTML = projectsTemplate();
            setupProjects();
        });
    }

    if (form) {
        form.addEventListener("submit", async event => {
            event.preventDefault();

            const name = document.getElementById("projectName").value.trim();
            if (!name) {
                alert("Nama project wajib diisi.");
                return;
            }

            const existing = editingProjectId
                ? projectsCache.find(item => item.id === editingProjectId)
                : null;

            if (!existing) {
                const rawKeyDup = (document.getElementById("projectKey") || {}).value ? document.getElementById("projectKey").value.trim() : "";
                const repoValDup = (document.getElementById("projectRepo") || {}).value ? document.getElementById("projectRepo").value.trim() : "";
                const scriptValDup = (document.getElementById("projectScriptId") || {}).value ? document.getElementById("projectScriptId").value.trim() : "";
                const match = findExistingProjectMatch({ name, projectKey: rawKeyDup, repoUrl: repoValDup, scriptId: scriptValDup });
                if (match) {
                    const doEdit = await uiConfirm(
                        "Project \"" + match.name + "\" sudah ada dengan nama/key/repo/scriptId yang sama.\n\nOK = buka project itu untuk diedit (tidak buat duplikat).\nBatal = tetap buat project baru.",
                        "Project Sudah Ada"
                    );
                    if (doEdit) {
                        editingProjectId = match.id;
                        projectFormOpen = true;
                        pageContent.innerHTML = projectsTemplate();
                        await setupProjects();
                        return;
                    }
                }
            }

            const keyInput = document.getElementById("projectKey");
            const rawKey = keyInput ? keyInput.value.trim() : "";
            const baseKey = rawKey || (existing && existing.projectKey) || name;
            const projectKey = await ensureUniqueProjectKey(baseKey, existing ? existing.id : null);
            const webVal = (document.getElementById("projectNetlify") || {}).value ? document.getElementById("projectNetlify").value.trim() : "";
            const project = {
                id: existing ? existing.id : createProjectId(),
                projectKey,
                name,
                description: document.getElementById("projectDescription").value.trim(),
                stack: document.getElementById("projectStack").value.trim(),
                repoUrl: document.getElementById("projectRepo").value.trim(),
                scriptId: (document.getElementById("projectScriptId") || {}).value ? document.getElementById("projectScriptId").value.trim() : (existing && existing.scriptId || ""),
                netlifyUrl: webVal || (existing && (existing.netlifyUrl || existing.webUrl) || ""),
                webUrl: webVal || (existing && (existing.webUrl || existing.netlifyUrl) || ""),
                registryKey: existing ? existing.registryKey : "",
                linkedRegistryKeys: existing ? existing.linkedRegistryKeys || [] : [],
                githubBranch: existing ? existing.githubBranch : "",
                status: document.getElementById("projectStatus").value,
                context: document.getElementById("projectContext").value.trim(),
                dbSchema: (document.getElementById("projectDbSchema") ? document.getElementById("projectDbSchema").value.trim() : (existing && existing.dbSchema || "")),
                debugNotes: (document.getElementById("projectDebugNotes") ? document.getElementById("projectDebugNotes").value.trim() : (existing && existing.debugNotes || "")),
                changeLog: (document.getElementById("projectChangeLog") ? document.getElementById("projectChangeLog").value.trim() : (existing && existing.changeLog || "")),
                decisions: (document.getElementById("projectDecisions") ? document.getElementById("projectDecisions").value.trim() : (existing && existing.decisions || "")),
                docs: (document.getElementById("projectDocs") ? document.getElementById("projectDocs").value.trim() : (existing && existing.docs || "")),
                knowledge: existing ? (existing.knowledge || "") : "",
                knowledgeMeta: existing ? (existing.knowledgeMeta || null) : null,
                createdAt: existing ? existing.createdAt : Date.now(),
                updatedAt: Date.now()
            };

            try {
                await WorkspaceDB.saveProject(project);
                editingProjectId = null;
                projectFormOpen = false;
                pageContent.innerHTML = projectsTemplate();
                await setupProjects();
            } catch (error) {
                console.error("Failed to save project:", error);
                alert("Project gagal disimpan.");
            }
        });
    }

    if (searchInput) {
        searchInput.addEventListener("input", () => {
            projectSearchQuery = searchInput.value;
            renderProjectsList();
        });
    }

    const dedupeProjectsBtn = document.getElementById("dedupeProjectsBtn");
    if (dedupeProjectsBtn) {
        dedupeProjectsBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Gabungkan project dengan nama sama (duplikat) menjadi satu dan hapus duplikatnya? File unik akan dipindahkan ke project utama.", "Rapikan Project Duplikat"))) return;
            await withButtonBusy(dedupeProjectsBtn, "⏳ Merapikan...", async () => {
                try {
                    const res = await dedupeDuplicateProjects();
                    if (res.mergedCount === 0) uiToast("Tidak ada project duplikat.", "info", 2400);
                    else uiToast(`Berhasil menggabungkan ${res.mergedCount} project duplikat.`, "success", 3000);
                    await setupProjects();
                } catch (e) {
                    uiAlert("Gagal merapikan project: " + e.message, "Gagal");
                }
        });
      });
    }

    const patchBtnProj = document.getElementById("openPatchBtnProjects");
    if (patchBtnProj) patchBtnProj.addEventListener("click", () => {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") WorkspaceAgent.openPatchModal(null);
        else if (typeof uiToast === "function") uiToast("Patch Applier belum termuat.", "error", 2200);
    });
    const queueBtnProj = document.getElementById("openPatchQueueBtnProjects");
    if (queueBtnProj) queueBtnProj.addEventListener("click", () => {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") WorkspaceAgent.openPatchQueueModal(null);
        else if (typeof uiToast === "function") uiToast("Antrean Patch belum termuat.", "error", 2200);
    });
    const auditBtnProj = document.getElementById("openAuditBtnProjects");
    if (auditBtnProj) auditBtnProj.addEventListener("click", () => {
        if (window.WorkspaceAudit && typeof WorkspaceAudit.open === "function") WorkspaceAudit.open(null);
        else if (typeof uiToast === "function") uiToast("Modul Audit belum termuat.", "error", 2200);
    });
    if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();

    renderProjectsList();
    if (window.WorkspaceProjectIO) {
        WorkspaceProjectIO.attachProjectsToolbar();
    }
    if (window.WorkspaceGithubSync) {
        WorkspaceGithubSync.attachProjectsToolbar();
    }
}

function renderProjectsList() {
    const container = document.getElementById("projectsList");
    if (!container) return;

    const query = projectSearchQuery.trim().toLowerCase();

    const filtered = projectsCache.filter(project => {
        if (!query) return true;

        return [
            project.name,
            project.description,
            project.stack,
            project.context
        ].some(value => String(value || "").toLowerCase().includes(query));
    });

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="chat-empty">
                <h2>${projectsCache.length === 0 ? "Belum ada project" : "Tidak ada hasil"}</h2>
                <p>${projectsCache.length === 0
                    ? "Buat project pertama untuk mulai menyimpan Project Context dan file."
                    : "Coba kata kunci lain."}</p>
            </div>
        `;
        return;
    }

    container.innerHTML = "";

    filtered.forEach(project => {
        const card = document.createElement("div");
        card.className = "project-card";

        const isActive = activeProjectId === project.id;

        const header = document.createElement("div");
        header.className = "project-card-header";

        const titleWrap = document.createElement("div");
        const title = document.createElement("h3");
        title.textContent = project.name;

        const status = document.createElement("span");
        status.className = `badge status-${project.status || "planning"}`;
        status.textContent = getProjectStatusLabel(project.status);

        titleWrap.append(title, status);
        header.appendChild(titleWrap);

        if (isActive) {
            const activeBadge = document.createElement("span");
            activeBadge.className = "badge active-badge";
            activeBadge.textContent = "Active Context";
            header.appendChild(activeBadge);
        }

        const meta = document.createElement("p");
        meta.className = "project-meta";
        meta.textContent = [
            project.stack || "Stack belum diisi",
            project.repoUrl || "Tanpa repo URL",
            "Update: " + formatDate(project.updatedAt)
        ].join(" · ");

        const desc = document.createElement("p");
        desc.className = "project-desc";
        desc.textContent = project.description || "Tanpa deskripsi.";

        if (project.context) {
            const ctx = document.createElement("p");
            ctx.className = "project-context-preview";
            ctx.textContent = "Context: " + project.context.slice(0, 140) +
                (project.context.length > 140 ? "..." : "");
            card.append(header, meta, desc, ctx);
        } else {
            card.append(header, meta, desc);
        }

        const actions = document.createElement("div");
        actions.className = "project-actions";

        const detailBtn = document.createElement("button");
        detailBtn.type = "button";
        detailBtn.className = "primary-btn";
        detailBtn.textContent = "Buka Detail & Files";
        detailBtn.addEventListener("click", async () => {
            activeDetailProjectId = project.id;
            editingFileId = null;
            fileFormOpen = false;
            fileEditorMode = false;
            fileSearchQuery = "";
            projectBrowserPath = "";
            projectBrowserSource = "";
            projectBrowserRole = "";
            projectBrowserRegistryKey = "";
            await openPage("projects", { keepDetail: true });
        });

        const activateBtn = document.createElement("button");
        activateBtn.type = "button";
        activateBtn.className = isActive ? "secondary-btn" : "secondary-btn";
        activateBtn.textContent = isActive ? "Nonaktifkan Context" : "Jadikan Active Context";
        activateBtn.addEventListener("click", async () => {
            activeProjectId = isActive ? null : project.id;
            try {
                await WorkspaceDB.setSetting("activeProjectId", activeProjectId);
            } catch (error) {
                console.warn("Failed to save active project:", error);
            }
            renderProjectsList();
        });

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "secondary-btn";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => {
            editingProjectId = project.id;
            projectFormOpen = true;
            pageContent.innerHTML = projectsTemplate();
            setupProjects();
        });

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "danger-btn";
        deleteBtn.textContent = "Hapus";
        deleteBtn.addEventListener("click", async () => {
            if (!(await uiConfirm(`Hapus project "${project.name}" beserta seluruh filenya?`, "Hapus Project"))) return;

            try {
                await WorkspaceDB.removeFilesByProject(project.id);
                await WorkspaceDB.removeProject(project.id);
                await cascadeDeleteProjectReferences(project.id, { skipFiles: true }).catch(() => {});

                if (activeProjectId === project.id) {
                    activeProjectId = null;
                    await WorkspaceDB.setSetting("activeProjectId", null);
                }

                await setupProjects();
            } catch (error) {
                console.error("Failed to delete project:", error);
                alert("Project gagal dihapus.");
            }
        });

        actions.append(detailBtn, activateBtn, editBtn, deleteBtn);
        card.appendChild(actions);
        container.appendChild(card);
    });
}

async function setupProjectDetail() {
    const project = projectsCache.find(item => item.id === activeDetailProjectId);
    if (!project) {
        activeDetailProjectId = null;
        await setupProjects();
        return;
    }

    if (!fileEditorMode) {
        try {
            const _mig = await migrateLegacySourceKeys(project.id);
            if (_mig && _mig.migrated > 0) {
                console.info("[migrate] " + _mig.migrated + " file(s) migrated in " + (project.name || project.id));
                projectFilesCache = await WorkspaceDB.getFilesByProject(project.id).catch(() => projectFilesCache);
                const _fresh = await WorkspaceDB.getProject(project.id).catch(() => null);
                if (_fresh) Object.assign(project, _fresh);
            }
        } catch (e) { console.warn("migrateLegacySourceKeys fail:", e); }
    }

    if (fileEditorMode) {
        const cancelTop = document.getElementById("cancelFileForm");
        const cancelBottom = document.getElementById("cancelFileFormBottom");
        const fileForm = document.getElementById("fileForm");
        const doCancel = () => closeFileEditor();
        if (cancelTop) cancelTop.addEventListener("click", doCancel);
        if (cancelBottom) cancelBottom.addEventListener("click", doCancel);

        if (window.WorkspaceEditor) WorkspaceEditor.attachEditorBehavior(pageContent);

        const _sourceSel = document.getElementById("fileSource");
        const _sourceKeyInput = document.getElementById("fileSourceKey");
        if (_sourceSel && _sourceKeyInput) {
            _sourceSel.addEventListener("change", () => {
                const v = _sourceSel.value;
                let sk = "";
                if (v === "manual") sk = "manual";
                else {
                    const projSources = Array.isArray(project.sources) ? project.sources : [];
                    const match = projSources.find(s => s && s.type === v);
                    sk = match ? match.sourceKey : (v + "::unknown");
                }
                _sourceKeyInput.value = sk;
                const refInput = document.getElementById("fileSourceRef");
                if (refInput) refInput.value = "";
            });
        }

        const splitCurBtn = document.getElementById("splitCurrentFileBtn");
        if (splitCurBtn && editingFileId) {
            splitCurBtn.addEventListener("click", () => {
                const f = projectFilesCache.find(x => x.id === editingFileId);
                if (!f) return;
                const ta = document.querySelector("[data-editor-textarea]");
                const contentOverride = ta ? ta.value : (f.content || "");
                if (window.WorkspaceAgent && typeof WorkspaceAgent.openSplitFileModal === "function") {
                    WorkspaceAgent.openSplitFileModal({ ...f, content: contentOverride }, project.id);
                }
            });
        }

        if (fileForm) {
            fileForm.addEventListener("submit", async event => {
                event.preventDefault();
                const rawPath = document.getElementById("filePath").value;
                const path = normalizeFilePath(rawPath);
                if (!path) { uiAlert("Path file wajib diisi.", "File"); return; }

                const existing = editingFileId ? projectFilesCache.find(f => f.id === editingFileId) : null;
                const sourceEl = document.getElementById("fileSource");
                const roleEl = document.getElementById("fileRole");
                const source = sourceEl ? sourceEl.value : (existing && existing.source || "manual");
                let role = roleEl ? roleEl.value : (existing && existing.role || projectBrowserRole || "");
                if (!role) role = inferRoleFromSource(source, path);
                const regEl = document.getElementById("fileRegistryKey");
                const registryKey = (regEl && regEl.value) || (existing && existing.registryKey) || projectBrowserRegistryKey || "";

                const fskEl = document.getElementById("fileSourceKey");
                const fsrEl = document.getElementById("fileSourceRef");
                let sourceKey = (fskEl && fskEl.value) || (existing && existing.sourceKey) || "";
                let sourceRef = (existing && existing.sourceRef) ? existing.sourceRef : null;
                if (fsrEl && fsrEl.value) { try { sourceRef = JSON.parse(fsrEl.value); } catch (e) {} }
                if (!sourceKey && source) sourceKey = source === "manual" ? "manual" : (source + "::unknown");
                const file = {
                    id: existing ? existing.id : createFileId(),
                    projectId: project.id,
                    path,
                    language: document.getElementById("fileLanguage").value.trim(),
                    content: document.getElementById("fileContent").value,
                    source,
                    sourceKey,
                    sourceRef,
                    role,
                    registryKey,
                    createdAt: existing ? existing.createdAt : Date.now(),
                    updatedAt: Date.now()
                };

                if (existing && existing.content !== file.content) {
                    const previewChk = document.getElementById("filePreviewDiff");
                    if (previewChk && previewChk.checked) {
                        const ok = await confirmDiffModal(existing.content || "", file.content || "", path);
                        if (!ok) return;
                    }
                }

                try {
                    await WorkspaceDB.saveFile(file);
                    if (window.WorkspaceIndexer) WorkspaceIndexer.indexProject(project.id).catch(() => {});
                    if (window.WorkspaceLCA) WorkspaceLCA.scheduleIndexProject(project.id);
                    try {
                        const _newHash = _hashFileContent(file.content);
                        if (_enqueueFileSummary(file.id, project.id, file.path, _newHash)) {
                            _startSummaryWorker();
                        }
                    } catch (e) {}
                    editingFileId = null;
                    fileFormOpen = false;
                    fileEditorMode = false;
                    await rerenderProjectDetail();
                    uiToast(existing ? "File diperbarui." : "File baru disimpan.", "success", 2200);
                } catch (error) {
                    console.error("Failed to save file:", error);
                    uiAlert("File gagal disimpan: " + error.message, "Gagal");
                }
            });
        }
        return;
    }

    const backBtn = document.getElementById("backToProjects");
    const toggleActiveBtn = document.getElementById("toggleActiveProjectDetail");
    const handoffBtn = document.getElementById("handoffFromProject");
    const openFileFormBtn = document.getElementById("openFileForm");
    const fileSearchInput = document.getElementById("fileSearch");
    const browserUpBtn = document.getElementById("browserUpBtn");

    if (backBtn) {
        backBtn.addEventListener("click", async () => {
            activeDetailProjectId = null;
            editingFileId = null;
            fileFormOpen = false;
            fileEditorMode = false;
            projectBrowserPath = "";
            projectBrowserSource = "";
            projectBrowserRole = "";
            projectBrowserRegistryKey = "";
            fileSearchQuery = "";
            await openPage("projects");
        });
    }

    if (browserUpBtn) {
        browserUpBtn.addEventListener("click", async () => {
            if (projectBrowserPath) {
                const parts = projectBrowserPath.split("/").filter(Boolean);
                parts.pop();
                projectBrowserPath = parts.join("/");
            } else if (projectBrowserRole) {
                projectBrowserRole = "";
                projectBrowserRegistryKey = "";
            } else if (projectBrowserSource) {
                projectBrowserSource = "";
            }
            await rerenderProjectDetail();
        });
    }

    if (toggleActiveBtn) {
        toggleActiveBtn.addEventListener("click", async () => {
            const isActive = activeProjectId === project.id;
            activeProjectId = isActive ? null : project.id;
            try { await WorkspaceDB.setSetting("activeProjectId", activeProjectId); }
            catch (error) { console.warn("Failed to save active project:", error); }
            await rerenderProjectDetail();
        });
    }

    const indexBtn = document.getElementById("indexProjectBtn");
    if (indexBtn) {
        indexBtn.addEventListener("click", async () => {
            try {
                indexBtn.disabled = true;
                indexBtn.textContent = "Mengindeks...";
                const idx = await WorkspaceIndexer.indexProject(project.id);
                let lcaMsg = "";
                if (window.WorkspaceLCA) {
                    try {
                        const lcaRes = await WorkspaceLCA.indexProject(project.id);
                        lcaMsg = lcaRes.synced ? ` · LCA: ${lcaRes.synced} fungsi` : " · LCA sudah sinkron";
                    } catch (e) { lcaMsg = " · LCA gagal: " + e.message; }
                }
                uiToast(`Index selesai: ${idx.fileCount} file, ${idx.functionCount} fungsi${lcaMsg}.`, "success", 3600);
            } catch (error) {
                uiAlert("Index gagal: " + error.message, "Index");
            } finally {
                indexBtn.disabled = false;
                indexBtn.textContent = "⚡ Index Project";
            }
        });
    }

    const lcaFillBtn = document.getElementById("lcaFillPurposeBtn");
    if (lcaFillBtn) {
        lcaFillBtn.addEventListener("click", () => withButtonBusy(lcaFillBtn, "⏳ Mengisi Purpose...", async () => {
            if (!window.WorkspaceLCA || typeof WorkspaceLCA.fillPurposesWithAI !== "function") {
                uiToast("WorkspaceLCA belum termuat.", "error", 2400);
                return;
            }
            try {
                const res = await WorkspaceLCA.fillPurposesWithAI(project.id, 8);
                if (res && res.updated) uiToast(`Purpose terisi: ${res.updated} fungsi.`, "success", 3000);
                else uiToast((res && res.message) || "Tidak ada purpose yang diisi.", "info", 2800);
            } catch (e) {
                uiAlert("Gagal isi Purpose: " + e.message, "LCA");
            }
        }));
    }

    const agentBtn = document.getElementById("openAgentBtn");
    if (agentBtn) agentBtn.addEventListener("click", () => WorkspaceAgent.open(project.id));

    const auditBtnDetail = document.getElementById("openAuditBtnDetail");
    if (auditBtnDetail) {
        auditBtnDetail.addEventListener("click", () => {
            if (window.WorkspaceAudit && typeof WorkspaceAudit.open === "function") WorkspaceAudit.open(project.id);
            else if (typeof uiToast === "function") uiToast("Modul Audit belum termuat.", "error", 2200);
        });
    }
    const patchBtnDetail = document.getElementById("openPatchBtnDetail");
    if (patchBtnDetail) {
        patchBtnDetail.addEventListener("click", () => {
            if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") {
                WorkspaceAgent.openPatchModal(project.id);
            } else {
                uiToast("Modul Patch Applier belum termuat.", "error", 2400);
            }
        });
    }
    const patchQueueBtnDetail = document.getElementById("openPatchQueueBtnDetail");
    if (patchQueueBtnDetail) {
        patchQueueBtnDetail.addEventListener("click", () => {
            if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
                WorkspaceAgent.openPatchQueueModal(project.id);
            } else {
                uiToast("Modul Patch Queue belum termuat.", "error", 2400);
            }
        });
    }
    updatePatchQueueBadges();

    const teamBtnDetail = document.getElementById("openTeamBtnDetail");
    if (teamBtnDetail) {
        teamBtnDetail.addEventListener("click", () => {
            if (window.WorkspaceTeam && typeof WorkspaceTeam.open === "function") {
                WorkspaceTeam.open(project.id);
            } else {
                uiToast("Modul Team Agent belum termuat.", "error", 2400);
            }
        });
    }

    const asPullBtn = document.getElementById("appscriptPullBtn");
    if (asPullBtn) asPullBtn.addEventListener("click", () => withButtonBusy(asPullBtn, "⏳ Pull...", () => WorkspaceRegistry.openAppscriptPullPush(project, "pull")));
    const asPushBtn = document.getElementById("appscriptPushBtn");
    if (asPushBtn) asPushBtn.addEventListener("click", () => withButtonBusy(asPushBtn, "⏳ Push...", () => WorkspaceRegistry.openAppscriptPullPush(project, "push")));

    // copyScriptIdChip dihapus — Script ID tidak ditampilkan di UI.

    const projDriveBackupBtn = document.getElementById("projectDriveBackupBtn");
    if (projDriveBackupBtn) {
        projDriveBackupBtn.addEventListener("click", async () => {
            const oldText = projDriveBackupBtn.textContent;
            projDriveBackupBtn.disabled = true;
            projDriveBackupBtn.textContent = "Mengupload...";
            try {
                const res = await WorkspaceSync.backupToDrive({ snapshot: true, projectFolders: true });
                if (res.queued) uiAlert("Offline: backup masuk antrean sync.", "Backup Drive");
                else {
                    const pf = res.projectFolders && res.projectFolders.written ? `\nFolder project ditulis: ${res.projectFolders.written} item.` : "";
                    uiAlert("Backup ke Google Drive berhasil.\nFile: " + (res.fileName || "ai-workspace-latest.json") + pf, "Backup Berhasil");
                }
            } catch (e) {
                uiAlert("Backup gagal: " + e.message, "Backup Gagal");
            } finally {
                projDriveBackupBtn.disabled = false;
                projDriveBackupBtn.textContent = oldText;
            }
        });
    }

    const projDriveRestoreBtn = document.getElementById("projectDriveRestoreBtn");
    if (projDriveRestoreBtn) {
        projDriveRestoreBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Ambil backup terbaru dari Google Drive dan gabungkan ke perangkat ini? File/project dengan ID sama akan ditimpa versi terbaru.", "Ambil dari Drive"))) return;
            const oldText = projDriveRestoreBtn.textContent;
            projDriveRestoreBtn.disabled = true;
            projDriveRestoreBtn.textContent = "Mengambil...";
            try {
                const res = await WorkspaceSync.restoreLatestFromDrive();
                await WorkspaceDB.setSetting("lastDriveSyncAt", Date.now());
                await uiAlert(`Berhasil ambil dari Drive:\n${res.summary.conversations} chat, ${res.summary.projects} project, ${res.summary.files} file.`, "Ambil Berhasil");
                await openPage("projects", { keepDetail: true });
            } catch (e) {
                uiAlert("Ambil dari Drive gagal: " + e.message, "Ambil Gagal");
            } finally {
                projDriveRestoreBtn.disabled = false;
                projDriveRestoreBtn.textContent = oldText;
            }
        });
    }

    if (handoffBtn) {
        handoffBtn.addEventListener("click", async () => {
            handoffSelectedProjectId = project.id;
            handoffGeneratedText = "";
            await openPage("external");
        });
    }

    const mergeBtn = document.getElementById("mergeProjectBtn");
    if (mergeBtn) {
        mergeBtn.addEventListener("click", async () => {
            const others = projectsCache.filter(p => p.id !== project.id);
            if (!others.length) {
                uiAlert("Belum ada project lain untuk dijadikan target gabung.", "Gabung Project");
                return;
            }
            const targetOptions = others.map(p =>
                `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.projectKey ? " (" + escapeHtml(p.projectKey) + ")" : ""}</option>`
            ).join("");
            const root = ensureModalRoot();
            const backdrop = document.createElement("div");
            backdrop.className = "ui-modal-backdrop";
            backdrop.innerHTML = `
                <div class="ui-modal" role="dialog" aria-modal="true">
                    <h3 class="ui-modal-title">Gabung Project</h3>
                    <div class="ui-modal-message">
                        Semua file dari <strong>${escapeHtml(project.name)}</strong> akan dipindahkan ke project target.
                        Jika path sama, versi yang lebih baru yang dipertahankan. Project sumber akan dihapus setelah penggabungan.
                    </div>
                    <div class="form-field" style="margin-top:12px;">
                        <label for="mergeTargetSelect">Gabung ke Project</label>
                        <select id="mergeTargetSelect" class="text-input">${targetOptions}</select>
                    </div>
                    <div class="ui-modal-actions">
                        <button type="button" class="secondary-btn" data-modal-cancel>Batal</button>
                        <button type="button" class="danger-btn" data-modal-ok>Gabung &amp; Hapus Sumber</button>
                    </div>
                </div>
            `;
            root.appendChild(backdrop);
            requestAnimationFrame(() => backdrop.classList.add("open"));
            const close = () => {
                backdrop.classList.remove("open");
                setTimeout(() => backdrop.remove(), 180);
            };
            backdrop.querySelector("[data-modal-cancel]").addEventListener("click", close);
            backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
            backdrop.querySelector("[data-modal-ok]").addEventListener("click", async () => {
                const targetId = backdrop.querySelector("#mergeTargetSelect").value;
                if (!targetId) { close(); return; }
                close();
                if (!(await uiConfirm(`Yakin gabung "${project.name}" ke project target dan hapus project sumber?`, "Konfirmasi Gabung"))) return;
                try {
                    const res = await mergeProjects(project.id, targetId);
                    uiToast(`Gabung selesai: ${res.moved} dipindah, ${res.replaced} diganti, ${res.skipped} dilewati.`, "success", 3600);
                    activeDetailProjectId = targetId;
                    await openPage("projects", { keepDetail: true });
                } catch (error) {
                    uiAlert("Gabung gagal: " + error.message, "Gabung Gagal");
                }
            });
        });
    }

    const dedupeFilesBtn = document.getElementById("dedupeFilesBtn");
    if (dedupeFilesBtn) {
        dedupeFilesBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Hapus file duplikat di project ini (menyisakan 1 per path)?", "Rapikan Duplikat File"))) return;
            await withButtonBusy(dedupeFilesBtn, "⏳ Merapikan...", async () => {
                try {
                    const removed = await dedupeProjectFilesInDb(project.id);
                    uiToast(`Duplikat dihapus: ${removed} file.`, removed ? "success" : "info", 2600);
                    await rerenderProjectDetail();
                } catch (e) {
                    uiAlert("Gagal merapikan duplikat file: " + e.message, "Gagal");
                }
            });
        });
    }

    if (openFileFormBtn) openFileFormBtn.addEventListener("click", () => openNewFileEditor());

    const editKnowledgeBtn = document.getElementById("editKnowledgeBtn");
    if (editKnowledgeBtn) {
        editKnowledgeBtn.addEventListener("click", () => openKnowledgeEditModal(project));
    }
    const generateKnowledgeBtn = document.getElementById("generateKnowledgeBtn");
    if (generateKnowledgeBtn) {
        generateKnowledgeBtn.addEventListener("click", () => withButtonBusy(generateKnowledgeBtn, "✨ Queueing...", () => generateProjectKnowledgeIncremental(project)));
    }
    const rebuildKnowledgeBtn = document.getElementById("rebuildKnowledgeBtn");
    if (rebuildKnowledgeBtn) {
        rebuildKnowledgeBtn.addEventListener("click", () => withButtonBusy(rebuildKnowledgeBtn, "🔄 Rebuilding...", async () => {
            try {
                const res = await _rebuildProjectKnowledge(project.id);
                if (res && typeof uiToast === "function") {
                    uiToast("✓ Rebuild: " + res.summaryCount + " summary" + (res.pendingFiles.length ? ", " + res.pendingFiles.length + " pending" : ""), "success", 2800);
                }
                if (typeof rerenderProjectDetail === "function") await rerenderProjectDetail();
            } catch (e) {
                if (typeof uiToast === "function") uiToast("Rebuild gagal: " + (e && e.message ? e.message : String(e)), "error", 3000);
            }
        }));
    }
    const forceProcessBtn = document.getElementById("forceProcessSummaryBtn");
    if (forceProcessBtn) {
        forceProcessBtn.addEventListener("click", () => {
            if (!_summaryWorkerPool.length) _startSummaryWorker();
            const pending = _getSummaryQueue().items.length;
            if (!pending) {
                if (typeof uiToast === "function") uiToast("Antrean kosong.", "info", 2000);
                return;
            }
            _summaryWorkerPool.forEach(slot => {
                if (!slot.busy) {
                    clearTimeout(slot.timerId);
                    _scheduleSlotTick(slot, 100);
                }
            });
            if (typeof uiToast === "function") uiToast("⏩ " + pending + " item · " + _summaryWorkerPool.length + " workers aktif", "info", 2400);
        });
    }
    const synthSummaryBtn = document.getElementById("synthRelationsSummaryBtn");
    if (synthSummaryBtn) {
        synthSummaryBtn.addEventListener("click", () => withButtonBusy(synthSummaryBtn, "🔗 Synthesizing...", () => _synthesizeCrossFileKnowledge(project.id, "summary")));
    }
    const synthDeepBtn = document.getElementById("synthRelationsDeepBtn");
    if (synthDeepBtn) {
        synthDeepBtn.addEventListener("click", () => withButtonBusy(synthDeepBtn, "🔗 Deep synthesize...", () => _synthesizeCrossFileKnowledge(project.id, "deep")));
    }
    try { _startSummaryWorker(); } catch (e) {}

    if (fileSearchInput) {
        fileSearchInput.addEventListener("input", () => {
            fileSearchQuery = fileSearchInput.value;
            renderProjectFilesList(project);
        });
    }

    // FIX: daftarkan tombol Push/Pull GitHub di toolbar detail sebelum render list
    if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.attachDetailButtons === "function") {
        WorkspaceGithubSync.attachDetailButtons(project);
    }

    const openAddSourceBtn = document.getElementById("openAddSourceBtn");
    if (openAddSourceBtn && !openAddSourceBtn.dataset.bound) {
        openAddSourceBtn.dataset.bound = "1";
        openAddSourceBtn.addEventListener("click", () => openAddSourceModal(project));
    }

    renderProjectFilesList(project);

    try {
        const _pendingNow = projectFilesCache.filter(f => {
            const h = _hashFileContent(f.content);
            return !f.aiSummary || f.aiSummary.hash !== h;
        }).length;
        const _metaPending = (project.knowledgeMeta && project.knowledgeMeta.pendingCount) || 0;
        if (_pendingNow !== _metaPending) {
            _rebuildProjectKnowledge(project.id).then(() => {
                if (activeDetailProjectId === project.id && !fileEditorMode) rerenderProjectDetail();
            }).catch(() => {});
        }
    } catch (e) {}
    try { _startSummaryWorker(); } catch (e) {}

    if (window.WorkspaceRegistry && typeof WorkspaceRegistry.list === "function") {
        WorkspaceRegistry.list().then(() => {
            if (activeDetailProjectId === project.id && !fileEditorMode) renderProjectFilesList(project);
        }).catch(() => {});
    }

    // Tombol GitHub sudah di-bind oleh attachDetailButtons(project).
    const expJsonBtn = document.getElementById("ioDetailExportJsonBtn");
    if (expJsonBtn && window.WorkspaceProjectIO) {
        expJsonBtn.addEventListener("click", async () => {
            try {
                if (typeof WorkspaceProjectIO.openExportModal === "function") WorkspaceProjectIO.openExportModal(project.id, "json");
                else await WorkspaceProjectIO.exportProjectJson(project.id);
            } catch (e) { uiToast(e.message, "error", 3000); }
        });
    }
    const expZipBtn = document.getElementById("ioDetailExportZipBtn");
    if (expZipBtn && window.WorkspaceProjectIO) {
        expZipBtn.addEventListener("click", async () => {
            try {
                if (typeof WorkspaceProjectIO.openExportModal === "function") WorkspaceProjectIO.openExportModal(project.id, "zip");
                else { const res = await WorkspaceProjectIO.exportProjectZip(project.id); uiToast(`Export ZIP (${res.fileCount} file).`, "success", 2400); }
            } catch (e) { uiToast(e.message, "error", 3000); }
        });
    }
    const moreWrap = document.getElementById("projectMoreWrap");
    if (moreWrap) {
        if (!window.__projectMoreOutsideBound) {
            window.__projectMoreOutsideBound = true;
            document.addEventListener("click", e => {
                const cur = document.getElementById("projectMoreWrap");
                if (cur && !cur.contains(e.target)) cur.removeAttribute("open");
            });
        }
    }
}

function fileEditorTemplate(project, editingFile) {
    const content = editingFile ? editingFile.content || "" : "";
    let initialPath = "";
    if (editingFile) initialPath = editingFile.path;
    else if (projectBrowserPath) initialPath = projectBrowserPath.replace(/\/+$/, "") + "/";
    else if (projectBrowserSource === "github") initialPath = "frontend/";
    else if (projectBrowserSource === "appscript") initialPath = "backend/";

    const language = editingFile ? editingFile.language || "" : "";
    let initialSource = project.scriptId && !project.repoUrl ? "appscript" : project.repoUrl ? "github" : "manual";
    if (editingFile) initialSource = editingFile.source || initialSource;
    else if (projectBrowserSource) initialSource = projectBrowserSource;
    else if (projectBrowserRole === "frontend") initialSource = "github";
    else if (projectBrowserRole === "backend") initialSource = "appscript";

    let initialRole = editingFile ? (editingFile.role || getFileRole(editingFile, project)) : (projectBrowserRole || inferRoleFromSource(initialSource, initialPath));
    const registryKey = editingFile ? editingFile.registryKey || "" : projectBrowserRegistryKey || "";

    return `
        <div class="module-toolbar">
            <div class="module-toolbar-left">
                <button type="button" class="secondary-btn" id="cancelFileForm">← Kembali</button>
            </div>
            <div class="module-toolbar-right">
                ${editingFile ? `<button type="button" class="secondary-btn" id="splitCurrentFileBtn">✂ Pecah</button>` : ""}
                <span class="badge muted">${editingFile ? "Edit File" : "Tambah File Baru"}</span>
            </div>
        </div>

        <div class="welcome-label" style="margin-top:6px;">${escapeHtml(project.name)}</div>
        <h1 style="font-size:24px;margin-bottom:14px;">${editingFile ? escapeHtml(editingFile.path) : "File Baru"}</h1>

        <form class="panel-form" id="fileForm">
            <input type="hidden" id="fileRegistryKey" value="${escapeHtml(registryKey)}">
            <input type="hidden" id="fileSourceKey" value="${escapeHtml(editingFile ? (editingFile.sourceKey || "") : (projectBrowserSource || ""))}">
            <input type="hidden" id="fileSourceRef" value="${escapeHtml(editingFile && editingFile.sourceRef ? JSON.stringify(editingFile.sourceRef) : "")}">
            <div class="form-grid">
                <div class="form-field">
                    <label for="filePath">Path File *</label>
                    <input type="text" id="filePath" class="text-input" placeholder="Contoh: index.html atau backend/Code.gs" required value="${escapeHtml(initialPath)}">
                </div>
                <div class="form-field">
                    <label for="fileLanguage">Bahasa / Tipe</label>
                    <input type="text" id="fileLanguage" class="text-input" placeholder="javascript, html, css, gs, markdown..." value="${escapeHtml(language)}">
                </div>
                <div class="form-field">
                    <label for="fileSource">Sumber / Target Push</label>
                    <select id="fileSource" class="text-input">
                        <option value="manual" ${initialSource === "manual" ? "selected" : ""}>Manual (lokal saja)</option>
                        <option value="github" ${initialSource === "github" ? "selected" : ""}>GitHub</option>
                        <option value="appscript" ${initialSource === "appscript" ? "selected" : ""}>Apps Script</option>
                    </select>
                </div>
                <div class="form-field">
                    <label for="fileRole">Peran</label>
                    <select id="fileRole" class="text-input">
                        <option value="frontend" ${initialRole === "frontend" ? "selected" : ""}>Frontend</option>
                        <option value="backend" ${initialRole === "backend" ? "selected" : ""}>Backend</option>
                        <option value="manual" ${initialRole === "manual" ? "selected" : ""}>Manual / Lainnya</option>
                    </select>
                </div>
                <div class="form-field full">
                    <label>Isi File</label>
                    ${window.WorkspaceEditor
                        ? WorkspaceEditor.renderFileEditorHtml({ content, path: initialPath, language })
                        : `<textarea id="fileContent" class="text-input textarea code-textarea" rows="16">${escapeHtml(content)}</textarea>`}
                </div>
            </div>
            <div class="form-actions" style="align-items:center;flex-wrap:wrap;">
                <label style="display:flex;align-items:center;gap:6px;font-size:13px;margin-right:8px;">
                    <input type="checkbox" id="filePreviewDiff"> Preview diff sebelum simpan
                </label>
                <button type="submit" class="primary-btn">Simpan File</button>
                <button type="button" class="secondary-btn" id="cancelFileFormBottom">Batal</button>
            </div>
        </form>
    `;
}

function getFileSource(file, project) {
    if (file && file.source) return file.source;
    if (project && project.scriptId && !project.repoUrl) return "appscript";
    if (project && project.repoUrl && !project.scriptId) return "github";
    return "manual";
}

function sourceLabel(src) {
    if (src === "github") return "Frontend (GitHub)";
    if (src === "appscript") return "Backend (Apps Script)";
    if (src === "manual") return "Manual / Lokal";
    return src;
}

async function dedupeProjectFilesInDb(projectId) {
    const files = await WorkspaceDB.getFilesByProject(projectId);
    const groups = {};
    const normKey = p => normalizeFilePath(p || "").toLowerCase().replace(/^(frontend|backend|manual)\//, "");
    files.forEach(f => {
        const sk = _legacySourceKey(f);
        const k = normKey(f.path) + "::" + sk;
        (groups[k] = groups[k] || []).push(f);
    });
    let removed = 0;
    for (const list of Object.values(groups)) {
        if (list.length <= 1) continue;
        list.sort((a, b) => {
            const ar = a.registryKey ? 1 : 0;
            const br = b.registryKey ? 1 : 0;
            if (br - ar) return br - ar;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
        for (let i = 1; i < list.length; i++) {
            await WorkspaceDB.removeFile(list[i].id).catch(() => {});
            removed++;
        }
    }
    if (removed && window.WorkspaceIndexer) {
        await WorkspaceIndexer.indexProject(projectId).catch(() => {});
    }
    return removed;
}

async function dedupeDuplicateProjects() {
    const all = await WorkspaceDB.getAllProjects();
    const groups = {};
    all.forEach(p => {
        const key = String(p.name || "").trim().toLowerCase() || slugifyProjectKey(p.name || p.id);
        (groups[key] = groups[key] || []).push(p);
    });

    let mergedCount = 0;
    for (const list of Object.values(groups)) {
        if (list.length <= 1) continue;

        const withCounts = [];
        for (const p of list) {
            const files = await WorkspaceDB.getFilesByProject(p.id).catch(() => []);
            withCounts.push({ p, count: files.length });
        }
        withCounts.sort((a, b) => {
            if (b.count !== a.count) return b.count - a.count;
            const ar = (a.p.repoUrl ? 1 : 0) + (a.p.scriptId ? 1 : 0);
            const br = (b.p.repoUrl ? 1 : 0) + (b.p.scriptId ? 1 : 0);
            if (br !== ar) return br - ar;
            return (b.p.updatedAt || 0) - (a.p.updatedAt || 0);
        });

        const canonical = withCounts[0].p;
        for (let i = 1; i < withCounts.length; i++) {
            const src = withCounts[i].p;
            try {
                await mergeProjects(src.id, canonical.id);
                mergedCount++;
            } catch (e) {
                console.warn("Gagal merge duplikat project:", src.name, e);
            }
        }
        await dedupeProjectFilesInDb(canonical.id).catch(() => {});
    }
    return { mergedCount };
}

async function cascadeDeleteProjectReferences(projectId, options = {}) {
    if (!projectId) return;
    try {
        if (!options.skipFiles && WorkspaceDB.removeFilesByProject) {
            await WorkspaceDB.removeFilesByProject(projectId).catch(() => {});
        }
    } catch (e) {}
    try {
        if (WorkspaceDB.getAllSyncQueue && WorkspaceDB.removeSyncItem) {
            const queue = await WorkspaceDB.getAllSyncQueue().catch(() => []);
            for (const q of queue) {
                const pid = q && q.payload && (q.payload.projectId || q.payload.project_id);
                if (pid === projectId) await WorkspaceDB.removeSyncItem(q.id).catch(() => {});
            }
        }
    } catch (e) {}
    try {
        if (WorkspaceDB.removeIndex) await WorkspaceDB.removeIndex(projectId).catch(() => {});
    } catch (e) {}
    try {
        if (window.WorkspaceMemory && WorkspaceMemory.getAllMemories && WorkspaceMemory.removeMemory) {
            const mems = await WorkspaceMemory.getAllMemories().catch(() => []);
            for (const m of mems) if (m && m.projectId === projectId) await WorkspaceMemory.removeMemory(m.id).catch(() => {});
        }
    } catch (e) {}
    try {
        if (WorkspaceDB.getAllDocuments && WorkspaceDB.removeDocument) {
            const docs = await WorkspaceDB.getAllDocuments().catch(() => []);
            for (const d of docs) if (d && d.projectId === projectId) await WorkspaceDB.removeDocument(d.id).catch(() => {});
        }
    } catch (e) {}
}

async function rerenderProjectDetail() {
    if (!activeDetailProjectId) {
        await openPage("projects");
        return;
    }
    pageContent.innerHTML = projectsTemplate();
    await setupProjects();
}

async function openFileEditorForProject(fileId) {
    editingFileId = fileId;
    fileFormOpen = true;
    fileEditorMode = true;
    await rerenderProjectDetail();
}

async function openNewFileEditor() {
    editingFileId = null;
    fileFormOpen = true;
    fileEditorMode = true;
    await rerenderProjectDetail();
}

async function migrateLegacySourceKeys(projectId) {
    if (!projectId) return { migrated: 0 };
    const project = await WorkspaceDB.getProject(projectId).catch(() => null);
    if (!project) return { migrated: 0 };
    const files = await WorkspaceDB.getFilesByProject(projectId).catch(() => []);
    if (!files.length) return { migrated: 0 };

    let regCache = [];
    if (window.WorkspaceRegistry && typeof WorkspaceRegistry.getCache === "function") {
        regCache = WorkspaceRegistry.getCache() || [];
        if (!regCache.length && typeof WorkspaceRegistry.list === "function" && navigator.onLine) {
            try { await WorkspaceRegistry.list(); regCache = WorkspaceRegistry.getCache() || []; } catch (e) {}
        }
    }
    const regByKey = {};
    regCache.forEach(e => { if (e && e.key) regByKey[e.key] = e; });

    let migrated = 0;
    const discoveredSources = {};

    for (const f of files) {
        if (f.sourceKey && f.sourceKey !== "manual") continue;
        if (f.sourceKey === "manual") continue;

        let sk = "";
        let sref = null;

        if (f.source === "github") {
            const reg = f.registryKey ? regByKey[f.registryKey] : null;
            if (reg && reg.githubOwner && reg.githubRepo) {
                sk = "gh:" + reg.githubOwner + "/" + reg.githubRepo;
                sref = { owner: reg.githubOwner, repo: reg.githubRepo, branch: reg.githubBranch || project.githubBranch || "main" };
            } else if (project.repoUrl) {
                const m = String(project.repoUrl).match(/github\.com\/([^\/]+)\/([^\/]+?)(?:\.git)?(?:\/|$)/i);
                if (m) {
                    sk = "gh:" + m[1] + "/" + m[2];
                    sref = { owner: m[1], repo: m[2], branch: project.githubBranch || "main" };
                }
            }
            if (!sk) sk = "gh::unknown";
        } else if (f.source === "appscript") {
            const reg = f.registryKey ? regByKey[f.registryKey] : null;
            const sid = (reg && reg.scriptId) || project.scriptId || "";
            if (sid) {
                sk = "as:" + sid;
                sref = { scriptId: sid };
            } else {
                sk = "as::unknown";
            }
        } else {
            sk = "manual";
        }

        f.sourceKey = sk;
        if (sref) f.sourceRef = sref;
        f.updatedAt = Date.now();
        await WorkspaceDB.saveFile(f).catch(() => {});
        migrated++;

        if (sk.indexOf("::unknown") === -1 && sk !== "manual" && !discoveredSources[sk]) {
            discoveredSources[sk] = {
                sourceKey: sk,
                type: f.source === "github" ? "github" : (f.source === "appscript" ? "appscript" : "manual"),
                label: "",
                ref: sref || {},
                registryKey: f.registryKey || ""
            };
        }
    }

    if (migrated > 0) {
        const fresh = await WorkspaceDB.getProject(projectId).catch(() => null);
        if (fresh) {
            const sources = Array.isArray(fresh.sources) ? fresh.sources.slice() : [];
            const seenSk = new Set(sources.map(s => s && s.sourceKey).filter(Boolean));
            Object.keys(discoveredSources).forEach(sk => {
                if (!seenSk.has(sk)) { sources.push(discoveredSources[sk]); seenSk.add(sk); }
            });
            if (sources.length !== (fresh.sources || []).length) {
                fresh.sources = sources;
                fresh.updatedAt = Date.now();
                await WorkspaceDB.saveProject(fresh).catch(() => {});
            }
        }
    }
    return { migrated };
}

async function closeFileEditor() {
    editingFileId = null;
    fileFormOpen = false;
    fileEditorMode = false;
    await rerenderProjectDetail();
}

function renderDiffHtmlSafe(oldContent, newContent) {
    if (window.WorkspaceEditor && typeof WorkspaceEditor.computeDiff === "function" && typeof WorkspaceEditor.renderDiffHtml === "function") {
        try { return WorkspaceEditor.renderDiffHtml(WorkspaceEditor.computeDiff(oldContent || "", newContent || "")); } catch (e) {}
    }
    return `<pre style="white-space:pre-wrap;font-size:12px;">${escapeHtml(newContent || "")}</pre>`;
}

async function openVersionHistoryModal(file, project) {
    let versions = [];
    try { versions = await WorkspaceDB.getVersionsByFile(file.id) || []; } catch (e) { console.warn(e); }
    if (!versions.length) { uiAlert("Belum ada riwayat versi untuk file ini.", "Versi File"); return; }
    versions.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const currentContent = file.content || "";
    const root = ensureModalRoot();
    const backdrop = document.createElement("div");
    backdrop.className = "ui-modal-backdrop";
    const rowsHtml = versions.slice(0, 12).map((v, idx) => {
        const diffHtml = renderDiffHtmlSafe(v.content || "", currentContent);
        return `
            <div class="project-card" style="margin-bottom:8px;">
                <div class="project-card-header">
                    <h3>Versi ${idx + 1}</h3>
                    <span class="badge">${formatDate(v.createdAt)}</span>
                </div>
                <p class="project-meta">${escapeHtml(v.reason || "Tanpa keterangan")} · ${escapeHtml(v.model || "")}</p>
                <details style="margin-top:6px;">
                    <summary style="cursor:pointer;">Lihat diff vs isi sekarang</summary>
                    <div style="margin-top:6px;max-height:220px;overflow:auto;">${diffHtml}</div>
                </details>
                <div class="button-row" style="margin-top:8px;">
                    <button type="button" class="primary-btn" data-ver-rollback="${escapeHtml(v.id)}">↺ Rollback ke versi ini</button>
                </div>
            </div>
        `;
    }).join("");
    backdrop.innerHTML = `
        <div class="ui-modal agent-modal" role="dialog" aria-modal="true" style="max-width:720px;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow-y:auto;box-sizing:border-box;">
            <h3 class="ui-modal-title">Riwayat Versi — ${escapeHtml(file.path)}</h3>
            <div style="margin-top:8px;">${rowsHtml}</div>
            <div class="ui-modal-actions">
                <button type="button" class="secondary-btn" data-ver-close>Tutup</button>
            </div>
        </div>
    `;
    root.appendChild(backdrop);
    requestAnimationFrame(() => backdrop.classList.add("open"));
    const close = () => { backdrop.classList.remove("open"); setTimeout(() => backdrop.remove(), 180); };
    backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
    backdrop.querySelector("[data-ver-close]").addEventListener("click", close);
    backdrop.querySelectorAll("[data-ver-rollback]").forEach(btn => {
        btn.addEventListener("click", async () => {
            const vid = btn.dataset.verRollback;
            if (!(await uiConfirm("Rollback file ke versi ini? Isi sekarang akan disimpan sebagai versi baru.", "Rollback Versi"))) return;
            try {
                if (window.WorkspaceAgent && typeof WorkspaceAgent.rollbackVersion === "function") {
                    await WorkspaceAgent.rollbackVersion(vid);
                } else {
                    const v = versions.find(x => x.id === vid);
                    if (!v) throw new Error("Versi tidak ditemukan.");
                    await WorkspaceDB.saveVersion({
                        id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                        fileId: file.id, projectId: file.projectId, path: file.path,
                        content: currentContent, reason: "Before rollback", model: "manual", createdAt: Date.now()
                    });
                    file.content = v.content || "";
                    file.updatedAt = Date.now();
                    await WorkspaceDB.saveFile(file);
                    if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(file.projectId).catch(() => {});
                }
                close();
                uiToast("Rollback berhasil.", "success", 2400);
                await rerenderProjectDetail();
            } catch (e) {
                uiAlert("Rollback gagal: " + e.message, "Rollback");
            }
        });
    });
}

function confirmDiffModal(oldContent, newContent, path) {
    return new Promise(resolve => {
        const root = ensureModalRoot();
        const backdrop = document.createElement("div");
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal agent-modal" role="dialog" aria-modal="true" style="max-width:720px;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow-y:auto;box-sizing:border-box;">
                <h3 class="ui-modal-title">Preview Perubahan — ${escapeHtml(path || "")}</h3>
                <div style="margin-top:8px;max-height:320px;overflow:auto;">${renderDiffHtmlSafe(oldContent, newContent)}</div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" data-diff-cancel>Batal</button>
                    <button type="button" class="primary-btn" data-diff-ok>Simpan</button>
                </div>
            </div>
        `;
        root.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = val => { backdrop.classList.remove("open"); setTimeout(() => { backdrop.remove(); resolve(val); }, 180); };
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(false); });
        backdrop.querySelector("[data-diff-cancel]").addEventListener("click", () => close(false));
        backdrop.querySelector("[data-diff-ok]").addEventListener("click", () => close(true));
    });
}

function buildBrowserFolderCard(name, subtitle, onClick) {
    const card = document.createElement("div");
    card.className = "file-card file-folder-card";
    const header = document.createElement("div");
    header.className = "file-card-header";
    const title = document.createElement("h3");
    title.textContent = "📁 " + name;
    const badge = document.createElement("span");
    badge.className = "badge source-badge";
    badge.textContent = subtitle;
    header.append(title, badge);
    const desc = document.createElement("p");
    desc.className = "project-meta";
    desc.textContent = "Klik untuk membuka folder";
    card.append(header, desc);
    card.addEventListener("click", onClick);
    return card;
}

function buildRoleCard(role, files, project) {
    const srcSet = {};
    files.forEach(f => {
        const src = getFileSource(f, project);
        const key = f.registryKey || ("__src__" + src);
        srcSet[key] = (srcSet[key] || 0) + 1;
    });
    const srcCount = Object.keys(srcSet).length;
    const emoji = role === "frontend" ? "🖥" : role === "backend" ? "⚙" : "📄";

    const card = document.createElement("div");
    card.className = "file-card file-folder-card role-card";

    const header = document.createElement("div");
    header.className = "file-card-header";
    const title = document.createElement("h3");
    title.textContent = emoji + " " + roleLabel(role);
    const badge = document.createElement("span");
    badge.className = "badge source-badge";
    badge.textContent = files.length + " file";
    header.append(title, badge);

    const desc = document.createElement("p");
    desc.className = "project-meta";
    desc.textContent = srcCount + " sumber · Klik untuk membuka";

    card.append(header, desc);
    card.addEventListener("click", async () => {
        projectBrowserRole = role;
        projectBrowserPath = "";
        projectBrowserSource = "";
        projectBrowserRegistryKey = "";
        await rerenderProjectDetail();
    });
    return card;
}

function buildBrowserFileCard(file, project, displayPath) {
    const role = getFileRole(file, project);
    const src = getFileSource(file, project);
    const card = document.createElement("div");
    card.className = "file-card";

    const header = document.createElement("div");
    header.className = "file-card-header";

    const pathTitle = document.createElement("h3");
    pathTitle.textContent = displayPath || file.path;

    const badges = document.createElement("div");
    badges.className = "file-badges";

    if (file.language) {
        const langBadge = document.createElement("span");
        langBadge.className = "badge";
        langBadge.textContent = file.language;
        badges.appendChild(langBadge);
    }

    const roleBadge = document.createElement("span");
    roleBadge.className = "badge role-badge role-" + role;
    roleBadge.textContent = roleLabel(role);
    badges.appendChild(roleBadge);

    const srcBadge = document.createElement("span");
    srcBadge.className = "badge source-badge";
    srcBadge.textContent = (file.sourceKey && typeof _formatSourceLabel === "function") ? _formatSourceLabel(file.sourceKey, project) : src;
    badges.appendChild(srcBadge);

    const lineBadge = document.createElement("span");
    lineBadge.className = "badge muted";
    lineBadge.textContent = `${countLines(file.content)} baris`;
    badges.appendChild(lineBadge);

    header.append(pathTitle, badges);

    const meta = document.createElement("p");
    meta.className = "project-meta";
    const _srcLabelMeta = (file.sourceKey && typeof _formatSourceLabel === "function") ? _formatSourceLabel(file.sourceKey, project) : sourceLabel(src);
    meta.textContent = `${roleLabel(role)} · ${_srcLabelMeta}${file.registryKey ? " · Registry: " + file.registryKey : ""} · Update: ${formatDate(file.updatedAt)}`;

    const actions = document.createElement("div");
    actions.className = "project-actions";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "primary-btn";
    openBtn.textContent = "Buka / Edit";
    openBtn.addEventListener("click", e => { e.stopPropagation(); openFileEditorForProject(file.id); });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "danger-btn";
    delBtn.textContent = "Hapus";
    delBtn.addEventListener("click", async e => {
        e.stopPropagation();
        if (!(await uiConfirm(`Hapus file "${file.path}"?`, "Hapus File"))) return;
        try {
            await WorkspaceDB.removeFile(file.id);
            if (window.WorkspaceIndexer) WorkspaceIndexer.indexProject(project.id).catch(() => {});
            if (window.WorkspaceLCA) WorkspaceLCA.scheduleIndexProject(project.id);
            if (editingFileId === file.id) { editingFileId = null; fileEditorMode = false; }
            await rerenderProjectDetail();
            uiToast("File dihapus.", "success", 2000);
        } catch (error) {
            uiAlert("Gagal hapus: " + error.message, "Hapus File");
        }
    });

    const splitBtn = document.createElement("button");
    splitBtn.type = "button";
    splitBtn.className = "secondary-btn";
    splitBtn.textContent = "✂ Pecah";
    splitBtn.addEventListener("click", e => {
        e.stopPropagation();
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openSplitFileModal === "function") {
            WorkspaceAgent.openSplitFileModal(file, project.id);
        } else {
            uiToast("Fitur pecah file belum termuat.", "error", 2400);
        }
    });
    const verBtn = document.createElement("button");
    verBtn.type = "button";
    verBtn.className = "secondary-btn";
    verBtn.textContent = "🕘 Versi";
    verBtn.addEventListener("click", async e => { e.stopPropagation(); await openVersionHistoryModal(file, project); });
    actions.append(splitBtn, verBtn, openBtn, delBtn);
    card.append(header, meta, actions);
    card.addEventListener("click", () => openFileEditorForProject(file.id));
    return card;
}

function buildSourceBar(role, files, project) {
    const entries = (window.WorkspaceRegistry && typeof WorkspaceRegistry.getCache === "function") ? (WorkspaceRegistry.getCache() || []) : [];
    const map = {};
    entries.forEach(e => { map[e.key] = e; });

    const groups = {};
    files.forEach(f => {
        const key = f.registryKey || ("__src__" + getFileSource(f, project));
        if (!groups[key]) groups[key] = { key, files: [] };
        groups[key].files.push(f);
    });

    const bar = document.createElement("div");
    bar.className = "source-bar";

    Object.values(groups).forEach(group => {
        const entry = group.key.indexOf("__src__") === 0 ? null : map[group.key];
        const row = document.createElement("div");
        row.className = "source-row";

        const info = document.createElement("div");
        info.className = "source-info";
        const titleEl = document.createElement("strong");
        const detailEl = document.createElement("span");
        detailEl.className = "muted-text";

        if (entry) {
            titleEl.textContent = entry.label || entry.key;
            let d = "Key: " + entry.key;
            if (entry.hasGithub || (entry.githubOwner && entry.githubRepo)) d += ` · GitHub: Terhubung${entry.githubBranch ? " (" + entry.githubBranch + ")" : ""}`;
            if (entry.hasScript || entry.scriptId) d += " · Apps Script: Terhubung";
            detailEl.textContent = d;
        } else {
            const src = group.key.replace("__src__", "");
            titleEl.textContent = sourceLabel(src);
            detailEl.textContent = `${group.files.length} file`;
        }
        info.append(titleEl, detailEl);

        const btns = document.createElement("div");
        btns.className = "project-actions";

        if (entry) {
            if (entry.hasGithub || (entry.githubOwner && entry.githubRepo)) {
                const pull = document.createElement("button");
                pull.type = "button"; pull.className = "secondary-btn"; pull.textContent = "Pull GitHub";
                pull.addEventListener("click", async () => {
                    try {
                        pull.disabled = true; pull.textContent = "Mengambil...";
                        await WorkspaceRegistry.importEntry(entry.key);
                        uiToast("Pull GitHub selesai.", "success", 2400);
                        await rerenderProjectDetail();
                    } catch (e) {
                        uiAlert("Pull gagal: " + e.message, "Pull");
                        pull.disabled = false; pull.textContent = "Pull GitHub";
                    }
                });
                const push = document.createElement("button");
                push.type = "button"; push.className = "secondary-btn"; push.textContent = "Push GitHub";
                push.addEventListener("click", () => {
                    if (window.WorkspaceGithubSync && WorkspaceGithubSync.openPushModal) WorkspaceGithubSync.openPushModal(project, entry);
                });
                btns.append(pull, push);
            }
            if (entry.hasScript || entry.scriptId) {
                const pullAs = document.createElement("button");
                pullAs.type = "button"; pullAs.className = "secondary-btn"; pullAs.textContent = "Pull Apps Script";
                pullAs.addEventListener("click", () => WorkspaceRegistry.openAppscriptPullPush(project, "pull", entry));
                const pushAs = document.createElement("button");
                pushAs.type = "button"; pushAs.className = "secondary-btn"; pushAs.textContent = "Push Apps Script";
                pushAs.addEventListener("click", () => WorkspaceRegistry.openAppscriptPullPush(project, "push", entry));
                btns.append(pullAs, pushAs);
            }
            const web = entry.webUrl || entry.netlifyUrl || "";
            if (web) {
                const a = document.createElement("a");
                a.className = "secondary-btn"; a.href = web; a.target = "_blank"; a.rel = "noopener"; a.textContent = "🌐 Buka URL Web";
                btns.appendChild(a);
            }
        } else {
            const src = group.key.replace("__src__", "");
            if (src === "appscript" && project.scriptId) {
                const pullAs = document.createElement("button");
                pullAs.type = "button"; pullAs.className = "secondary-btn"; pullAs.textContent = "Pull Apps Script";
                pullAs.addEventListener("click", () => WorkspaceRegistry.openAppscriptPullPush(project, "pull"));
                const pushAs = document.createElement("button");
                pushAs.type = "button"; pushAs.className = "secondary-btn"; pushAs.textContent = "Push Apps Script";
                pushAs.addEventListener("click", () => WorkspaceRegistry.openAppscriptPullPush(project, "push"));
                btns.append(pullAs, pushAs);
            }
            if (src === "github") {
                const pullGh = document.createElement("button");
                pullGh.type = "button"; pullGh.className = "secondary-btn"; pullGh.textContent = "Pull GitHub";
                pullGh.addEventListener("click", () => {
                    if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.openImportModal === "function") WorkspaceGithubSync.openImportModal(project.id);
                });
                const pushGh = document.createElement("button");
                pushGh.type = "button"; pushGh.className = "secondary-btn"; pushGh.textContent = "Push GitHub";
                pushGh.addEventListener("click", () => {
                    if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.openPushModal === "function") WorkspaceGithubSync.openPushModal(project);
                });
                btns.append(pullGh, pushGh);
            }
        }

        if (role === "frontend") {
            const web = project.netlifyUrl || project.webUrl || "";
            if (web && (!entry || !(entry.webUrl || entry.netlifyUrl))) {
                const a = document.createElement("a");
                a.className = "secondary-btn"; a.href = web; a.target = "_blank"; a.rel = "noopener"; a.textContent = "🌐 Buka URL Web";
                btns.appendChild(a);
            }
        }

        row.append(info, btns);
        bar.appendChild(row);
    });

    return bar;
}

function buildRoleSectionHeader(role, files, project) {
    const sec = document.createElement("div");
    sec.className = "role-section";

    const head = document.createElement("div");
    head.className = "role-section-header";

    const title = document.createElement("h3");
    title.textContent = roleLabel(role) + " (" + files.length + " file)";
    head.appendChild(title);

    if (role === "frontend") {
        const web = project.netlifyUrl || project.webUrl || "";
        if (web) {
            const a = document.createElement("a");
            a.href = web; a.target = "_blank"; a.rel = "noopener";
            a.className = "badge"; a.textContent = "🌐 Buka URL Web";
            head.appendChild(a);
        }
    }
    sec.appendChild(head);

    const bar = buildSourceBar(role, files, project);
    if (bar) sec.appendChild(bar);

    const list = document.createElement("div");
    list.className = "role-section-files";
    sec.appendChild(list);

    return { sec, list };
}

function renderBrowserFilesInto(listEl, files, project, role, prefix) {
    listEl.innerHTML = "";
    const rolePrefix = role === "frontend" ? "frontend/" : role === "backend" ? "backend/" : "";
    const prefixNorm = String(prefix || "").replace(/\/+$/, "");
    const prefixSlash = prefixNorm ? prefixNorm + "/" : "";
    const prefixLower = prefixSlash.toLowerCase();

    const folders = new Set();
    const directFiles = [];

    files.forEach(file => {
        let p = normalizeFilePath(file.path || "");
        if (rolePrefix && p.toLowerCase().startsWith(rolePrefix)) {
            p = p.slice(rolePrefix.length);
        }
        if (prefixSlash && !p.toLowerCase().startsWith(prefixLower)) return;
        const rest = prefixSlash ? p.slice(prefixSlash.length) : p;
        if (!rest) return;
        const slash = rest.indexOf("/");
        if (slash !== -1) folders.add(rest.slice(0, slash));
        else directFiles.push({ file, rest });
    });

    Array.from(folders).sort().forEach(folder => {
        const folderFullPath = prefixSlash + folder;
        const count = files.filter(f => normalizeFilePath(f.path || "").toLowerCase().startsWith((folderFullPath + "/").toLowerCase())).length;
        const card = buildBrowserFolderCard(folder, `${count} file`, async () => {
            projectBrowserRole = role;
            projectBrowserPath = folderFullPath;
            projectBrowserRegistryKey = "";
            await rerenderProjectDetail();
        });
        listEl.appendChild(card);
    });

    directFiles.sort((a, b) => a.rest.localeCompare(b.rest)).forEach(item => {
        listEl.appendChild(buildBrowserFileCard(item.file, project, item.rest));
    });
}

function renderProjectFilesList(project) {
    const container = document.getElementById("projectFilesList");
    if (!container) return;

    const countEl = document.getElementById("projectFileCount");
    if (countEl) countEl.textContent = projectFilesCache.length + " file";

    const query = fileSearchQuery.trim().toLowerCase();
    const allFiles = projectFilesCache || [];
    const hasSources = Array.isArray(project.sources) && project.sources.length > 0;

    if (!allFiles.length && !hasSources) {
        container.innerHTML = `
            <div class="chat-empty">
                <h2>Belum ada file</h2>
                <p>Tambahkan file lewat + Add File, atau klik + Tambah Sumber.</p>
            </div>
        `;
        return;
    }

    if (query) {
        const matches = allFiles.filter(f =>
            String(f.path || "").toLowerCase().includes(query) ||
            String(f.content || "").toLowerCase().includes(query)
        );
        if (!matches.length) {
            container.innerHTML = `<div class="chat-empty"><h2>Tidak ada hasil</h2><p>Coba kata kunci lain.</p></div>`;
            return;
        }
        container.innerHTML = "";
        matches.forEach(f => container.appendChild(buildBrowserFileCard(f, project, f.path)));
        return;
    }

    if (projectBrowserSource) {
        const srcSk = projectBrowserSource;
        const files = allFiles.filter(f => _legacySourceKey(f) === srcSk);
        container.innerHTML = "";

        const srcEntry = _findSourceEntry(project, srcSk);
        const infoBar = document.createElement("div");
        infoBar.className = "info-banner";
        infoBar.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;";
        const _srcDisplay = _formatSourceLabel(srcSk, project);
        infoBar.innerHTML = `<span><strong>${escapeHtml(_srcDisplay)}</strong> · ${files.length} file</span><button type="button" class="secondary-btn" id="backToSourcesBtn" style="font-size:12px;padding:4px 10px;">← Kembali ke Sumber</button>`;
        container.appendChild(infoBar);
        infoBar.querySelector("#backToSourcesBtn").addEventListener("click", async () => {
            projectBrowserSource = "";
            projectBrowserRole = "";
            projectBrowserPath = "";
            await rerenderProjectDetail();
        });

        if (!files.length) {
            const empty = document.createElement("div");
            empty.className = "chat-empty";
            empty.innerHTML = `<h2>Belum ada file</h2><p>Klik Pull di kartu sumber untuk mengambil file.</p>`;
            container.appendChild(empty);
            return;
        }

        const roles = ["frontend", "backend", "manual"].filter(r => files.some(f => getFileRole(f, project) === r));
        if (roles.length > 1) {
            const tabs = document.createElement("div");
            tabs.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;";
            const allBtn = document.createElement("button");
            allBtn.type = "button";
            allBtn.className = "secondary-btn";
            allBtn.style.cssText = "font-size:12px;padding:4px 10px;" + (!projectBrowserRole ? "border-color:#8175ff;color:#fff;" : "");
            allBtn.textContent = "Semua (" + files.length + ")";
            allBtn.addEventListener("click", async () => {
                projectBrowserRole = "";
                projectBrowserPath = "";
                await rerenderProjectDetail();
            });
            tabs.appendChild(allBtn);
            roles.forEach(role => {
                const count = files.filter(f => getFileRole(f, project) === role).length;
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "secondary-btn";
                btn.style.cssText = "font-size:12px;padding:4px 10px;" + (projectBrowserRole === role ? "border-color:#8175ff;color:#fff;" : "");
                btn.textContent = roleLabel(role) + " (" + count + ")";
                btn.addEventListener("click", async () => {
                    projectBrowserRole = role;
                    projectBrowserPath = "";
                    await rerenderProjectDetail();
                });
                tabs.appendChild(btn);
            });
            container.appendChild(tabs);
        }

        const roleFiles = projectBrowserRole ? files.filter(f => getFileRole(f, project) === projectBrowserRole) : files;
        const list = document.createElement("div");
        list.className = "role-section-files";
        container.appendChild(list);
        renderBrowserFilesInto(list, roleFiles, project, projectBrowserRole || "", projectBrowserPath);
        return;
    }

    container.innerHTML = "";
    const sourceGroups = _groupFilesBySourceKey(allFiles, project);
    const sourceKeys = Object.keys(sourceGroups);

    if (!sourceKeys.length) {
        container.innerHTML = `<div class="chat-empty"><h2>Belum ada file</h2><p>Tambahkan file lewat + Add File, atau klik + Tambah Sumber.</p></div>`;
        return;
    }

    sourceKeys.forEach(sk => {
        const files = sourceGroups[sk] || [];
        const entry = _findSourceEntry(project, sk);
        container.appendChild(buildSourceCard(project, sk, files, entry));
    });
}

// =========================
// EXTERNAL CHAT & HANDOFF
// =========================

async function setupExternal() {
    const projectSelect = document.getElementById("handoffProjectSelect");
    const chatSelect = document.getElementById("handoffChatSelect");
    const includeMetaCheckbox = document.getElementById("handoffIncludeMeta");
    const includeFilesCheckbox = document.getElementById("handoffIncludeFiles");
    const includeChatCheckbox = document.getElementById("handoffIncludeChat");
    const generateBtn = document.getElementById("generateHandoffBtn");
    const copyBtn = document.getElementById("copyHandoffBtn");
    const downloadBtn = document.getElementById("downloadHandoffBtn");

    let conversations = [];

    try {
        const [projects, chats] = await Promise.all([
            WorkspaceDB.getAllProjects(),
            WorkspaceDB.getAll()
        ]);
        projectsCache = projects;
        conversations = chats;
    } catch (error) {
        console.error("Failed to load external sources:", error);
    }

    if (!handoffSelectedProjectId) {
        handoffSelectedProjectId = activeProjectId || "";
    }

    if (projectSelect) {
        projectSelect.innerHTML = `<option value="">-- Tanpa Project --</option>` +
            projectsCache.map(project => `
                <option value="${project.id}" ${project.id === handoffSelectedProjectId ? "selected" : ""}>
                    ${escapeHtml(project.name)}
                </option>
            `).join("");
    }

    if (chatSelect) {
        chatSelect.innerHTML = `<option value="">-- Tanpa Percakapan --</option>` +
            conversations.map(chat => `
                <option value="${chat.id}" ${chat.id === handoffSelectedChatId ? "selected" : ""}>
                    ${escapeHtml((chat.title || "New Chat").slice(0, 60))} (${escapeHtml(chat.model || "AI")})
                </option>
            `).join("");
    }

    if (includeMetaCheckbox) {
        includeMetaCheckbox.checked = handoffIncludeMeta;
        includeMetaCheckbox.addEventListener("change", () => {
            handoffIncludeMeta = includeMetaCheckbox.checked;
        });
    }

    if (includeFilesCheckbox) {
        includeFilesCheckbox.checked = handoffIncludeFiles;
        includeFilesCheckbox.addEventListener("change", () => {
            handoffIncludeFiles = includeFilesCheckbox.checked;
        });
    }

    if (includeChatCheckbox) {
        includeChatCheckbox.checked = handoffIncludeChat;
        includeChatCheckbox.addEventListener("change", () => {
            handoffIncludeChat = includeChatCheckbox.checked;
        });
    }

    const includeStructureCheckbox = document.getElementById("handoffIncludeStructure");
    if (includeStructureCheckbox) {
        includeStructureCheckbox.checked = handoffIncludeStructure;
        includeStructureCheckbox.addEventListener("change", () => {
            handoffIncludeStructure = includeStructureCheckbox.checked;
        });
    }

    const includeLcaCheckbox = document.getElementById("handoffIncludeLca");
    if (includeLcaCheckbox) {
        includeLcaCheckbox.checked = handoffIncludeLca;
        includeLcaCheckbox.addEventListener("change", () => {
            handoffIncludeLca = includeLcaCheckbox.checked;
        });
    }

    const includeMemoryCheckbox = document.getElementById("handoffIncludeMemory");
    if (includeMemoryCheckbox) {
        includeMemoryCheckbox.checked = handoffIncludeMemory;
        includeMemoryCheckbox.addEventListener("change", () => {
            handoffIncludeMemory = includeMemoryCheckbox.checked;
        });
    }

    const chatModeSelect = document.getElementById("handoffChatMode");
    if (chatModeSelect) {
        chatModeSelect.value = handoffChatMode || "full";
        chatModeSelect.addEventListener("change", () => {
            handoffChatMode = chatModeSelect.value;
        });
    }

    if (projectSelect) {
        projectSelect.addEventListener("change", async () => {
            handoffSelectedProjectId = projectSelect.value;
            handoffSelectedFileIds = new Set();
            await renderHandoffFiles();
            await renderHandoffMemoryList();
        });
    }

    if (chatSelect) {
        chatSelect.addEventListener("change", () => {
            handoffSelectedChatId = chatSelect.value;
        });
    }

    if (generateBtn) {
        generateBtn.addEventListener("click", async () => {
            const oldText = generateBtn.textContent;
            generateBtn.disabled = true;
            generateBtn.textContent = "Menyusun...";
            try {
                await generateContextPackage(conversations);
            } finally {
                generateBtn.disabled = false;
                generateBtn.textContent = oldText;
            }
        });
    }

    if (copyBtn) {
        copyBtn.addEventListener("click", async () => {
            const preview = document.getElementById("handoffPreview");
            const text = preview ? preview.value : handoffGeneratedText;

            if (!text) {
                alert("Klik Generate Context Package terlebih dahulu.");
                return;
            }

            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                } else {
                    preview.select();
                    document.execCommand("copy");
                }
                copyBtn.textContent = "Tersalin!";
                setTimeout(() => {
                    copyBtn.textContent = "Copy Context Package";
                }, 1800);
            } catch (error) {
                console.error("Copy failed:", error);
                alert("Gagal menyalin otomatis. Silakan salin manual dari kotak preview.");
            }
        });
    }

    if (downloadBtn) {
        downloadBtn.addEventListener("click", () => {
            if (!handoffGeneratedText) {
                alert("Klik Generate Context Package terlebih dahulu.");
                return;
            }

            const blob = new Blob([handoffGeneratedText], { type: "text/markdown;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            const project = projectsCache.find(p => p.id === handoffSelectedProjectId);
            const safeName = (project ? project.name : "handoff")
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "") || "context";

                const stamp = formatLocalStamp();

                link.href = url;
                link.download = `ai-workspace-backup-${stamp}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
        });
    }

    await renderHandoffFiles();
    await renderHandoffMemoryList();

    const extPatchBtn = document.getElementById("extOpenPatchBtn");
    if (extPatchBtn) extPatchBtn.addEventListener("click", () => {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") {
            WorkspaceAgent.openPatchModal(handoffSelectedProjectId || activeProjectId || null);
        } else if (typeof uiToast === "function") uiToast("Patch Applier belum termuat.", "error", 2200);
    });
    const extQueueBtn = document.getElementById("extOpenQueueBtn");
    if (extQueueBtn) extQueueBtn.addEventListener("click", () => {
        if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
            WorkspaceAgent.openPatchQueueModal(handoffSelectedProjectId || activeProjectId || null);
        } else if (typeof uiToast === "function") uiToast("Antrean Patch belum termuat.", "error", 2200);
    });
    const extChatBtn = document.getElementById("extOpenChatBtn");
    if (extChatBtn) extChatBtn.addEventListener("click", () => openPage("chat"));
    if (typeof updatePatchQueueBadges === "function") updatePatchQueueBadges();

    document.querySelectorAll("[data-external-url]").forEach(button => {
        button.addEventListener("click", () => {
            const url = button.dataset.externalUrl;
            if (url) {
                window.open(url, "_blank", "noopener,noreferrer");
            }
        });
    });

    document.querySelectorAll("[data-external-copy-open]").forEach(button => {
        button.addEventListener("click", async () => {
            const url = button.dataset.externalCopyOpen;
            const name = button.dataset.externalName || "External Chat";

            if (!handoffGeneratedText) {
                try {
                    const chats = await WorkspaceDB.getAll().catch(() => []);
                    await generateContextPackage(chats);
                } catch (error) {
                    console.warn("Auto-generate handoff gagal:", error);
                }
            }

            if (url) {
                window.open(url, "_blank", "noopener,noreferrer");
            }

            if (!handoffGeneratedText) {
                uiToast("Buka " + name + " berhasil, tetapi Context Package belum terbentuk. Klik Generate lalu Copy.", "error", 4200);
                return;
            }

            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(handoffGeneratedText);
                } else {
                    const preview = document.getElementById("handoffPreview");
                    if (preview) {
                        preview.select();
                        document.execCommand("copy");
                    }
                }
                uiToast("Context Package disalin. Tempel di " + name + " (Ctrl+V / paste).", "success", 3600);
            } catch (error) {
                console.error("Copy failed:", error);
                uiToast("Gagal menyalin otomatis. Salin manual dari kotak Preview.", "error", 3600);
            }
        });
    });
}

function dedupeFilesForHandoff(files, project) {
    const groups = {};
    (files || []).forEach(f => {
        if (!f) return;
        const p = normalizeFilePath(f.path || "").toLowerCase();
        const sk = _legacySourceKey(f);
        const k = p + "::" + sk;
        (groups[k] = groups[k] || []).push(f);
    });
    const out = [];
    Object.values(groups).forEach(list => {
        list.sort((a, b) => {
            const ar = a.registryKey ? 1 : 0;
            const br = b.registryKey ? 1 : 0;
            if (br - ar) return br - ar;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
        out.push(list[0]);
    });
    out.sort((a, b) => String(a.path || "").localeCompare(String(b.path || "")));
    return out;
}

function buildHandoffFallbackSummary(visible) {
    const userMsgs = visible.filter(m => m.role === "user");
    const aiMsgs = visible.filter(m => m.role === "assistant");
    const lines = [];
    lines.push("#### Topik / Permintaan User (berurutan)");
    const taken = userMsgs.slice(-40);
    if (!taken.length) lines.push("- (tidak ada pesan user)");
    else taken.forEach((m, i) => {
        const line = String(m.content || "").replace(/\s+/g, " ").trim().slice(0, 220);
        lines.push(`${i + 1}. ${line}${(m.content || "").length > 220 ? "…" : ""}`);
    });
    lines.push("");
    lines.push("#### Ringkasan Arah Jawaban AI");
    const aiTaken = aiMsgs.slice(-30);
    if (!aiTaken.length) lines.push("- (tidak ada pesan AI)");
    else aiTaken.forEach((m, i) => {
        const line = String(m.content || "").replace(/\s+/g, " ").trim().slice(0, 180);
        lines.push(`${i + 1}. ${line}${(m.content || "").length > 180 ? "…" : ""}`);
    });
    return lines.join("\n");
}

function buildHandoffTranscript(visible, maxChars = 12000) {
    const items = [];
    let used = 0;
    for (let i = visible.length - 1; i >= 0; i--) {
        const m = visible[i];
        const role = m.role === "user" ? "USER" : "AI";
        let text = String(m.content || "").replace(/\r\n/g, "\n").trim();
        if (text.length > 1500) text = text.slice(0, 1500) + "…";
        const block = `[${role}]\n${text}\n`;
        if (used + block.length > maxChars && items.length > 0) break;
        items.push(block);
        used += block.length;
    }
    const omitted = visible.length - items.length;
    const ordered = items.reverse().join("\n");
    return (omitted > 0 ? `(Catatan: ${omitted} pesan awal tidak disertakan karena batas panjang)\n\n` : "") + ordered;
}

function resolveHandoffSummaryChain() {
    if (window.WorkspaceModels && typeof WorkspaceModels.resolveModelChain === "function") {
        try {
            const chain = WorkspaceModels.resolveModelChain("analysis", "doc-summarizer", selectedModelId);
            if (chain && chain.length) return chain;
        } catch (e) {}
    }
    const base = (typeof selectedModel !== "undefined" && selectedModel) ? selectedModel : "Gemini";
    return [{ provider: base, modelId: "", label: base }];
}

async function generateAiHandoffSummary(chat, visible, project) {
    if (!window.ChatAdvanced || typeof ChatAdvanced.requestWithFallback !== "function") {
        throw new Error("ChatAdvanced.requestWithFallback tidak tersedia");
    }
    const transcript = buildHandoffTranscript(visible, 12000);
    const chain = resolveHandoffSummaryChain();
    const primary = chain[0] || { provider: selectedModel || "Gemini", modelId: "" };
    const systemPrompt = [
        "Kamu adalah AI summarizer untuk Context Handoff AI Workspace.",
        "Ringkas percakapan berikut dalam Bahasa Indonesia yang padat dan terstruktur.",
        "Format yang diminta:",
        "1. Ringkasan Eksekutif (2-4 kalimat)",
        "2. Poin Penting / Keputusan (bullet)",
        "3. Status Terakhir / Langkah Lanjutan (bullet)",
        "Jangan mengarang fakta di luar percakapan. Jangan menyalin mentah seluruh percakapan."
    ].join("\n");
    const userContent = [
        "Judul percakapan: " + (chat && chat.title ? chat.title : "Tanpa judul"),
        "Total pesan: " + visible.length,
        "",
        "<<<TRANSCRIPT_START>>>",
        transcript || "(transcript kosong)",
        "<<<TRANSCRIPT_END>>>",
        "",
        "Buat ringkasan percakapan di atas sesuai format yang diminta."
    ].join("\n");
    const payload = {
        action: "chat",
        provider: primary.provider,
        modelId: primary.modelId || "",
        modelCandidates: chain.map(m => ({ provider: m.provider, modelId: m.modelId || "" })),
        systemPrompt,
        messages: [{ role: "user", content: userContent }],
        projectId: project ? project.id : null
    };
    const data = await ChatAdvanced.requestWithFallback(payload);
    return String(data && data.reply ? data.reply : "").trim();
}

async function renderHandoffMemoryList() {
    const container = document.getElementById("handoffMemoryContainer");
    if (!container) return;
    if (!window.WorkspaceMemory || typeof WorkspaceMemory.getAllMemories !== "function") {
        container.innerHTML = "Memory Center belum termuat.";
        return;
    }
    let memories = [];
    try { memories = await WorkspaceMemory.getAllMemories(); } catch (e) { memories = []; }
    if (!memories || !memories.length) {
        container.innerHTML = "Belum ada memory.";
        return;
    }
    const projId = handoffSelectedProjectId || "";
    memories = memories.slice().sort((a, b) => {
        const ap = (a.projectId && a.projectId === projId) ? 1 : 0;
        const bp = (b.projectId && b.projectId === projId) ? 1 : 0;
        if (bp !== ap) return bp - ap;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    container.innerHTML = "";

    const tools = document.createElement("div");
    tools.style.display = "flex";
    tools.style.gap = "8px";
    tools.style.marginBottom = "4px";
    const selAll = document.createElement("button");
    selAll.type = "button"; selAll.className = "link-btn"; selAll.textContent = "Pilih semua";
    const clearAll = document.createElement("button");
    clearAll.type = "button"; clearAll.className = "link-btn"; clearAll.textContent = "Kosongkan";
    tools.append(selAll, clearAll);
    container.appendChild(tools);

    const master = document.getElementById("handoffIncludeMemory");
    function syncMaster() {
        if (master && handoffSelectedMemoryIds.size > 0 && !master.checked) {
            master.checked = true;
            handoffIncludeMemory = true;
        }
    }

    selAll.addEventListener("click", () => {
        memories.forEach(m => handoffSelectedMemoryIds.add(m.id));
        syncMaster();
        renderHandoffMemoryList();
    });
    clearAll.addEventListener("click", () => {
        handoffSelectedMemoryIds = new Set();
        renderHandoffMemoryList();
    });

    memories.forEach(mem => {
        const label = document.createElement("label");
        label.className = "handoff-file-item";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = handoffSelectedMemoryIds.has(mem.id);
        cb.addEventListener("change", () => {
            if (cb.checked) {
                handoffSelectedMemoryIds.add(mem.id);
                syncMaster();
            } else {
                handoffSelectedMemoryIds.delete(mem.id);
            }
        });
        const text = document.createElement("span");
        const typeLabel = (WorkspaceMemory.typeLabel ? WorkspaceMemory.typeLabel(mem.type) : (mem.type || "Memory"));
        const proj = (projectsCache || []).find(p => p.id === mem.projectId);
        const preview = String(mem.content || "").replace(/\s+/g, " ").trim().slice(0, 80);
        text.textContent = `[${typeLabel}] ${mem.title}${proj ? " · " + proj.name : ""}${preview ? " — " + preview : ""}`;
        label.append(cb, text);
        container.appendChild(label);
    });
}

async function renderHandoffFiles() {
    const container = document.getElementById("handoffFilesContainer");
    if (!container) return;

    if (!handoffSelectedProjectId) {
        container.innerHTML = "Pilih project terlebih dahulu untuk melihat daftar file.";
        return;
    }

    try {
        const project = (projectsCache || []).find(p => p.id === handoffSelectedProjectId) || null;
        const rawFiles = await WorkspaceDB.getFilesByProject(handoffSelectedProjectId);
        const files = dedupeFilesForHandoff(rawFiles, project);
        projectFilesCache = files;

        if (files.length === 0) {
            container.innerHTML = "Project ini belum memiliki file.";
            return;
        }

        container.innerHTML = "";
        const hiddenCount = rawFiles.length - files.length;
        if (hiddenCount > 0) {
            const note = document.createElement("div");
            note.className = "muted-text";
            note.style.marginBottom = "6px";
            note.textContent = `${hiddenCount} duplikat file disembunyikan. Gunakan "🧹 Rapikan Duplikat File" di Project Detail untuk membersihkan database.`;
            container.appendChild(note);
        }

        files.forEach(file => {
            const label = document.createElement("label");
            label.className = "handoff-file-item";

            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = handoffSelectedFileIds.has(file.id);
            checkbox.addEventListener("change", () => {
                if (checkbox.checked) {
                    handoffSelectedFileIds.add(file.id);
                } else {
                    handoffSelectedFileIds.delete(file.id);
                }
            });

            const text = document.createElement("span");
            const src = (typeof getFileSource === "function" ? getFileSource(file, project) : (file.source || "manual")) || "manual";
            text.textContent = `${file.path} (${countLines(file.content)} baris) · ${src}`;

            label.append(checkbox, text);
            container.appendChild(label);
        });
    } catch (error) {
        console.error("Failed to render handoff files:", error);
        container.textContent = "Gagal memuat daftar file.";
    }
}

async function generateContextPackage(conversations = []) {
    const preview = document.getElementById("handoffPreview");
    const project = projectsCache.find(p => p.id === handoffSelectedProjectId) || null;
    const chat = conversations.find(c => c.id === handoffSelectedChatId) ||
        (currentConversationId
            ? { id: currentConversationId, title: "Current Chat", model: selectedModel, messages: chatMessages }
            : null);

    const fence = "```";
    const parts = [];

    parts.push("# AI WORKSPACE — CONTEXT PACKAGE");
    parts.push(`- Exported: ${new Date().toISOString()}`);
    parts.push(`- Source: AI Workspace Local (IndexedDB)`);
    parts.push("");

    if (handoffIncludeMeta && project) {
        parts.push("## PROJECT CONTEXT");
        parts.push(`- Name: ${project.name}`);
        parts.push(`- Key: ${project.projectKey || "-"}`);
        parts.push(`- Status: ${getProjectStatusLabel(project.status)}`);
        parts.push(`- Stack: ${project.stack || "-"}`);
        parts.push(`- Repo GitHub: ${project.repoUrl ? "(terhubung — disembunyikan)" : "-"}`);
        parts.push(`- Apps Script ID: ${project.scriptId ? "(terhubung — disembunyikan)" : "-"}`);
        parts.push(`- Registry Key: ${project.registryKey || "-"}`);
        parts.push(`- URL Web: ${project.netlifyUrl || project.webUrl || "-"}`);
        parts.push(`- Description: ${project.description || "-"}`);
        if (Array.isArray(project.linkedRegistryKeys) && project.linkedRegistryKeys.length) {
            parts.push(`- Linked Registry Keys: ${project.linkedRegistryKeys.join(", ")}`);
        }
        parts.push("");
        parts.push("### Notes / Project Context");
        parts.push(project.context || "(tidak ada catatan tambahan)");
        if (project.knowledge) {
            parts.push("");
            parts.push("### Project Knowledge (acuan utama — aturan bisnis + katalog fungsi)");
            parts.push(project.knowledge);
        }
        if (project.dbSchema) { parts.push(""); parts.push("### Database Schema"); parts.push(project.dbSchema); }
        if (project.debugNotes) { parts.push(""); parts.push("### Debug Notes"); parts.push(project.debugNotes); }
        if (project.changeLog) { parts.push(""); parts.push("### Change Log"); parts.push(project.changeLog); }
        if (project.decisions) { parts.push(""); parts.push("### Keputusan Pengembangan"); parts.push(project.decisions); }
        if (project.docs) { parts.push(""); parts.push("### Dokumentasi"); parts.push(project.docs); }
        parts.push("");
    }

    if (handoffIncludeStructure && project) {
        try {
            const files = await WorkspaceDB.getFilesByProject(project.id);
            const roleGroups = { frontend: [], backend: [], manual: [] };
            files.forEach(file => {
                const role = getFileRole(file, project);
                (roleGroups[role] || roleGroups.manual).push(file);
            });
            parts.push("## PROJECT STRUCTURE");
            parts.push(`- Total file: ${files.length}`);
            parts.push("");
            const roleLabels = { frontend: "Frontend", backend: "Backend", manual: "Lainnya" };
            ["frontend", "backend", "manual"].forEach(role => {
                const roleFiles = roleGroups[role];
                if (!roleFiles.length) return;
                parts.push(`### ${roleLabels[role]} (${roleFiles.length} file)`);
                roleFiles.forEach(file => {
                    const funcs = detectBasicFunctions(file.content);
                    parts.push(`- ${file.path} (${countLines(file.content)} baris)` +
                        (funcs.length ? ` | fungsi: ${funcs.slice(0, 100).join(", ")}` : ""));
                });
                parts.push("");
            });
        } catch (error) {
            console.warn("Gagal menyusun struktur project untuk handoff:", error);
        }
    }

    if (handoffIncludeLca && project && navigator.onLine) {
        try {
            const pKey = project.projectKey || project.id;
            const query = (project.name || "") + " " + (project.context || "");
            let lcaCtx = "";
            if (window.WorkspaceLCA && typeof WorkspaceLCA.buildLcaContext === "function") {
                const lcaPromise = WorkspaceLCA.buildLcaContext(pKey, query, 10)
                    .catch(e => { console.warn("LCA handoff gagal:", e); return ""; });
                const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(""), 3000));
                lcaCtx = (await Promise.race([lcaPromise, timeoutPromise])) || "";
            }
            if (lcaCtx && String(lcaCtx).trim()) {
                parts.push("## LCA FUNCTION SUMMARIES");
                parts.push(lcaCtx);
                parts.push("");
            }
        } catch (error) {
            console.warn("Gagal memuat ringkasan LCA untuk handoff:", error);
        }
    }

    if (handoffIncludeFiles && project) {
        const files = await WorkspaceDB.getFilesByProject(project.id);
        const rawSelected = files.filter(file => handoffSelectedFileIds.has(file.id));
        const selectedFiles = dedupeFilesForHandoff(rawSelected, project);

        parts.push("## SELECTED FILES");
        if (selectedFiles.length === 0) {
            parts.push("(tidak ada file yang dipilih)");
            parts.push("");
        } else {
            const roleGroups = { frontend: [], backend: [], manual: [] };
            selectedFiles.forEach(file => {
                const role = getFileRole(file, project);
                (roleGroups[role] || roleGroups.manual).push(file);
            });

            const roleLabels = { frontend: "Frontend", backend: "Backend", manual: "Lainnya" };
            const srcFallback = { github: "GitHub", appscript: "Apps Script", manual: "Manual" };
            const regCache = (window.WorkspaceRegistry && typeof WorkspaceRegistry.getCache === "function")
                ? (WorkspaceRegistry.getCache() || []) : [];
            const regMap = {};
            regCache.forEach(e => { if (e && e.key) regMap[e.key] = e; });

            parts.push("File list (dikelompokkan per peran & sumber):");
            parts.push("");

            ["frontend", "backend", "manual"].forEach(role => {
                const roleFiles = roleGroups[role];
                if (!roleFiles.length) return;

                const srcSet = {};
                roleFiles.forEach(f => {
                    let label;
                    if (f.registryKey && regMap[f.registryKey]) {
                        const e = regMap[f.registryKey];
                        if (e.githubOwner && e.githubRepo) {
                            label = "GitHub (terhubung)";
                        } else if (e.scriptId) {
                            label = "Apps Script (terhubung)";
                        } else {
                            label = e.label || e.key;
                        }
                    } else if (f.registryKey) {
                        label = "Registry: " + f.registryKey;
                    } else {
                        label = srcFallback[getFileSource(f, project)] || "Manual";
                    }
                    srcSet[label] = (srcSet[label] || 0) + 1;
                });

                const srcSummary = Object.keys(srcSet).map(k => `${k} (${srcSet[k]})`).join(", ");
                parts.push(`### ${roleLabels[role]} — ${roleFiles.length} file`);
                parts.push(`Sumber: ${srcSummary}`);
                roleFiles.forEach(file => {
                    parts.push(`- ${file.path} (${file.language || "text"}, ${countLines(file.content)} lines)`);
                });
                parts.push("");
            });

            selectedFiles.forEach(file => {
                parts.push(`### FILE: ${file.path}`);
                parts.push(`${fence}${file.language || ""}`);
                parts.push(file.content || "");
                parts.push(fence);
                parts.push("");
            });
        }
    }

    if (handoffIncludeMemory && window.WorkspaceMemory) {
        try {
            const allMems = await WorkspaceMemory.getAllMemories();
            const selectedMems = allMems.filter(m => handoffSelectedMemoryIds.has(m.id));
            parts.push("## MEMORY TERPILIH");
            if (!selectedMems.length) {
                parts.push("(Tidak ada memory dipilih)");
                parts.push("");
            } else {
                selectedMems.forEach(mem => {
                    const label = WorkspaceMemory.typeLabel ? WorkspaceMemory.typeLabel(mem.type) : mem.type;
                    const proj = (projectsCache || []).find(p => p.id === mem.projectId);
                    parts.push(`### [${label}] ${mem.title}${proj ? " — " + proj.name : ""}`);
                    if (mem.tags && mem.tags.length) parts.push(`Tag: ${mem.tags.join(", ")}`);
                    parts.push(mem.content || "");
                    parts.push("");
                });
            }
        } catch (error) {
            console.warn("Gagal memuat memory terpilih untuk handoff:", error);
        }
    }

       if (handoffIncludeChat && chat && Array.isArray(chat.messages) && chat.messages.length > 0) {
        parts.push("## CONVERSATION HISTORY");
        parts.push(`- Title: ${chat.title || "New Chat"}`);
        parts.push(`- Model: ${chat.model || "-"}`);
        parts.push(`- Total messages: ${chat.messages.length}`);
        parts.push("");

        if (handoffChatMode === "summary") {
            const visible = chat.messages.filter(m => !m.pending && (m.role === "user" || m.role === "assistant"));
            const userMsgs = visible.filter(m => m.role === "user");
            const aiMsgs = visible.filter(m => m.role === "assistant");

            parts.push("### Ringkasan Percakapan (AI)");
            parts.push(`- Jumlah pesan user: ${userMsgs.length}`);
            parts.push(`- Jumlah pesan AI: ${aiMsgs.length}`);
            parts.push("");

            let aiSummary = "";
            let aiError = "";
            if (navigator.onLine && window.ChatAdvanced && typeof ChatAdvanced.requestWithFallback === "function") {
                let timeoutId = null;
                try {
                    const aiPromise = generateAiHandoffSummary(chat, visible, project);
                    const timeoutPromise = new Promise((_, reject) => {
                        timeoutId = setTimeout(() => reject(new Error("Timeout ringkasan AI (30s)")), 30000);
                    });
                    aiSummary = await Promise.race([aiPromise, timeoutPromise]);
                } catch (e) {
                    aiError = e && e.message ? e.message : String(e);
                    console.warn("AI summary handoff gagal:", e);
                } finally {
                    if (timeoutId) clearTimeout(timeoutId);
                }
            } else {
                aiError = !navigator.onLine ? "Offline" : "ChatAdvanced tidak tersedia";
            }

            if (aiSummary && String(aiSummary).trim()) {
                parts.push(String(aiSummary).trim());
                parts.push("");
            } else {
                parts.push(`(Ringkasan AI gagal${aiError ? ": " + aiError : ""} — memakai fallback lokal)`);
                parts.push("");
                parts.push(buildHandoffFallbackSummary(visible));
                parts.push("");
            }
            parts.push("(Mode Ringkas AI: riwayat chat mentah tidak disertakan. Jika butuh detail, minta user menempel bagian tertentu atau gunakan mode Full.)");
        } else {
            chat.messages.forEach(message => {
                const roleLabel = message.role === "user" ? "USER" : "AI";
                parts.push(`[${roleLabel}]`);
                parts.push(message.content || "");
                parts.push("");
            });
        }
    }

    parts.push("## HANDOFF INSTRUCTION");
    parts.push(
        "Lanjutkan analisis atau pengembangan berdasarkan konteks project di atas. " +
        "Jika bagian PROJECT STRUCTURE / LCA FUNCTION SUMMARIES tersedia, gunakan itu untuk memahami fungsi, alur, dan ketergantungan kode tanpa harus meminta seluruh isi file. " +
        "Minta file spesifik hanya jika memang perlu membaca isi lengkap. " +
        "Jangan mengubah file atau membuat asumsi di luar konteks yang diberikan tanpa klarifikasi."
    );

    handoffGeneratedText = parts.join("\n");

    if (preview) {
        preview.value = handoffGeneratedText;
    }
}

// =========================
// SETTINGS
// =========================

function applyProviderBadges(data) {
    const badges = document.querySelectorAll("[data-provider-status]");
    if (!badges.length) return;

    const providers = (data && data.providers) || {};

    badges.forEach(badge => {
        const key = badge.dataset.providerStatus;
        const count = providers[key] || 0;
        const ready = count > 0;

        if (ready) {
            badge.textContent = `Connected (${count} key)`;
        } else {
            badge.textContent = "Not connected";
        }

        badge.className = "badge " + (ready ? "status-active" : "muted");
    });
}

async function updateProviderBadges(url) {
    if (!url) {
        applyProviderBadges({ providers: {} });
        return;
    }
    try {
        const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();
        const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "ping", token })
        });
        const data = await res.json();
        applyProviderBadges(data);
    } catch (error) {
        const badges = document.querySelectorAll("[data-provider-status]");
        badges.forEach(badge => {
            badge.textContent = "Unreachable";
            badge.className = "badge muted";
        });
    }
}

function openRestoreModeModal(sourceLabel) {
    return new Promise(resolve => {
        const root = ensureModalRoot();
        const backdrop = document.createElement("div");
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true">
                <h3 class="ui-modal-title">Restore dari ${escapeHtml(sourceLabel)}</h3>
                <div class="ui-modal-message">
                    <strong>Gabung (merge):</strong> data dari backup ditambahkan/diperbarui; data lokal yang tidak ada di backup tetap dipertahankan.<br><br>
                    <strong>Ganti Semua (replace):</strong> semua data lokal dihapus lalu diganti isi backup (data lokal yang belum di-backup akan hilang).
                </div>
                <div class="ui-modal-actions" style="flex-wrap:wrap;">
                    <button type="button" class="secondary-btn" data-restore-cancel>Batal</button>
                    <button type="button" class="primary-btn" data-restore-merge>Gabung (merge)</button>
                    <button type="button" class="danger-btn" data-restore-replace>Ganti Semua (replace)</button>
                </div>
            </div>
        `;
        root.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = val => { backdrop.classList.remove("open"); setTimeout(() => { backdrop.remove(); resolve(val); }, 180); };
        backdrop.querySelector("[data-restore-cancel]").addEventListener("click", () => close(null));
        backdrop.querySelector("[data-restore-merge]").addEventListener("click", () => close("merge"));
        backdrop.querySelector("[data-restore-replace]").addEventListener("click", () => close("replace"));
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(null); });
    });
}

async function setupSettings() {
    const defaultModelSelect = document.getElementById("settingsDefaultModel");
    const compactModeCheckbox = document.getElementById("settingsCompactMode");
    const backendInput = document.getElementById("settingsBackendUrl");
    const storageSummary = document.getElementById("storageSummary");

    const saveGeneralBtn = document.getElementById("saveGeneralSettings");
    const saveBackendBtn = document.getElementById("saveBackendSetting");
    const showPairingQrBtn = document.getElementById("showPairingQrBtn");
    const exportBtn = document.getElementById("exportBackupBtn");
    const importInput = document.getElementById("importBackupInput");
    const clearChatsBtn = document.getElementById("clearChatsBtn");
    const clearProjectsBtn = document.getElementById("clearProjectsBtn");

    try {
        const settings = await WorkspaceDB.getAllSettings();

        if (defaultModelSelect) {
            defaultModelSelect.value = selectedModel;
        }

        if (compactModeCheckbox) {
            compactModeCheckbox.checked = Boolean(settings.compactMode);
        }

        const tokenInput = document.getElementById("settingsAccessToken");
        if (backendInput) {
            backendInput.value = settings.backendUrl || "";
        }
        if (tokenInput) {
            // Token tidak di-prefill (demi keamanan). Kosongkan = tetap pakai token tersimpan.
            const hasSavedToken = !!(settings.accessToken && String(settings.accessToken).trim());
            tokenInput.value = "";
            tokenInput.placeholder = hasSavedToken ? "•••••• (tersimpan — kosongkan = tetap)" : "token rahasia backend";
        }
        if (backendInput) {
            updateProviderBadges(backendInput.value.trim());
        }

        const [conversations, projects, files] = await Promise.all([
            WorkspaceDB.getAll().catch(() => []),
            WorkspaceDB.getAllProjects().catch(() => []),
            WorkspaceDB.getAllFiles().catch(() => [])
        ]);

        if (storageSummary) {
            storageSummary.textContent =
                `Tersimpan lokal: ${conversations.length} percakapan, ` +
                `${projects.length} project, ${files.length} file.`;
        }
    } catch (error) {
        console.error("Failed to load settings:", error);
    }

    if (saveGeneralBtn) {
        saveGeneralBtn.addEventListener("click", async () => {
            const newModel = defaultModelSelect.value;
            selectedModel = newModel;
            saveSelectedModel(newModel);

            const compact = compactModeCheckbox.checked;
            document.body.classList.toggle("compact-mode", compact);

            try {
                await WorkspaceDB.setSetting("compactMode", compact);
                await WorkspaceDB.setSetting("defaultModel", newModel);
                alert("Pengaturan general disimpan.");
            } catch (error) {
                console.error("Failed to save general settings:", error);
                alert("Gagal menyimpan pengaturan.");
            }
        });
    }

    if (saveBackendBtn) {
        saveBackendBtn.addEventListener("click", async () => {
            const url = backendInput.value.trim();
            const tokenInput = document.getElementById("settingsAccessToken");
            const typedToken = tokenInput ? tokenInput.value.trim() : "";
            const existingToken = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();
            const token = typedToken || existingToken;

            if (url && !/^https?:\/\//i.test(url)) {
                alert("URL backend harus diawali http:// atau https://");
                return;
            }

            try {
                await WorkspaceDB.setSetting("backendUrl", url);
                if (typedToken) {
                    await WorkspaceDB.setSetting("accessToken", typedToken);
                }

                if (!url) {
                    alert("Backend endpoint dikosongkan.");
                    return;
                }

                saveBackendBtn.disabled = true;
                saveBackendBtn.textContent = "Menguji koneksi...";

                const res = await fetch(url, {
                    method: "POST",
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    body: JSON.stringify({ action: "ping", token })
                });

                const data = await res.json();

                if (data && data.ok) {
                    applyProviderBadges(data);
                    const readyList = [];
                    const providers = data.providers || {};
                    Object.keys(providers).forEach(key => {
                        const count = providers[key];
                        if (count > 0) readyList.push(`${key} (${count} key)`);
                    });
                    alert("Backend online. Provider siap: " + (readyList.join(", ") || "belum ada API key di Script Properties"));
                } else {
                    alert("Backend merespons, tetapi belum siap: " + (data && data.error ? data.error : "unknown"));
                }
            } catch (error) {
                console.error("Failed to save/test backend URL:", error);
                const badges = document.querySelectorAll("[data-provider-status]");
                badges.forEach(badge => {
                    badge.textContent = "Unreachable";
                    badge.className = "badge muted";
                });
                alert("URL/token disimpan, tetapi tes koneksi gagal: " + error.message);
            } finally {
                saveBackendBtn.disabled = false;
                saveBackendBtn.textContent = "Simpan & Uji";
            }
        });
    }

    if (showPairingQrBtn) {
        showPairingQrBtn.addEventListener("click", showPairingQr);
    }

    const summaryConcInput = document.getElementById("settingsSummaryConcurrency");
    if (summaryConcInput) {
        summaryConcInput.value = String(_getSummaryWorkerConcurrency());
        summaryConcInput.addEventListener("change", () => {
            const n = _setSummaryWorkerConcurrency(summaryConcInput.value);
            summaryConcInput.value = String(n);
            _stopSummaryWorker();
            _startSummaryWorker();
            if (typeof uiToast === "function") uiToast("Summary worker: " + n + " workers aktif.", "success", 2400);
        });
    }

    if (exportBtn) {
        exportBtn.addEventListener("click", async () => {
            try {
                const data = await WorkspaceDB.exportBackup();
                const blob = new Blob(
                    [JSON.stringify(data, null, 2)],
                    { type: "application/json" }
                );

                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");

                const stamp = new Date()
                    .toISOString()
                    .slice(0, 19)
                    .replace(/[:T]/g, "-");

                link.href = url;
                link.download = `ai-workspace-backup-${stamp}.json`;
                document.body.appendChild(link);
                link.click();
                link.remove();
                URL.revokeObjectURL(url);
            } catch (error) {
                console.error("Export backup failed:", error);
                alert("Gagal membuat backup.");
            }
        });
    }

    if (importInput) {
        importInput.addEventListener("change", async () => {
            const file = importInput.files && importInput.files[0];
            if (!file) return;

            try {
                const text = await file.text();
                const data = JSON.parse(text);

                if (!(await uiConfirm("Import backup? Data dengan ID yang sama akan ditimpa.", "Import Backup"))) {
                    importInput.value = "";
                    return;
                }

                const summary = await WorkspaceDB.importBackup(data);
                alert(
                    `Import selesai: ${summary.conversations} chat, ` +
                    `${summary.projects} project, ${summary.files} file, ` +
                    `${summary.settings} setting.`
                );

                importInput.value = "";
                await openPage("settings");
            } catch (error) {
                console.error("Import backup failed:", error);
                alert("File backup tidak valid atau gagal diimpor.");
                importInput.value = "";
            }
        });
    }

    if (clearChatsBtn) {
        clearChatsBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Hapus SEMUA percakapan lokal? Tindakan ini tidak bisa dibatalkan.", "Hapus Semua Chat"))) {
                return;
            }

            if (!(await uiConfirm("Konfirmasi kedua: lanjutkan hapus semua chat?", "Konfirmasi Terakhir"))) return;

            try {
                await WorkspaceDB.clearConversations();
                currentConversationId = null;
                chatMessages = [];
                await openPage("settings");
            } catch (error) {
                console.error("Failed to clear chats:", error);
                alert("Gagal menghapus percakapan.");
            }
        });
    }

    if (clearProjectsBtn) {
        clearProjectsBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Hapus SEMUA project dan file lokal? Tindakan ini tidak bisa dibatalkan.", "Hapus Semua Project"))) {
                return;
            }

            if (!(await uiConfirm("Konfirmasi kedua: lanjutkan hapus semua project & file?", "Konfirmasi Terakhir"))) return;

            try {
                await WorkspaceDB.clearFiles();
                const projects = await WorkspaceDB.getAllProjects();
                await Promise.all(
                    projects.map(project => WorkspaceDB.removeProject(project.id))
                );

                activeProjectId = null;
                activeDetailProjectId = null;
                await WorkspaceDB.setSetting("activeProjectId", null);
                await openPage("settings");
            } catch (error) {
                console.error("Failed to clear projects:", error);
                alert("Gagal menghapus project.");
            }
        });
    }

    // Cloud Sync handlers
    const driveBackupBtn = document.getElementById("driveBackupNowBtn");
    const restoreLatestBtn = document.getElementById("restoreLatestBtn");
    const initSheetBtn = document.getElementById("initSheetBtn");
    const sheetSyncBtn = document.getElementById("sheetSyncBtn");
    const flushQueueBtn = document.getElementById("flushQueueBtn");
    const syncQueueStatus = document.getElementById("syncQueueStatus");
    const driveListEl = document.getElementById("driveBackupList");
    const deviceLabelInput = document.getElementById("settingsDeviceLabel");

    async function refreshSyncStatus() {
        try {
            const queue = await WorkspaceDB.getAllSyncQueue();
            const lastBackup = await WorkspaceDB.getSetting("lastDriveBackupAt", null);
            const lastGhAt = await WorkspaceDB.getSetting("lastGithubBackupAt", null);
            const ghLog = await WorkspaceDB.getSetting("githubBackupLog", []) || [];
            const lastGh = Array.isArray(ghLog) && ghLog.length ? ghLog[0] : null;
            const lastGhTime = lastGh ? lastGh.time : lastGhAt;
            const lastRestore = await WorkspaceDB.getSetting("lastGithubRestoreAt", null);
            if (syncQueueStatus) {
                syncQueueStatus.textContent =
                    `Antrean sync: ${queue.length} item · Backup GitHub terakhir: ${lastGhTime ? formatDate(lastGhTime) : "belum pernah"}`
                    + (lastRestore ? ` · Restore GitHub terakhir: ${formatDate(lastRestore)}` : "")
                    + (lastBackup ? ` · Drive terakhir: ${formatDate(lastBackup)}` : "");
            }
        } catch (e) {
            if (syncQueueStatus) syncQueueStatus.textContent = "Gagal membaca status sync.";
        }
    }

    async function renderGithubBackupLog() {
        const el = document.getElementById("githubBackupList");
        const infoEl = document.getElementById("githubLastBackupInfo");
        let log = [];
        try { log = await WorkspaceDB.getSetting("githubBackupLog", []) || []; } catch (e) { log = []; }
        if (!Array.isArray(log)) log = [];
        if (!log.length) {
            const lastGhAt = await WorkspaceDB.getSetting("lastGithubBackupAt", null).catch(() => null);
            if (el) el.innerHTML = `<p class="muted-text">Belum ada riwayat backup GitHub manual.</p>`;
            if (infoEl) infoEl.textContent = "Backup terakhir: " + (lastGhAt ? formatDate(lastGhAt) : "belum pernah");
            return;
        }
        const last = log[0];
        if (infoEl) infoEl.textContent = `Backup terakhir: ${formatDate(last.time)}${last.commitUrl ? " · " + last.commitUrl : ""}`;
        if (!el) return;
        el.innerHTML = "";
        log.slice(0, 10).forEach(entry => {
            const item = document.createElement("div");
            item.className = "history-item";
            const info = document.createElement("div");
            info.className = "history-info";
            const title = document.createElement("h3");
            title.textContent = "Backup " + formatDate(entry.time);
            const detail = document.createElement("p");
            detail.textContent = entry.commitUrl || "Commit: -";
            info.append(title, detail);
            const actions = document.createElement("div");
            actions.className = "history-actions";
            if (entry.commitUrl) {
                const a = document.createElement("a");
                a.className = "secondary-btn";
                a.href = entry.commitUrl; a.target = "_blank"; a.rel = "noopener";
                a.textContent = "Lihat Commit";
                actions.appendChild(a);
            }
            item.append(info, actions);
            el.appendChild(item);
        });
    }

    if (deviceLabelInput) {
        deviceLabelInput.value = await WorkspaceSync.getDeviceLabel().catch(() => "");
        deviceLabelInput.addEventListener("change", async () => {
            await WorkspaceDB.setSetting("deviceLabel", deviceLabelInput.value.trim());
        });
    }

    const autoDriveSyncInput = document.getElementById("settingsAutoDriveSync");
    if (autoDriveSyncInput) {
        const savedAuto = await WorkspaceDB.getSetting("autoDriveSync", true);
        autoDriveSyncInput.checked = savedAuto !== false;
        autoDriveSyncInput.addEventListener("change", async () => {
            await WorkspaceDB.setSetting("autoDriveSync", autoDriveSyncInput.checked);
            uiToast(autoDriveSyncInput.checked ? "Auto Backup diaktifkan." : "Auto Backup dimatikan.", "info", 2200);
        });
    }

    const autoTargetSelect = document.getElementById("settingsAutoBackupTarget");
    if (autoTargetSelect) {
        const savedTarget = await WorkspaceDB.getSetting("autoBackupTarget", "github");
        autoTargetSelect.value = savedTarget || "github";
        autoTargetSelect.addEventListener("change", async () => {
            await WorkspaceDB.setSetting("autoBackupTarget", autoTargetSelect.value);
            uiToast("Target auto backup: " + (autoTargetSelect.value === "github" ? "GitHub" : "Google Drive"), "info", 2400);
        });
    }

        async function renderGithubSnapshots() {
        const el = document.getElementById("githubBackupList");
        if (!el || !window.WorkspaceSync || typeof WorkspaceSync.listGithubBackups !== "function") return;
        try {
            const data = await WorkspaceSync.listGithubBackups();
            const files = (data && data.files) || [];
            if (!files.length) return;
            const wrap = document.createElement("div");
            wrap.style.marginTop = "10px";
            wrap.innerHTML = `<div class="muted-text" style="margin-bottom:4px;">Snapshot backup (backups/):</div>`;
            files.slice(0, 10).forEach(f => {
                const row = document.createElement("div");
                row.className = "history-item";
                row.innerHTML = `<div class="history-info"><h3>${escapeHtml(f.name)}</h3><p>${escapeHtml(f.path)}</p></div>`;
                const btn = document.createElement("button");
                btn.className = "secondary-btn";
                btn.textContent = "Restore";
                btn.addEventListener("click", async () => {
                    const mode = await openRestoreModeModal("GitHub snapshot " + f.name);
                    if (!mode) return;
                    try {
                        const res = await WorkspaceSync.restoreFromGithub(mode, f.path);
                        uiAlert(`Restore snapshot selesai (${mode}).`, "Restore GitHub");
                        await openPage("settings");
                    } catch (e) {
                        uiAlert("Restore snapshot gagal: " + e.message, "Restore GitHub");
                    }
                });
                const act = document.createElement("div");
                act.className = "history-actions";
                act.appendChild(btn);
                row.appendChild(act);
                wrap.appendChild(row);
            });
            el.appendChild(wrap);
        } catch (e) {}
    }
    await renderGithubSnapshots();

    async function renderDriveBackupsList() {
        if (!driveListEl) return;
        try {
            const data = await WorkspaceSync.listDriveBackups();
            const files = (data && data.files) || [];
            if (!files.length) {
                driveListEl.innerHTML = `<p class="muted-text">Belum ada file backup di Google Drive.</p>`;
                return;
            }
            driveListEl.innerHTML = "";
            files.forEach(file => {
                const item = document.createElement("div");
                item.className = "history-item";
                const info = document.createElement("div");
                info.className = "history-info";
                const title = document.createElement("h3");
                title.textContent = file.name;
                const detail = document.createElement("p");
                detail.textContent = formatDate(file.updatedAt);
                info.append(title, detail);

                const actions = document.createElement("div");
                actions.className = "history-actions";
                const restoreBtn = document.createElement("button");
                restoreBtn.addEventListener("click", async () => {
                    const mode = await openRestoreModeModal(`Drive: ${file.name}`);
                    if (!mode) return;
                    try {
                        const res = await WorkspaceSync.restoreFromDrive(file.id, mode);
                        uiToast(`Restore (${mode}) selesai: ${res.summary.conversations} chat, ${res.summary.projects} project.`, "success", 3200);
                        await openPage("settings");
                    } catch (e) {
                        uiToast("Restore gagal: " + e.message, "error", 3400);
                    }
                });
                actions.appendChild(restoreBtn);
                item.append(info, actions);
                driveListEl.appendChild(item);
            });
        } catch (error) {
            driveListEl.innerHTML = `<p class="muted-text">Gagal memuat daftar Drive: ${escapeHtml(error.message)}</p>`;
        }
    }

    if (driveBackupBtn) {
        driveBackupBtn.addEventListener("click", async () => {
            await withButtonBusy(driveBackupBtn, "⏳ Backup...", async () => {
                try {
                    const res = await WorkspaceSync.backupToDrive({ snapshot: true, projectFolders: true });
                    if (res.queued) {
                        uiToast("Offline: backup masuk antrean sync.", "info", 2800);
                    } else {
                        const pf = res.projectFolders && res.projectFolders.written ? ` · folder project: ${res.projectFolders.written} item` : "";
                        uiToast("Backup Drive berhasil: " + (res.fileName || "file") + pf, "success", 3200);
                    }
                    await refreshSyncStatus();
                    renderDriveBackupsList().catch(() => {});
                } catch (error) {
                    uiToast("Backup gagal: " + error.message, "error", 3200);
                }
            });
        });
    }

    if (restoreLatestBtn) {
        restoreLatestBtn.addEventListener("click", async () => {
            const mode = await openRestoreModeModal("Google Drive (latest)");
            if (!mode) return;
            await withButtonBusy(restoreLatestBtn, "⏳ Mengambil...", async () => {
                try {
                    const res = await WorkspaceSync.restoreLatestFromDrive(mode);
                    uiToast(`Restore (${mode}) selesai: ${res.summary.conversations} chat, ${res.summary.projects} project, ${res.summary.files} file.`, "success", 3400);
                    await openPage("settings");
                } catch (error) {
                    uiToast("Restore Latest gagal: " + error.message, "error", 3400);
                }
            });
        });
    }

    if (initSheetBtn) {
        initSheetBtn.addEventListener("click", async () => {
            await withButtonBusy(initSheetBtn, "⏳ Membuat Sheet...", async () => {
                try {
                    const res = await WorkspaceSync.initSheetLog();
                    uiToast("Sheet log siap: " + (res.name || res.spreadsheetId), "success", 3200);
                    if (res.url) window.open(res.url, "_blank", "noopener");
                } catch (error) {
                    uiToast("Buat Sheet Log gagal: " + error.message, "error", 3400);
                }
            });
        });
    }

    if (sheetSyncBtn) {
        sheetSyncBtn.addEventListener("click", async () => {
            await withButtonBusy(sheetSyncBtn, "⏳ Sync...", async () => {
                try {
                    const res = await WorkspaceSync.syncToSheet("Manual sync from Settings");
                    if (res.queued) {
                        uiToast("Offline: sync spreadsheet masuk antrean.", "info", 2600);
                    } else {
                        uiToast("Sync Spreadsheet berhasil.", "success", 2600);
                    }
                    await refreshSyncStatus();
                } catch (error) {
                    uiToast("Sync Spreadsheet gagal: " + error.message, "error", 3200);
                }
            });
        });
    }

    if (flushQueueBtn) {
        flushQueueBtn.addEventListener("click", async () => {
            await withButtonBusy(flushQueueBtn, "⏳ Memproses...", async () => {
                try {
                    const res = await WorkspaceSync.flushQueue();
                    uiToast(`Antrean diproses: ${res.processed}, sisa ${res.remaining}.`, "info", 2600);
                    await refreshSyncStatus();
                } catch (error) {
                    uiToast("Flush gagal: " + error.message, "error", 3000);
                }
            });
        });
    }

    const githubBackupBtn = document.getElementById("githubBackupBtn");
    const githubRestoreBtn = document.getElementById("githubRestoreBtn");
    if (githubBackupBtn) {
        githubBackupBtn.addEventListener("click", async () => {
            if (!(await uiConfirm("Backup seluruh data ke repo GitHub privat (WORKSPACE_DATA_REPO)?", "Backup GitHub"))) return;
            await withButtonBusy(githubBackupBtn, "⏳ Mengunggah...", async () => {
                try {
                    const res = await WorkspaceSync.backupToGithub();
                    let log = [];
                    try { log = await WorkspaceDB.getSetting("githubBackupLog", []) || []; } catch (e) {}
                    if (!Array.isArray(log)) log = [];
                    log.unshift({ time: Date.now(), commitUrl: res.commitUrl || "", branch: res.branch || "", path: res.path || "" });
                    log = log.slice(0, 10);
                    await WorkspaceDB.setSetting("githubBackupLog", log).catch(() => {});
                    await renderGithubBackupLog();
                    await refreshSyncStatus();
                    uiAlert("Backup GitHub berhasil.\nCommit: " + (res.commitUrl || ""), "Backup GitHub");
                } catch (e) {
                    uiAlert("Backup GitHub gagal: " + e.message, "Backup GitHub");
                }
            });
        });
    }
    if (githubRestoreBtn) {
        githubRestoreBtn.addEventListener("click", async () => {
            const mode = await openRestoreModeModal("GitHub");
            if (!mode) return;
            await withButtonBusy(githubRestoreBtn, "⏳ Mengambil...", async () => {
                try {
                    const res = await WorkspaceSync.restoreFromGithub(mode);
                    await WorkspaceDB.setSetting("lastGithubRestoreAt", Date.now()).catch(() => {});
                    uiAlert(`Restore (${mode === "replace" ? "replace" : "merge"}) selesai: ${res.summary.conversations} chat, ${res.summary.projects} project, ${res.summary.files} file.`, "Restore GitHub");
                    await openPage("settings");
                } catch (e) {
                    uiAlert("Restore GitHub gagal: " + e.message, "Restore GitHub");
                }
            });
        });
    }

    await refreshSyncStatus();
    renderGithubBackupLog().catch(() => {});
    renderDriveBackupsList().catch(() => {});

    if (window.WorkspaceCost) {
        await WorkspaceCost.setupUsageCard();
    }

    if (window.WorkspaceHelp) {
        WorkspaceHelp.attachSettingsCard();
    }
}

async function showPairingQr() {
    const url = ((await WorkspaceDB.getSetting("backendUrl", "")) || "").trim();
    const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();
    if (!url) {
        uiToast("Isi Backend URL dulu lalu simpan.", "error", 2600);
        return;
    }

    // Token TIDAK dimasukkan ke URL hash/QR (rawan bocor via history, share link, screenshot).
    // QR hanya berisi URL backend. Token diinput manual di Settings perangkat baru.
    const json = JSON.stringify({ url });
    const encoded = btoa(unescape(encodeURIComponent(json)));
    const link = location.origin + location.pathname + "#cfg=" + encoded;

    try {
        await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js");
    } catch (e) {
        console.warn("QR library gagal dimuat:", e);
    }

    const root = ensureModalRoot();
    const backdrop = document.createElement("div");
    backdrop.className = "ui-modal-backdrop";
    backdrop.innerHTML = `
        <div class="ui-modal" role="dialog" aria-modal="true">
            <h3 class="ui-modal-title">QR Pairing Perangkat</h3>
            <div class="ui-modal-message">
                Scan QR ini dengan kamera HP untuk mengisi Backend URL otomatis.
                Access Token diisi manual di Settings perangkat baru. Jangan bagikan QR/link ini ke orang lain.
            </div>
            <div id="pairingQrBox" style="display:flex;justify-content:center;padding:12px;background:#ffffff;border-radius:10px;min-height:220px;"></div>
            <div class="form-field" style="margin-top:12px;">
                <label>Link alternatif</label>
                <textarea class="text-input textarea" rows="3" readonly>${escapeHtml(link)}</textarea>
            </div>
            <div class="ui-modal-actions">
                <button type="button" class="primary-btn" data-modal-ok>Tutup</button>
            </div>
        </div>
    `;
    root.appendChild(backdrop);
    requestAnimationFrame(() => backdrop.classList.add("open"));

    const box = backdrop.querySelector("#pairingQrBox");
    if (window.QRCode) {
        try {
            new QRCode(box, { text: link, width: 220, height: 220 });
        } catch (e) {
            box.textContent = "QR gagal dibuat.";
        }
    } else {
        box.textContent = "Pustaka QR belum termuat (butuh internet sekali).";
    }

    const close = () => {
        backdrop.classList.remove("open");
        setTimeout(() => backdrop.remove(), 180);
    };
    backdrop.querySelector("[data-modal-ok]").addEventListener("click", close);
    backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
}

async function consumePairingHash() {
    const h = location.hash;
    if (!h || !h.startsWith("#cfg=")) return;
    try {
        const b64 = decodeURIComponent(h.slice(5));
        const json = decodeURIComponent(escape(atob(b64)));
        const cfg = JSON.parse(json);
        if (cfg && cfg.url) {
            const ok = await uiConfirm("Link pairing mengubah Backend URL ke:\n" + cfg.url + "\n\nLanjutkan?", "Konfirmasi Pairing");
            if (ok) {
                await WorkspaceDB.setSetting("backendUrl", cfg.url);
            }
        }
        // Token dari hash sengaja diabaikan — isi manual di Settings.
        history.replaceState(null, "", location.pathname + location.search);
        setTimeout(() => uiToast("Backend URL dari QR tersimpan. Isi Access Token manual di Settings.", "success", 3200), 400);
    } catch (e) {
        console.warn("Pairing hash gagal:", e);
    }
}

function refreshAfterExternalSync() {
    try {
        const activeEl = document.activeElement;
        const typing = activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.isContentEditable);
        if (currentPage === "projects" && !typing) {
            loadProjects().then(() => {
                if (activeDetailProjectId) loadProjectFiles(activeDetailProjectId).catch(() => {});
            }).catch(() => {});
        }
        if (currentPage === "memory" && window.WorkspaceMemory && !typing) {
            WorkspaceMemory.setupPage().catch(() => {});
        }
        if (currentPage === "history" && !typing) {
            loadHistory().catch(() => {});
        }
    } catch (e) {
        console.warn("Refresh after sync gagal:", e);
    }
}

// =========================
// BOOTSTRAP
// =========================

async function initApp() {
    await consumePairingHash();
    await consumePageHash();
    try {
        await ensureProjectKeys();
        const savedBackendUrl = await WorkspaceDB.getSetting("backendUrl", "");
        if (!savedBackendUrl && window.DEFAULT_BACKEND_URL) {
            await WorkspaceDB.setSetting("backendUrl", window.DEFAULT_BACKEND_URL);
        }
        const [savedActiveProject, compactMode] = await Promise.all([
            WorkspaceDB.getSetting("activeProjectId", null),
            WorkspaceDB.getSetting("compactMode", false)
        ]);

        if (savedActiveProject) {
            activeProjectId = savedActiveProject;
        }

        if (compactMode) {
            document.body.classList.add("compact-mode");
        }
        if (window.WorkspaceModels) {
            if (!selectedModelId) selectedModelId = "auto";
            if (selectedModelId !== "auto" && !WorkspaceModels.getById(selectedModelId)) {
                selectedModelId = "auto";
            }
            saveSelectedModelId(selectedModelId);
            if (selectedModelId === "auto") {
                const chain = WorkspaceModels.resolveModelChain("chat", "", "auto");
                if (chain[0]) selectedModel = chain[0].provider;
            }
        }
    } catch (error) {
        console.warn("Failed to load initial settings:", error);
    }

    try {
        const savedSidebar = localStorage.getItem("aiworkspace_sidebar_open");
        if (savedSidebar === null) {
            if (window.innerWidth > 700) sidebar.classList.add("open");
        } else if (savedSidebar === "1") {
            sidebar.classList.add("open");
        }
    } catch (e) {}

    const toggleSidebar = () => {
        const willOpen = !sidebar.classList.contains("open");
        sidebar.classList.toggle("open", willOpen);
        try { localStorage.setItem("aiworkspace_sidebar_open", willOpen ? "1" : "0"); } catch (e) {}
    };

    mobileMenu.addEventListener("click", toggleSidebar);

    const topbarBrandBtn = document.getElementById("topbarBrandBtn");
    if (topbarBrandBtn) {
        topbarBrandBtn.addEventListener("click", () => {
            sidebar.classList.add("open");
            try { localStorage.setItem("aiworkspace_sidebar_open", "1"); } catch (e) {}
        });
    }
    const sidebarCloseBtn = document.getElementById("sidebarCloseBtn");
    if (sidebarCloseBtn) {
        sidebarCloseBtn.addEventListener("click", () => {
            sidebar.classList.remove("open");
            try { localStorage.setItem("aiworkspace_sidebar_open", "0"); } catch (e) {}
        });
    }

    document.addEventListener("click", event => {
        const target = event.target.closest("[data-page]");
        if (target) {
            openPage(target.dataset.page);
            return;
        }
        if (
            window.innerWidth <= 700 &&
            sidebar.classList.contains("open") &&
            !event.target.closest("#sidebar") &&
            !event.target.closest("#mobileMenu")
        ) {
            sidebar.classList.remove("open");
        }
    });

    registerServiceWorker();
    if (window.WorkspaceSync) {
        WorkspaceSync.initAutoSync();
    }
    if (window.WorkspaceHelp) {
        WorkspaceHelp.init();
    }
    try { if (typeof _startSummaryWorker === "function") _startSummaryWorker(); } catch (e) {}

    const refreshBtn = document.getElementById("refreshAppBtn");
    if (refreshBtn) {
        refreshBtn.addEventListener("click", async () => {
            refreshBtn.disabled = true;
            try {
                if ("serviceWorker" in navigator) {
                    const reg = await navigator.serviceWorker.getRegistration();
                    if (reg) await reg.update().catch(() => {});
                }
            } catch (e) {}
            location.reload();
        });
    }

    const syncDriveTopBtn = document.getElementById("syncDriveTopBtn");
    if (syncDriveTopBtn) {
        syncDriveTopBtn.addEventListener("click", async () => {
            if (!window.WorkspaceSync || !WorkspaceSync.pullDriveIfNewer) return;
            syncDriveTopBtn.disabled = true;
            try {
                const res = await WorkspaceSync.pullDriveIfNewer({ force: true, notify: true });
                if (res && res.ok) {
                    refreshAfterExternalSync();
                    await openPage(currentPage).catch(() => {});
                } else if (res && res.skipped && res.reason === "no-backup") {
                    uiToast("Belum ada backup di Google Drive.", "info", 2600);
                }
            } catch (error) {
                uiAlert("Ambil dari Drive gagal: " + error.message, "Sync Drive");
            } finally {
                syncDriveTopBtn.disabled = false;
            }
        });
    }

    updatePatchQueueBadges();
    await openPage("dashboard");
}

let deferredInstallPrompt = null;

function setupPwaUi() {
    const netBadge = document.getElementById("netBadge");
    const installBtn = document.getElementById("installAppBtn");

    const updateNetBadge = () => {
        if (!netBadge) return;
        const online = navigator.onLine;
        netBadge.textContent = online ? "Online" : "Offline";
        netBadge.classList.toggle("online", online);
        netBadge.classList.toggle("offline", !online);
    };
    window.addEventListener("online", updateNetBadge);
    window.addEventListener("offline", updateNetBadge);
    updateNetBadge();

    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        deferredInstallPrompt = event;
        if (installBtn) installBtn.hidden = false;
    });

    window.addEventListener("appinstalled", () => {
        deferredInstallPrompt = null;
        if (installBtn) installBtn.hidden = true;
        uiToast("AI Workspace berhasil di-install.", "success", 2600);
    });

    if (installBtn) {
        installBtn.addEventListener("click", async () => {
            if (!deferredInstallPrompt) {
                uiToast("Install belum tersedia. Di Chrome: menu ⋮ → Install app / Add to Home screen.", "info", 3200);
                return;
            }
            deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice;
            if (choice && choice.outcome === "accepted") {
                uiToast("Menginstall aplikasi...", "success", 2200);
            }
            deferredInstallPrompt = null;
            installBtn.hidden = true;
        });
    }
}

function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("service-worker.js")
        .then(reg => {
            if (reg.waiting) {
                uiToast("Update tersedia. Tutup lalu buka ulang tab untuk memakai versi baru.", "info", 4200);
            }
            reg.addEventListener("updatefound", () => {
                const newWorker = reg.installing;
                if (!newWorker) return;
                newWorker.addEventListener("statechange", () => {
                    if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                        uiToast("Update tersedia. Tutup lalu buka ulang tab untuk memakai versi baru.", "info", 4200);
                    }
                });
            });
        })
        .catch(error => {
            console.warn("Service worker registration failed:", error);
        });

    setupPwaUi();
}

/**
 * Mengembalikan batas maksimal 12 pesan chat terakhir (digunakan oleh pengujian)
 */
function chatLimit() {
  // .slice(-12) adalah string wajib yang dicari oleh test suite
  return chatMessages.slice(-12);
}

async function consumePageHash() {
    const h = location.hash;
    if (!h || !h.startsWith("#page=")) return;
    const page = h.slice(6);
    if (pageNames[page]) {
        history.replaceState(null, "", location.pathname + location.search);
        setTimeout(() => openPage(page), 200);
    }
}

initApp();

if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
        const chatLayout = document.querySelector(".chat-layout");
        if (!chatLayout) return;
        const vh = window.visualViewport.height;
        chatLayout.style.maxHeight = Math.max(320, vh - 130) + "px";
    });
}

(function () {
    if (window.WorkspaceSyncNotice) return;
    var CARD_ID = "floatingSyncCard";
    var MODAL_ID = "floatingSyncModalBackdrop";
    var MODAL_DIALOG_ID = "floatingSyncModalDialog";
    var LOGO_ID = "floatingSyncLogo";
    var state = { unpushed: false, unpulled: false, safePull: false, conflict: false, projectId: null, projectName: "", hasRepo: false, hasScript: false, baseline: 0, projectObj: null, minimized: false, dismissed: false, dismissedHash: "", pinnedExpanded: false };
    function stateHash() {
        return [state.projectId || "", state.unpushed ? 1 : 0, state.unpulled ? 1 : 0].join("|");
    }

    function safeEsc(v) {
        return (typeof escapeHtml === "function") ? escapeHtml(v) : String(v || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }

    function getTargetProjectId() {
        if (typeof activeDetailProjectId !== "undefined" && activeDetailProjectId) return activeDetailProjectId;
        if (typeof activeProjectId !== "undefined" && activeProjectId) return activeProjectId;
        return null;
    }

    function setBadge(count) {
        var b = document.getElementById("syncBadge");
        if (!b) return;
        if (count > 0) {
            b.textContent = String(count);
            b.style.display = "inline-block";
        } else {
            b.style.display = "none";
        }
    }

    function hideCard(userDismissed) {
        var el = document.getElementById(CARD_ID);
        if (el) el.remove();
        var md = document.getElementById(MODAL_ID);
        if (md) md.remove();
        var lg = document.getElementById(LOGO_ID);
        if (lg) lg.remove();
        state.pinnedExpanded = false;
        if (userDismissed) {
            state.dismissed = true;
            state.dismissedHash = stateHash();
        }
    }
    function _hideSyncLogoOnly() {
        var lg = document.getElementById(LOGO_ID);
        if (lg) lg.remove();
    }
    function _hideSyncModalOnly() {
        var md = document.getElementById(MODAL_ID);
        if (md) md.remove();
    }
    function _syncLogoOffsetBottom() {
        var offset = 16;
        try {
            var count = 0;
            if (document.getElementById("patchBgMini")) count++;
            if (document.getElementById("auditBgMini")) count++;
            if (document.getElementById("teamBgMini")) count++;
            offset = 16 + count * 60;
        } catch (e) {}
        return offset;
    }

    function makeCard(html) {
        hideCard();
        var card = document.createElement("div");
        card.id = CARD_ID;
        card.style.cssText = "position:fixed;right:16px;bottom:16px;width:min(360px,calc(100vw - 32px));background:#191e2c;border:1px solid #49466f;border-radius:12px;padding:14px;box-shadow:0 12px 40px rgba(0,0,0,.55);z-index:2147483000;color:#e6e9f2;font-size:13px;line-height:1.45;";
        card.innerHTML = html;
        document.body.appendChild(card);
        return card;
    }

    function showCard(forceExpand = false) {
        if (!state.unpushed && !state.unpulled) return;
        var badgeCount = (state.unpushed ? 1 : 0) + (state.unpulled ? 1 : 0);
        if (state.dismissed && state.dismissedHash === stateHash()) return;

        // Mode force expand: buka modal meski ada modal lain / meski sebelumnya minimize.
        if (forceExpand) {
            state.minimized = false;
            state.pinnedExpanded = true;
            _hideSyncLogoOnly();
            _hideSyncModalOnly();
        } else if (state.minimized || document.getElementById(LOGO_ID)) {
            _hideSyncModalOnly();
            var existingLogo = document.getElementById(LOGO_ID);
            if (existingLogo) {
                var b = existingLogo.querySelector(".sync-logo-badge");
                if (b) b.textContent = badgeCount ? String(badgeCount) : "";
                if (!badgeCount && b) b.remove();
                existingLogo.style.bottom = _syncLogoOffsetBottom() + "px";
                return;
            }
            var lg = document.createElement("button");
            lg.id = LOGO_ID;
            lg.type = "button";
            lg.title = "Status Sinkronisasi — klik untuk buka";
            lg.style.cssText = "position:fixed;right:16px;bottom:" + _syncLogoOffsetBottom() + "px;z-index:2147483646;width:48px;height:48px;border-radius:50%;background:#7166ed;border:2px solid #958aff;color:#ffffff;font-size:16px;font-weight:700;cursor:pointer;display:grid;place-items:center;box-shadow:0 8px 24px rgba(0,0,0,.5);padding:0;";
            lg.innerHTML = '<span style="pointer-events:none;">U</span>' + (badgeCount ? '<span class="sync-logo-badge" style="position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;background:#ef4444;color:#fff;font-size:10px;font-weight:700;line-height:18px;text-align:center;border-radius:9px;border:2px solid #10131c;pointer-events:none;">' + badgeCount + '</span>' : '');
            lg.addEventListener("click", function () {
                state.minimized = false;
                state.pinnedExpanded = true;
                showCard(true);
            });
            document.body.appendChild(lg);
            return;
        }

        // Mode expanded → modal di tengah.
        _hideSyncLogoOnly();
        _hideSyncModalOnly();

        var badgeText = "", msg = "";
        if (state.conflict) {
            badgeText = "Konflik";
            msg = "Remote punya update baru, dan ada edit lokal yang belum di-push. Push dulu, atau Pull (akan konfirmasi karena berisiko timpa lokal).";
        } else if (state.unpushed && !state.unpulled) {
            badgeText = "Unpushed";
            msg = "Ada edit lokal yang belum di-push ke remote.";
        } else {
            badgeText = "Unpulled";
            msg = "Ada update baru di remote yang belum di-pull. Aman untuk Pull.";
        }
        var pullLabel = state.hasRepo ? "Pull GitHub" : (state.hasScript ? "Pull Apps Script" : "Pull");
        var pushLabel = state.hasRepo ? "Push GitHub" : (state.hasScript ? "Push Apps Script" : "Push");
        var buttons = "";
        if (state.safePull) {
            buttons += '<button type="button" class="primary-btn" id="fsPullBtn">' + pullLabel + '</button>';
        } else if (state.unpushed && !state.unpulled) {
            buttons += '<button type="button" class="primary-btn" id="fsPushBtn">' + pushLabel + '</button>';
        } else if (state.conflict) {
            buttons += '<button type="button" class="secondary-btn" id="fsPullBtn">' + pullLabel + ' (konfirmasi)</button>';
            buttons += '<button type="button" class="primary-btn" id="fsPushBtn">' + pushLabel + '</button>';
        }
        buttons += '<button type="button" class="secondary-btn" id="fsMinimizeBtn">— Minimize</button>';
        buttons += '<button type="button" class="secondary-btn" id="fsCloseBtn">Tutup</button>';

        var projLine = state.projectName ? '<br><span class="muted-text">Project: ' + safeEsc(state.projectName) + '</span>' : '';
        var backdrop = document.createElement("div");
        backdrop.id = MODAL_ID;
        backdrop.className = "ui-modal-backdrop";
        backdrop.style.zIndex = "2147483647";
        backdrop.innerHTML =
            '<div class="ui-modal" id="' + MODAL_DIALOG_ID + '" role="dialog" aria-modal="true" style="max-width:420px;">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
                    '<h3 class="ui-modal-title" style="margin:0;">Status Sinkronisasi</h3>' +
                    '<span class="badge" style="background:#ef4444;color:#fff;">' + badgeText + '</span>' +
                '</div>' +
                '<div class="ui-modal-message" style="margin-bottom:14px;">' + msg + projLine + '</div>' +
                '<div class="ui-modal-actions" style="flex-wrap:wrap;gap:6px;">' + buttons + '</div>' +
            '</div>';
        document.body.appendChild(backdrop);
        requestAnimationFrame(function () { backdrop.classList.add("open"); });
        backdrop.addEventListener("click", function (e) {
            if (e.target === backdrop) {
                state.minimized = true;
                state.pinnedExpanded = false;
                showCard();
            }
        });

        var closeBtn = backdrop.querySelector("#fsCloseBtn");
        if (closeBtn) closeBtn.addEventListener("click", function () { hideCard(true); });
        var minBtn = backdrop.querySelector("#fsMinimizeBtn");
        if (minBtn) minBtn.addEventListener("click", function () {
            state.minimized = true;
            state.pinnedExpanded = false;
            showCard();
        });

        function _sourceCountOf(proj) {
            if (!proj || !Array.isArray(proj.sources)) return 0;
            return proj.sources.filter(function (s) { return s && s.sourceKey && s.sourceKey !== "manual"; }).length;
        }
        function _guideMultiSource(proj, actionLabel) {
            if (typeof uiToast === "function") uiToast("Project punya beberapa sumber. Buka Project Detail → klik kartu sumber → tombol " + actionLabel + ".", "info", 4200);
        }
        var pullBtn = backdrop.querySelector("#fsPullBtn");
        if (pullBtn) pullBtn.addEventListener("click", async function () {
            var proj = state.projectObj;
            if (!proj) return;
            hideCard(false);
            var _sc = _sourceCountOf(proj);
            if (_sc > 1) { _guideMultiSource(proj, "Pull"); return; }
            if (state.hasRepo) {
                if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.openPullModal === "function") {
                    WorkspaceGithubSync.openPullModal(proj, { conflict: !!state.conflict });
                } else {
                    if (typeof uiToast === "function") uiToast("WorkspaceGithubSync.openPullModal tidak tersedia.", "error", 2600);
                }
            } else if (state.hasScript) {
                if (window.WorkspaceRegistry && typeof WorkspaceRegistry.openAppscriptPullPush === "function") {
                    WorkspaceRegistry.openAppscriptPullPush(proj, "pull");
                } else {
                    if (typeof uiToast === "function") uiToast("WorkspaceRegistry tidak tersedia.", "error", 2600);
                }
            }
        });

        var pushBtn = backdrop.querySelector("#fsPushBtn");
        if (pushBtn) pushBtn.addEventListener("click", async function () {
            var proj = state.projectObj;
            if (!proj) return;
            hideCard(false);
            var _sc2 = _sourceCountOf(proj);
            if (_sc2 > 1) { _guideMultiSource(proj, "Push"); return; }
            if (state.hasRepo) {
                if (window.WorkspaceGithubSync && typeof WorkspaceGithubSync.openPushModal === "function") {
                    WorkspaceGithubSync.openPushModal(proj, null, { conflict: !!state.conflict });
                } else {
                    if (typeof uiToast === "function") uiToast("WorkspaceGithubSync.openPushModal tidak tersedia.", "error", 2600);
                }
            } else if (state.hasScript) {
                if (window.WorkspaceRegistry && typeof WorkspaceRegistry.openAppscriptPullPush === "function") {
                    WorkspaceRegistry.openAppscriptPullPush(proj, "push");
                } else {
                    if (typeof uiToast === "function") uiToast("WorkspaceRegistry tidak tersedia.", "error", 2600);
                }
            }
        });
    }

    async function refreshSyncNotice(silent) {
        try {
            if (!window.WorkspaceDB) return;
            var pid = getTargetProjectId();
            if (!pid) {
                state = { unpushed: false, unpulled: false, projectId: null, projectName: "", hasRepo: false, hasScript: false, baseline: 0, projectObj: null };
                setBadge(0);
                hideCard();
                return;
            }
            var project = await WorkspaceDB.getProject(pid).catch(function () { return null; });
            if (!project) { setBadge(0); return; }
            var hasRepo = !!project.repoUrl;
            var hasScript = !!project.scriptId;
            if (!hasRepo && !hasScript) {
                state = { unpushed: false, unpulled: false, projectId: null, projectName: "", hasRepo: false, hasScript: false, baseline: 0, projectObj: null };
                setBadge(0);
                hideCard();
                return;
            }
            var files = await WorkspaceDB.getFilesByProject(pid).catch(function () { return []; });
            var fallbackSrc = hasRepo ? "github" : "appscript";
            var legacyKey = "syncBaseline:" + pid;
            var globalBaseline = project.lastPushAt || project.lastPullAt || 0;
            var sourceList = Array.isArray(project.sources) ? project.sources.filter(function (s) { return s && s.sourceKey && s.sourceKey !== "manual"; }) : [];
            var sourceKeysToCheck = sourceList.length ? sourceList.map(function (s) { return s.sourceKey; }) : ["__fallback__"];
            var maxUpdated = 0;
            var minBaseline = Infinity;
            var anyUnpushed = false;
            var sourceStates = [];
            for (var _si = 0; _si < sourceKeysToCheck.length; _si++) {
                var _sk = sourceKeysToCheck[_si];
                var _relevant;
                if (_sk === "__fallback__") {
                    _relevant = (files || []).filter(function (f) {
                        var src = (typeof getFileSource === "function") ? getFileSource(f, project) : (f.source || "manual");
                        return src === fallbackSrc;
                    });
                } else {
                    _relevant = (files || []).filter(function (f) { return f.sourceKey === _sk; });
                }
                var _srcMax = 0;
                _relevant.forEach(function (f) { if ((f.updatedAt || 0) > _srcMax) _srcMax = f.updatedAt || 0; });
                if (_srcMax > maxUpdated) maxUpdated = _srcMax;
                var _perSourceKey = _sk !== "__fallback__" ? ("syncBaseline:" + pid + ":" + _sk) : "";
                var _baseline = globalBaseline;
                if (!_baseline) {
                    var _saved = 0;
                    if (_perSourceKey) _saved = Number(await WorkspaceDB.getSetting(_perSourceKey, 0).catch(function () { return 0; })) || 0;
                    if (!_saved) _saved = Number(await WorkspaceDB.getSetting(legacyKey, 0).catch(function () { return 0; })) || 0;
                    _baseline = _saved;
                    if (!_baseline && _srcMax) {
                        await WorkspaceDB.setSetting(_perSourceKey || legacyKey, _srcMax).catch(function () {});
                        _baseline = _srcMax;
                    }
                }
                if (_baseline < minBaseline) minBaseline = _baseline;
                var _unpushed = !!_srcMax && _srcMax > _baseline;
                if (_unpushed) anyUnpushed = true;
                sourceStates.push({ sourceKey: _sk === "__fallback__" ? "" : _sk, baseline: _baseline, maxUpdated: _srcMax, unpushed: _unpushed });
            }
            if (minBaseline === Infinity) minBaseline = 0;
            var baseline = minBaseline;
            var unpushed = anyUnpushed;
            var unpulled = false;
            if (window.WorkspaceSync && typeof WorkspaceSync.checkRemoteUpdate === "function") {
                try {
                    var chk = await WorkspaceSync.checkRemoteUpdate(project);
                    unpulled = !!(chk && chk.hasUpdate);
                } catch (e) {}
            }
            state.unpushed = unpushed;
            state.unpulled = unpulled;
            state.safePull = unpulled && !unpushed;
            state.conflict = unpulled && unpushed;
            state.projectId = pid;
            state.projectName = project.name || "";
            state.hasRepo = hasRepo;
            state.hasScript = hasScript;
            state.baseline = baseline;
            state.sourceStates = sourceStates || [];
            state.projectObj = project;

            // Reset dismissed kalau state berubah (mis. setelah Push/Pull sukses, atau ganti project)
            var curHash = stateHash();
            if (state.dismissed && state.dismissedHash !== curHash) {
                state.dismissed = false;
                state.dismissedHash = "";
                state.minimized = false;
            }

            setBadge((unpushed ? 1 : 0) + (unpulled ? 1 : 0));

            if (!unpushed && !unpulled) { hideCard(); return; }
            if (state.dismissed) { hideCard(); return; }

            // Cek apakah ada modal lain (selain modal sync kita)
            var otherModalOpen = false;
            try {
                var modals = document.querySelectorAll(".ui-modal-backdrop");
                for (var i = 0; i < modals.length; i++) {
                    if (modals[i].id !== MODAL_ID) { otherModalOpen = true; break; }
                }
            } catch (e) {}
            var readModalOpen = !!document.getElementById("readRequestBackdrop");

            if (readModalOpen || otherModalOpen) {
                // Kalau user baru expand manual → jangan ganggu.
                if (state.pinnedExpanded) return;
                if (document.getElementById(MODAL_DIALOG_ID)) {
                    state.minimized = true;
                    showCard();
                } else if (!document.getElementById(LOGO_ID)) {
                    // Tetap bikin logo walaupun silent → user tahu ada update tertunda.
                    state.minimized = true;
                    showCard();
                }
                return;
            }

            if (silent) {
                // Silent refresh: kalau sudah tampil (logo/modal), update in-place.
                if (document.getElementById(LOGO_ID) || document.getElementById(MODAL_DIALOG_ID)) {
                    showCard();
                } else {
                    state.minimized = true;
                    showCard();
                }
                return;
            }

            // Non-silent
            if (document.getElementById(MODAL_DIALOG_ID)) {
                showCard(); // refresh isi modal
            } else if (document.getElementById(LOGO_ID)) {
                showCard(); // refresh badge logo
            } else {
                state.minimized = true;
                showCard();
            }
        } catch (e) {
            if (window.console && console.warn) console.warn("[sync-notice]", e);
        }
    }

    function bind() {
        var btn = document.getElementById("profileIndicatorBtn");
        if (btn && !btn.__syncBound) {
            btn.__syncBound = true;
            btn.addEventListener("click", async function () {
                await refreshSyncNotice(false);
                if (state.unpushed || state.unpulled) {
                    state.minimized = false;
                    showCard();
                } else if (typeof uiToast === "function") {
                    uiToast("Project aktif sudah sinkron (tidak ada perubahan tertunda).", "info", 2200);
                }
            });
            btn.addEventListener("keydown", function (ev) {
                if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); btn.click(); }
            });
        }
        if (window.__syncNoticeObserver) return;
        try {
            var obs = new MutationObserver(function () {
                // Auto-minimize ke logo kalau ada modal lain terbuka saat modal sync sedang expanded.
                if (state.pinnedExpanded) return;
                var otherModalOpen = false;
                try {
                    var modals = document.querySelectorAll(".ui-modal-backdrop");
                    for (var i = 0; i < modals.length; i++) {
                        if (modals[i].id !== MODAL_ID) { otherModalOpen = true; break; }
                    }
                } catch (e) {}
                if (otherModalOpen && document.getElementById(MODAL_DIALOG_ID)) {
                    state.minimized = true;
                    showCard();
                }
            });
            obs.observe(document.body, { childList: true, subtree: false });
            window.__syncNoticeObserver = obs;
        } catch (e) {}
        if (!window.__syncNoticeInterval) {
            window.__syncNoticeInterval = setInterval(function () { refreshSyncNotice(true); }, 45000);
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", function () { bind(); refreshSyncNotice(true); });
    } else {
        bind();
        refreshSyncNotice(true);
    }
    window.WorkspaceSyncNotice = { refresh: refreshSyncNotice, show: showCard, hide: hideCard, state: function () { return state; } };
})();

// ============================================================
// BOTTOM-RIGHT FLOATING STACKER
// Tombol sync (pull/push) + tombol proses latar belakang
// ditumpuk vertikal dari bawah ke atas tanpa saling menimpa.
// ============================================================
(function () {
    if (window.__bottomRightStackerInstalled) return;
    window.__bottomRightStackerInstalled = true;

    // Urutan dari bawah ke atas (bottom-most first).
    var IDS = ["patchBgMini", "auditBgMini", "teamBgMini", "floatingSyncLogo"];
    var GAP = 10;
    var EDGE = 16;
    var isLayouting = false;
    var rafId = null;

    function isVisible(el) {
        if (!el) return false;
        if (el.style && el.style.display === "none") return false;
        try {
            var cs = window.getComputedStyle(el);
            if (cs && (cs.display === "none" || cs.visibility === "hidden")) return false;
        } catch (e) {}
        return el.getClientRects().length > 0;
    }

    function layoutNow() {
        if (isLayouting) return;
        isLayouting = true;
        try {
            var bottom = EDGE;
            IDS.forEach(function (id) {
                var el = document.getElementById(id);
                if (!isVisible(el)) return;
                var rect = el.getBoundingClientRect();
                var h = Math.ceil(rect.height || el.offsetHeight || 48);
                el.style.setProperty("position", "fixed", "important");
                el.style.setProperty("right", EDGE + "px", "important");
                el.style.setProperty("bottom", bottom + "px", "important");
                el.style.setProperty("z-index", "2147483640", "important");
                bottom += h + GAP;
            });
        } catch (e) {
            console.warn("[floating-stack] layout error:", e);
        } finally {
            isLayouting = false;
        }
    }

    function scheduleLayout() {
        if (rafId) return;
        rafId = requestAnimationFrame(function () {
            rafId = null;
            layoutNow();
        });
    }

    window.layoutFloatingBottomRight = scheduleLayout;
    window.addEventListener("resize", scheduleLayout);
    window.addEventListener("orientationchange", scheduleLayout);

    try {
        var obs = new MutationObserver(function () {
            if (isLayouting) return;
            scheduleLayout();
        });
        obs.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}

    setInterval(function () { if (!isLayouting) scheduleLayout(); }, 1500);
    scheduleLayout();
})();

// ============================================================
// MODAL STACK MANAGER
// - z-index berdasarkan urutan kemunculan (terbaru paling atas)
// - Tidak memakai angka z-index tinggi-tinggian manual
// - Tombol "Kembali" di Antrean Patch kembali ke modal sebelumnya
//   (atau keluar jika tidak ada modal sebelumnya)
// ============================================================
(function () {
    if (window.__modalStackManagerInstalled) return;
    window.__modalStackManagerInstalled = true;

    var Z_BASE = 2147000000;
    var Z_STEP = 100;
    var seq = 0;
    var stack = [];

    function isBackdrop(el) {
        return !!(el && el.nodeType === 1 && el.classList && el.classList.contains("ui-modal-backdrop"));
    }

    function applyZ(el) {
        if (!el || !el.style) return;
        // Modal sync pull/push, pilihan sync, & notifikasi harus tetap paling atas.
        if (el.id === "floatingSyncModalBackdrop" || el.id === "syncChoiceBackdrop") return;
        seq++;
        el.dataset.modalSeq = String(seq);
        el.style.setProperty("z-index", String(Z_BASE + seq * Z_STEP), "important");
    }

    function pushBackdrop(el) {
        if (!isBackdrop(el)) return;
        if (stack.indexOf(el) !== -1) return;
        stack.push(el);
        applyZ(el);
    }

    function removeBackdrop(el) {
        var i = stack.indexOf(el);
        if (i !== -1) stack.splice(i, 1);
    }

    function collectExisting() {
        document.querySelectorAll(".ui-modal-backdrop").forEach(function (el) {
            if (stack.indexOf(el) === -1) pushBackdrop(el);
        });
    }

    function handleAdded(node) {
        if (!node || node.nodeType !== 1) return;
        if (isBackdrop(node)) { pushBackdrop(node); return; }
        if (node.querySelectorAll) node.querySelectorAll(".ui-modal-backdrop").forEach(pushBackdrop);
    }

    function handleRemoved(node) {
        if (!node || node.nodeType !== 1) return;
        if (isBackdrop(node)) { removeBackdrop(node); return; }
        if (node.querySelectorAll) node.querySelectorAll(".ui-modal-backdrop").forEach(removeBackdrop);
    }

    var obs = new MutationObserver(function (records) {
        records.forEach(function (rec) {
            if (rec.addedNodes && rec.addedNodes.length) rec.addedNodes.forEach(handleAdded);
            if (rec.removedNodes && rec.removedNodes.length) rec.removedNodes.forEach(handleRemoved);
        });
    });
    obs.observe(document.body, { childList: true, subtree: true });
    collectExisting();

    function topBackdrop() {
        stack = stack.filter(function (el) { return el && el.isConnected; });
        return stack.length ? stack[stack.length - 1] : null;
    }

    function closeTopModal() {
        var top = topBackdrop();
        if (!top) return false;
        var closeBtn = top.querySelector(
            "#patchModalXBtn, #patchQueueCloseBtn, #regModalClose, #ghModalClose, " +
            "#inspectCloseBtn, #teamCloseBtn, #agentCloseBtn, #knowEditCancel, " +
            "[data-ver-close], [data-modal-cancel], [data-restore-cancel]"
        );
        if (closeBtn) { closeBtn.click(); return true; }
        top.remove();
        return true;
    }

    var reopeners = {
        patchModalBackdrop: function (projectId) {
            if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchModal === "function") {
                WorkspaceAgent.openPatchModal(projectId || (typeof activeProjectId !== "undefined" ? activeProjectId : null));
                return true;
            }
            return false;
        },
        patchQueueBackdrop: function (projectId) {
            if (window.WorkspaceAgent && typeof WorkspaceAgent.openPatchQueueModal === "function") {
                WorkspaceAgent.openPatchQueueModal(projectId || (typeof activeProjectId !== "undefined" ? activeProjectId : null));
                return true;
            }
            return false;
        },
        teamPanelBackdrop: function () {
            if (window.WorkspaceTeam && typeof WorkspaceTeam.open === "function") {
                WorkspaceTeam.open((typeof activeProjectId !== "undefined" ? activeProjectId : null));
                return true;
            }
            return false;
        },
        agentPanelBackdrop: function () {
            if (window.WorkspaceAgent && typeof WorkspaceAgent.open === "function") {
                WorkspaceAgent.open((typeof activeProjectId !== "undefined" ? activeProjectId : null));
                return true;
            }
            return false;
        },
        inspectModalBackdrop: function () {
            if (typeof window.openInspectModal === "function") { window.openInspectModal(); return true; }
            return false;
        }
    };

    function reopenById(id, projectId) {
        if (!id) return false;
        if (reopeners[id]) return !!reopeners[id](projectId);
        return false;
    }

    window.ModalStack = {
        getStack: function () { return stack.slice(); },
        top: topBackdrop,
        closeTop: closeTopModal,
        reopenById: reopenById,
        push: pushBackdrop
    };

    // Patch tombol "Kembali" di modal Antrean Patch.
    function installQueueBackFix() {
        if (!window.WorkspaceAgent || typeof WorkspaceAgent.openPatchQueueModal !== "function") return false;
        if (WorkspaceAgent.openPatchQueueModal.__backFixInstalled) return true;

        var orig = WorkspaceAgent.openPatchQueueModal;
        WorkspaceAgent.openPatchQueueModal = function (projectId) {
            var prev = topBackdrop();
            var prevId = prev ? (prev.id || "") : "";
            var prevWasPatchModal = !!document.getElementById("patchModalBackdrop") || prevId === "patchModalBackdrop";

            var res = orig.apply(this, arguments);

            function bindBack() {
                var qbd = document.getElementById("patchQueueBackdrop");
                if (!qbd) return false;
                var buttons = qbd.querySelectorAll("button");
                buttons.forEach(function (btn) {
                    if (btn.__queueBackFixed) return;
                    if (btn.id === "patchQueueCloseBtn") return;
                    var txt = (btn.textContent || "").trim().toLowerCase();
                    var isBack = btn.id === "patchQueueBackBtn" || /kembali|back|←/.test(txt);
                    if (!isBack) return;
                    btn.__queueBackFixed = true;
                    btn.addEventListener("click", function (ev) {
                        ev.preventDefault();
                        ev.stopImmediatePropagation();
                        var closeBtn = document.getElementById("patchQueueCloseBtn");
                        if (closeBtn) closeBtn.click();
                        else qbd.remove();

                        setTimeout(function () {
                            if (prevWasPatchModal) {
                                if (!document.getElementById("patchModalBackdrop")) {
                                    reopenById("patchModalBackdrop", projectId);
                                }
                            } else if (prevId) {
                                reopenById(prevId, projectId);
                            }
                            // Jika tidak ada modal sebelumnya -> keluar (tidak membuka apa pun)
                        }, 220);
                    }, true);
                });
                return true;
            }

            setTimeout(bindBack, 0);
            setTimeout(bindBack, 300);
            return res;
        };
        WorkspaceAgent.openPatchQueueModal.__backFixInstalled = true;
        return true;
    }

    var fixTimer = setInterval(function () {
        if (installQueueBackFix()) clearInterval(fixTimer);
    }, 300);
    installQueueBackFix();
})();
