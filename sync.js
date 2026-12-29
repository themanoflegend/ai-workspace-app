var WorkspaceSync = (() => {
    const BACKUP_MANIFEST_KEY = "aiworkspace_backup_manifest_v1";
    const BACKUP_PENDING_KEY = "aiworkspace_backup_pending_manifest_v1";
    const BACKUP_TOMBSTONES_KEY = "aiworkspace_backup_tombstones_v1";
    const BACKUP_FULL_MAX_DELTA = 20;
    const BACKUP_FULL_MAX_AGE_MS = 24 * 60 * 60 * 1000;
    function _readJsonLocal(key, fallback) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; } }
    function _writeJsonLocal(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
    function _removeLocal(key) { try { localStorage.removeItem(key); } catch (e) {} }
    function _loadManifestLocal() { return _readJsonLocal(BACKUP_MANIFEST_KEY, null); }
    function _loadTombstones() { const l = _readJsonLocal(BACKUP_TOMBSTONES_KEY, []); return Array.isArray(l) ? l : []; }
    function _saveTombstones(list) { _writeJsonLocal(BACKUP_TOMBSTONES_KEY, Array.isArray(list) ? list : []); }
    function _recordTombstone(store, id) {
        if (!store || id === undefined || id === null) return;
        const list = _loadTombstones();
        list.push({ store: store, id: String(id), at: Date.now() });
        if (list.length > 2000) list.splice(0, list.length - 2000);
        _saveTombstones(list);
    }
    function _markForceFullBackup() { const m = _loadManifestLocal() || {}; m.forceFull = true; _writeJsonLocal(BACKUP_MANIFEST_KEY, m); }
    function _hashStr(s) { let h = 5381; const str = String(s || ""); for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(16).padStart(8, "0"); }
    function _fileContentHash(f) { return _hashStr((f && f.path || "") + "::" + (f && f.content || "")); }
    function _setPendingManifest(m) { _writeJsonLocal(BACKUP_PENDING_KEY, m); }
    function _commitPendingManifest() { const p = _readJsonLocal(BACKUP_PENDING_KEY, null); if (!p) return; _writeJsonLocal(BACKUP_MANIFEST_KEY, p); _removeLocal(BACKUP_PENDING_KEY); _saveTombstones([]); }
    function _resetBackupBaseline() { _removeLocal(BACKUP_MANIFEST_KEY); _removeLocal(BACKUP_PENDING_KEY); _removeLocal(BACKUP_TOMBSTONES_KEY); }

    async function getBackendUrl() {
        return ((await WorkspaceDB.getSetting("backendUrl", "")) || "").trim();
    }

    async function postBackend(payload) {
        const url = await getBackendUrl();
        if (!url) throw new Error("Backend URL belum diatur di Settings.");

        const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();
        const body = { ...payload };
        if (token) body.token = token;

        const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify(body)
        });
        const text = await res.text();
        let data;
        try { data = JSON.parse(text); }
        catch (e) { throw new Error("Respons backend bukan JSON: " + text.slice(0, 120)); }
        if (!res.ok || !data.ok) throw new Error(data.error || "Backend error");
        return data;
    }

    async function enqueue(type, payload) {
        const item = {
            id: "sync-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
            type,
            payload,
            createdAt: Date.now()
        };
        await WorkspaceDB.enqueueSyncItem(item);
        if (navigator.onLine) {
            flushQueue().catch(() => {});
        }
        return item;
    }

    async function flushQueue() {
        const queue = await WorkspaceDB.getAllSyncQueue();
        if (!queue.length) return { processed: 0 };

        let processed = 0;
        for (const item of queue) {
            try {
                if (item.type === "driveBackup") {
                    await postBackend({ action: "driveBackup", ...item.payload });
                    _commitPendingManifest();
                } else if (item.type === "sheetSync") {
                    await postBackend({ action: "sheetSync", ...item.payload });
                }
                await WorkspaceDB.removeSyncItem(item.id);
                processed++;
            } catch (error) {
                console.warn("Sync item gagal, tetap di antrean:", item.id, error.message);
                break;
            }
        }
        return { processed, remaining: (await WorkspaceDB.getAllSyncQueue()).length };
    }

    async function getDeviceLabel() {
        let label = await WorkspaceDB.getSetting("deviceLabel", "");
        if (!label) {
            const ua = navigator.userAgent || "";
            label = /Android|iPhone|iPad|iPod/i.test(ua) ? "HP" : "Laptop";
            await WorkspaceDB.setSetting("deviceLabel", label);
        }
        return label;
    }

    async function _buildFullBackupForCloud() {
        const b = await WorkspaceDB.exportBackup();
        if (b && b.settings) {
            try {
                delete b.settings.backupManifest;
                delete b.settings.accessToken;
                delete b.settings.backendUrl;
            } catch (e) {}
        }
        let includeVersions = false;
        try { includeVersions = await WorkspaceDB.getSetting("backupIncludeVersions", false); } catch (e) {}
        if (!includeVersions && Array.isArray(b.versions)) b.versions = [];
        return b;
    }
    function _changedSince(list, lastAt) { return (list || []).filter(function (x) { return x && ((x.updatedAt || x.createdAt || 0) > lastAt); }); }
    async function _collectDeltaData(lastAt, manifest) {
        const [convs, projs, files, docs, audits, settings] = await Promise.all([
            WorkspaceDB.getAll(), WorkspaceDB.getAllProjects(), WorkspaceDB.getAllFiles(),
            WorkspaceDB.getAllDocuments(),
            (typeof WorkspaceDB.getAllAuditSessions === "function" ? WorkspaceDB.getAllAuditSessions() : Promise.resolve([])),
            WorkspaceDB.getAllSettings()
        ]);
        const tombs = _loadTombstones();
        const delByStore = {};
        tombs.forEach(function (t) { if (!delByStore[t.store]) delByStore[t.store] = []; delByStore[t.store].push(t.id); });
        const prevHashes = manifest.fileHashes || {};
        const newHashes = {};
        const fileUpserts = [], fileDeletes = [];
        const currentIds = {};
        (files || []).forEach(function (f) {
            if (!f || !f.id) return;
            currentIds[f.id] = true;
            const h = _fileContentHash(f);
            newHashes[f.id] = h;
            if ((f.updatedAt || 0) > lastAt || prevHashes[f.id] !== h) fileUpserts.push(f);
        });
        Object.keys(prevHashes).forEach(function (id) { if (!currentIds[id]) fileDeletes.push(id); });
        const settingsOut = Object.assign({}, settings || {});
        delete settingsOut.backupManifest;
        ["accessToken", "backendUrl"].forEach(function (k) { delete settingsOut[k]; });
        return {
            stores: {
                conversations: { upserts: _changedSince(convs, lastAt), deletes: delByStore.conversations || [] },
                projects: { upserts: _changedSince(projs, lastAt), deletes: delByStore.projects || [] },
                files: { upserts: fileUpserts, deletes: Array.from(new Set((delByStore.files || []).concat(fileDeletes))) },
                documents: { upserts: _changedSince(docs, lastAt), deletes: delByStore.documents || [] },
                auditSessions: { upserts: _changedSince(audits, lastAt), deletes: delByStore.auditSessions || [] }
            },
            settings: settingsOut,
            newHashes: newHashes
        };
    }
    async function buildDeltaBackup(forceFull) {
        const manifest = _loadManifestLocal();
        const needFull = forceFull || !manifest || !manifest.lastBackupAt || manifest.forceFull;
        if (needFull) {
            const full = await _buildFullBackupForCloud();
            full.backupType = "full";
            const hashes = {};
            (full.files || []).forEach(function (f) { if (f && f.id) hashes[f.id] = _fileContentHash(f); });
            const now = Date.now();
            _setPendingManifest({ lastBackupAt: now, lastFullAt: now, deltaCount: 0, fileHashes: hashes, forceFull: false });
            return { backup: full, isDelta: false };
        }
        const lastAt = manifest.lastBackupAt || 0;
        const data = await _collectDeltaData(lastAt, manifest);
        const now = Date.now();
        const nextCount = (manifest.deltaCount || 0) + 1;
        if (nextCount >= BACKUP_FULL_MAX_DELTA || (now - (manifest.lastFullAt || 0)) > BACKUP_FULL_MAX_AGE_MS) {
            const full = await _buildFullBackupForCloud();
            full.backupType = "full";
            const hashes = {};
            (full.files || []).forEach(function (f) { if (f && f.id) hashes[f.id] = _fileContentHash(f); });
            _setPendingManifest({ lastBackupAt: now, lastFullAt: now, deltaCount: 0, fileHashes: hashes, forceFull: false });
            return { backup: full, isDelta: false };
        }
        _setPendingManifest({ lastBackupAt: now, lastFullAt: manifest.lastFullAt || now, deltaCount: nextCount, fileHashes: data.newHashes, forceFull: false });
        return { backup: { app: "AI Workspace", backupType: "delta", schemaVersion: 6, baseFullAt: manifest.lastFullAt || 0, createdAt: now, stores: data.stores, settings: data.settings }, isDelta: true };
    }

    async function backupToDrive(options = {}) {
        const snapshot = !!options.snapshot;
        const projectFolders = !!options.projectFolders;
        const built = await buildDeltaBackup(!!options.snapshot || !!options.forceFull);
        const backup = built.backup;
        const now = new Date();
        const _p = n => String(n).padStart(2, "0");
        const stamp = `${now.getFullYear()}-${_p(now.getMonth()+1)}-${_p(now.getDate())}-${_p(now.getHours())}-${_p(now.getMinutes())}-${_p(now.getSeconds())}`;
        const filename = snapshot ? `ai-workspace-backup-${stamp}.json` : "";
        const device = await getDeviceLabel();
        const summary = {
            conversations: (backup.conversations || []).length,
            projects: (backup.projects || []).length,
            files: (backup.files || []).length,
            documents: (backup.documents || []).length
        };

        if (!navigator.onLine) {
            await enqueue("driveBackup", { backup, filename, device, summary, snapshot, projectFolders });
            return { queued: true, filename: filename || "ai-workspace-latest.json" };
        }

        const data = await postBackend({
            action: "driveBackup",
            backup, filename, device, summary, snapshot, projectFolders
        });
        _commitPendingManifest();
        await WorkspaceDB.setSetting("lastDriveBackupAt", Date.now());
        await WorkspaceDB.setSetting("lastDriveBackupUrl", data.url || data.latestUrl || "");
        return data;
    }

    async function listDriveBackups() {
        return postBackend({ action: "driveList" });
    }

    async function normalizeProjectKeysAfterRestore() {
        try {
            const projects = await WorkspaceDB.getAllProjects();
            const used = new Set();
            for (const p of projects) {
                const base = String(p.projectKey || p.name || p.id || "project").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "project";
                if (!p.projectKey || used.has(p.projectKey)) {
                    let key = base, i = 2;
                    while (used.has(key)) { key = base + "-" + i; i++; }
                    p.projectKey = key;
                    p.updatedAt = Date.now();
                    await WorkspaceDB.saveProject(p).catch(() => {});
                }
                used.add(p.projectKey);
            }
        } catch (e) {}
    }

    async function restoreFromDrive(fileId, mode = "merge") {
        const data = await postBackend({ action: "driveRestore", fileId });
        const summary = await WorkspaceDB.importBackup(data.backup, { replace: mode === "replace" });
        await normalizeProjectKeysAfterRestore();
        _resetBackupBaseline();
        return { fileName: data.fileName, summary };
    }

    async function restoreLatestFromDrive(mode = "merge") {
        const data = await postBackend({ action: "driveRestore", latest: true });
        const summary = await WorkspaceDB.importBackup(data.backup, { replace: mode === "replace" });
        await normalizeProjectKeysAfterRestore();
        _resetBackupBaseline();
        return { fileName: data.fileName, summary };
    }

    async function backupToGithub() {
        if (!navigator.onLine) throw new Error("Offline: tidak bisa backup GitHub.");
        const built = await buildDeltaBackup(false);
        const backup = built.backup;
        const d = new Date();
        const p = n => String(n).padStart(2, "0");
        const stamp = `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
        const data = await postBackend({
            action: "workspaceBackupGithub",
            backup,
            path: "workspace-latest.json",
            snapshotPath: "backups/workspace-" + stamp + ".json"
        });
        _commitPendingManifest();
        await WorkspaceDB.setSetting("lastGithubBackupAt", Date.now());
        return data;
    }

    async function listGithubBackups() {
        return postBackend({ action: "workspaceListGithubBackups" });
    }

    async function restoreFromGithub(mode = "merge", path = "workspace-latest.json") {
        const data = await postBackend({ action: "workspaceRestoreGithub", path: path || "workspace-latest.json" });
        const summary = await WorkspaceDB.importBackup(data.backup, { replace: mode === "replace" });
        await normalizeProjectKeysAfterRestore();
        _resetBackupBaseline();
        return { summary, commitUrl: data.commitUrl || "" };
    }

    async function initSheetLog() {
        return postBackend({ action: "sheetInit" });
    }

    async function syncToSheet(note = "") {
        const [conversations, projects, files, documents] = await Promise.all([
            WorkspaceDB.getAll(),
            WorkspaceDB.getAllProjects(),
            WorkspaceDB.getAllFiles(),
            WorkspaceDB.getAllDocuments()
        ]);

        const payload = {
            summary: {
                conversations: conversations.length,
                projects: projects.length,
                files: files.length,
                documents: documents.length
            },
            note
        };

        if (!navigator.onLine) {
            await enqueue("sheetSync", payload);
            return { queued: true };
        }
        return postBackend({ action: "sheetSync", ...payload });
    }

    let autoBackupTimer = null;
    let autoSyncRunning = false;
    let pullPromptOpen = false;
    let pullDebounceTimer = null;
    let autoBackupLastAt = 0;
    let autoBackupFailUntil = 0;
    let autoBackupFailCount = 0;

    async function canUseDriveSync() {
        if (!navigator.onLine) return false;
        const url = await getBackendUrl();
        const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();
        const enabled = await WorkspaceDB.getSetting("autoDriveSync", true);
        return !!(url && token && enabled);
    }

    function handleAutoBackupError(e) {
        const msg = String(e && e.message || "");
        autoBackupFailCount++;
        const isQuota = /Batas Terlampaui|Terlampaui|quota|rate.?limit|too many|429/i.test(msg);
        const cooldownMs = isQuota
            ? 5 * 60 * 1000
            : Math.min(60000, 5000 * Math.pow(2, Math.min(autoBackupFailCount, 4)));
        autoBackupFailUntil = Date.now() + cooldownMs;
        console.warn("Auto backup Drive gagal:", msg, "(cooldown " + Math.round(cooldownMs / 1000) + "s)");
    }

    async function runAutoBackup() {
        if (autoSyncRunning) return;
        if (!(await canUseDriveSync())) return;
        const target = await WorkspaceDB.getSetting("autoBackupTarget", "github").catch(() => "github");

        const now = Date.now();
        if (now < autoBackupFailUntil) return;

        const MIN_INTERVAL_MS = 30000;
        if (now - autoBackupLastAt < MIN_INTERVAL_MS) {
            clearTimeout(autoBackupTimer);
            autoBackupTimer = setTimeout(runAutoBackup, MIN_INTERVAL_MS - (now - autoBackupLastAt) + 100);
            return;
        }

        try {
            autoSyncRunning = true;
            autoBackupLastAt = Date.now();
            if (target === "github") {
                await backupToGithub();
            } else {
                await backupToDrive();
            }
            autoBackupFailCount = 0;
            autoBackupFailUntil = 0;
        } catch (e) {
            handleAutoBackupError(e);
        } finally {
            autoSyncRunning = false;
        }
    }

    function scheduleAutoBackup() {
        clearTimeout(autoBackupTimer);
        autoBackupTimer = setTimeout(runAutoBackup, 2500);
    }

    function wrapDbForAutoSync() {
        if (window.__dbAutoSyncWrapped) return;
        window.__dbAutoSyncWrapped = true;
        const removeMap = { remove: "conversations", removeProject: "projects", removeFile: "files", removeDocument: "documents", removeVersion: "versions" };
        const clearMethods = ["clearConversations", "clearFiles", "clearDocuments", "clearVersions", "clearAuditSessions"];
        const methods = [
            "save", "remove", "clearConversations",
            "saveProject", "removeProject",
            "saveFile", "removeFile", "removeFilesByProject", "clearFiles",
            "saveDocument", "removeDocument",
            "saveVersion", "removeVersion"
        ];
        methods.forEach(m => {
            if (typeof WorkspaceDB[m] !== "function") return;
            const orig = WorkspaceDB[m].bind(WorkspaceDB);
            WorkspaceDB[m] = async function (...args) {
                let removedIds = null;
                if (m === "removeFilesByProject" && args[0]) {
                    try { removedIds = (await WorkspaceDB.getFilesByProject(args[0])).map(f => f.id); } catch (e) {}
                }
                const res = await orig(...args);
                if (removeMap[m] && args[0] !== undefined && args[0] !== null) _recordTombstone(removeMap[m], args[0]);
                if (m === "removeFilesByProject" && removedIds) removedIds.forEach(id => _recordTombstone("files", id));
                if (clearMethods.indexOf(m) !== -1) _markForceFullBackup();
                scheduleAutoBackup();
                return res;
            };
        });
    }

    async function getRemoteLatestBackup() {
        const data = await listDriveBackups();
        const files = (data && data.files) || [];
        return files.find(f => f.name === "ai-workspace-latest.json") || files[0] || null;
    }

    async function pullDriveIfNewer({ force = false, notify = true } = {}) {
        if (autoSyncRunning || pullPromptOpen) return { skipped: true, reason: "busy" };
        if (!navigator.onLine) return { skipped: true, reason: "offline" };
        const url = await getBackendUrl();
        const token = ((await WorkspaceDB.getSetting("accessToken", "")) || "").trim();
        if (!url || !token) return { skipped: true, reason: "no-backend" };
        const enabled = await WorkspaceDB.getSetting("autoDriveSync", true);
        if (!enabled && !force) return { skipped: true, reason: "disabled" };

        const remote = await getRemoteLatestBackup();
        if (!remote) return { skipped: true, reason: "no-backup" };

        const lastSyncAt = await WorkspaceDB.getSetting("lastDriveSyncAt", 0);
        const lastBackupAt = await WorkspaceDB.getSetting("lastDriveBackupAt", 0);
        const dismissedAt = await WorkspaceDB.getSetting("dismissedRemoteUpdatedAt", 0);
        const localMarker = Math.max(lastSyncAt || 0, lastBackupAt || 0, dismissedAt || 0);
        if (!force && remote.updatedAt <= localMarker) {
            return { skipped: true, reason: "up-to-date", remote };
        }

        if (!force) {
            pullPromptOpen = true;
            let agreed = false;
            try {
                agreed = await uiConfirm(
                    `Ada backup lebih baru di Drive (${new Date(remote.updatedAt).toLocaleString()}). Ambil dan gabungkan ke perangkat ini?`,
                    "Ambil Update dari Drive"
                );
            } finally {
                pullPromptOpen = false;
            }
            if (!agreed) {
                await WorkspaceDB.setSetting("dismissedRemoteUpdatedAt", remote.updatedAt).catch(() => {});
                return { cancelled: true, remote };
            }
        }

        try {
            autoSyncRunning = true;
            const res = await restoreLatestFromDrive();
            await WorkspaceDB.setSetting("lastDriveSyncAt", remote.updatedAt);
            await WorkspaceDB.setSetting("dismissedRemoteUpdatedAt", remote.updatedAt).catch(() => {});
            if (notify) {
                uiToast(
                    `Sync Drive berhasil: ${res.summary.conversations} chat, ${res.summary.projects} project, ${res.summary.files} file.`,
                    "success", 3200
                );
            }
            return { ok: true, remote, summary: res.summary };
        } finally {
            autoSyncRunning = false;
        }
    }

    async function pullDriveAuto() {
        const target = await WorkspaceDB.getSetting("autoBackupTarget", "github").catch(() => "github");
        if (target !== "drive") return;
        if (!(await canUseDriveSync())) return;
        try {
            const res = await pullDriveIfNewer({ force: false, notify: true });
            if (res && res.ok && typeof window.refreshAfterExternalSync === "function") {
                window.refreshAfterExternalSync();
            }
        } catch (e) {
            console.warn("Auto pull Drive gagal:", e.message);
        }
    }

    function schedulePullDriveAuto(delay = 900) {
        clearTimeout(pullDebounceTimer);
        pullDebounceTimer = setTimeout(() => { pullDriveAuto(); }, delay);
    }

    function initAutoSync() {
        wrapDbForAutoSync();
        window.addEventListener("online", () => {
            flushQueue().catch(() => {});
            schedulePullDriveAuto(900);
        });
        window.addEventListener("focus", () => { schedulePullDriveAuto(900); });
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden) schedulePullDriveAuto(900);
        });
        setInterval(() => {
            if (!document.hidden) schedulePullDriveAuto(0);
        }, 300000);
        // cek sekali saat aplikasi baru dibuka
        schedulePullDriveAuto(1200);
    }

    // STUB: cek apakah remote punya update baru. Saat ini selalu false —
    // aktifkan setelah backend action githubCheckUpdate / appscriptCheckUpdate siap.
    async function checkRemoteUpdate(project) {
        if (!project) return { hasUpdate: false, reason: "no-project" };
        if (!navigator.onLine) return { hasUpdate: false, reason: "offline" };
        return { hasUpdate: false, reason: "not-configured" };
    }

    return {
        postBackend,
        enqueue,
        flushQueue,
        backupToDrive,
        listDriveBackups,
        restoreFromDrive,
        restoreLatestFromDrive,
        backupToGithub,
        restoreFromGithub,
        listGithubBackups,
        pullDriveIfNewer,
        getRemoteLatestBackup,
        initSheetLog,
        getDeviceLabel,
        syncToSheet,
        initAutoSync,
        checkRemoteUpdate
    };
})();
