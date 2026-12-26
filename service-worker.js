const CACHE_NAME = "ai-workspace-shell-v30";

const APP_SHELL = [
    "./",
    "./index.html",
    "./style.css",
    "./app.js",
    "./storage.js",
    "./sync.js",
    "./code-indexer.js",
    "./code-editor.js",
    "./ai-agent.js",
    "./chat-advanced.js",
    "./memory.js",
    "./cost-tracker.js",
    "./project-io.js",
    "./help.js",
    "./github-sync.js",
    "./project-registry.js",
    "./manifest.json",
    "./icon.svg",
    "./long-code-analysis.js",
    "./meta-skills.js",
    "./model-manager.js",
    "./team-agent.js"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => Promise.all(APP_SHELL.map(url => cache.add(url).catch(() => null))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
            .then(() => self.clients.matchAll({ type: "window" }))
            .then(clients => clients.forEach(c => c.postMessage({ type: "SW_ACTIVATED", version: CACHE_NAME })))
    );
});

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET") return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    event.respondWith(
        fetch(request)
            .then(response => {
                if (response && response.status === 200 && response.type === "basic") {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {});
                }
                return response;
            })
            .catch(() => caches.match(request).then(cached => {
                if (cached) return cached;
                if (request.mode === "navigate") return caches.match("./index.html");
                return new Response("Offline", { status: 503 });
            }))
    );
});
