var WorkspaceHelp = (() => {
    const PAGE_TO_SECTION = {
        dashboard: "overview",
        chat: "chat",
        projects: "projects",
        external: "external",
        analyst: "analyst",
        documents: "documents",
        memory: "memory",
        history: "history",
        settings: "settings"
    };

    const SECTIONS = [
        {
            id: "overview",
            title: "Ringkasan & Alur Kerja",
            icon: "🏠",
            keywords: ["mulai", "alur", "ringkasan", "urutan", "panduan awal", "langkah"],
            html: `
                <h4>Apa itu AI Workspace?</h4>
                <p>Workspace lokal-first (IndexedDB) untuk AI Chat gratis (Gemini/OpenRouter/Groq), Developer Workspace (project, file, editor, indexing, AI Agent), External Chat & Handoff (Claude/DeepSeek/Gemini Web), Data Analyst, Document Analysis, Memory Center, Token Usage, Import/Export, dan PWA offline shell.</p>
                <h4>Alur kerja yang disarankan</h4>
                <ol>
                    <li>Setup backend Apps Script sekali saja (lihat menu <b>Setup Backend</b>).</li>
                    <li>Buat Project → isi Project Context → tambah file → klik <code>⚡ Index Project</code>.</li>
                    <li>Jadikan Project sebagai <b>Active Context</b>.</li>
                    <li>Buka AI Chat → tanya/analisis. Sebut nama file/fungsi bila perlu atau lampirkan 📎.</li>
                    <li>Untuk edit kode otomatis: Project Detail → <code>🤖 AI Agent</code> → periksa diff → <b>Setujui &amp; Terapkan</b>.</li>
                    <li>Diskusi lanjutan di Claude/DeepSeek Web: <b>External &amp; Handoff</b> → Copy Context &amp; Buka.</li>
                    <li>Simpan pengetahuan penting di <b>Memory Center</b>.</li>
                    <li>Backup rutin: Settings → Export JSON atau Cloud Sync → Backup ke Drive.</li>
                </ol>
                <p><b>Prinsip keamanan:</b> API Key tidak pernah disimpan di frontend; hanya di Script Properties Apps Script.</p>
            `
        },
        {
            id: "setup",
            title: "Setup Backend Apps Script",
            icon: "🔧",
            keywords: ["backend", "apps script", "api key", "script properties", "deploy", "ping", "gemini", "groq", "openrouter", "web app"],
            html: `
                <h4>Langkah sekali saja</h4>
                <ol>
                    <li>Buka <code>script.google.com</code> → buat project → tempel isi <code>Code.gs</code> terbaru.</li>
                    <li>Project Settings → <b>Script Properties</b>, isi:</li>
                </ol>
                <ul>
                    <li><code>GEMINI_API_KEY_1</code> (boleh sampai <code>_3</code>)</li>
                    <li><code>GEMINI_MODEL</code> (opsional; default <code>gemini-3.5-flash-lite</code>)</li>
                    <li><code>OPENROUTER_API_KEY_1</code> .. <code>_3</code> (opsional)</li>
                    <li><code>OPENROUTER_MODEL</code> (opsional; default <code>openrouter/free</code>)</li>
                    <li><code>GROQ_API_KEY_1</code> .. <code>_3</code> (opsional)</li>
                    <li><code>GROQ_MODEL</code> (opsional; default <code>openai/gpt-oss-120b</code>)</li>
                    <li><code>SPREADSHEET_ID</code> (opsional untuk sync log Spreadsheet)</li>
                    <li><code>DRIVE_BACKUP_FOLDER</code> (opsional; default <code>AI Workspace Backups</code>)</li>
                </ul>
                <p>Deploy → <b>New deployment</b> → <b>Web app</b> → Execute as: <b>Me</b> → Who has access: <b>Anyone</b> → copy URL.</p>
                <p>Buka aplikasi → <b>Settings → 2. AI Providers</b> → tempel URL di <b>Backend Endpoint</b> → <b>Simpan Endpoint</b>. Harus muncul konfirmasi “Backend online. Provider siap: …”.</p>
                <p>Jika mengubah Script Properties / Code.gs: <b>Deploy → Manage deployments → Edit (pensil) → Version: New version → Deploy</b> agar URL tidak berubah.</p>
                <p><b>Rotasi multi-key:</b> backend mencoba key #1 → #2 → #3 otomatis per provider. Jika nama model 404/dipensiunkan, backend mencoba model fallback yang tersedia.</p>
            `
        },
        {
            id: "chat",
            title: "AI Chat & Konteks File",
            icon: "💬",
            keywords: ["chat", "model", "gemini", "groq", "openrouter", "fallback", "lampiran", "smart retrieval", "konteks", "active project", "token"],
            html: `
                <h4>Cara AI membaca file project</h4>
                <ol>
                    <li>Harus ada <b>Active Project</b> (Projects → Jadikan Active Context).</li>
                    <li>Setiap chat selalu mengirim <b>daftar file</b> project (path, jumlah baris, maks 10 fungsi per file).</li>
                    <li>Isi file dikirim lewat <b>Smart Retrieval</b>: hanya file paling relevan dengan pesan terakhir, maks sekitar 5.000 karakter. Tidak semua file dikirim penuh.</li>
                    <li>Tombol <b>📎</b> di input Chat mengirim <b>isi penuh</b> file yang dilampirkan.</li>
                    <li>File project lain / di luar project tidak dibaca otomatis.</li>
                    <li>Klik <code>⚡ Index Project</code> sekali agar pencocokan nama fungsi lebih akurat.</li>
                </ol>
                <h4>Fitur Chat</h4>
                <ul>
                    <li><b>Model:</b> Gemini, OpenRouter, Groq (gratis).</li>
                    <li><b>Fallback otomatis:</b> jika provider utama gagal, dicoba provider gratis lain; jawaban diberi catatan “(Dialihkan ke … karena … gagal)”.</li>
                    <li><b>Progressive reveal:</b> jawaban ditampilkan bertahap setelah respons selesai.</li>
                    <li><b>+ New Chat:</b> mulai percakapan baru; riwayat lama tetap tersimpan.</li>
                    <li><b>⇄ Handoff:</b> pindah ke halaman External &amp; Handoff.</li>
                    <li><b>Token Usage:</b> setiap chat sukses dicatat ke kartu Usage di Settings.</li>
                </ul>
                <p><b>Tips:</b> agar AI fokus ke file tertentu, sebut nama file/fungsinya di pesan, atau lampirkan file lewat 📎.</p>
            `
        },
        {
            id: "projects",
            title: "Projects & File Manager",
            icon: "▣",
            keywords: ["project", "file", "editor", "import", "export", "zip", "json", "github", "context", "active"],
            html: `
                <h4>Projects</h4>
                <ul>
                    <li><b>+ New Project:</b> nama, status, deskripsi, stack, repo URL, Project Context.</li>
                    <li>Cari project di kotak pencarian.</li>
                    <li><b>Jadikan Active Context:</b> project aktif dipakai AI Chat, Smart Retrieval, dan Memory context.</li>
                    <li><b>Buka Detail &amp; Files:</b> masuk ke Project Detail.</li>
                </ul>
                <h4>Project Detail &amp; File Manager</h4>
                <ul>
                    <li><b>+ Add File:</b> path, bahasa/tipe, isi file.</li>
                    <li><b>Editor lanjutan:</b> nomor baris, highlight ringan, cari teks (Enter untuk lompat), lompat ke fungsi.</li>
                    <li><b>Versi:</b> rollback ke versi sebelumnya jika ada riwayat perubahan (dibuat oleh AI Agent).</li>
                    <li><b>⚡ Index Project:</b> membuat indeks fungsi, parameter, variabel global, panggilan fungsi, call graph.</li>
                    <li><b>🤖 AI Agent:</b> minta perubahan kode terstruktur (lihat menu AI Agent).</li>
                    <li><b>⇄ Buat Context Package:</b> pindah ke External &amp; Handoff.</li>
                </ul>
                <h4>Import / Export Project</h4>
                <ul>
                    <li>Halaman Projects: <b>Import ZIP/JSON</b> dan <b>Import GitHub</b> (buat project baru).</li>
                    <li>Halaman Project Detail: <b>Export JSON</b>, <b>Export ZIP</b>, dan <b>Import GitHub</b> (menambah file ke project yang ada).</li>
                    <li>ZIP hasil export tidak terkompresi (langsung bisa dibuka). ZIP terkompresi dari luar diimpor saat online (auto-load JSZip dari CDN).</li>
                    <li>Import GitHub: hanya repo publik, file teks < 150KB, maks 250 file, mengecualikan <code>node_modules/.git/dist/build/vendor</code>.</li>
                </ul>
            `
        },
        {
            id: "agent",
            title: "Indexing & AI Agent",
            icon: "🤖",
            keywords: ["index", "indexing", "agent", "ai agent", "diff", "rollback", "smart retrieval", "call graph", "plan"],
            html: `
                <h4>⚡ Index Project</h4>
                <p>Membaca seluruh file project lalu menyimpan indeks ke store <code>indexes</code>: fungsi, parameter, variabel global, panggilan fungsi, call graph. Dipakai untuk Smart Retrieval agar AI menerima potongan kode yang relevan.</p>
                <h4>🤖 AI Agent</h4>
                <ol>
                    <li>Buka Project Detail → klik <b>🤖 AI Agent</b>.</li>
                    <li>Tulis instruksi perubahan (contoh: “Tambahkan validasi nomor WA di fungsi kirimWA…”).</li>
                    <li>Klik <b>Analisis &amp; Buat Plan</b>. Backend memakai Smart Retrieval dan meminta plan JSON.</li>
                    <li>Plan ditampilkan per file dalam bentuk <b>diff</b> (hijau tambah, merah hapus).</li>
                    <li>Klik <b>Setujui &amp; Terapkan</b> untuk menyimpan perubahan.</li>
                    <li>Sebelum update, isi file lama otomatis disimpan ke store <code>versions</code>.</li>
                    <li>Jika perlu rollback: buka file → tombol <b>Versi</b> → rollback.</li>
                </ol>
                <p>Agent tidak mengubah file di luar plan; selalu periksa diff sebelum menyetujui.</p>
            `
        },
        {
            id: "external",
            title: "External Chat & Handoff",
            icon: "⇄",
            keywords: ["external", "claude", "deepseek", "gemini web", "handoff", "context package", "copy", "markdown"],
            html: `
                <h4>Layanan web resmi</h4>
                <p>Claude Web, DeepSeek Web, Gemini Web memakai akun masing-masing (tanpa API key berbayar).</p>
                <h4>Cara pakai</h4>
                <ol>
                    <li>Pilih Project, centang file yang ingin dimasukkan, pilih percakapan lokal (opsional).</li>
                    <li>Klik <b>Generate Context Package</b> → Markdown muncul di Preview.</li>
                    <li>Klik <b>Copy Context Package</b> atau <b>Download .md</b>.</li>
                    <li>Buka layanan web lalu tempel manual.</li>
                </ol>
                <p>Atau klik <b>Copy Context &amp; Buka</b> pada kartu layanan: tab web terbuka + package disalin otomatis (izinkan clipboard saat browser meminta).</p>
                <p><b>Catatan:</b> jawaban dari web eksternal belum otomatis kembali ke workspace; salin manual ke AI Chat atau simpan sebagai file/catatan.</p>
            `
        },
        {
            id: "analyst",
            title: "Data Analyst",
            icon: "◈",
            keywords: ["analyst", "csv", "tsv", "json", "statistik", "rata-rata", "median", "tabel", "data"],
            html: `
                <h4>Masukkan data</h4>
                <ul>
                    <li>Upload CSV/TSV/JSON, ambil dari File Project, atau tempel teks.</li>
                    <li>Klik <b>Analisis Data</b>.</li>
                </ul>
                <h4>Hasil</h4>
                <ul>
                    <li>Jumlah baris &amp; kolom, format.</li>
                    <li>Statistik numerik: sum, avg, median, min, max.</li>
                    <li>Kategori teks: jumlah unik dan nilai terbanyak.</li>
                    <li>Preview tabel maksimal 50 baris.</li>
                </ul>
                <p><b>Kirim Ringkasan ke AI Chat</b> mengisi input Chat dengan ringkasan + contoh 5 baris pertama. Perhitungan dilakukan oleh kode lokal (bisa diverifikasi), bukan perkiraan model.</p>
                <p><b>Simpan Hasil</b> menyimpan ke store <code>documents</code> tipe <code>dataset-analysis</code>; muncul di daftar “Hasil Analisis Tersimpan”.</p>
            `
        },
        {
            id: "documents",
            title: "Document Analysis",
            icon: "▤",
            keywords: ["document", "pdf", "docx", "xlsx", "txt", "md", "ringkasan", "kata kunci", "heading"],
            html: `
                <h4>Format didukung</h4>
                <p>TXT, MD, CSV, JSON, HTML, JS, GS, CSS, XML, LOG, PDF, DOCX, XLSX.</p>
                <p><b>PDF/DOCX/XLSX</b> membutuhkan internet sekali untuk memuat pustaka dari CDN (pdf.js, mammoth.js, SheetJS).</p>
                <h4>Cara pakai</h4>
                <ol>
                    <li>Upload file atau tempel teks.</li>
                    <li>Klik <b>Analisis Dokumen</b>.</li>
                    <li>Lihat ringkasan: nama, karakter, baris, heading terdeteksi, kata kunci terbanyak, cuplikan awal.</li>
                    <li>Klik <b>Kirim Ringkasan ke AI Chat</b> atau <b>Simpan Hasil</b> (store <code>documents</code> tipe <code>document-analysis</code>).</li>
                </ol>
            `
        },
        {
            id: "memory",
            title: "Memory Center",
            icon: "🧠",
            keywords: ["memory", "memori", "knowledge", "conversation", "project memory", "ingatan", "konteks"],
            html: `
                <h4>Tiga tipe Memory</h4>
                <ul>
                    <li><b>Project Memory:</b> fakta/aturan penting untuk project tertentu (terikat projectId).</li>
                    <li><b>Conversation Memory:</b> ringkasan percakapan.</li>
                    <li><b>Knowledge Memory:</b> catatan pengetahuan umum.</li>
                </ul>
                <h4>Cara pakai</h4>
                <ul>
                    <li>Menu <b>🧠 Memory</b> → <b>+ Tambah Memory</b> atau <b>Ringkas Chat Aktif</b>.</li>
                    <li>Filter berdasarkan tipe, project, atau cari judul/isi/tag.</li>
                    <li><b>Kirim ke Chat</b> mengisi prompt dengan isi memory tersebut.</li>
                </ul>
                <p><b>Otomatis dipakai AI:</b> Memory Context disisipkan ke system prompt saat Chat. Project Memory untuk project aktif diberi bobot tinggi; Knowledge/Conversation Memory dipilih berdasarkan kecocokan kata kunci dengan pertanyaan terakhir (maks sekitar 3.500 karakter).</p>
            `
        },
        {
            id: "backup",
            title: "Backup, Cloud Sync & Import/Export",
            icon: "💾",
            keywords: ["backup", "restore", "drive", "spreadsheet", "sync", "queue", "json", "export", "import", "offline"],
            html: `
                <h4>Backup lokal</h4>
                <ul>
                    <li>Settings → <b>Export Backup JSON</b> (semua store: conversations, projects, files, documents, versions, indexes, syncQueue, settings).</li>
                    <li><b>Import Backup JSON</b> menimpa data dengan ID yang sama.</li>
                </ul>
                <h4>Cloud Sync</h4>
                <ul>
                    <li>Settings → kartu <b>4. Cloud Sync</b>.</li>
                    <li><b>Backup ke Google Drive</b> → upload JSON ke folder Drive via Apps Script.</li>
                    <li><b>Sync Ringkasan ke Spreadsheet</b> → menambah baris di sheet <code>SyncLog</code> (butuh <code>SPREADSHEET_ID</code> di Script Properties).</li>
                    <li><b>Proses Antrean Sync</b> → memproses item <code>syncQueue</code>. Saat offline, backup/sync masuk antrean dan diproses otomatis saat online.</li>
                </ul>
                <h4>Import/Export Project</h4>
                <p>Lihat menu <b>Projects</b> untuk Import ZIP/JSON/GitHub dan Export JSON/ZIP.</p>
                <p><b>Danger Zone</b> di Settings menghapus semua chat / semua project &amp; file (dengan konfirmasi ganda).</p>
            `
        },
        {
            id: "settings",
            title: "Settings & Provider",
            icon: "⚙",
            keywords: ["settings", "provider", "backend", "model", "compact", "ping", "badge", "general"],
            html: `
                <h4>1. General</h4>
                <p>Default AI Model dan Compact Mode (tampilan lebih ringkas).</p>
                <h4>2. AI Providers</h4>
                <p>Menampilkan badge status tiap provider (jumlah key yang terdeteksi backend): Gemini, OpenRouter, Groq. Claude Web &amp; DeepSeek Web via Handoff.</p>
                <p>Masukkan <b>Backend Endpoint</b> (URL Web App Apps Script) lalu <b>Simpan Endpoint</b>. Aplikasi akan tes <code>ping</code> dan menampilkan provider mana yang siap.</p>
                <h4>3. Storage &amp; Backup</h4>
                <p>Ringkasan jumlah data lokal, Export/Import JSON, Danger Zone.</p>
                <h4>4. Cloud Sync</h4>
                <p>Backup Drive, Sync Spreadsheet, Proses Antrean Sync, status antrean.</p>
                <h4>5. Status Fase</h4>
                <p>Daftar fitur aktif dan yang belum.</p>
                <h4>6. Token &amp; Usage Tracker</h4>
                <p>Menghitung request dan token per provider/model dari respons API gratis (Gemini/OpenRouter/Groq). Bisa Refresh dan Reset Usage.</p>
            `
        },
        {
            id: "troubleshooting",
            title: "Troubleshooting",
            icon: "🛠",
            keywords: ["error", "404", "storage", "workspace db", "unexpected token", "model", "backend", "cache", "service worker", "offline"],
            html: `
                <h4>404 storage.js / file JS lain</h4>
                <p>Pastikan semua file berada di root repo (sejajar <code>index.html</code>) dan urutan script di <code>index.html</code> benar.</p>
                <h4>WorkspaceDB is not defined</h4>
                <p><code>storage.js</code> gagal dimuat atau ada SyntaxError di file sebelumnya. Buka Console, cek error pertama.</p>
                <h4>Unexpected token '}' di app.js</h4>
                <p>Ada kurung kurawal berlebih/salah posisi. Klik tautan baris error di Console untuk melihat baris persisnya.</p>
                <h4>Model Gemini/Groq 404</h4>
                <p>Nama model dipensiunkan. Ubah <code>GEMINI_MODEL</code> / <code>GROQ_MODEL</code> di Script Properties ke model yang tersedia di akunmu, lalu deploy versi baru. Backend juga punya daftar model fallback otomatis.</p>
                <h4>Backend ping gagal</h4>
                <p>Pastikan deployment Web App: Execute as <b>Me</b>, access <b>Anyone</b>, URL benar, dan deploy versi terbaru.</p>
                <h4>Perubahan kode tidak terbaca (cache Service Worker)</h4>
                <p>DevTools → Application → Service Workers → <b>Unregister</b>, lalu Ctrl+Shift+R.</p>
                <h4>Chat tidak membaca file</h4>
                <p>Pastikan project sudah dijadikan <b>Active Context</b>, file ada di project tersebut, dan klik <code>⚡ Index Project</code>.</p>
                <h4>PDF/DOCX/XLSX gagal dibaca saat offline</h4>
                <p>Ekstraksi file tersebut membutuhkan internet sekali untuk memuat pustaka CDN.</p>
            `
        },
        {
            id: "roadmap",
            title: "Batasan & Roadmap",
            icon: "🧭",
            keywords: ["roadmap", "batasan", "limit", "belum", "multi user", "streaming", "mcp", "github push", "chart"],
            html: `
                <h4>Batasan saat ini</h4>
                <ul>
                    <li>Single-user per browser/perangkat; data tidak otomatis sinkron antar perangkat (baru manual JSON / Drive).</li>
                    <li>Streaming native belum ada; progressive reveal hanya animasi lokal setelah jawaban selesai.</li>
                    <li>Provider berbayar (DeepSeek API, Claude API) sengaja tidak dipakai; gunakan Claude/DeepSeek Web + Handoff.</li>
                    <li>Smart Retrieval mengirim daftar file + potongan isi terbatas (sekitar 5.000 karakter), bukan seluruh file.</li>
                    <li>Import GitHub hanya repo publik (belum push/commit balik).</li>
                    <li>Tidak ada eksekusi kode project otomatis (sandbox).</li>
                </ul>
                <h4>Yang direncanakan berikutnya</h4>
                <ul>
                    <li>GitHub Push/commit balik (butuh token aman di backend).</li>
                    <li>MCP Connector (External Chat Tingkat 3).</li>
                    <li>Auto-indexing saat file berubah (inkremental).</li>
                    <li>Chart/visual untuk Data Analyst, OCR untuk PDF scan.</li>
                    <li>Cloud Sync dua arah antar perangkat.</li>
                    <li>Local AI (Ollama) opsional &amp; Multi-user/Auth jika dipublikasikan.</li>
                </ul>
            `
        }
    ];

    let activeSectionId = "overview";
    let globalBound = false;

    function esc(v) {
        return String(v ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function stripHtml(html) {
        return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    }

    function ensureModal() {
        let backdrop = document.getElementById("helpModalBackdrop");
        if (backdrop) return backdrop;

        backdrop = document.createElement("div");
        backdrop.id = "helpModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal help-modal" role="dialog" aria-modal="true" aria-label="Panduan AI Workspace">
                <div class="help-header">
                    <div>
                        <div class="welcome-label" style="margin-bottom:6px;">PANDUAN LENGKAP</div>
                        <h3 class="ui-modal-title" style="margin-bottom:0;">AI Workspace Help Center</h3>
                    </div>
                    <button type="button" class="help-close-btn" id="helpCloseBtn" title="Tutup (Esc)">✕</button>
                </div>
                <div class="help-search-row">
                    <input type="text" id="helpSearch" class="text-input" placeholder="Cari panduan... (contoh: backend, zip, agent, memory)">
                    <span id="helpContextHint" class="muted-text"></span>
                </div>
                <div class="help-layout">
                    <div class="help-nav" id="helpNav"></div>
                    <div class="help-content" id="helpContent"></div>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);

        backdrop.querySelector("#helpCloseBtn").addEventListener("click", close);
        backdrop.addEventListener("click", e => {
            if (e.target === backdrop) close();
        });

        const searchInput = backdrop.querySelector("#helpSearch");
        searchInput.addEventListener("input", () => {
            renderNav(searchInput.value);
        });

        return backdrop;
    }

    function renderContent(sectionId) {
        const content = document.getElementById("helpContent");
        if (!content) return;

        const sec = SECTIONS.find(s => s.id === sectionId) || SECTIONS[0];
        activeSectionId = sec.id;

        content.innerHTML = `
            <div class="help-section">
                <h3>${esc(sec.title)}</h3>
                ${sec.html}
            </div>
        `;
        content.scrollTop = 0;

        const hint = document.getElementById("helpContextHint");
        if (hint) {
            const page = Object.keys(PAGE_TO_SECTION).find(p => PAGE_TO_SECTION[p] === sec.id);
            hint.textContent = page ? `Relevan untuk halaman: ${page}` : "";
        }
    }

    function renderEmptyContent() {
        const content = document.getElementById("helpContent");
        if (!content) return;
        content.innerHTML = `<div class="help-section"><h3>Tidak ada hasil</h3><p class="muted-text">Coba kata kunci lain.</p></div>`;
    }

    function renderNav(filter = "") {
        const nav = document.getElementById("helpNav");
        if (!nav) return;

        const q = String(filter || "").trim().toLowerCase();
        nav.innerHTML = "";

        let firstVisible = null;
        let visibleCount = 0;

        SECTIONS.forEach(sec => {
            const hay = (sec.title + " " + sec.keywords.join(" ") + " " + stripHtml(sec.html)).toLowerCase();
            const visible = !q || hay.includes(q);
            if (!visible) return;

            visibleCount++;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "help-nav-btn" + (sec.id === activeSectionId ? " active" : "");
            btn.dataset.section = sec.id;
            btn.innerHTML = `<span class="help-nav-icon">${sec.icon}</span><span>${esc(sec.title)}</span>`;

            btn.addEventListener("click", () => {
                activeSectionId = sec.id;
                renderNav(document.getElementById("helpSearch") ? document.getElementById("helpSearch").value : "");
                renderContent(sec.id);
            });

            nav.appendChild(btn);
            if (!firstVisible) firstVisible = btn;
        });

        if (visibleCount === 0) {
            renderEmptyContent();
            return;
        }

        const activeBtn = nav.querySelector(".help-nav-btn.active");
        if (!activeBtn && firstVisible) {
            firstVisible.click();
        } else {
            renderContent(activeSectionId);
        }
    }

    function open(sectionId, pageHint) {
        let target = sectionId;
        if (!target || !SECTIONS.some(s => s.id === target)) {
            const page = pageHint || (typeof currentPage !== "undefined" ? currentPage : "dashboard");
            target = PAGE_TO_SECTION[page] || "overview";
        }
        activeSectionId = target;

        const backdrop = ensureModal();
        requestAnimationFrame(() => backdrop.classList.add("open"));

        const search = document.getElementById("helpSearch");
        if (search) search.value = "";

        renderNav("");
        renderContent(activeSectionId);
    }

    function openForPage(page) {
        open(null, page);
    }

    function close() {
        const backdrop = document.getElementById("helpModalBackdrop");
        if (!backdrop) return;
        backdrop.classList.remove("open");
        setTimeout(() => backdrop.remove(), 200);
    }

    function attachSettingsCard() {
        const grid = document.querySelector(".settings-grid");
        if (!grid) return;

        let card = document.getElementById("helpSettingsCard");
        if (card) return;

        card = document.createElement("section");
        card.className = "settings-card";
        card.id = "helpSettingsCard";
        card.innerHTML = `
            <h3>7. Bantuan &amp; Panduan</h3>
            <p class="muted-text">Butuh penjelasan cara pakai fitur? Buka panduan lengkap di dalam aplikasi.</p>
            <div class="button-row">
                <button type="button" class="primary-btn" id="openHelpOverviewBtn">Buka Panduan Lengkap</button>
                <button type="button" class="secondary-btn" id="openHelpContextBtn">Panduan Halaman Ini</button>
            </div>
            <div class="button-row" style="margin-top:10px;">
                <button type="button" class="secondary-btn" data-help-section="setup">Setup Backend</button>
                <button type="button" class="secondary-btn" data-help-section="chat">Cara Chat</button>
                <button type="button" class="secondary-btn" data-help-section="projects">Projects</button>
                <button type="button" class="secondary-btn" data-help-section="agent">AI Agent</button>
                <button type="button" class="secondary-btn" data-help-section="troubleshooting">Troubleshooting</button>
            </div>
        `;
        grid.appendChild(card);

        card.querySelector("#openHelpOverviewBtn").addEventListener("click", () => open("overview"));
        card.querySelector("#openHelpContextBtn").addEventListener("click", () => openForPage("settings"));
        card.querySelectorAll("[data-help-section]").forEach(btn => {
            btn.addEventListener("click", () => open(btn.dataset.helpSection));
        });
    }

    function init() {
        if (globalBound) return;
        globalBound = true;

        const topBtn = document.getElementById("helpBtn");
        if (topBtn) {
            topBtn.addEventListener("click", () => {
                openForPage(typeof currentPage !== "undefined" ? currentPage : "dashboard");
            });
        }

        const menuBtn = document.getElementById("helpMenuItem");
        if (menuBtn) {
            menuBtn.addEventListener("click", () => {
                openForPage(typeof currentPage !== "undefined" ? currentPage : "dashboard");
            });
        }

        document.addEventListener("keydown", e => {
            if (e.key === "Escape") {
                const backdrop = document.getElementById("helpModalBackdrop");
                if (backdrop && backdrop.classList.contains("open")) close();
                return;
            }
            if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const tag = (e.target && e.target.tagName ? e.target.tagName : "").toLowerCase();
                if (tag === "input" || tag === "textarea" || tag === "select") return;
                if (e.target && e.target.isContentEditable) return;
                e.preventDefault();
                openForPage(typeof currentPage !== "undefined" ? currentPage : "dashboard");
            }
        });
    }

    init();

    return {
        init,
        open,
        openForPage,
        close,
        attachSettingsCard,
        sections: SECTIONS
    };
})();
