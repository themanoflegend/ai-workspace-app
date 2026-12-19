const WorkspaceDB = (() => {
    const DB_NAME = "AIWorkspaceDB";
    const DB_VERSION = 4;

    const STORE_CONVERSATIONS = "conversations";
    const STORE_PROJECTS = "projects";
    const STORE_SETTINGS = "settings";
    const STORE_FILES = "files";
    const STORE_DOCUMENTS = "documents";

    function open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = event => {
                const db = event.target.result;

                if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
                    db.createObjectStore(STORE_CONVERSATIONS, { keyPath: "id" });
                }
                if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
                    db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
                }
                if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
                    db.createObjectStore(STORE_SETTINGS, { keyPath: "key" });
                }
                if (!db.objectStoreNames.contains(STORE_FILES)) {
                    db.createObjectStore(STORE_FILES, { keyPath: "id" });
                }
                if (!db.objectStoreNames.contains(STORE_DOCUMENTS)) {
                    db.createObjectStore(STORE_DOCUMENTS, { keyPath: "id" });
                }
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    function runTransaction(storeName, mode, action) {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(storeName, mode);
                const store = transaction.objectStore(storeName);

                try {
                    action(store);
                } catch (error) {
                    db.close();
                    reject(error);
                    return;
                }

                transaction.oncomplete = () => {
                    db.close();
                    resolve(true);
                };
                transaction.onerror = () => {
                    db.close();
                    reject(transaction.error);
                };
                transaction.onabort = () => {
                    db.close();
                    reject(transaction.error || new Error("Transaction aborted"));
                };
            });
        });
    }

    function getAllFromStore(storeName, sortFn) {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(storeName, "readonly");
                const request = transaction.objectStore(storeName).getAll();

                request.onsuccess = () => {
                    db.close();
                    const results = request.result || [];
                    if (sortFn) results.sort(sortFn);
                    resolve(results);
                };
                request.onerror = () => {
                    db.close();
                    reject(request.error);
                };
            });
        });
    }

    function getFromStore(storeName, key) {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(storeName, "readonly");
                const request = transaction.objectStore(storeName).get(key);

                request.onsuccess = () => {
                    db.close();
                    resolve(request.result || null);
                };
                request.onerror = () => {
                    db.close();
                    reject(request.error);
                };
            });
        });
    }

    // CONVERSATIONS
    async function save(conversation) {
        return runTransaction(STORE_CONVERSATIONS, "readwrite", store => {
            store.put(conversation);
        });
    }
    async function getAll() {
        return getAllFromStore(STORE_CONVERSATIONS, (a, b) =>
            (b.updatedAt || 0) - (a.updatedAt || 0)
        );
    }
    async function get(id) {
        return getFromStore(STORE_CONVERSATIONS, id);
    }
    async function remove(id) {
        return runTransaction(STORE_CONVERSATIONS, "readwrite", store => {
            store.delete(id);
        });
    }
    async function clearConversations() {
        return runTransaction(STORE_CONVERSATIONS, "readwrite", store => {
            store.clear();
        });
    }

    // PROJECTS
    async function saveProject(project) {
        return runTransaction(STORE_PROJECTS, "readwrite", store => {
            store.put(project);
        });
    }
    async function getAllProjects() {
        return getAllFromStore(STORE_PROJECTS, (a, b) =>
            (b.updatedAt || 0) - (a.updatedAt || 0)
        );
    }
    async function getProject(id) {
        return getFromStore(STORE_PROJECTS, id);
    }
    async function removeProject(id) {
        return runTransaction(STORE_PROJECTS, "readwrite", store => {
            store.delete(id);
        });
    }

    // FILES
    async function saveFile(file) {
        return runTransaction(STORE_FILES, "readwrite", store => {
            store.put(file);
        });
    }
    async function getAllFiles() {
        return getAllFromStore(STORE_FILES, (a, b) =>
            String(a.path || "").localeCompare(String(b.path || ""))
        );
    }
    async function getFilesByProject(projectId) {
        const all = await getAllFiles();
        return all.filter(file => file.projectId === projectId);
    }
    async function getFile(id) {
        return getFromStore(STORE_FILES, id);
    }
    async function removeFile(id) {
        return runTransaction(STORE_FILES, "readwrite", store => {
            store.delete(id);
        });
    }
    async function removeFilesByProject(projectId) {
        const files = await getFilesByProject(projectId);
        if (files.length === 0) return true;

        const db = await open();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_FILES, "readwrite");
            const store = transaction.objectStore(STORE_FILES);
            files.forEach(file => store.delete(file.id));

            transaction.oncomplete = () => {
                db.close();
                resolve(true);
            };
            transaction.onerror = () => {
                db.close();
                reject(transaction.error);
            };
        });
    }
    async function clearFiles() {
        return runTransaction(STORE_FILES, "readwrite", store => {
            store.clear();
        });
    }

    // DOCUMENTS / ANALYSES
    async function saveDocument(doc) {
        return runTransaction(STORE_DOCUMENTS, "readwrite", store => {
            store.put(doc);
        });
    }
    async function getAllDocuments() {
        return getAllFromStore(STORE_DOCUMENTS, (a, b) =>
            (b.updatedAt || 0) - (a.updatedAt || 0)
        );
    }
    async function getDocument(id) {
        return getFromStore(STORE_DOCUMENTS, id);
    }
    async function removeDocument(id) {
        return runTransaction(STORE_DOCUMENTS, "readwrite", store => {
            store.delete(id);
        });
    }
    async function clearDocuments() {
        return runTransaction(STORE_DOCUMENTS, "readwrite", store => {
            store.clear();
        });
    }

    // SETTINGS
    async function getSetting(key, fallback = null) {
        const record = await getFromStore(STORE_SETTINGS, key);
        return record ? record.value : fallback;
    }
    async function setSetting(key, value) {
        return runTransaction(STORE_SETTINGS, "readwrite", store => {
            store.put({ key, value });
        });
    }
    async function getAllSettings() {
        const list = await getAllFromStore(STORE_SETTINGS);
        const result = {};
        list.forEach(item => {
            result[item.key] = item.value;
        });
        return result;
    }
    async function clearSettings() {
        return runTransaction(STORE_SETTINGS, "readwrite", store => {
            store.clear();
        });
    }

    // BACKUP / RESTORE
    async function exportBackup() {
        const [conversations, projects, settings, files, documents] = await Promise.all([
            getAll(),
            getAllProjects(),
            getAllSettings(),
            getAllFiles(),
            getAllDocuments()
        ]);

        return {
            app: "AI Workspace",
            schemaVersion: DB_VERSION,
            exportedAt: new Date().toISOString(),
            conversations,
            projects,
            settings,
            files,
            documents
        };
    }

    async function importBackup(data) {
        if (!data || typeof data !== "object") {
            throw new Error("Format backup tidak valid.");
        }

        const conversations = Array.isArray(data.conversations) ? data.conversations : [];
        const projects = Array.isArray(data.projects) ? data.projects : [];
        const files = Array.isArray(data.files) ? data.files : [];
        const documents = Array.isArray(data.documents) ? data.documents : [];
        const settings = data.settings && typeof data.settings === "object" ? data.settings : {};

        const db = await open();

        return new Promise((resolve, reject) => {
            const stores = [
                STORE_CONVERSATIONS,
                STORE_PROJECTS,
                STORE_SETTINGS,
                STORE_FILES,
                STORE_DOCUMENTS
            ];

            const transaction = db.transaction(stores, "readwrite");

            try {
                const convStore = transaction.objectStore(STORE_CONVERSATIONS);
                const projStore = transaction.objectStore(STORE_PROJECTS);
                const setStore = transaction.objectStore(STORE_SETTINGS);
                const fileStore = transaction.objectStore(STORE_FILES);
                const docStore = transaction.objectStore(STORE_DOCUMENTS);

                conversations.forEach(item => { if (item && item.id) convStore.put(item); });
                projects.forEach(item => { if (item && item.id) projStore.put(item); });
                files.forEach(item => { if (item && item.id) fileStore.put(item); });
                documents.forEach(item => { if (item && item.id) docStore.put(item); });
                Object.keys(settings).forEach(key => {
                    setStore.put({ key, value: settings[key] });
                });
            } catch (error) {
                db.close();
                reject(error);
                return;
            }

            transaction.oncomplete = () => {
                db.close();
                resolve({
                    conversations: conversations.length,
                    projects: projects.length,
                    files: files.length,
                    documents: documents.length,
                    settings: Object.keys(settings).length
                });
            };
            transaction.onerror = () => {
                db.close();
                reject(transaction.error);
            };
            transaction.onabort = () => {
                db.close();
                reject(transaction.error || new Error("Import dibatalkan"));
            };
        });
    }

    return {
        save, getAll, get, remove, clearConversations,
        saveProject, getAllProjects, getProject, removeProject,
        saveFile, getAllFiles, getFilesByProject, getFile, removeFile, removeFilesByProject, clearFiles,
        saveDocument, getAllDocuments, getDocument, removeDocument, clearDocuments,
        getSetting, setSetting, getAllSettings, clearSettings,
        exportBackup, importBackup
    };
})();
