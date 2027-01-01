var WorkspaceLCA = (() => {
    const pendingTimers = {};

    async function postBackend(payload) {
        if (window.WorkspaceSync && typeof WorkspaceSync.postBackend === "function") {
            return WorkspaceSync.postBackend(payload);
        }
        throw new Error("WorkspaceSync belum termuat.");
    }

    function fnv1a(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
        }
        return h.toString(16).padStart(8, "0");
    }

    function inferLanguage(path) {
        const p = String(path || "").toLowerCase();
        if (p.endsWith(".gs")) return "gs";
        if (p.endsWith(".js")) return "javascript";
        if (p.endsWith(".html") || p.endsWith(".htm")) return "html";
        if (p.endsWith(".css")) return "css";
        return "text";
    }

    function extractFunctionsFromFile(file) {
        const content = file.content || "";
        const lines = content.split(/\r?\n/);
        const lang = file.language || inferLanguage(file.path);
        const isCodeLike = lang === "javascript" || lang === "gs" || lang === "html" || lang === "typescript";
        if (!isCodeLike) return [];

        const patterns = [
            /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g,
            /\basync\s+function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g,
            /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/g,
            /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b[^(]*\(([^)]*)\)/g
        ];

        const matches = [];
        patterns.forEach(regex => {
            let m;
            while ((m = regex.exec(content)) !== null) {
                const name = m[1];
                const params = String(m[2] || "").split(",").map(s => s.trim()).filter(Boolean);
                const startIndex = m.index;
                const before = content.slice(0, startIndex);
                const startLine = before.split(/\r?\n/).length;
                matches.push({ name, params, startIndex, startLine });
            }
        });

        const seen = new Set();
        const unique = [];
        matches.sort((a, b) => a.startIndex - b.startIndex);
        matches.forEach(m => {
            if (seen.has(m.name)) return;
            seen.add(m.name);
            unique.push(m);
        });

        const result = unique.map((m, idx) => {
            const next = unique[idx + 1];
            const endLine = next ? Math.max(m.startLine, next.startLine - 1) : lines.length;
            const bodyLines = lines.slice(m.startLine - 1, endLine);
            const body = bodyLines.join("\n");
            const calls = new Set();
            const callRegex = /\b([A-Za-z_$][\w$]*)\s*\(/g;
            let cm;
            while ((cm = callRegex.exec(body)) !== null) {
                const callee = cm[1];
                if (callee !== m.name) calls.add(callee);
            }
            return {
                functionName: m.name,
                params: m.params,
                startLine: m.startLine,
                endLine,
                hash: fnv1a(body),
                calls: Array.from(calls)
            };
        });
        return result;
    }

    function inferCategory(fnName) {
        if (/(^|_)(do|on)(get|post|edit)|handler|listener|trigger|webhook/i.test(fnName)) return "Router / Trigger";
        if (/(^|_)(fetch|get|load|read|list|find|query|search)/i.test(fnName)) return "Query / Read";
        if (/(^|_)(save|set|write|update|create|insert|put|append|remove|delete)/i.test(fnName)) return "Mutation / Write";
        if (/(^|_)(render|draw|show|build|format|template|view)/i.test(fnName)) return "Render / View";
        if (/(^|_)(calc|compute|parse|decode|encode|transform|normalize|validate)/i.test(fnName)) return "Helper / Logic";
        return "Helper";
    }

    async function ensureSheets() {
        return postBackend({ action: "lcaMeta" });
    }

    async function fetchLcaIndex(projectKey) {
        const data = await postBackend({ action: "lcaGetIndex", projectKey });
        return data && Array.isArray(data.items) ? data.items : [];
    }

    async function indexProject(projectId) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const projectKey = project.projectKey || project.id;
        const files = await WorkspaceDB.getFilesByProject(projectId);
        if (!files.length) return { projectKey, synced: 0, message: "Tidak ada file." };

        const existing = await fetchLcaIndex(projectKey);
        const existingMap = {};
        existing.forEach(it => { existingMap[it.filePath + "::" + it.functionName] = it; });

        const allFnNames = new Set();
        const perFile = files.map(f => {
            const fns = extractFunctionsFromFile(f);
            fns.forEach(fn => allFnNames.add(fn.functionName));
            return { file: f, functions: fns };
        });

        const changed = [];
        for (const item of perFile) {
            const sk = item.file.sourceKey || "legacy";
            const filePath = sk + "/" + item.file.path;
            for (const fn of item.functions) {
                const key = filePath + "::" + fn.functionName;
                const prev = existingMap[key];
                if (prev && prev.hash === fn.hash) continue;
                const callsInProject = fn.calls.filter(c => allFnNames.has(c));
                changed.push({
                    filePath,
                    functionName: fn.functionName,
                    category: inferCategory(fn.functionName),
                    trigger: "",
                    input: fn.params.join(", "),
                    output: "",
                    purpose: prev && prev.purpose ? prev.purpose : "",
                    callsFunctions: callsInProject.join(", "),
                    startLine: fn.startLine,
                    endLine: fn.endLine,
                    hash: fn.hash,
                    verified: false
                });
            }
        }

        if (!changed.length) {
            return { projectKey, synced: 0, message: "Semua fungsi sudah terindeks.", total: existing.length };
        }

        const res = await postBackend({ action: "lcaSync", projectKey, changed });
        return { projectKey, synced: res.synced || 0, updates: res.updates || 0, inserts: res.inserts || 0, changedCount: changed.length };
    }

    function scheduleIndexProject(projectId, delay = 3000) {
        if (!projectId) return;
        clearTimeout(pendingTimers[projectId]);
        pendingTimers[projectId] = setTimeout(() => {
            indexProject(projectId).catch(e => console.warn("LCA auto sync gagal:", e));
        }, delay);
    }

    async function search(projectKey, query, limit = 12) {
        const data = await postBackend({ action: "lcaSearch", projectKey, query, limit });
        return (data && data.results) || [];
    }

    async function getCode(ownerType, ownerId) {
        const data = await postBackend({ action: "lcaGetCode", ownerType, ownerId });
        return data && data.content ? data.content : "";
    }

    async function buildLcaContext(projectKey, query, maxResults = 10) {
        try {
            const results = await search(projectKey, query, maxResults);
            if (!results.length) return "";
            const parts = ["## LCA — Ringkasan Fungsi (dari Spreadsheet)"];
            results.forEach(r => {
                parts.push(`- ${r.functionName} (${r.filePath}:${r.startLine || "?"}-${r.endLine || "?"})`);
                if (r.category) parts.push(`  Kategori: ${r.category}`);
                if (r.purpose) parts.push(`  Purpose: ${r.purpose}`);
                if (r.input) parts.push(`  Input: ${r.input}`);
                if (r.output) parts.push(`  Output: ${r.output}`);
                if (r.callsFunctions) parts.push(`  Memanggil: ${r.callsFunctions}`);
            });
            return parts.join("\n");
        } catch (e) {
            console.warn("buildLcaContext gagal:", e);
            return "";
        }
    }

    async function fillPurposesWithAI(projectId, maxItems = 8) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const projectKey = project.projectKey || project.id;
        const existing = await fetchLcaIndex(projectKey);
        const emptyPurpose = existing.filter(it => !it.purpose || !it.purpose.trim()).slice(0, maxItems);
        if (!emptyPurpose.length) return { updated: 0, message: "Semua fungsi sudah punya purpose." };

        const files = await WorkspaceDB.getFilesByProject(projectId);
        const fileMap = {};
        const fileMapPlain = {};
        files.forEach(f => {
            const sk = f.sourceKey || "legacy";
            fileMap[sk + "/" + f.path] = f;
            if (!fileMapPlain[f.path]) fileMapPlain[f.path] = [];
            fileMapPlain[f.path].push(f);
        });

        const promptLines = [];
        const itemsForAI = [];
        for (const item of emptyPurpose) {
            let f = fileMap[item.filePath];
            if (!f && fileMapPlain[item.filePath] && fileMapPlain[item.filePath].length === 1) {
                f = fileMapPlain[item.filePath][0];
            }
            if (!f) continue;
            const lines = (f.content || "").split(/\r?\n/);
            const snippet = lines.slice(Math.max(0, item.startLine - 1), item.endLine).join("\n").slice(0, 1200);
            itemsForAI.push(item);
            promptLines.push(`### [${itemsForAI.length - 1}] ${item.functionName} (${item.filePath}:${item.startLine}-${item.endLine})`);
            promptLines.push("```");
            promptLines.push(snippet);
            promptLines.push("```");
        }
        if (!itemsForAI.length) return { updated: 0, message: "File tidak ditemukan." };

        const systemPrompt = [
            "Kamu meringkas fungsi kode menjadi purpose 1 kalimat (bahasa Indonesia), maks 200 karakter.",
            "Balas HANYA JSON array: [{\"index\":0,\"purpose\":\"...\"}, ...]",
            "Jangan menambah teks lain, tanpa markdown fence."
        ].join(" ");

        const payload = {
            action: "chat",
            provider: selectedModel,
            fallbackProviders: AVAILABLE_MODELS.filter(m => m !== selectedModel),
            systemPrompt,
            messages: [{ role: "user", content: promptLines.join("\n") }],
            projectId: null
        };

        const data = await ChatAdvanced.requestWithFallback(payload);
        let reply = String(data.reply || "").trim();
        reply = reply.replace(/^```(json)?/i, "").replace(/```$/, "").trim();
        let parsed;
        try { parsed = JSON.parse(reply); } catch (e) {
            const s = reply.indexOf("["), e2 = reply.lastIndexOf("]");
            if (s !== -1 && e2 !== -1) parsed = JSON.parse(reply.slice(s, e2 + 1));
            else throw new Error("AI tidak mengembalikan JSON valid.");
        }
        if (!Array.isArray(parsed)) throw new Error("AI tidak mengembalikan array.");

        const changed = [];
        parsed.forEach(p => {
            const item = itemsForAI[p.index];
            if (!item || !p.purpose) return;
            changed.push({
                filePath: item.filePath,
                functionName: item.functionName,
                category: item.category || "",
                trigger: item.trigger || "",
                input: item.input || "",
                output: item.output || "",
                purpose: String(p.purpose).slice(0, 300),
                callsFunctions: item.callsFunctions || "",
                startLine: item.startLine || 0,
                endLine: item.endLine || 0,
                hash: item.hash || "",
                verified: false
            });
        });
        if (!changed.length) return { updated: 0 };
        const res = await postBackend({ action: "lcaSync", projectKey, changed });
        return { updated: res.synced || changed.length };
    }

    return {
        extractFunctionsFromFile,
        inferCategory,
        ensureSheets,
        indexProject,
        scheduleIndexProject,
        search,
        getCode,
        buildLcaContext,
        fillPurposesWithAI
    };
})();
