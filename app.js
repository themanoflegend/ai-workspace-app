const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");
const pageTitle = document.getElementById("pageTitle");
const pageContent = document.getElementById("pageContent");

const MODEL_STORAGE_KEY = "aiworkspace_selected_model";
const AVAILABLE_MODELS = ["Gemini", "DeepSeek", "Claude", "OpenRouter"];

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
}

let currentPage = "dashboard";
let currentConversationId = null;
let selectedModel = loadSelectedModel();
let chatMessages = [];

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
    return `
        <div class="chat-layout">

            <div class="chat-heading">
                <div>
                    <div class="welcome-label">AI ASSISTANT</div>
                    <h1>AI Chat</h1>
                    <p>Your conversations are saved locally.</p>
                </div>

                <button class="new-chat-btn" id="newChat">
                    + New Chat
                </button>
            </div>

            <div class="chat-toolbar">
                <label>AI MODEL</label>
                <select id="modelSelect">
                    <option>Gemini</option>
                    <option>DeepSeek</option>
                    <option>Claude</option>
                    <option>OpenRouter</option>
                </select>
                <span class="model-status">Not connected</span>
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
    } else {
        pageContent.innerHTML = placeholderTemplate(page);
    }

    sidebar.classList.remove("open");
}

async function setupChat() {
    const modelSelect = document.getElementById("modelSelect");
    const chatForm = document.getElementById("chatForm");
    const chatInput = document.getElementById("chatInput");
    const newChat = document.getElementById("newChat");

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

async function loadHistory() {
    const container = document.getElementById("historyList");

    try {
        const conversations = await WorkspaceDB.getAll();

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
            detail.textContent =
                `${conversation.model || "AI"} · ` +
                new Date(conversation.updatedAt).toLocaleString();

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

mobileMenu.addEventListener("click", () => {
    sidebar.classList.toggle("open");
});

document.addEventListener("click", event => {
    const target = event.target.closest("[data-page]");
    if (target) openPage(target.dataset.page);
});

openPage("dashboard");
