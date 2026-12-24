var ChatAdvanced = (() => {
    let attachedFiles = [];

    function getAttachedContext() {
        if (!attachedFiles.length) return "";
        const fence = "```";
        const parts = ["## LAMPIRAN FILE DARI CHAT"];
        attachedFiles.forEach(f => {
            parts.push(`### FILE: ${f.name}`);
            parts.push(fence);
            parts.push(f.content || "");
            parts.push(fence);
        });
        return parts.join("\n");
    }

    function addAttachment(file) {
        attachedFiles.push(file);
    }

    function clearAttachments() {
        attachedFiles = [];
    }

    function getAttachments() {
        return [...attachedFiles];
    }

    async function requestWithFallback(payload) {
        const backendUrl = ((await WorkspaceDB.getSetting("backendUrl", "")) || "").trim();
        if (!backendUrl) throw new Error("Backend AI belum diatur. Buka Settings → 2. AI Providers.");
        const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();

        const primary = payload.provider || selectedModel;
        const fallbackList = (Array.isArray(payload.fallbackProviders) ? payload.fallbackProviders : [])
            .filter(p => p !== primary);

        const chain = [primary, ...fallbackList];
        const attempts = [];

        for (let i = 0; i < chain.length; i++) {
            const provider = chain[i];
            try {
                    const response = await fetch(backendUrl, {
                        method: "POST",
                        headers: { "Content-Type": "text/plain;charset=utf-8" },
                        body: JSON.stringify({ ...payload, provider, token })
                    });
                const text = await response.text();
                let data;
                try { data = JSON.parse(text); }
                catch (e) { throw new Error("Respons backend bukan JSON: " + text.slice(0, 120)); }

                if (!response.ok || !data.ok) {
                    throw new Error(data && data.error ? data.error : `Backend error (${response.status})`);
                }
                data.fallbackUsed = Boolean(data.fallbackUsed || i > 0);
                data.primaryProvider = primary;
                data.usedProvider = data.provider || provider;
                return data;
            } catch (error) {
                attempts.push(provider + ": " + error.message);
            }
        }

        throw new Error("Semua provider gagal. " + attempts.join(" | "));
    }

    function progressiveReveal(element, fullText, onComplete) {
        const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduceMotion || !element) {
            if (element) element.textContent = fullText;
            if (onComplete) onComplete();
            return;
        }

        let index = 0;
        const total = fullText.length;
        const step = Math.max(6, Math.ceil(total / 90));

        function tick() {
            index = Math.min(total, index + step);
            element.textContent = fullText.slice(0, index);
            const container = element.closest(".chat-messages");
            if (container) container.scrollTop = container.scrollHeight;
            if (index < total) {
                setTimeout(tick, 16);
            } else if (onComplete) {
                onComplete();
            }
        }
        tick();
    }

    return {
        getAttachedContext,
        addAttachment,
        clearAttachments,
        getAttachments,
        requestWithFallback,
        progressiveReveal
    };
})();
