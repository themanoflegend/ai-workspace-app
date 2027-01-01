var WorkspaceProjectIO = (() => {
    const crcTable = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; } return t; })();
    const crc32 = bytes => { let crc = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; };
    const encoder = new TextEncoder();
    const decoder = new TextDecoder("utf-8");
    const strToBytes = str => encoder.encode(String(str ?? ""));

    function _localStamp(date = new Date()) {
        const p = n => String(n).padStart(2, "0");
        return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
    }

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

    function _roleForExportFile(f) {
        if (f && f.role && (f.role === "frontend" || f.role === "backend")) return f.role;
        const r = inferRoleForIo(f && f.source, f && f.path);
        return (r === "frontend" || r === "backend") ? r : "manual";
    }

    function _stripRolePrefixExport(path) {
        let s = String(path || "").replace(/\\/g, "/").replace(/^\/+/, "");
        if (/^frontend\//i.test(s)) s = s.slice(9);
        else if (/^backend\//i.test(s)) s = s.slice(8);
        else if (/^manual\//i.test(s)) s = s.slice(7);
        return s;
    }

    function _splitLinesForExport(content, parts) {
        const lines = String(content || "").split(/\r?\n/);
        const total = lines.length;
        if (!total) return [""];
        const n = Math.max(1, Math.min(parts, total));
        const size = Math.ceil(total / n);
        const chunks = [];
        for (let i = 0; i < total; i += size) chunks.push(lines.slice(i, i + size).join("\n"));
        return chunks;
    }

    function _partPathForExport(path, idx) {
        const s = String(path || "file.txt").replace(/\\/g, "/");
        const slash = s.lastIndexOf("/");
        const dir = slash !== -1 ? s.slice(0, slash + 1) : "";
        const base = slash !== -1 ? s.slice(slash + 1) : s;
        const dot = base.lastIndexOf(".");
        const name = dot > 0 ? base.slice(0, dot) : base;
        const ext = dot > 0 ? base.slice(dot) : "";
        return dir + name + "-part" + idx + ext;
    }

    function _sourceSlug(sourceKey) {
        const sk = String(sourceKey || "manual").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
        return sk || "manual";
    }

    function _buildExportFiles(files, opts) {
        const maxLines = Math.max(1, (opts && opts.maxLinesPerPart) || 2500);
        const partsByFile = (opts && opts.partsByFile) || {};
        const roleFolders = !!(opts && opts.roleFolders);
        const sourceFolders = !!(opts && opts.sourceFolders);
        const out = [];
        (files || []).forEach(f => {
            const role = _roleForExportFile(f);
            let path = String(f.path || "file.txt").replace(/\\/g, "/").replace(/^\/+/, "");
            if (roleFolders) path = _stripRolePrefixExport(path);
            const content = String(f.content || "");
            const lines = content.split(/\r?\n/).length;
            let prefix = "";
            if (sourceFolders) {
                const sk = f.sourceKey || "manual";
                prefix = "sources/" + _sourceSlug(sk) + "/";
                if (roleFolders) prefix += role + "/";
            } else {
                prefix = roleFolders ? (role + "/") : "";
            }
            const key = String(f.path || "");
            const requested = Number(partsByFile[key]);
            let parts = 1;
            if (Number.isFinite(requested) && requested > 0) parts = Math.min(10, requested);
            else if (lines > maxLines) parts = Math.min(10, Math.ceil(lines / maxLines));
            if (parts > 1) {
                _splitLinesForExport(content, parts).forEach((chunk, i) => {
                    out.push({ path: prefix + _partPathForExport(path, i + 1), content: chunk });
                });
            } else {
                out.push({ path: prefix + path, content });
            }
        });
        return out;
    }

    async function exportProjectJson(projectId, opts = {}) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const files = await WorkspaceDB.getFilesByProject(projectId);
        const entries = _buildExportFiles(files, opts);
        const safe = (project.name || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
        const stamp = _localStamp();
        const bundle = { app: "AI Workspace Project Export", version: 1, exportedAt: new Date().toISOString(), project, files: entries };
        downloadBytes(strToBytes(JSON.stringify(bundle, null, 2)), `${safe}-project-${stamp}.json`, "application/json");
        return bundle;
    }

    async function exportProjectZip(projectId, opts = {}) {
        const project = await WorkspaceDB.getProject(projectId);
        if (!project) throw new Error("Project tidak ditemukan.");
        const files = await WorkspaceDB.getFilesByProject(projectId);
        const entries = _buildExportFiles(files, opts);
        const zipFiles = entries.slice();
        zipFiles.push({ path: "project-context.md", content: `# ${project.name}\n\nStatus: ${project.status}\nStack: ${project.stack || "-"}\nRepo: ${project.repoUrl || "-"}\n\n${project.context || ""}\n` });
        const bytes = buildZipBytes(zipFiles);
       const safe = (project.name || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
        const stamp = _localStamp();
        downloadBytes(bytes, `${safe}-files-${stamp}.zip`, "application/zip");
        return { fileCount: zipFiles.length };
    }

    function _escExport(v) {
        return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    function openExportModal(projectId, type) {
        let backdrop = document.getElementById("exportModalBackdrop");
        if (backdrop) backdrop.remove();
        const isZip = type === "zip";
        backdrop = document.createElement("div");
        backdrop.id = "exportModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal" role="dialog" aria-modal="true" style="max-width:560px;">
                <h3 class="ui-modal-title">${isZip ? "Export ZIP" : "Export JSON"}</h3>
                <div id="exportModalInfo" class="muted-text" style="margin-bottom:8px;">Memuat info project...</div>
                <div class="muted-text" style="margin-bottom:6px;">File di atas 2500 baris disarankan dipecah. Atur jumlah part per file (dibagi rata).</div>
                <div id="exportLongFilesWrap" style="margin-bottom:10px;">
                    <div class="muted-text">Menghitung file...</div>
                </div>
                <details id="exportShortFilesWrap" style="margin-bottom:10px;">
                    <summary class="muted-text" style="cursor:pointer;">File di bawah batas (tidak dipecah)</summary>
                    <div id="exportShortFilesList" class="muted-text" style="margin-top:6px;"></div>
                </details>
                <div class="form-field checkbox-field">
                    <label><input type="checkbox" id="exportRoleFoldersChk" ${isZip ? "checked" : ""}> Susun folder role (frontend/backend/manual)</label>
                </div>
                <div class="form-field checkbox-field">
                    <label><input type="checkbox" id="exportSourceFoldersChk" ${isZip ? "checked" : ""}> Susun folder per sumber (sources/&lt;slug&gt;/)</label>
                </div>
                <div id="exportModalStatus" class="muted-text"></div>
                <div class="ui-modal-actions">
                    <button type="button" class="secondary-btn" id="exportCancelBtn">Batal</button>
                    <button type="button" class="primary-btn" id="exportRunBtn">Download ${isZip ? "ZIP" : "JSON"}</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);
        requestAnimationFrame(() => backdrop.classList.add("open"));
        const close = () => { backdrop.classList.remove("open"); setTimeout(() => backdrop.remove(), 180); };
        backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
        backdrop.querySelector("#exportCancelBtn").addEventListener("click", close);

        let filesCache = [];
        const SUGGEST_LINES = 2500;
        const longFilesWrap = backdrop.querySelector("#exportLongFilesWrap");
        const shortFilesList = backdrop.querySelector("#exportShortFilesList");

        function renderFileSplitList() {
            const longFiles = filesCache.filter(f => String(f.content || "").split(/\r?\n/).length > SUGGEST_LINES);
            const shortFiles = filesCache.filter(f => String(f.content || "").split(/\r?\n/).length <= SUGGEST_LINES);
            if (!longFiles.length) {
                longFilesWrap.innerHTML = `<div class="muted-text">Tidak ada file yang melebihi ${SUGGEST_LINES} baris. Semua file akan diekspor utuh.</div>`;
            } else {
                longFilesWrap.innerHTML = longFiles.map(f => {
                    const lines = String(f.content || "").split(/\r?\n/).length;
                    const defParts = Math.max(2, Math.min(10, Math.ceil(lines / SUGGEST_LINES)));
                    return `<div class="export-split-row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #262d3d;">
                        <label style="display:flex;align-items:center;gap:6px;flex:1;min-width:180px;">
                            <input type="checkbox" data-export-split-file="${_escExport(f.path)}" checked>
                            <span>${_escExport(f.path)} <span class="muted-text">(${lines} baris)</span></span>
                        </label>
                        <label style="display:flex;align-items:center;gap:6px;font-size:12px;">
                            Bagi
                            <input type="number" data-export-split-parts class="text-input" style="width:70px;padding:6px 8px;" value="${defParts}" min="1" max="10">
                            part
                        </label>
                    </div>`;
                }).join("");
            }
            if (shortFiles.length) {
                shortFilesList.innerHTML = shortFiles.map(f => `${_escExport(f.path)} (${String(f.content || "").split(/\r?\n/).length} baris)`).join("<br>");
            } else {
                shortFilesList.innerHTML = "(tidak ada)";
            }
        }

        (async () => {
            try {
                const project = await WorkspaceDB.getProject(projectId);
                filesCache = await WorkspaceDB.getFilesByProject(projectId);
                const totalLines = filesCache.reduce((s, f) => s + String(f.content || "").split(/\r?\n/).length, 0);
                const info = backdrop.querySelector("#exportModalInfo");
                if (info) info.textContent = `${project ? project.name : projectId} · ${filesCache.length} file · ${totalLines} baris`;
                renderFileSplitList();
            } catch (e) {
                longFilesWrap.innerHTML = `<div class="muted-text">Gagal memuat file: ${_escExport(e && e.message ? e.message : String(e))}</div>`;
            }
        })();

        backdrop.querySelector("#exportRunBtn").addEventListener("click", async () => {
            const btn = backdrop.querySelector("#exportRunBtn");
            const status = backdrop.querySelector("#exportModalStatus");
            const partsByFile = {};
            backdrop.querySelectorAll("[data-export-split-file]").forEach(cb => {
                const path = cb.getAttribute("data-export-split-file");
                if (!cb.checked) { partsByFile[path] = 1; return; }
                const row = cb.closest(".export-split-row");
                const inp = row ? row.querySelector("[data-export-split-parts]") : null;
                const val = Math.max(1, Math.min(10, parseInt(inp ? inp.value : "", 10) || 2));
                partsByFile[path] = val;
            });
            const _srcChk = backdrop.querySelector("#exportSourceFoldersChk");
            const opts = {
                maxLinesPerPart: SUGGEST_LINES,
                partsByFile,
                roleFolders: backdrop.querySelector("#exportRoleFoldersChk").checked,
                sourceFolders: _srcChk ? _srcChk.checked : false
            };
            btn.disabled = true;
            btn.textContent = "Memproses...";
            try {
                let res;
                if (isZip) res = await exportProjectZip(projectId, opts);
                else res = await exportProjectJson(projectId, opts);
                if (typeof uiToast === "function") {
                    if (isZip) uiToast(`Export ZIP diunduh (${res.fileCount} file).`, "success", 2600);
                    else uiToast("Export JSON diunduh.", "success", 2400);
                }
                close();
            } catch (e) {
                status.textContent = "Gagal: " + (e && e.message ? e.message : String(e));
                btn.disabled = false;
                btn.textContent = `Download ${isZip ? "ZIP" : "JSON"}`;
            }
        });
    }

    function inferRoleForIo(source, path) {
        const p = String(path || "").toLowerCase();
        if (source === "appscript") {
            if (/\.(html?|css)$/i.test(p)) return "frontend";
            return "backend";
        }
        if (source === "github") return "frontend";
        if (p.startsWith("frontend/")) return "frontend";
        if (p.startsWith("backend/")) return "backend";
        return "manual";
    }

    function _sourceKeyOf(f, fallbackSourceKey) {
        if (f && f.sourceKey) return String(f.sourceKey);
        if (fallbackSourceKey) return String(fallbackSourceKey);
        const src = (f && f.source) ? String(f.source).trim() : "manual";
        return src === "manual" ? "manual" : (src + "::unknown");
    }

    async function importFilesToProject(projectId, files, source = "manual", role = "", registryKey = "", sourceMeta = {}) {
        let addedNew = 0, updatedCount = 0, removedDup = 0;
        const normPathNoRole = p => String(p || "").replace(/\\/g, "/").replace(/^\/+/, "").replace(/^(frontend|backend|manual)\//i, "").toLowerCase();
        const defaultSourceKey = (sourceMeta && sourceMeta.sourceKey) ? String(sourceMeta.sourceKey) : "";
        const defaultSourceRef = (sourceMeta && sourceMeta.sourceRef) ? sourceMeta.sourceRef : null;
        const existing = await WorkspaceDB.getFilesByProject(projectId).catch(() => []);
        const byKey = {};
        existing.forEach(f => {
            const sk = _sourceKeyOf(f, null);
            const k = normPathNoRole(f.path) + "::" + sk;
            if (!byKey[k]) byKey[k] = [];
            byKey[k].push(f);
        });
        const used = new Set();
        for (const f of files) {
            if (!f || !f.path) continue;
            const path = String(f.path).replace(/\\/g, "/").replace(/^\/+/, "");
            if (!path || (source !== "github" && path.startsWith("project-context.md"))) continue;
            if (path.indexOf("..") !== -1 || /^[a-zA-Z]:/.test(path)) { console.warn("[importFilesToProject] skip path traversal:", path); continue; }
            const src = (f.source && String(f.source).trim()) || source || "";
            const finalRole = f.role || role || inferRoleForIo(src, path);
            const language = f.language || (/\.js$/i.test(path) ? "javascript" : /\.gs$/i.test(path) ? "gs" : /\.html?$/i.test(path) ? "html" : /\.css$/i.test(path) ? "css" : /\.json$/i.test(path) ? "json" : /\.svg$/i.test(path) ? "svg" : /\.md$/i.test(path) ? "markdown" : "text");
            const fSourceKey = (f.sourceKey && String(f.sourceKey)) || defaultSourceKey || (src === "manual" ? "manual" : (src + "::unknown"));
            const fSourceRef = f.sourceRef || defaultSourceRef || null;
            const k = normPathNoRole(path) + "::" + fSourceKey;
            const _legacySk = (src === "manual" ? "manual" : (src + "::unknown"));
            const _legacyK = normPathNoRole(path) + "::" + _legacySk;
            let list = byKey[k] || [];
            if (!list.length && _legacyK !== k) list = byKey[_legacyK] || [];
            const match = list.find(m => !used.has(m.id));
            if (match) {
                used.add(match.id);
                for (const extra of list) {
                    if (extra.id !== match.id && !used.has(extra.id)) {
                        used.add(extra.id);
                        await WorkspaceDB.removeFile(extra.id).catch(() => {});
                        removedDup++;
                    }
                }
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
                match.sourceKey = fSourceKey;
                if (fSourceRef) match.sourceRef = fSourceRef;
                match.updatedAt = Date.now();
                await WorkspaceDB.saveFile(match);
                updatedCount++;
            } else {
                const nf = {
                    id: "file-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                    projectId, path, language,
                    content: f.content || "",
                    source: src, role: finalRole,
                    sourceKey: fSourceKey,
                    sourceRef: fSourceRef,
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

    async function _mergeProjectSources(projectId, sourceMeta) {
        if (!projectId || !sourceMeta || !sourceMeta.sourceKey) return;
        const p = await WorkspaceDB.getProject(projectId).catch(() => null);
        if (!p) return;
        const list = Array.isArray(p.sources) ? p.sources.slice() : [];
        const sk = String(sourceMeta.sourceKey);
        const existing = list.find(x => x && x.sourceKey === sk);
        const newEntry = {
            sourceKey: sk,
            type: sourceMeta.type || (sk.indexOf("gh:") === 0 ? "github" : sk.indexOf("as:") === 0 ? "appscript" : "manual"),
            label: (sourceMeta.label && sourceMeta.label !== sk) ? sourceMeta.label : "",
            ref: sourceMeta.sourceRef || {},
            registryKey: sourceMeta.registryKey || (existing && existing.registryKey) || ""
        };
        if (existing) Object.assign(existing, newEntry, { ref: Object.assign({}, existing.ref || {}, newEntry.ref) });
        else list.push(newEntry);
        p.sources = list;
        p.updatedAt = Date.now();
        await WorkspaceDB.saveProject(p).catch(() => {});
    }

    async function importProjectBundle(bundle, targetProjectId = null, source = "manual", role = "", registryKey = "", sourceMeta = {}) {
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
            const incomingSourceKey = (sourceMeta && sourceMeta.sourceKey) ? String(sourceMeta.sourceKey) : "";
            const incomingPaths = new Set((bundle.files || []).map(x => String(x.path || "").toLowerCase()));
            const old = await WorkspaceDB.getFilesByProject(projId);
            for (const f of old) {
                const oldSk = _sourceKeyOf(f, null);
                const sameSourceKey = incomingSourceKey && oldSk === incomingSourceKey;
                const sameRegistry = registryKey && f.registryKey === registryKey;
                const inBundle = incomingPaths.has(String(f.path || "").toLowerCase()) && sameSourceKey;
                if (!inBundle && (sameSourceKey || sameRegistry)) await WorkspaceDB.removeFile(f.id).catch(() => {});
            }
        }
        const added = await importFilesToProject(projId, bundle.files || [], source, role, registryKey, sourceMeta || {});
        if (sourceMeta && sourceMeta.sourceKey) await _mergeProjectSources(projId, sourceMeta);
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

    return { buildZipBytes, parseStoreZip, parseZipBuffer, exportProjectJson, exportProjectZip, importProjectBundle, attachProjectsToolbar, attachDetailToolbar, openExportModal };
})();
