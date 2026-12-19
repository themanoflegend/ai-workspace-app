
const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");
const pageTitle = document.getElementById("pageTitle");
const pageContent = document.getElementById("pageContent");

let currentPage = "dashboard";
let selectedModel = "Gemini";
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
                    <p>Talk, explore ideas and solve problems.</p>
                </div>

                <button class="new-chat-btn" id="newChat">
                    + New Chat
                </button>
            </div>

            <div class="chat-toolbar">
                <label for="modelSelect">AI MODEL</label>
                <select id="modelSelect">
                    <option>Gemini</option>
                    <option>DeepSeek</option>
                    <option>Claude</option>
                    <option>OpenRouter</option>
                </select>
                <span class="model-status">Not connected</span>
            </div>

            <div class="chat-messages" id="chatMessages">
                <div class="chat-empty">
                    <div class="chat-empty-icon">✦</div>
                    <h2>What can I help you with?</h2>
                    <p>Ask questions, discuss code, or analyze ideas.</p>
                </div>
            </div>

            <form class="chat-input-area" id="chatForm">
                <textarea
                    id="chatInput"
                    placeholder="Message AI Workspace..."
                    rows="1"
                    required
                ></textarea>

                <button type="submit" id="sendButton">
                    ↑
                </button>
            </form>

            <div class="chat-disclaimer">
                AI Workspace prototype · AI API not connected yet
            </div>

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

function openPage(page) {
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
        setupChat();
    } else {
        pageContent.innerHTML = placeholderTemplate(page);
    }

    sidebar.classList.remove("open");
}

function setupChat() {
    const modelSelect = document.getElementById("modelSelect");
    const chatForm = document.getElementById("chatForm");
    const chatInput = document.getElementById("chatInput");
    const newChat = document.getElementById("newChat");

    modelSelect.value = selectedModel;

    modelSelect.addEventListener("change", () => {
        selectedModel = modelSelect.value;
    });

    newChat.addEventListener("click", () => {
        chatMessages = [];
        renderMessages();
    });

    chatForm.addEventListener("submit", event => {
        event.preventDefault();

        const message = chatInput.value.trim();
        if (!message) return;

        chatMessages.push({
            role: "user",
            content: message
        });

        chatInput.value = "";
        renderMessages();
    });

    renderMessages();
}

function renderMessages() {
    const container = document.getElementById("chatMessages");
    if (!container) return;

    if (chatMessages.length === 0) {
        container.innerHTML = `
            <div class="chat-empty">
                <div class="chat-empty-icon">✦</div>
                <h2>What can I help you with?</h2>
                <p>Ask questions, discuss code, or analyze ideas.</p>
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
        role.textContent = message.role === "user" ? "You" : "AI";

        const content = document.createElement("div");
        content.className = "message-content";
        content.textContent = message.content;

        bubble.append(role, content);
        container.appendChild(bubble);
    });

    container.scrollTop = container.scrollHeight;
}

mobileMenu.addEventListener("click", () => {
    sidebar.classList.toggle("open");
});

document.addEventListener("click", event => {
    const target = event.target.closest("[data-page]");
    if (target) {
        openPage(target.dataset.page);
    }
});

openPage("dashboard");
