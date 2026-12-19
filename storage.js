const WorkspaceDB = (() => {
    const DB_NAME = "AIWorkspaceDB";
    const DB_VERSION = 2;

    const STORE_CONVERSATIONS = "conversations";
    const STORE_PROJECTS = "projects";
    const STORE_SETTINGS = "settings";

    function open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = event => {
                const db = event.target.result;

                if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
                    db.createObjectStore(STORE_CONVERSATIONS, {
                        keyPath: "id"
                    });
                }

                if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
                    db.createObjectStore(STORE_PROJECTS, {
                        keyPath: "id"
                    });
                }

                if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
                    db.createObjectStore(STORE_SETTINGS, {
                        keyPath: "key"
                    });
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

                let result;

                try {
                    result = action(store);
                } catch (error) {
                    db.close();
                    reject(error);
                    return;
                }

                transaction.oncomplete = () => {
                    db.close();
                    resolve(result && result.__request
                        ? result.__request.result
                        : result);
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

    // =========================
    // CONVERSATIONS (Backward compatible)
    // =========================

    async function save(conversation) {
        await runTransaction(STORE_CONVERSATIONS, "readwrite", store => {
            store.put(conversation);
        });
        return true;
    }

    async function getAll() {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(STORE_CONVERSATIONS, "readonly");
                const request = transaction.objectStore(STORE_CONVERSATIONS).getAll();

                request.onsuccess = () => {
                    db.close();
                    const results = request.result || [];
                    results.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
                    resolve(results);
                };

                request.onerror = () => {
                    db.close();
                    reject(request.error);
                };
            });
        });
    }

    async function get(id) {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(STORE_CONVERSATIONS, "readonly");
                const request = transaction.objectStore(STORE_CONVERSATIONS).get(id);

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

    async function remove(id) {
        await runTransaction(STORE_CONVERSATIONS, "readwrite", store => {
            store.delete(id);
        });
        return true;
    }

    async function clearConversations() {
        await runTransaction(STORE_CONVERSATIONS, "readwrite", store => {
            store.clear();
        });
        return true;
    }

    // =========================
    // PROJECTS
    // =========================

    async function saveProject(project) {
        await runTransaction(STORE_PROJECTS, "readwrite", store => {
            store.put(project);
        });
        return true;
    }

    async function getAllProjects() {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(STORE_PROJECTS, "readonly");
                const request = transaction.objectStore(STORE_PROJECTS).getAll();

                request.onsuccess = () => {
                    db.close();
                    const results = request.result || [];
                    results.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
                    resolve(results);
                };

                request.onerror = () => {
                    db.close();
                    reject(request.error);
                };
            });
        });
    }

    async function getProject(id) {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(STORE_PROJECTS, "readonly");
                const request = transaction.objectStore(STORE_PROJECTS).get(id);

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

    async function removeProject(id) {
        await runTransaction(STORE_PROJECTS, "readwrite", store => {
            store.delete(id);
        });
        return true;
    }

    // =========================
    // SETTINGS
    // =========================

    async function getSetting(key, fallback = null) {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(STORE_SETTINGS, "readonly");
                const request = transaction.objectStore(STORE_SETTINGS).get(key);

                request.onsuccess = () => {
                    db.close();
                    const record = request.result;
                    resolve(record ? record.value : fallback);
                };

                request.onerror = () => {
                    db.close();
                    reject(request.error);
                };
            });
        });
    }

    async function setSetting(key, value) {
        await runTransaction(STORE_SETTINGS, "readwrite", store => {
            store.put({ key, value });
        });
        return true;
    }

    async function getAllSettings() {
        return open().then(db => {
            return new Promise((resolve, reject) => {
                const transaction = db.transaction(STORE_SETTINGS, "readonly");
                const request = transaction.objectStore(STORE_SETTINGS).getAll();

                request.onsuccess = () => {
                    db.close();
                    const result = {};
                    (request.result || []).forEach(item => {
                        result[item.key] = item.value;
                    });
                    resolve(result);
                };

                request.onerror = () => {
                    db.close();
                    reject(request.error);
                };
            });
        });
    }

    async function clearSettings() {
        await runTransaction(STORE_SETTINGS, "readwrite", store => {
            store.clear();
        });
        return true;
    }

    // =========================
    // BACKUP / RESTORE LOKAL
    // =========================

    async function exportBackup() {
        const [conversations, projects, settings] = await Promise.all([
            getAll(),
            getAllProjects(),
            getAllSettings()
        ]);

        return {
            app: "AI Workspace",
            schemaVersion: DB_VERSION,
            exportedAt: new Date().toISOString(),
            conversations,
            projects,
            settings
        };
    }

    async function importBackup(data) {
        if (!data || typeof data !== "object") {
            throw new Error("Format backup tidak valid.");
        }

        const conversations = Array.isArray(data.conversations)
            ? data.conversations
            : [];
        const projects = Array.isArray(data.projects)
            ? data.projects
            : [];
        const settings =
            data.settings && typeof data.settings === "object"
                ? data.settings
                : {};

        const db = await open();

        return new Promise((resolve, reject) => {
            const stores = [
                STORE_CONVERSATIONS,
                STORE_PROJECTS,
                STORE_SETTINGS
            ];

            const transaction = db.transaction(stores, "readwrite");

            try {
                const convStore = transaction.objectStore(STORE_CONVERSATIONS);
                const projStore = transaction.objectStore(STORE_PROJECTS);
                const setStore = transaction.objectStore(STORE_SETTINGS);

                conversations.forEach(item => {
                    if (item && item.id) convStore.put(item);
                });

                projects.forEach(item => {
                    if (item && item.id) projStore.put(item);
                });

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
        // conversations (kompatibel dengan versi 1)
        save,
        getAll,
        get,
        remove,
        clearConversations,

        // projects
        saveProject,
        getAllProjects,
        getProject,
        removeProject,

        // settings
        getSetting,
        setSetting,
        getAllSettings,
        clearSettings,

        // backup
        exportBackup,
        importBackup
    };
})();
