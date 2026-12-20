var WorkspaceCost = (() => {
    const SUMMARY_KEY = "usageSummary";
    const defaultSummary = () => ({ totalRequests: 0, totalPromptTokens: 0, totalCompletionTokens: 0, totalTokens: 0, byProvider: {}, updatedAt: 0 });
    const formatNum = n => Number(n || 0).toLocaleString("id-ID");

    function extractTokens(usage) {
        if (!usage || typeof usage !== "object") return { prompt: 0, completion: 0, total: 0 };
        if (typeof usage.promptTokenCount === "number" || typeof usage.totalTokenCount === "number") {
            const prompt = Number(usage.promptTokenCount || 0);
            const completion = Number(usage.candidatesTokenCount || 0);
            return { prompt, completion, total: Number(usage.totalTokenCount || (prompt + completion)) };
        }
        const prompt = Number(usage.prompt_tokens || 0);
        const completion = Number(usage.completion_tokens || 0);
        return { prompt, completion, total: Number(usage.total_tokens || (prompt + completion)) };
    }

    async function getSummary() {
        const saved = await WorkspaceDB.getSetting(SUMMARY_KEY, null).catch(() => null);
        return saved && typeof saved === "object" ? { ...defaultSummary(), ...saved } : defaultSummary();
    }

    async function recordUsage(entry) {
        const provider = entry.provider || "Gemini";
        const model = entry.model || provider;
        const tokens = extractTokens(entry.usage);
        const summary = await getSummary();
        summary.totalRequests += 1;
        summary.totalPromptTokens += tokens.prompt;
        summary.totalCompletionTokens += tokens.completion;
        summary.totalTokens += tokens.total;
        summary.updatedAt = Date.now();
        if (!summary.byProvider[provider]) summary.byProvider[provider] = { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, lastModel: model, lastUsed: 0 };
        const p = summary.byProvider[provider];
        p.requests += 1; p.promptTokens += tokens.prompt; p.completionTokens += tokens.completion; p.totalTokens += tokens.total; p.lastModel = model; p.lastUsed = Date.now();
        await WorkspaceDB.setSetting(SUMMARY_KEY, summary);
        const logDoc = {
            id: "usage-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
            type: "token-usage", title: `${provider} / ${model}`, summary: `${tokens.total} tokens`,
            meta: { provider, model, chatId: entry.chatId || null, projectId: entry.projectId || null, promptTokens: tokens.prompt, completionTokens: tokens.completion, totalTokens: tokens.total, fallbackUsed: !!entry.fallbackUsed },
            createdAt: Date.now(), updatedAt: Date.now()
        };
        try { await WorkspaceDB.saveDocument(logDoc); } catch (e) {}
        return { summary, tokens, logId: logDoc.id };
    }

    async function clearUsage() {
        await WorkspaceDB.setSetting(SUMMARY_KEY, defaultSummary());
        const docs = await WorkspaceDB.getAllDocuments().catch(() => []);
        for (const log of docs.filter(d => d.type === "token-usage")) await WorkspaceDB.removeDocument(log.id).catch(() => {});
    }

    function ensureUsageCard() {
        const grid = document.querySelector(".settings-grid");
        if (!grid) return null;
        let card = document.getElementById("usageTrackerCard");
        if (card) return card;
        card = document.createElement("section");
        card.className = "settings-card";
        card.id = "usageTrackerCard";
        grid.appendChild(card);
        return card;
    }

    async function renderUsageCard() {
        const card = ensureUsageCard();
        if (!card) return;
        const summary = await getSummary();
        const providerRows = Object.keys(summary.byProvider).map(key => {
            const p = summary.byProvider[key];
            return `<tr><td>${escapeHtml(key)}</td><td>${p.requests}</td><td>${formatNum(p.promptTokens)}</td><td>${formatNum(p.completionTokens)}</td><td>${formatNum(p.totalTokens)}</td><td>${escapeHtml(p.lastModel || "-")}</td></tr>`;
        }).join("");
        const docs = await WorkspaceDB.getAllDocuments().catch(() => []);
        const logs = docs.filter(d => d.type === "token-usage").sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 10);
        const logsHtml = logs.length ? logs.map(l => `<li>${escapeHtml(l.title)} — ${escapeHtml(l.summary)} (${formatDate(l.createdAt)})</li>`).join("") : `<li>Belum ada log usage.</li>`;
        card.innerHTML = `
            <h3>6. Token & Usage Tracker (Free Tier)</h3>
            <p class="muted-text">Menghitung pemakaian token dari respons API gratis (Gemini/OpenRouter/Groq).</p>
            <div class="detail-meta-grid">
                <div class="detail-meta-card"><span>Total Request</span><strong>${summary.totalRequests}</strong></div>
                <div class="detail-meta-card"><span>Total Token</span><strong>${formatNum(summary.totalTokens)}</strong></div>
                <div class="detail-meta-card"><span>Prompt</span><strong>${formatNum(summary.totalPromptTokens)}</strong></div>
                <div class="detail-meta-card"><span>Completion</span><strong>${formatNum(summary.totalCompletionTokens)}</strong></div>
            </div>
            <div class="table-wrap" style="margin-top:12px;">
                <table class="data-table">
                    <thead><tr><th>Provider</th><th>Req</th><th>Prompt</th><th>Completion</th><th>Total</th><th>Model Terakhir</th></tr></thead>
                    <tbody>${providerRows || `<tr><td colspan="6">Belum ada data.</td></tr>`}</tbody>
                </table>
            </div>
            <div class="project-context-box" style="margin-top:12px;">
                <h3>10 Log Terakhir</h3><ul class="status-list">${logsHtml}</ul>
            </div>
            <div class="button-row">
                <button type="button" class="secondary-btn" id="refreshUsageBtn">Refresh</button>
                <button type="button" class="danger-btn" id="resetUsageBtn">Reset Usage</button>
            </div>
        `;
        document.getElementById("refreshUsageBtn")?.addEventListener("click", () => renderUsageCard());
        document.getElementById("resetUsageBtn")?.addEventListener("click", async () => {
            if (!(await uiConfirm("Reset seluruh catatan penggunaan token?", "Reset Usage"))) return;
            await clearUsage(); await renderUsageCard(); uiToast("Catatan usage direset.", "success", 2200);
        });
    }

    async function setupUsageCard() { await renderUsageCard(); }

    function updateChatBadge(summary) {
        const el = document.querySelector(".chat-disclaimer");
        if (!el) return;
        el.textContent = `Local storage active · AI API active · Usage: ${summary.totalRequests} req / ${formatNum(summary.totalTokens)} tokens`;
    }

    return { extractTokens, getSummary, recordUsage, clearUsage, setupUsageCard, updateChatBadge };
})();
