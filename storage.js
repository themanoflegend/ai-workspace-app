var WorkspaceDB = (() => {
    const DB_NAME = "AIWorkspaceDB";
    const DB_VERSION = 6;

    const STORE_CONVERSATIONS = "conversations";
    const STORE_PROJECTS = "projects";
    const STORE_SETTINGS = "settings";
    const STORE_FILES = "files";
    const STORE_DOCUMENTS = "documents";
    const STORE_VERSIONS = "versions";
    const STORE_INDEXES = "indexes";
    const STORE_SYNC_QUEUE = "syncQueue";
    const STORE_AUDIT_SESSIONS = "auditSessions";

    const OPERATIONAL_SETTING_KEYS = [
        "lastGithubBackupAt","lastGithubRestoreAt","lastDriveBackupAt","lastDriveBackupUrl",
        "lastDriveSyncAt","dismissedRemoteUpdatedAt","githubBackupLog",
        "autoDriveSync","autoBackupTarget","deviceLabel","backupManifest","backupIncludeVersions"
    ];
    function _isOperationalSettingKey(k) {
        if (!k) return true;
        if (k === "accessToken" || k === "backendUrl") return true;
        if (OPERATIONAL_SETTING_KEYS.indexOf(k) !== -1) return true;
        if (k.indexOf("syncBaseline:") === 0) return true;
        if (k.indexOf("registryStatus:") === 0) return true;
        return false;
    }

    function open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = event => {
                const db = event.target.result;
                const definitions = [
                    [STORE_CONVERSATIONS, "id"],
                    [STORE_PROJECTS, "id"],
                    [STORE_SETTINGS, "key"],
                    [STORE_FILES, "id"],
                    [STORE_DOCUMENTS, "id"],
                    [STORE_VERSIONS, "id"],
                    [STORE_INDEXES, "projectId"],
                    [STORE_SYNC_QUEUE, "id"],
                    [STORE_AUDIT_SESSIONS, "id"]
                ];
                definitions.forEach(([name, keyPath]) => {
                    if (!db.objectStoreNames.contains(name)) {
                        db.createObjectStore(name, { keyPath });
                    }
                });
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    function runTransaction(storeName, mode, action) {
        return open().then(db => new Promise((resolve, reject) => {
            const transaction = db.transaction(storeName, mode);
            const store = transaction.objectStore(storeName);
            try {
                action(store);
            } catch (error) {
                db.close();
                reject(error);
                return;
            }
            transaction.oncomplete = () => { db.close(); resolve(true); };
            transaction.onerror = () => { db.close(); reject(transaction.error); };
            transaction.onabort = () => { db.close(); reject(transaction.error || new Error("Aborted")); };
        }));
    }

    function getAllFromStore(storeName, sortFn) {
        return open().then(db => new Promise((resolve, reject) => {
            const transaction = db.transaction(storeName, "readonly");
            const request = transaction.objectStore(storeName).getAll();
            request.onsuccess = () => {
                db.close();
                const results = request.result || [];
                if (sortFn) results.sort(sortFn);
                resolve(results);
            };
            request.onerror = () => { db.close(); reject(request.error); };
        }));
    }

    function getFromStore(storeName, key) {
        return open().then(db => new Promise((resolve, reject) => {
            const transaction = db.transaction(storeName, "readonly");
            const request = transaction.objectStore(storeName).get(key);
            request.onsuccess = () => { db.close(); resolve(request.result || null); };
            request.onerror = () => { db.close(); reject(request.error); };
        }));
    }

    // CONVERSATIONS
    async function save(conversation) {
        return runTransaction(STORE_CONVERSATIONS, "readwrite", store => store.put(conversation));
    }
    async function getAll() {
        return getAllFromStore(STORE_CONVERSATIONS, (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    async function get(id) { return getFromStore(STORE_CONVERSATIONS, id); }
    async function remove(id) {
        return runTransaction(STORE_CONVERSATIONS, "readwrite", store => store.delete(id));
    }
    async function clearConversations() {
        return runTransaction(STORE_CONVERSATIONS, "readwrite", store => store.clear());
    }

    // PROJECTS
    async function saveProject(project) {
        return runTransaction(STORE_PROJECTS, "readwrite", store => store.put(project));
    }
    async function getAllProjects() {
        return getAllFromStore(STORE_PROJECTS, (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    async function getProject(id) { return getFromStore(STORE_PROJECTS, id); }
    async function removeProject(id) {
        // Cascade: files, index, project-memory docs, syncQueue items referencing project.
        try {
            const files = await getFilesByProject(id);
            if (files.length) await removeFilesByProject(id).catch(() => {});
        } catch (e) {}
        try { await removeIndex(id).catch(() => {}); } catch (e) {}
        try {
            const docs = await getAllDocuments();
            for (const d of docs) {
                if (d && d.projectId === id && d.type && String(d.type).indexOf("memory") !== -1) {
                    await removeDocument(d.id).catch(() => {});
                }
            }
        } catch (e) {}
        try {
            const queue = await getAllSyncQueue();
            for (const q of queue) {
                const pid = q && q.payload && (q.payload.projectId || q.payload.project_id);
                if (pid === id) await removeSyncItem(q.id).catch(() => {});
            }
        } catch (e) {}
        return runTransaction(STORE_PROJECTS, "readwrite", store => store.delete(id));
    }

    // FILES
    async function saveFile(file) {
        return runTransaction(STORE_FILES, "readwrite", store => store.put(file));
    }
    async function getAllFiles() {
        return getAllFromStore(STORE_FILES, (a, b) => String(a.path || "").localeCompare(String(b.path || "")));
    }
    async function getFilesByProject(projectId) {
        const all = await getAllFiles();
        return all.filter(file => file.projectId === projectId);
    }
    async function getFile(id) { return getFromStore(STORE_FILES, id); }
    async function removeFile(id) {
        return runTransaction(STORE_FILES, "readwrite", store => store.delete(id));
    }
    async function removeFilesByProject(projectId) {
        const files = await getFilesByProject(projectId);
        if (!files.length) return true;
        const db = await open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_FILES, "readwrite");
            const store = tx.objectStore(STORE_FILES);
            files.forEach(f => store.delete(f.id));
            tx.oncomplete = () => { db.close(); resolve(true); };
            tx.onerror = () => { db.close(); reject(tx.error); };
        });
    }
    async function clearFiles() {
        return runTransaction(STORE_FILES, "readwrite", store => store.clear());
    }

    // DOCUMENTS
    async function saveDocument(doc) {
        return runTransaction(STORE_DOCUMENTS, "readwrite", store => store.put(doc));
    }
    async function getAllDocuments() {
        return getAllFromStore(STORE_DOCUMENTS, (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    async function getDocument(id) { return getFromStore(STORE_DOCUMENTS, id); }
    async function removeDocument(id) {
        return runTransaction(STORE_DOCUMENTS, "readwrite", store => store.delete(id));
    }
    async function clearDocuments() {
        return runTransaction(STORE_DOCUMENTS, "readwrite", store => store.clear());
    }

    // VERSIONS
    async function saveVersion(version) {
        return runTransaction(STORE_VERSIONS, "readwrite", store => store.put(version));
    }
    async function getAllVersions() {
        return getAllFromStore(STORE_VERSIONS, (a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    async function getVersionsByFile(fileId) {
        const all = await getAllVersions();
        return all.filter(v => v.fileId === fileId);
    }
    async function getVersion(id) { return getFromStore(STORE_VERSIONS, id); }
    async function removeVersion(id) {
        return runTransaction(STORE_VERSIONS, "readwrite", store => store.delete(id));
    }
    async function clearVersions() {
        return runTransaction(STORE_VERSIONS, "readwrite", store => store.clear());
    }

    // INDEXES
    async function saveIndex(index) {
        return runTransaction(STORE_INDEXES, "readwrite", store => store.put(index));
    }
    async function getIndex(projectId) { return getFromStore(STORE_INDEXES, projectId); }
    async function getAllIndexes() { return getAllFromStore(STORE_INDEXES); }
    async function removeIndex(projectId) {
        return runTransaction(STORE_INDEXES, "readwrite", store => store.delete(projectId));
    }

    // SYNC QUEUE
    async function enqueueSyncItem(item) {
        return runTransaction(STORE_SYNC_QUEUE, "readwrite", store => store.put(item));
    }
    async function getAllSyncQueue() {
        return getAllFromStore(STORE_SYNC_QUEUE, (a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    }
    async function removeSyncItem(id) {
        return runTransaction(STORE_SYNC_QUEUE, "readwrite", store => store.delete(id));
    }
    async function clearSyncQueue() {
        return runTransaction(STORE_SYNC_QUEUE, "readwrite", store => store.clear());
    }

    // SETTINGS
    async function getSetting(key, fallback = null) {
        const record = await getFromStore(STORE_SETTINGS, key);
        return record ? record.value : fallback;
    }
    async function setSetting(key, value) {
        return runTransaction(STORE_SETTINGS, "readwrite", store => store.put({ key, value }));
    }
    async function getAllSettings() {
        const list = await getAllFromStore(STORE_SETTINGS);
        const result = {};
        list.forEach(item => { result[item.key] = item.value; });
        return result;
    }
    async function clearSettings() {
        return runTransaction(STORE_SETTINGS, "readwrite", store => store.clear());
    }

    // AUDIT SESSIONS
    const AUDIT_SESSION_MAX_GLOBAL = 20;
    const AUDIT_SESSION_MAX_PER_PROJECT = 20;
    async function getAllAuditSessions() {
        return getAllFromStore(STORE_AUDIT_SESSIONS, (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    async function getAuditSession(id) { return getFromStore(STORE_AUDIT_SESSIONS, id); }
    async function getAuditSessionsByProject(projectId) {
        const all = await getAllAuditSessions();
        return all.filter(s => s && s.projectId === projectId);
    }
    async function saveAuditSession(session) {
        if (!session || !session.id) throw new Error("Audit session id wajib.");
        const rec = Object.assign({}, session, { updatedAt: session.updatedAt || Date.now() });
        await runTransaction(STORE_AUDIT_SESSIONS, "readwrite", store => store.put(rec));
        try {
            const all = await getAllAuditSessions();
            const toDelete = new Set();
            all.forEach((s, i) => { if (i >= AUDIT_SESSION_MAX_GLOBAL) toDelete.add(s.id); });
            const byProj = {};
            all.forEach(s => {
                if (!s || !s.projectId) return;
                if (!byProj[s.projectId]) byProj[s.projectId] = [];
                byProj[s.projectId].push(s);
            });
            Object.keys(byProj).forEach(pid => {
                byProj[pid].slice(AUDIT_SESSION_MAX_PER_PROJECT).forEach(s => toDelete.add(s.id));
            });
            if (toDelete.size) {
                const db = await open();
                await new Promise((resolve, reject) => {
                    const tx = db.transaction(STORE_AUDIT_SESSIONS, "readwrite");
                    const store = tx.objectStore(STORE_AUDIT_SESSIONS);
                    toDelete.forEach(id => store.delete(id));
                    tx.oncomplete = () => { db.close(); resolve(true); };
                    tx.onerror = () => { db.close(); reject(tx.error); };
                });
            }
        } catch (e) { console.warn("[auditSessions] eviction gagal:", e); }
        return rec;
    }
    async function removeAuditSession(id) {
        return runTransaction(STORE_AUDIT_SESSIONS, "readwrite", store => store.delete(id));
    }
    async function clearAuditSessions() {
        return runTransaction(STORE_AUDIT_SESSIONS, "readwrite", store => store.clear());
    }

    // BACKUP / RESTORE
    async function applyBackupDelta(delta) {
        if (!delta || typeof delta !== "object" || !delta.stores) throw new Error("Delta backup tidak valid.");
        const keyByStore = {
            conversations: "id", projects: "id", files: "id", documents: "id",
            versions: "id", indexes: "projectId", syncQueue: "id", auditSessions: "id"
        };
        let curDeltaMaps = null;
        try {
            const [c1, c2, c3, c4, c5, c6, c7, c8] = await Promise.all([
                getAll().catch(() => []), getAllProjects().catch(() => []), getAllFiles().catch(() => []),
                getAllDocuments().catch(() => []), getAllVersions().catch(() => []), getAllIndexes().catch(() => []),
                getAllSyncQueue().catch(() => []), getAllAuditSessions().catch(() => [])
            ]);
            const toMap = (arr, key) => { const m = {}; (arr || []).forEach(x => { if (x && x[key] !== undefined) m[String(x[key])] = x; }); return m; };
            curDeltaMaps = {
                conversations: toMap(c1, "id"), projects: toMap(c2, "id"), files: toMap(c3, "id"),
                documents: toMap(c4, "id"), versions: toMap(c5, "id"), indexes: toMap(c6, "projectId"),
                syncQueue: toMap(c7, "id"), auditSessions: toMap(c8, "id")
            };
        } catch (e) { curDeltaMaps = null; }
        const db = await open();
        return new Promise((resolve, reject) => {
            const stores = [
                STORE_CONVERSATIONS, STORE_PROJECTS, STORE_FILES, STORE_DOCUMENTS,
                STORE_VERSIONS, STORE_INDEXES, STORE_SYNC_QUEUE, STORE_AUDIT_SESSIONS
            ];
            const tx = db.transaction(stores, "readwrite");
            try {
                const storeByName = {
                    conversations: tx.objectStore(STORE_CONVERSATIONS),
                    projects: tx.objectStore(STORE_PROJECTS),
                    files: tx.objectStore(STORE_FILES),
                    documents: tx.objectStore(STORE_DOCUMENTS),
                    versions: tx.objectStore(STORE_VERSIONS),
                    indexes: tx.objectStore(STORE_INDEXES),
                    syncQueue: tx.objectStore(STORE_SYNC_QUEUE),
                    auditSessions: tx.objectStore(STORE_AUDIT_SESSIONS)
                };
                Object.keys(keyByStore).forEach(function (name) {
                    const part = delta.stores[name];
                    if (!part) return;
                    const st = storeByName[name];
                    const keyName = keyByStore[name];
                    (part.deletes || []).forEach(function (id) { if (id !== undefined && id !== null) st.delete(id); });
                    (part.upserts || []).forEach(function (rec) {
                        if (!rec) return;
                        const rk = keyName === "projectId" ? rec.projectId : rec.id;
                        if (!rk) return;
                        if (curDeltaMaps && curDeltaMaps[name]) {
                            const cur = curDeltaMaps[name][String(rk)];
                            if (cur) {
                                const it = Number(rec.updatedAt || rec.createdAt || 0) || 0;
                                const ct = Number(cur.updatedAt || cur.createdAt || 0) || 0;
                                if (it && ct && it < ct) return;
                            }
                        }
                        st.put(rec);
                    });
                });
                const settings = delta.settings && typeof delta.settings === "object" ? delta.settings : {};
                const sSet = tx.objectStore(STORE_SETTINGS);
                Object.keys(settings).forEach(function (key) {
                    if (_isOperationalSettingKey(key)) return;
                    sSet.put({ key: key, value: settings[key] });
                });
            } catch (err) { db.close(); reject(err); return; }
            tx.oncomplete = () => { db.close(); resolve(true); };
            tx.onerror = () => { db.close(); reject(tx.error); };
            tx.onabort = () => { db.close(); reject(tx.error || new Error("Delta import dibatalkan")); };
        });
    }

    async function exportBackup() {
        const [conversations, projects, settings, files, documents, versions, indexes, syncQueue, auditSessions] =
            await Promise.all([
                getAll(), getAllProjects(), getAllSettings(), getAllFiles(),
                getAllDocuments(), getAllVersions(), getAllIndexes(), getAllSyncQueue(), getAllAuditSessions()
            ]);

        const safeSettings = Object.assign({}, settings || {});
        Object.keys(safeSettings).forEach(function (k) {
            if (_isOperationalSettingKey(k)) delete safeSettings[k];
        });
        // accessToken, backendUrl, & setting operasional perangkat tidak ikut backup.
        return {
            app: "AI Workspace",
            schemaVersion: DB_VERSION,
            exportedAt: new Date().toISOString(),
            conversations, projects, settings: safeSettings, files, documents, versions, indexes, syncQueue, auditSessions
        };
    }

    async function importBackup(data, options = {}) {
        if (!data || typeof data !== "object") throw new Error("Format backup tidak valid.");
        const replace = !!(options && options.replace);

        const conversations = Array.isArray(data.conversations) ? data.conversations : [];
        const projects = Array.isArray(data.projects) ? data.projects : [];
        const files = Array.isArray(data.files) ? data.files : [];
        const documents = Array.isArray(data.documents) ? data.documents : [];
        const versions = Array.isArray(data.versions) ? data.versions : [];
        const indexes = Array.isArray(data.indexes) ? data.indexes : [];
        const syncQueue = Array.isArray(data.syncQueue) ? data.syncQueue : [];
        const auditSessions = Array.isArray(data.auditSessions) ? data.auditSessions : [];
        const settings = data.settings && typeof data.settings === "object" ? Object.assign({}, data.settings) : {};
        Object.keys(settings).forEach(function (k) {
            if (_isOperationalSettingKey(k)) delete settings[k];
        });
        // Token, backend URL, & setting operasional perangkat tidak boleh dari backup.

        let preserved = {};
        if (replace) {
            try {
                const cur = await getAllSettings();
                Object.keys(cur).forEach(k => {
                    if (_isOperationalSettingKey(k)) preserved[k] = cur[k];
                });
            } catch (e) {}
        }

        let curMaps = null;
        if (!replace) {
            try {
                const [c1, c2, c3, c4, c5, c6, c7, c8] = await Promise.all([
                    getAll().catch(() => []), getAllProjects().catch(() => []), getAllFiles().catch(() => []),
                    getAllDocuments().catch(() => []), getAllVersions().catch(() => []), getAllIndexes().catch(() => []),
                    getAllSyncQueue().catch(() => []), getAllAuditSessions().catch(() => [])
                ]);
                const toMap = (arr, key) => { const m = {}; (arr || []).forEach(x => { if (x && x[key] !== undefined) m[String(x[key])] = x; }); return m; };
                curMaps = {
                    conversations: toMap(c1, "id"), projects: toMap(c2, "id"), files: toMap(c3, "id"),
                    documents: toMap(c4, "id"), versions: toMap(c5, "id"), indexes: toMap(c6, "projectId"),
                    syncQueue: toMap(c7, "id"), auditSessions: toMap(c8, "id")
                };
            } catch (e) { curMaps = null; }
        }
        const db = await open();
        return new Promise((resolve, reject) => {
            const stores = [
                STORE_CONVERSATIONS, STORE_PROJECTS, STORE_SETTINGS,
                STORE_FILES, STORE_DOCUMENTS, STORE_VERSIONS,
                STORE_INDEXES, STORE_SYNC_QUEUE, STORE_AUDIT_SESSIONS
            ];
            const tx = db.transaction(stores, "readwrite");

            try {
                const sConv = tx.objectStore(STORE_CONVERSATIONS);
                const sProj = tx.objectStore(STORE_PROJECTS);
                const sSet = tx.objectStore(STORE_SETTINGS);
                const sFile = tx.objectStore(STORE_FILES);
                const sDoc = tx.objectStore(STORE_DOCUMENTS);
                const sVer = tx.objectStore(STORE_VERSIONS);
                const sIdx = tx.objectStore(STORE_INDEXES);
                const sSync = tx.objectStore(STORE_SYNC_QUEUE);
                const sAudit = tx.objectStore(STORE_AUDIT_SESSIONS);
                const putIfNewer = function (store, rec, keyName, map) {
                    if (!rec) return;
                    const rk = rec[keyName];
                    if (rk === undefined || rk === null) return;
                    if (!replace && map) {
                        const cur = map[String(rk)];
                        if (cur) {
                            const it = Number(rec.updatedAt || rec.createdAt || 0) || 0;
                            const ct = Number(cur.updatedAt || cur.createdAt || 0) || 0;
                            if (it && ct && it < ct) return;
                        }
                    }
                    store.put(rec);
                };

                if (replace) {
                    sConv.clear();
                    sProj.clear();
                    sSet.clear();
                    sFile.clear();
                    sDoc.clear();
                    sVer.clear();
                    sIdx.clear();
                    sSync.clear();
                    sAudit.clear();
                }

                conversations.forEach(i => putIfNewer(sConv, i, "id", curMaps && curMaps.conversations));
                projects.forEach(i => putIfNewer(sProj, i, "id", curMaps && curMaps.projects));
                files.forEach(i => putIfNewer(sFile, i, "id", curMaps && curMaps.files));
                documents.forEach(i => putIfNewer(sDoc, i, "id", curMaps && curMaps.documents));
                versions.forEach(i => putIfNewer(sVer, i, "id", curMaps && curMaps.versions));
                indexes.forEach(i => putIfNewer(sIdx, i, "projectId", curMaps && curMaps.indexes));
                syncQueue.forEach(i => putIfNewer(sSync, i, "id", curMaps && curMaps.syncQueue));
                auditSessions.forEach(i => putIfNewer(sAudit, i, "id", curMaps && curMaps.auditSessions));
                Object.keys(settings).forEach(key => sSet.put({ key, value: settings[key] }));
                if (replace) {
                    Object.keys(preserved).forEach(key => {
                        if (settings[key] === undefined) sSet.put({ key, value: preserved[key] });
                    });
                }
            } catch (error) {
                db.close();
                reject(error);
                return;
            }

            tx.oncomplete = () => {
                db.close();
                resolve({
                    conversations: conversations.length,
                    projects: projects.length,
                    files: files.length,
                    documents: documents.length,
                    versions: versions.length,
                    indexes: indexes.length,
                    auditSessions: auditSessions.length,
                    settings: Object.keys(settings).length
                });
            };
            tx.onerror = () => { db.close(); reject(tx.error); };
            tx.onabort = () => { db.close(); reject(tx.error || new Error("Import dibatalkan")); };
        });
    }

    return {
        save, getAll, get, remove, clearConversations,
        saveProject, getAllProjects, getProject, removeProject,
        saveFile, getAllFiles, getFilesByProject, getFile, removeFile, removeFilesByProject, clearFiles,
        saveDocument, getAllDocuments, getDocument, removeDocument, clearDocuments,
        saveVersion, getAllVersions, getVersionsByFile, getVersion, removeVersion, clearVersions,
        saveIndex, getIndex, getAllIndexes, removeIndex,
        enqueueSyncItem, getAllSyncQueue, removeSyncItem, clearSyncQueue,
        getSetting, setSetting, getAllSettings, clearSettings,
        exportBackup, importBackup, applyBackupDelta,
        saveAuditSession, getAuditSession, getAllAuditSessions, getAuditSessionsByProject, removeAuditSession, clearAuditSessions
    };
})();
