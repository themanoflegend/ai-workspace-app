var WorkspaceSync = (() => {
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

    async function backupToDrive(options = {}) {
        const snapshot = !!options.snapshot;
        const projectFolders = !!options.projectFolders;
        const backup = await WorkspaceDB.exportBackup();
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
        return { fileName: data.fileName, summary };
    }

    async function restoreLatestFromDrive(mode = "merge") {
        const data = await postBackend({ action: "driveRestore", latest: true });
        const summary = await WorkspaceDB.importBackup(data.backup, { replace: mode === "replace" });
        await normalizeProjectKeysAfterRestore();
        return { fileName: data.fileName, summary };
    }

    async function backupToGithub() {
        if (!navigator.onLine) throw new Error("Offline: tidak bisa backup GitHub.");
        const backup = await WorkspaceDB.exportBackup();
        const d = new Date();
        const p = n => String(n).padStart(2, "0");
        const stamp = `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
        const data = await postBackend({
            action: "workspaceBackupGithub",
            backup,
            path: "workspace-latest.json",
            snapshotPath: "backups/workspace-" + stamp + ".json"
        });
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
                const res = await orig(...args);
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
        }, 30000);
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
