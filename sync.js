var WorkspaceSync = (() => {
    async function getBackendUrl() {
        return (await WorkspaceDB.getSetting("backendUrl", "")).trim();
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

    async function backupToDrive() {
        const backup = await WorkspaceDB.exportBackup();
        const now = new Date();
        const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
        const filename = `ai-workspace-backup-${stamp}.json`;
        const device = await getDeviceLabel();
        const summary = {
            conversations: (backup.conversations || []).length,
            projects: (backup.projects || []).length,
            files: (backup.files || []).length,
            documents: (backup.documents || []).length
        };

        if (!navigator.onLine) {
            await enqueue("driveBackup", { backup, filename, device, summary });
            return { queued: true, filename };
        }

        const data = await postBackend({ action: "driveBackup", backup, filename, device, summary });
        await WorkspaceDB.setSetting("lastDriveBackupAt", Date.now());
        await WorkspaceDB.setSetting("lastDriveBackupUrl", data.url || "");
        return data;
    }

    async function listDriveBackups() {
        return postBackend({ action: "driveList" });
    }

    async function restoreFromDrive(fileId) {
        const data = await postBackend({ action: "driveRestore", fileId });
        const summary = await WorkspaceDB.importBackup(data.backup);
        return { fileName: data.fileName, summary };
    }

    async function restoreLatestFromDrive() {
        const data = await postBackend({ action: "driveRestore", latest: true });
        const summary = await WorkspaceDB.importBackup(data.backup);
        return { fileName: data.fileName, summary };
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

    function initAutoSync() {
        window.addEventListener("online", () => {
            flushQueue().catch(() => {});
        });
    }

    return {
        postBackend,
        enqueue,
        flushQueue,
        backupToDrive,
        listDriveBackups,
        restoreFromDrive,
        restoreLatestFromDrive,
        initSheetLog,
        getDeviceLabel,
        syncToSheet,
        initAutoSync
    };
})();
