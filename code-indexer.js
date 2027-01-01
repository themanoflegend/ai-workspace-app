var WorkspaceIndexer = (() => {
    function detectLanguage(path) {
        const lower = String(path || "").toLowerCase();
        if (lower.endsWith(".js") || lower.endsWith(".gs")) return "javascript";
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
        if (lower.endsWith(".css")) return "css";
        if (lower.endsWith(".json")) return "json";
        if (lower.endsWith(".md")) return "markdown";
        if (lower.endsWith(".py")) return "python";
        return "text";
    }

    function extractSymbolsFromFile(file) {
        const content = file.content || "";
        const lines = content.split(/\r?\n/);
        const functions = [];
        const globals = [];
        const calls = new Set();

        const funcRegexes = [
            /\b(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g,
            /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/g,
            /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\s*\(([^)]*)\)/g
        ];

        funcRegexes.forEach(regex => {
            let match;
            while ((match = regex.exec(content)) !== null) {
                const name = match[1];
                const params = String(match[2] || "")
                    .split(",")
                    .map(p => p.trim())
                    .filter(Boolean);
                const before = content.slice(0, match.index);
                const line = before.split(/\r?\n/).length;
                functions.push({
                    name,
                    params,
                    line,
                    path: file.path,
                    virtualPath: (file.sourceKey || "legacy") + "/" + file.path,
                    fileId: file.id
                });
            }
        });

        lines.forEach((line, idx) => {
            const globalMatch = line.match(/^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/);
            if (globalMatch) {
                globals.push({ name: globalMatch[1], line: idx + 1, path: file.path });
            }
        });

        const callRegex = /\b([A-Za-z_$][\w$]*)\s*\(/g;
        let callMatch;
        while ((callMatch = callRegex.exec(content)) !== null) {
            calls.add(callMatch[1]);
        }

        return {
            fileId: file.id,
            path: file.path,
            virtualPath: (file.sourceKey || "legacy") + "/" + file.path,
            sourceKey: file.sourceKey || "legacy",
            language: file.language || detectLanguage(file.path),
            lineCount: lines.length,
            functions,
            globals,
            calls: Array.from(calls)
        };
    }

    async function indexProject(projectId) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");

        const files = await WorkspaceDB.getFilesByProject(projectId);
        const indexedFiles = files.map(extractSymbolsFromFile);

        const functionNames = new Set();
        indexedFiles.forEach(f => f.functions.forEach(fn => functionNames.add(fn.name)));

        const callGraph = {};
        indexedFiles.forEach(f => {
            const fKeyBase = f.virtualPath || f.path || "";
            f.functions.forEach(fn => {
                const fnKey = fKeyBase + "::" + fn.name;
                callGraph[fnKey] = f.calls.filter(c => functionNames.has(c) && c !== fn.name);
            });
        });

        const index = {
            projectId,
            projectName: project.name,
            updatedAt: Date.now(),
            fileCount: indexedFiles.length,
            functionCount: indexedFiles.reduce((sum, f) => sum + f.functions.length, 0),
            files: indexedFiles,
            callGraph
        };

        await WorkspaceDB.saveIndex(index);
        return index;
    }

    async function smartRetrieve(projectId, query, maxChars = 7000) {
        const index = await WorkspaceDB.getIndex(projectId);
        const files = await WorkspaceDB.getFilesByProject(projectId);
        if (!files.length) return { snippets: [], text: "", matchedFiles: [] };

        const tokens = String(query || "")
            .toLowerCase()
            .match(/[a-z0-9_]{3,}/g) || [];
        const tokenSet = new Set(tokens);

        const fileById = {};
        files.forEach(f => { fileById[f.id] = f; });

        const scored = files.map(file => {
            let score = 0;
            const lowerPath = String(file.path || "").toLowerCase();
            const lowerContent = String(file.content || "").toLowerCase();

            tokenSet.forEach(tok => {
                if (lowerPath.includes(tok)) score += 4;
                if (lowerContent.includes(tok)) score += 2;
            });

            if (index) {
                const idxFile = (index.files || []).find(f => f.fileId === file.id);
                if (idxFile) {
                    idxFile.functions.forEach(fn => {
                        if (tokenSet.has(fn.name.toLowerCase())) score += 8;
                    });
                }
            }
            return { file, score };
        }).sort((a, b) => b.score - a.score);

        const snippets = [];
        let totalChars = 0;
        const matchedFiles = [];

        for (const item of scored) {
            if (snippets.length > 0 && item.score === 0) continue;
            const content = item.file.content || "";
            const sk = item.file.sourceKey || "";
            if (totalChars + content.length > maxChars && snippets.length > 0) {
                const remaining = maxChars - totalChars;
                if (remaining > 400) {
                    snippets.push({
                        path: item.file.path,
                        sourceKey: sk,
                        content: content.slice(0, remaining) + "\n... (terpotong)"
                    });
                    matchedFiles.push(item.file.path);
                }
                break;
            }
            snippets.push({ path: item.file.path, sourceKey: sk, content });
            matchedFiles.push(item.file.path);
            totalChars += content.length;
            if (totalChars >= maxChars) break;
        }

        const fence = "```";
        const textParts = ["## SMART RETRIEVAL FILE RELEVAN"];
        snippets.forEach(s => {
            const srcTag = s.sourceKey ? (" [" + s.sourceKey + "]") : "";
            textParts.push(`### FILE${srcTag}: ${s.path}`);
            textParts.push(fence);
            textParts.push(s.content);
            textParts.push(fence);
        });

        return { snippets, text: textParts.join("\n"), matchedFiles };
    }

    return { indexProject, smartRetrieve, detectLanguage };
})();
