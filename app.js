const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");
const pageTitle = document.getElementById("pageTitle");
const pageContent = document.getElementById("pageContent");

const MODEL_STORAGE_KEY = "aiworkspace_selected_model";
const AVAILABLE_MODELS = ["Gemini", "DeepSeek", "Claude", "OpenRouter"];

const PROJECT_STATUSES = [
    { value: "planning", label: "Planning" },
    { value: "active", label: "Active" },
    { value: "paused", label: "Paused" },
    { value: "archived", label: "Archived" }
];

let currentPage = "dashboard";
let currentConversationId = null;
let selectedModel = loadSelectedModel();
let chatMessages = [];

let activeProjectId = null;
let projectsCache = [];
let editingProjectId = null;
let projectFormOpen = false;
let projectSearchQuery = "";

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

const pageNames = {
    dashboard: "Dashboard",
    chat: "AI Chat",
    projects: "Developer Workspace",
    analyst: "Data Analyst",
    documents: "Documents",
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

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatDate(timestamp) {
    if (!timestamp) return "-";
    try {
        return new Date(timestamp).toLocaleString();
    } catch (error) {
        return "-";
    }
}

function getProjectStatusLabel(value) {
    const found = PROJECT_STATUSES.find(item => item.value === value);
    return found ? found.label : "Planning";
}

function getActiveProject() {
    if (!activeProjectId) return null;
    return projectsCache.find(project => project.id === activeProjectId) || null;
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
                <p>Manage projects, metadata and project context.</p>
                <span>Open workspace →</span>
            </div>

            <div class="module-card" data-page="analyst">
                <div class="module-icon">◈</div>
                <h3>Data Analyst</h3>
                <p>Analyze spreadsheets and data.</p>
                <span>Coming soon</span>
            </div>

            <div class="module-card" data-page="documents">
                <div class="module-icon">▤</div>
                <h3>Document Analysis</h3>
                <p>Read and analyze documents.</p>
                <span>Coming soon</span>
            </div>
        </div>
    `;
}

function chatTemplate() {
    const activeProject = getActiveProject();

    return `
        <div class="chat-layout">

            <div class="chat-heading">
                <div>
                    <div class="welcome-label">AI ASSISTANT</div>
                    <h1>AI Chat</h1>
                    <p>Your conversations are saved locally.</p>
                </div>

                <button class="new-chat-btn" id="newChat" type="button">
                    + New Chat
                </button>
            </div>

            <div class="chat-toolbar">
                <label>AI MODEL</label>
                <select id="modelSelect">
                    ${AVAILABLE_MODELS.map(model => `
                        <option ${model === selectedModel ? "selected" : ""}>${model}</option>
                    `).join("")}
                </select>

                <span class="model-status">Not connected</span>
            </div>

            <div class="chat-context-bar">
                <span>Project Context:</span>
                <strong>
                    ${activeProject
                        ? escapeHtml(activeProject.name)
                        : "Tidak ada project aktif"}
                </strong>
                <button type="button" class="link-btn" data-page="projects">
                    Atur di Projects
                </button>
            </div>

            <div class="chat-messages" id="chatMessages"></div>

            <form class="chat-input-area" id="chatForm">
                <textarea
                    id="chatInput"
                    placeholder="Message AI Workspace..."
                    rows="1"
                    required
                ></textarea>
                <button type="submit">↑</button>
            </form>

            <div class="chat-disclaimer">
                Local storage active · AI API not connected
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
    const editingProject = editingProjectId
        ? projectsCache.find(project => project.id === editingProjectId)
        : null;

    const showForm = projectFormOpen || editingProject;

    const formValues = {
        name: editingProject ? editingProject.name : "",
        description: editingProject ? editingProject.description || "" : "",
        stack: editingProject ? editingProject.stack || "" : "",
        repoUrl: editingProject ? editingProject.repoUrl || "" : "",
        status: editingProject ? editingProject.status || "planning" : "planning",
        context: editingProject ? editingProject.context || "" : ""
    };

    return `
        <div class="welcome">
            <div class="welcome-label">DEVELOPER WORKSPACE</div>
            <h1>Projects</h1>
            <p>Kelola metadata project, konteks, dan persiapan Developer Workspace.</p>
        </div>

        <div class="module-toolbar">
            <div class="module-toolbar-left">
                <input
                    type="text"
                    id="projectSearch"
                    class="text-input"
                    placeholder="Cari project..."
                    value="${escapeHtml(projectSearchQuery)}"
                >
            </div>

            <div class="module-toolbar-right">
                <button type="button" class="new-chat-btn" id="openProjectForm">
                    + New Project
                </button>
            </div>
        </div>

        ${showForm ? `
            <form class="panel-form" id="projectForm">
                <h3>${editingProject ? "Edit Project" : "Buat Project Baru"}</h3>

                <div class="form-grid">
                    <div class="form-field">
                        <label for="projectName">Nama Project *</label>
                        <input
                            type="text"
                            id="projectName"
                            class="text-input"
                            required
                            value="${escapeHtml(formValues.name)}"
                        >
                    </div>

                    <div class="form-field">
                        <label for="projectStatus">Status</label>
                        <select id="projectStatus" class="text-input">
                            ${PROJECT_STATUSES.map(item => `
                                <option value="${item.value}" ${item.value === formValues.status ? "selected" : ""}>
                                    ${item.label}
                                </option>
                            `).join("")}
                        </select>
                    </div>

                    <div class="form-field full">
                        <label for="projectDescription">Deskripsi</label>
                        <input
                            type="text"
                            id="projectDescription"
                            class="text-input"
                            placeholder="Ringkasan singkat project..."
                            value="${escapeHtml(formValues.description)}"
                        >
                    </div>

                    <div class="form-field">
                        <label for="projectStack">Bahasa / Stack</label>
                        <input
                            type="text"
                            id="projectStack"
                            class="text-input"
                            placeholder="Contoh: HTML, JS, Apps Script"
                            value="${escapeHtml(formValues.stack)}"
                        >
                    </div>

                    <div class="form-field">
                        <label for="projectRepo">Repository URL</label>
                        <input
                            type="text"
                            id="projectRepo"
                            class="text-input"
                            placeholder="https://github.com/..."
                            value="${escapeHtml(formValues.repoUrl)}"
                        >
                    </div>

                    <div class="form-field full">
                        <label for="projectContext">Project Context / Catatan</label>
                        <textarea
                            id="projectContext"
                            class="text-input textarea"
                            rows="4"
                            placeholder="Tujuan project, aturan penting, keputusan arsitektur, catatan debugging..."
                        >${escapeHtml(formValues.context)}</textarea>
                    </div>
                </div>

                <div class="form-actions">
                    <button type="submit" class="primary-btn">
                        ${editingProject ? "Simpan Perubahan" : "Simpan Project"}
                    </button>
                    <button type="button" class="secondary-btn" id="cancelProjectForm">
                        Batal
                    </button>
                </div>
            </form>
        ` : ""}

        <div id="projectsList" class="projects-list">
            Memuat project...
        </div>

        <div class="info-banner">
            Fase ini menyimpan metadata dan Project Context lokal.
            File manager, code editor, indexing, dan sync cloud belum diaktifkan.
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
                        <span class="badge muted">Not connected</span>
                    </li>
                    <li>
                        <span>OpenRouter Free Models</span>
                        <span class="badge muted">Not connected</span>
                    </li>
                    <li>
                        <span>DeepSeek API (Opsional Paid)</span>
                        <span class="badge muted">Not connected</span>
                    </li>
                    <li>
                        <span>Claude API (Opsional Paid)</span>
                        <span class="badge muted">Not connected</span>
                    </li>
                    <li>
                        <span>Ollama / Local AI</span>
                        <span class="badge muted">Belum dikonfigurasi</span>
                    </li>
                </ul>

                <div class="form-field">
                    <label for="settingsBackendUrl">Backend Endpoint (rencana Apps Script)</label>
                    <input
                        type="text"
                        id="settingsBackendUrl"
                        class="text-input"
                        placeholder="https://script.google.com/macros/s/..."
                    >
                    <small>Hanya URL, jangan pernah menaruh API Key di sini.</small>
                </div>

                <button type="button" class="primary-btn" id="saveBackendSetting">
                    Simpan Endpoint
                </button>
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
                            Hapus Semua Project
                        </button>
                    </div>
                </div>
            </section>

            <section class="settings-card">
                <h3>4. Status Fase 1</h3>
                <ul class="status-list">
                    <li>Aktif: Dashboard, AI Chat lokal, History, Projects metadata, Settings, Backup JSON lokal.</li>
                    <li>Belum: API AI, AI Router, File Manager, Code Editor, Indexing, Cloud Sync, PWA, MCP.</li>
                </ul>
            </section>
        </div>
    `;
}

// =========================
// NAVIGATION
// =========================

async function openPage(page) {
    if (!pageNames[page]) return;

    currentPage = page;
    pageTitle.textContent = pageNames[page];

    document.querySelectorAll(".menu-item").forEach(item => {
        item.classList.toggle(
            "active",
            item.dataset.page === page
        );
    });

    if (page === "dashboard") {
        pageContent.innerHTML = dashboardTemplate();
    } else if (page === "chat") {
        pageContent.innerHTML = chatTemplate();
        await setupChat();
    } else if (page === "history") {
        pageContent.innerHTML = historyTemplate();
        await loadHistory();
    } else if (page === "projects") {
        pageContent.innerHTML = projectsTemplate();
        await setupProjects();
    } else if (page === "settings") {
        pageContent.innerHTML = settingsTemplate();
        await setupSettings();
    } else {
        pageContent.innerHTML = placeholderTemplate(page);
    }

    sidebar.classList.remove("open");
}

// =========================
// AI CHAT
// =========================

async function setupChat() {
    const modelSelect = document.getElementById("modelSelect");
    const chatForm = document.getElementById("chatForm");
    const chatInput = document.getElementById("chatInput");
    const newChat = document.getElementById("newChat");

    if (!modelSelect || !chatForm || !chatInput || !newChat) return;

    modelSelect.value = selectedModel;

    modelSelect.addEventListener("change", () => {
        selectedModel = modelSelect.value;
        saveSelectedModel(selectedModel);
    });

    newChat.addEventListener("click", () => {
        startNewChat();
    });

    chatForm.addEventListener("submit", async event => {
        event.preventDefault();

        const message = chatInput.value.trim();
        if (!message) return;

        if (!currentConversationId) {
            currentConversationId = createId();
        }

        chatMessages.push({
            role: "user",
            content: message,
            time: Date.now()
        });

        chatInput.value = "";

        renderMessages();
        await saveCurrentChat();
    });

    renderMessages();
}

function startNewChat() {
    currentConversationId = null;
    chatMessages = [];
    renderMessages();
}

async function saveCurrentChat() {
    if (!currentConversationId || chatMessages.length === 0) return;

    const conversation = {
        id: currentConversationId,
        title: chatMessages[0].content.slice(0, 60),
        model: selectedModel,
        projectId: activeProjectId || null,
        messages: chatMessages,
        updatedAt: Date.now()
    };

    try {
        await WorkspaceDB.save(conversation);
    } catch (error) {
        console.error("Failed to save chat:", error);
        alert("Percakapan gagal disimpan. Periksa penyimpanan browser.");
    }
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
        return;
    }

    container.innerHTML = "";

    chatMessages.forEach(message => {
        const bubble = document.createElement("div");
        bubble.className = `message-bubble ${message.role}`;

        const role = document.createElement("div");
        role.className = "message-role";
        role.textContent =
            message.role === "user" ? "You" : "AI";

        const content = document.createElement("div");
        content.className = "message-content";
        content.textContent = message.content;

        bubble.append(role, content);
        container.appendChild(bubble);
    });

    container.scrollTop = container.scrollHeight;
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

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete";
            deleteButton.className = "delete-chat";
            deleteButton.addEventListener("click", async () => {
                if (!confirm("Hapus percakapan ini?")) return;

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

            actions.append(openButton, deleteButton);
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
        chatMessages = conversation.messages || [];
        selectedModel = conversation.model || "Gemini";
        saveSelectedModel(selectedModel);

        await openPage("chat");
    } catch (error) {
        console.error("Failed to open chat:", error);
        alert("Percakapan gagal dibuka.");
    }
}

// =========================
// PROJECTS
// =========================

async function loadProjects() {
    try {
        projectsCache = await WorkspaceDB.getAllProjects();
    } catch (error) {
        console.error("Failed to load projects:", error);
        projectsCache = [];
    }
}

async function setupProjects() {
    await loadProjects();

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

            const project = {
                id: existing ? existing.id : createProjectId(),
                name,
                description: document.getElementById("projectDescription").value.trim(),
                stack: document.getElementById("projectStack").value.trim(),
                repoUrl: document.getElementById("projectRepo").value.trim(),
                status: document.getElementById("projectStatus").value,
                context: document.getElementById("projectContext").value.trim(),
                createdAt: existing ? existing.createdAt : Date.now(),
                updatedAt: Date.now()
            };

            try {
                await WorkspaceDB.saveProject(project);
                editingProjectId = null;
                projectFormOpen = false;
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

    renderProjectsList();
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
                    ? "Buat project pertama untuk mulai menyimpan Project Context."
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

        const activateBtn = document.createElement("button");
        activateBtn.type = "button";
        activateBtn.className = isActive ? "secondary-btn" : "primary-btn";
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
            if (!confirm(`Hapus project "${project.name}"?`)) return;

            try {
                await WorkspaceDB.removeProject(project.id);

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

        actions.append(activateBtn, editBtn, deleteBtn);
        card.appendChild(actions);
        container.appendChild(card);
    });
}

// =========================
// SETTINGS
// =========================

async function setupSettings() {
    const defaultModelSelect = document.getElementById("settingsDefaultModel");
    const compactModeCheckbox = document.getElementById("settingsCompactMode");
    const backendInput = document.getElementById("settingsBackendUrl");
    const storageSummary = document.getElementById("storageSummary");

    const saveGeneralBtn = document.getElementById("saveGeneralSettings");
    const saveBackendBtn = document.getElementById("saveBackendSetting");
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

        if (backendInput) {
            backendInput.value = settings.backendUrl || "";
        }

        const [conversations, projects] = await Promise.all([
            WorkspaceDB.getAll().catch(() => []),
            WorkspaceDB.getAllProjects().catch(() => [])
        ]);

        if (storageSummary) {
            storageSummary.textContent =
                `Tersimpan lokal: ${conversations.length} percakapan, ` +
                `${projects.length} project.`;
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

            if (url && !/^https?:\/\//i.test(url)) {
                alert("URL backend harus diawali http:// atau https://");
                return;
            }

            try {
                await WorkspaceDB.setSetting("backendUrl", url);
                alert("Backend endpoint disimpan.");
            } catch (error) {
                console.error("Failed to save backend URL:", error);
                alert("Gagal menyimpan backend endpoint.");
            }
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

                if (!confirm("Import backup? Data dengan ID yang sama akan ditimpa.")) {
                    importInput.value = "";
                    return;
                }

                const summary = await WorkspaceDB.importBackup(data);
                alert(
                    `Import selesai: ${summary.conversations} chat, ` +
                    `${summary.projects} project, ${summary.settings} setting.`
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
            if (!confirm("Hapus SEMUA percakapan lokal? Tindakan ini tidak bisa dibatalkan.")) {
                return;
            }

            if (!confirm("Konfirmasi kedua: lanjutkan hapus semua chat?")) return;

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
            if (!confirm("Hapus SEMUA project lokal? Tindakan ini tidak bisa dibatalkan.")) {
                return;
            }

            if (!confirm("Konfirmasi kedua: lanjutkan hapus semua project?")) return;

            try {
                const projects = await WorkspaceDB.getAllProjects();
                await Promise.all(
                    projects.map(project => WorkspaceDB.removeProject(project.id))
                );

                activeProjectId = null;
                await WorkspaceDB.setSetting("activeProjectId", null);
                await openPage("settings");
            } catch (error) {
                console.error("Failed to clear projects:", error);
                alert("Gagal menghapus project.");
            }
        });
    }
}

// =========================
// BOOTSTRAP
// =========================

async function initApp() {
    try {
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
    } catch (error) {
        console.warn("Failed to load initial settings:", error);
    }

    mobileMenu.addEventListener("click", () => {
        sidebar.classList.toggle("open");
    });

    document.addEventListener("click", event => {
        const target = event.target.closest("[data-page]");
        if (target) openPage(target.dataset.page);
    });

    await openPage("dashboard");
}

initApp();
