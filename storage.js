
const WorkspaceDB = (() => {
    const DB_NAME = "AIWorkspaceDB";
    const DB_VERSION = 1;
    const STORE = "conversations";

    function open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = event => {
                const db = event.target.result;

                if (!db.objectStoreNames.contains(STORE)) {
                    db.createObjectStore(STORE, {
                        keyPath: "id"
                    });
                }
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function save(conversation) {
        const db = await open();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, "readwrite");
            transaction.objectStore(STORE).put(conversation);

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

    async function getAll() {
        const db = await open();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, "readonly");
            const request = transaction.objectStore(STORE).getAll();

            request.onsuccess = () => {
                db.close();

                const results = request.result || [];
                results.sort((a, b) => b.updatedAt - a.updatedAt);

                resolve(results);
            };

            request.onerror = () => {
                db.close();
                reject(request.error);
            };
        });
    }

    async function get(id) {
        const db = await open();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, "readonly");
            const request = transaction.objectStore(STORE).get(id);

            request.onsuccess = () => {
                db.close();
                resolve(request.result || null);
            };

            request.onerror = () => {
                db.close();
                reject(request.error);
            };
        });
    }

    async function remove(id) {
        const db = await open();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, "readwrite");
            transaction.objectStore(STORE).delete(id);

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

    return { save, getAll, get, remove };
})();
