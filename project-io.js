var WorkspaceProjectIO = (() => {
    const crcTable = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; } return t; })();
    const crc32 = bytes => { let crc = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; };
    const encoder = new TextEncoder();
    const decoder = new TextDecoder("utf-8");
    const strToBytes = str => encoder.encode(String(str ?? ""));

    function downloadBytes(bytes, filename, mime = "application/octet-stream") {
        const blob = new Blob([bytes], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
    }

    function buildZipBytes(files) {
        const entries = (files || []).map(f => {
            const nameBytes = strToBytes(String(f.path || f.name || "file.txt").replace(/\\/g, "/").replace(/^\/+/, ""));
            const dataBytes = strToBytes(f.content || "");
            return { nameBytes, dataBytes, crc: crc32(dataBytes), offset: 0 };
        });
        let offset = 0;
        entries.forEach(e => { e.offset = offset; offset += 30 + e.nameBytes.length + e.dataBytes.length; });
        const cdStart = offset;
        entries.forEach(e => { offset += 46 + e.nameBytes.length; });
        const cdSize = offset - cdStart;
        const out = new Uint8Array(offset + 22);
        const dv = new DataView(out.buffer);
        entries.forEach(e => {
            const o = e.offset;
            dv.setUint32(o, 0x04034b50, true); dv.setUint16(o + 4, 20, true); dv.setUint16(o + 6, 0x0800, true); dv.setUint16(o + 8, 0, true);
            dv.setUint16(o + 10, 0, true); dv.setUint16(o + 12, 0x21, true); dv.setUint32(o + 14, e.crc, true);
            dv.setUint32(o + 18, e.dataBytes.length, true); dv.setUint32(o + 22, e.dataBytes.length, true);
            dv.setUint16(o + 26, e.nameBytes.length, true); dv.setUint16(o + 28, 0, true);
            out.set(e.nameBytes, o + 30); out.set(e.dataBytes, o + 30 + e.nameBytes.length);
        });
        let cdOffset = cdStart;
        entries.forEach(e => {
            const o = cdOffset;
            dv.setUint32(o, 0x02014b50, true); dv.setUint16(o + 4, 20, true); dv.setUint16(o + 6, 20, true); dv.setUint16(o + 8, 0x0800, true);
            dv.setUint16(o + 10, 0, true); dv.setUint16(o + 12, 0, true); dv.setUint16(o + 14, 0x21, true);
            dv.setUint32(o + 16, e.crc, true); dv.setUint32(o + 20, e.dataBytes.length, true); dv.setUint32(o + 24, e.dataBytes.length, true);
            dv.setUint16(o + 28, e.nameBytes.length, true); dv.setUint16(o + 30, 0, true); dv.setUint16(o + 32, 0, true);
            dv.setUint16(o + 34, 0, true); dv.setUint16(o + 36, 0, true); dv.setUint32(o + 38, 0, true); dv.setUint32(o + 42, e.offset, true);
            out.set(e.nameBytes, o + 46); cdOffset += 46 + e.nameBytes.length;
        });
        const eocd = offset;
        dv.setUint32(eocd, 0x06054b50, true); dv.setUint16(eocd + 4, 0, true); dv.setUint16(eocd + 6, 0, true);
        dv.setUint16(eocd + 8, entries.length, true); dv.setUint16(eocd + 10, entries.length, true);
        dv.setUint32(eocd + 12, cdSize, true); dv.setUint32(eocd + 16, cdStart, true); dv.setUint16(eocd + 20, 0, true);
        return out;
    }

    function parseStoreZip(bytes) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const files = [];
        let offset = 0;
        while (offset + 30 <= bytes.length) {
            if (dv.getUint32(offset, true) !== 0x04034b50) break;
            const method = dv.getUint16(offset + 8, true);
            if (method !== 0) throw new Error("COMPRESSED_ZIP");
            const compSize = dv.getUint32(offset + 18, true);
            const nameLen = dv.getUint16(offset + 26, true);
            const extraLen = dv.getUint16(offset + 28, true);
            const nameBytes = bytes.slice(offset + 30, offset + 30 + nameLen);
            const dataStart = offset + 30 + nameLen + extraLen;
            files.push({ path: decoder.decode(nameBytes), content: decoder.decode(bytes.slice(dataStart, dataStart + compSize)) });
            offset = dataStart + compSize;
        }
        return files;
    }

    async function loadScriptOnce(src) {
        return new Promise((resolve, reject) => {
            if (document.querySelector(`script[src="${src}"]`)) return resolve(true);
            const s = document.createElement("script"); s.src = src; s.onload = () => resolve(true); s.onerror = () => reject(new Error("Gagal memuat " + src)); document.head.appendChild(s);
        });
    }

    async function parseZipBuffer(arrayBuffer) {
        const bytes = new Uint8Array(arrayBuffer);
        try { return parseStoreZip(bytes); }
        catch (error) {
            if (error.message !== "COMPRESSED_ZIP") throw error;
            await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");
            if (!window.JSZip) throw new Error("ZIP terkompresi butuh internet sekali untuk memuat JSZip.");
            const zip = await window.JSZip.loadAsync(arrayBuffer);
            const files = [];
            for (const name of Object.keys(zip.files)) {
                const entry = zip.files[name];
                if (!entry.dir) files.push({ path: name, content: await entry.async("string") });
            }
            return files;
        }
    }

    async function exportProjectJson(projectId) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const files = await WorkspaceDB.getFilesByProject(projectId);
        const bundle = { app: "AI Workspace Project Export", version: 1, exportedAt: new Date().toISOString(), project,
        files: files.map(f => ({
                path: f.path, language: f.language || "", content: f.content || "",
                source: f.source || "", role: f.role || "", registryKey: f.registryKey || "",
                createdAt: f.createdAt, updatedAt: f.updatedAt
            })) };
        const safe = (project.name || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
        const stampJ = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
        downloadBytes(strToBytes(JSON.stringify(bundle, null, 2)), `${safe}-project-${stampJ}.json`, "application/json");
        return bundle;
    }

    async function exportProjectZip(projectId) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const files = await WorkspaceDB.getFilesByProject(projectId);
        const zipFiles = files.map(f => ({ path: f.path, content: f.content || "" }));
        zipFiles.push({ path: "project-context.md", content: `# ${project.name}\n\nStatus: ${project.status}\nStack: ${project.stack || "-"}\nRepo: ${project.repoUrl || "-"}\n\n${project.context || ""}\n` });
        const bytes = buildZipBytes(zipFiles);
        const bytes = buildZipBytes(zipFiles);
        const safe = (project.name || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
        const stampZ = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
        downloadBytes(bytes, `${safe}-files-${stampZ}.zip`, "application/zip");
        return { fileCount: zipFiles.length };
    }

    function inferRoleForIo(source, path) {
        if (source === "appscript") return "backend";
        if (source === "github") return "frontend";
        const p = String(path || "").toLowerCase();
        if (p.startsWith("frontend/")) return "frontend";
        if (p.startsWith("backend/")) return "backend";
        return "manual";
    }

    async function importFilesToProject(projectId, files, source = "manual", role = "", registryKey = "") {
        let addedNew = 0, updatedCount = 0;
        const existing = await WorkspaceDB.getFilesByProject(projectId).catch(() => []);
        const byKey = {};
        existing.forEach(f => {
            const src = f.source || inferRoleForIo("", f.path) ? (f.source || "") : "";
            const p = String(f.path || "").toLowerCase();
            const k = p + "::" + src;
            if (!byKey[k]) byKey[k] = [];
            byKey[k].push(f);
        });
        const used = new Set();
        for (const f of files) {
            if (!f || !f.path) continue;
            const path = String(f.path).replace(/\\/g, "/").replace(/^\/+/, "");
            if (!path || (source !== "github" && path.startsWith("project-context.md"))) continue;
            const src = f.source || source;
            const finalRole = f.role || role || inferRoleForIo(src, path);
            const language = f.language || (/\.js$/i.test(path) ? "javascript" : /\.gs$/i.test(path) ? "gs" : /\.html?$/i.test(path) ? "html" : /\.css$/i.test(path) ? "css" : /\.json$/i.test(path) ? "json" : /\.svg$/i.test(path) ? "svg" : /\.md$/i.test(path) ? "markdown" : "text");
            const k = path.toLowerCase() + "::" + src;
            const list = byKey[k] || [];
            const list = byKey[k] || [];
            const match = list.find(m => !used.has(m.id));
            if (match) {
                used.add(match.id);
                const newContent = f.content || "";
                if ((match.content || "") !== newContent) {
                    try {
                        await WorkspaceDB.saveVersion({
                            id: "ver-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                            fileId: match.id,
                            projectId: projectId,
                            path: match.path,
                            content: match.content || "",
                            reason: "Before import/pull (" + (source || "import") + ")",
                            model: "import",
                            createdAt: Date.now()
                        });
                    } catch (e) {}
                }
                match.language = language;
                match.content = newContent;
                match.role = finalRole;
                if (!match.registryKey) match.registryKey = f.registryKey || registryKey || "";
                match.updatedAt = Date.now();
                await WorkspaceDB.saveFile(match);
                updatedCount++;
            } else {
                const nf = {
                    id: "file-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    projectId, path, language,
                    content: f.content || "",
                    source: src, role: finalRole,
                    registryKey: f.registryKey || registryKey || "",
                    createdAt: Date.now(), updatedAt: Date.now()
                };
                await WorkspaceDB.saveFile(nf);
                if (!byKey[k]) byKey[k] = [];
                byKey[k].push(nf);
                used.add(nf.id);
                addedNew++;
            }
        }
        if (window.WorkspaceIndexer) await WorkspaceIndexer.indexProject(projectId).catch(() => {});
        return addedNew + updatedCount;
    }

    async function importProjectBundle(bundle, targetProjectId = null, source = "manual", role = "", registryKey = "") {
        if (!bundle || !bundle.project) throw new Error("Bundle project tidak valid.");
        const now = Date.now();
        let project = targetProjectId ? await WorkspaceDB.getProject(targetProjectId) : null;
        if (!project && typeof findExistingProjectMatch === "function") {
            const allProjects = await WorkspaceDB.getAllProjects().catch(() => []);
            const rk = bundle.project.registryKey || "";
            const match = findExistingProjectMatch({
                name: bundle.project.name || "",
                repoUrl: bundle.project.repoUrl || "",
                scriptId: bundle.project.scriptId || "",
                registryKey: rk
            }, null, allProjects);
            const linkedMatch = !match && rk
                ? allProjects.find(p => Array.isArray(p.linkedRegistryKeys) && p.linkedRegistryKeys.includes(rk))
                : null;
            const finalMatch = match || linkedMatch;
            if (finalMatch) {
                const doUse = await uiConfirm(
                    `Project "${finalMatch.name}" sudah ada dengan nama/repo/scriptId/registry yang sama.\n\nOK = lampirkan file ini ke project tersebut.\nBatal = buat project baru (duplikat).`,
                    "Project Sudah Ada"
                );
                if (doUse) project = finalMatch;
            }
        }
        const projId = project ? project.id : (bundle.project.id || ("proj-" + now + "-" + Math.random().toString(36).slice(2, 6)));
        if (!project) {
            await WorkspaceDB.saveProject({
                id: projId, projectKey: bundle.project.projectKey || "",
                name: bundle.project.name || "Imported Project",
                description: bundle.project.description || "", stack: bundle.project.stack || "",
                repoUrl: bundle.project.repoUrl || "", status: bundle.project.status || "planning",
                context: bundle.project.context || "", createdAt: now, updatedAt: now
            });
        } else {
            const incomingPaths = new Set((bundle.files || []).map(x => String(x.path || "").toLowerCase()));
            const old = await WorkspaceDB.getFilesByProject(projId);
            for (const f of old) {
                const src = f.source || (project.scriptId && !project.repoUrl ? "appscript" : project.repoUrl && !project.scriptId ? "github" : "manual");
                const fRole = f.role || inferRoleForIo(src, f.path);
                const sameKey = registryKey && f.registryKey === registryKey;
                const sameSourceRole = src === source && (!role || role === "fullstack" || fRole === role);
                const inBundle = incomingPaths.has(String(f.path || "").toLowerCase()) && src === source;
                // File yang ada di bundle akan di-update in-place (jangan dihapus).
                // File tidak di bundle tapi dari source yang sama → hapus (bundle otoritatif untuk source itu).
                if (!inBundle && (sameKey || sameSourceRole)) await WorkspaceDB.removeFile(f.id).catch(() => {});
            }
        }
        const added = await importFilesToProject(projId, bundle.files || [], source, role, registryKey);
        return { projectId: projId, added };
    }

    function attachProjectsToolbar() {
        const toolbar = document.querySelector(".module-toolbar-right");
        if (!toolbar || document.getElementById("ioProjectsImportZipBtn")) return;
        const zipBtn = document.createElement("button");
        zipBtn.type = "button"; zipBtn.className = "secondary-btn"; zipBtn.id = "ioProjectsImportZipBtn"; zipBtn.textContent = "Import ZIP/JSON";
        const fileInput = document.createElement("input");
        fileInput.type = "file"; fileInput.id = "ioProjectsImportFile"; fileInput.accept = ".zip,.json,application/zip,application/json"; fileInput.hidden = true;
        toolbar.append(zipBtn, fileInput);
        zipBtn.addEventListener("click", () => fileInput.click());
        fileInput.addEventListener("change", async () => {
            const file = fileInput.files && fileInput.files[0];
            if (!file) return;
            try {
                if (file.name.toLowerCase().endsWith(".json")) {
                    const res = await importProjectBundle(JSON.parse(await file.text()), null);
                    uiToast(`Import JSON selesai: ${res.added} file.`, "success", 2600);
                } else {
                    const files = await parseZipBuffer(await file.arrayBuffer());
                    const res = await importProjectBundle({ project: { name: file.name.replace(/\.zip$/i, ""), description: "Imported from ZIP", status: "active" }, files }, null);
                    uiToast(`Import ZIP selesai: ${res.added} file.`, "success", 2600);
                }
                fileInput.value = ""; await openPage("projects");
            } catch (error) { uiToast("Import gagal: " + error.message, "error", 3600); }
        });
    }

    function attachDetailToolbar(project) {
        const toolbar = document.querySelector(".module-toolbar-right");
        if (!toolbar || document.getElementById("ioDetailExportZipBtn")) return;
        const expJson = document.createElement("button"); expJson.type = "button"; expJson.className = "secondary-btn"; expJson.id = "ioDetailExportJsonBtn"; expJson.textContent = "Export JSON";
        const expZip = document.createElement("button"); expZip.type = "button"; expZip.className = "secondary-btn"; expZip.id = "ioDetailExportZipBtn"; expZip.textContent = "Export ZIP";
        toolbar.prepend(expJson, expZip);
        expJson.addEventListener("click", async () => { try { await exportProjectJson(project.id); uiToast("Export JSON diunduh.", "success", 2200); } catch (e) { uiToast(e.message, "error", 3000); } });
        expZip.addEventListener("click", async () => { try { const res = await exportProjectZip(project.id); uiToast(`Export ZIP diunduh (${res.fileCount} file).`, "success", 2400); } catch (e) { uiToast(e.message, "error", 3000); } });
    }

    return { buildZipBytes, parseStoreZip, parseZipBuffer, exportProjectJson, exportProjectZip, importProjectBundle, attachProjectsToolbar, attachDetailToolbar };
})();
