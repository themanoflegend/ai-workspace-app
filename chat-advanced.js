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

    if (!backendUrl || !token) {
  throw new Error("Backend belum diatur. Isi Backend URL & Access Token di Settings.");
}

    async function requestWithFallback(payload) {
        if (!navigator.onLine) {
            throw new Error("Kamu sedang offline. Periksa koneksi internet.");
        }

        const backendUrl = ((await WorkspaceDB.getSetting("backendUrl", "")) || "").trim();
        if (!backendUrl) throw new Error("Backend AI belum diatur. Buka Settings → 2. AI Providers.");
        const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();

        const primary = payload.provider || selectedModel;
        const fallbackList = (Array.isArray(payload.fallbackProviders) ? payload.fallbackProviders : [])
            .filter(p => p !== primary);

        let candidates = [];
        if (Array.isArray(payload.modelCandidates) && payload.modelCandidates.length > 0) {
            candidates = payload.modelCandidates
                .filter(c => c && c.provider)
                .map(c => ({ provider: String(c.provider), modelId: c.modelId ? String(c.modelId) : "" }));
        }
        if (!candidates.length) {
            candidates.push({ provider: primary, modelId: payload.modelId ? String(payload.modelId) : "" });
            fallbackList.forEach(p => {
                if (p && !candidates.some(c => c.provider === p)) candidates.push({ provider: String(p), modelId: "" });
            });
        }

        const primaryCandidate = candidates[0];
        const attempts = [];
        const ATTEMPT_TIMEOUT_MS = 45000;

        for (let i = 0; i < candidates.length; i++) {
            const cand = candidates[i];
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
            try {
                const bodyPayload = {
                    ...payload,
                    provider: cand.provider,
                    modelId: cand.modelId || "",
                    modelCandidates: [{ provider: cand.provider, modelId: cand.modelId || "" }],
                    token
                };

                const response = await fetch(backendUrl, {
                    method: "POST",
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    body: JSON.stringify(bodyPayload),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);

                const text = await response.text();
                let data;
                try { data = JSON.parse(text); }
                catch (e) { throw new Error("Respons backend bukan JSON: " + text.slice(0, 120)); }

                if (!response.ok || !data.ok) {
                    throw new Error(data && data.error ? data.error : `Backend error (${response.status})`);
                }

                data.fallbackUsed = Boolean(data.fallbackUsed || i > 0);
                data.primaryProvider = data.primaryProvider || primaryCandidate.provider;
                data.primaryModelId = data.primaryModelId || primaryCandidate.modelId || "";
                data.usedProvider = data.usedProvider || data.provider || cand.provider;
                data.usedModelId = data.usedModelId || data.model || cand.modelId || "";
                return data;
            } catch (error) {
                clearTimeout(timeoutId);
                const msg = error.name === "AbortError"
                    ? "Timeout (" + Math.round(ATTEMPT_TIMEOUT_MS / 1000) + "s)"
                    : error.message;
                attempts.push(cand.provider + (cand.modelId ? " [" + cand.modelId + "]" : "") + ": " + msg);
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
